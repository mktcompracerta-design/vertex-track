'use strict';
// Meta Ads: conectar perfil do Facebook (login do Facebook), listar contas de anúncio e ativar/desativar.
// Variáveis na Vercel: META_APP_ID, META_APP_SECRET e, se o app usar "Login do Facebook para Empresas", META_LOGIN_CONFIG_ID.
const crypto = require('node:crypto');
const { db, q, body, checkAuth, GRAPH } = require('./_lib/core');
const { syncInsights } = require('./_lib/meta-sync');

const APP_ID = process.env.META_APP_ID || '';
const APP_SECRET = process.env.META_APP_SECRET || '';
const CONFIG_ID = process.env.META_LOGIN_CONFIG_ID || '';
const SITE = (process.env.SITE_URL || 'https://vertextrack.vercel.app').replace(/\/$/, '');
const KEY = process.env.APP_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || 'dev';
const REDIRECT = `${SITE}/api/meta?a=cb`;
const SCOPES = 'ads_read,ads_management,business_management';
const G = `https://graph.facebook.com/${GRAPH}`;

const sig = (s) => crypto.createHmac('sha256', KEY).update('meta-oauth.' + s).digest('base64url');
const pack = (o) => { const s = Buffer.from(JSON.stringify(o)).toString('base64url'); return s + '.' + sig(s); };
function unpack(t) {
  const [s, h] = String(t || '').split('.');
  if (!s || !h) return null;
  const a = Buffer.from(sig(s)), b = Buffer.from(h);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const o = JSON.parse(Buffer.from(s, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
}

async function graph(path, params) {
  const r = await fetch(`${G}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error((d.error && d.error.message) || `meta_${r.status}`);
  return d;
}

async function allAccounts(token) {
  const out = [];
  let url = `${G}/me/adaccounts?` + new URLSearchParams({
    fields: 'account_id,name,account_status,currency,business{name}', limit: '200', access_token: token,
  });
  for (let i = 0; url && i < 10; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error((d.error && d.error.message) || `meta_${r.status}`);
    for (const a of d.data || []) {
      out.push({ account_id: String(a.account_id), name: a.name || a.account_id, status: a.account_status,
        currency: a.currency || null, business: (a.business && a.business.name) || null });
    }
    url = d.paging && d.paging.next;
  }
  return out;
}

const page = (ok, title, text) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vertex Track</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0f1c;color:#eef2f8;font:16px system-ui,sans-serif;padding:20px;box-sizing:border-box}
.c{max-width:420px;background:#121a2d;border:1px solid #1f2a44;border-radius:18px;padding:28px;text-align:center}
.i{width:56px;height:56px;border-radius:16px;margin:0 auto 14px;display:grid;place-items:center;font-size:28px;background:${ok ? 'rgba(34,197,94,.14);color:#22c55e' : 'rgba(240,68,82,.14);color:#f04452'}}
h1{font-size:21px;margin:0 0 8px}p{color:#9aa6bd;margin:0 0 20px;line-height:1.5}a{display:inline-block;background:#2f6bff;color:#fff;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:12px}</style></head>
<body><div class="c"><div class="i">${ok ? '✓' : '!'}</div><h1>${title}</h1><p>${text}</p><a href="${SITE}/">Abrir o Vertex Track</a></div></body></html>`;
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function me(req) {
  const ME = checkAuth(req);
  if (!ME) return null;
  if (ME.email) {
    const u = await db(`app_users?email=eq.${q(ME.email)}&select=role,status`);
    if (!u[0] || u[0].status !== 'approved') return null;
    ME.role = u[0].role;
  }
  return ME;
}
async function canUse(ME, pid) {
  if (!pid) return false;
  const p = await db(`projects?id=eq.${q(pid)}&select=owner_email`);
  if (!p[0]) return false;
  return ME.role === 'admin' || p[0].owner_email === ME.email;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const a = String(req.query.a || '');
  try {
    // Volta do Facebook (abre no navegador onde a pessoa fez login, sem sessão do painel)
    if (a === 'cb') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      const st = unpack(req.query.state);
      if (req.query.error) return res.status(200).send(page(false, 'Conexão cancelada', 'O Facebook não autorizou a conexão. Volte ao Vertex Track e gere um novo link.'));
      if (!st || !req.query.code) return res.status(400).send(page(false, 'Link expirado', 'Este link de conexão expirou ou é inválido. Volte ao Vertex Track e gere um novo link.'));
      const t1 = await graph('oauth/access_token', { client_id: APP_ID, client_secret: APP_SECRET, redirect_uri: REDIRECT, code: String(req.query.code) });
      let token = t1.access_token, expires = t1.expires_in;
      try {
        const t2 = await graph('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: APP_ID, client_secret: APP_SECRET, fb_exchange_token: token });
        if (t2.access_token) { token = t2.access_token; expires = t2.expires_in; }
      } catch (e) { /* token do Login para Empresas já é de longa duração */ }
      const u = await graph('me', { fields: 'id,name', access_token: token });
      const row = {
        project_id: st.pid, fb_user_id: String(u.id), fb_name: u.name || null, access_token: token,
        expires_at: expires ? new Date(Date.now() + Number(expires) * 1000).toISOString() : null,
        connected_by: st.email || null, updated_at: new Date().toISOString(),
      };
      const saved = await db('meta_profiles?on_conflict=project_id,fb_user_id', {
        method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: row,
      });
      const pid = saved && saved[0] && saved[0].id;
      if (pid) {
        await db(`ad_accounts?project_id=eq.${q(st.pid)}&profile_id=eq.${pid}`, {
          method: 'PATCH', prefer: 'return=minimal', body: { access_token: token },
        });
      }
      return res.status(200).send(page(true, 'Perfil conectado!', `O perfil <b>${esc(u.name)}</b> foi conectado ao Vertex Track. Volte ao painel, em Integrações → Meta Ads, e ative as contas de anúncio que quiser.`));
    }

    const ME = await me(req);
    if (!ME) return res.status(401).json({ ok: false, error: 'login' });
    const b = req.method === 'POST' ? body(req) : {};
    const pid = String(req.query.pid || b.project_id || '');
    if (!(await canUse(ME, pid))) return res.status(403).json({ ok: false, error: 'Sem permissão para este projeto' });

    if (a === 'link') {
      if (!APP_ID || !APP_SECRET) return res.status(400).json({ ok: false, error: 'O app da Meta ainda não está configurado no Vertex Track (META_APP_ID e META_APP_SECRET).' });
      const state = pack({ pid, email: ME.email || null, exp: Date.now() + 2 * 3600e3, n: crypto.randomBytes(6).toString('hex') });
      const p = { client_id: APP_ID, redirect_uri: REDIRECT, state, response_type: 'code' };
      if (CONFIG_ID) { p.config_id = CONFIG_ID; p.override_default_response_type = 'true'; } else p.scope = SCOPES;
      return res.status(200).json({ ok: true, url: `https://www.facebook.com/${GRAPH}/dialog/oauth?${new URLSearchParams(p)}` });
    }

    if (a === 'profiles') {
      const [profiles, active] = await Promise.all([
        db(`meta_profiles?project_id=eq.${q(pid)}&select=id,fb_user_id,fb_name,access_token,expires_at,updated_at&order=created_at.asc`),
        db(`ad_accounts?project_id=eq.${q(pid)}&platform=eq.meta&select=account_id,profile_id`),
      ]);
      const on = new Set((active || []).map((x) => String(x.account_id)));
      const out = await Promise.all((profiles || []).map(async (p) => {
        let accounts = [], error = null;
        try { accounts = (await allAccounts(p.access_token)).map((x) => ({ ...x, on: on.has(x.account_id) })); }
        catch (e) { error = e.message; }
        return { id: p.id, fb_user_id: p.fb_user_id, name: p.fb_name, expires_at: p.expires_at, updated_at: p.updated_at, accounts, error };
      }));
      return res.status(200).json({ ok: true, configured: !!(APP_ID && APP_SECRET), profiles: out });
    }

    if (a === 'toggle') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false });
      const acc = String(b.account_id || '').replace(/\D/g, '');
      if (!acc) return res.status(400).json({ ok: false, error: 'Conta inválida' });
      if (!b.on) {
        await db(`ad_accounts?project_id=eq.${q(pid)}&platform=eq.meta&account_id=eq.${q(acc)}`, { method: 'DELETE' });
        return res.status(200).json({ ok: true });
      }
      const pr = await db(`meta_profiles?id=eq.${Number(b.profile_id)}&project_id=eq.${q(pid)}&select=id,access_token`);
      if (!pr[0]) return res.status(400).json({ ok: false, error: 'Perfil não encontrado' });
      await db('ad_accounts?on_conflict=project_id,account_id', {
        method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
        body: { project_id: pid, account_id: acc, name: String(b.name || acc).slice(0, 120), access_token: pr[0].access_token, platform: 'meta', profile_id: pr[0].id },
      });
      // puxa os gastos na hora (últimos 30 dias), sem esperar a sincronização diária
      let sync = null;
      try { sync = (await syncInsights(pid, 30)).find((x) => String(x.account) === acc) || null; } catch (e) { sync = { error: e.message }; }
      return res.status(200).json({ ok: true, sync });
    }

    if (a === 'diag') {
      const [acc] = await db(`ad_accounts?project_id=eq.${q(pid)}&platform=eq.meta&select=account_id,access_token&limit=1`);
      if (!acc) return res.status(200).json({ ok: true, error: 'sem conta' });
      const ids = String(req.query.ids || '').replace(/[^0-9,]/g, '');
      const out = {};
      for (const [k, path, prm] of [
        ['perms', 'me/permissions', {}],
        ['status', '', { ids, fields: 'effective_status,daily_budget' }],
      ]) {
        const r = await fetch(`${G}/${path}?${new URLSearchParams({ ...prm, access_token: acc.access_token })}`);
        out[k] = await r.json().catch(() => null);
      }
      return res.status(200).json({ ok: true, out });
    }

    if (a === 'sync') {
      return res.status(200).json({ ok: true, result: await syncInsights(pid, Math.min(Number(req.query.days) || 7, 90)) });
    }

    if (a === 'del_profile') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false });
      const id = Number(b.id);
      await db(`ad_accounts?project_id=eq.${q(pid)}&profile_id=eq.${id}`, { method: 'DELETE' });
      await db(`meta_profiles?id=eq.${id}&project_id=eq.${q(pid)}`, { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: 'acao' });
  } catch (e) {
    if (a === 'cb') return res.status(500).send(page(false, 'Não foi possível conectar', esc(String(e.message).slice(0, 200))));
    return res.status(500).json({ ok: false, error: String(e.message).slice(0, 300) });
  }
};
