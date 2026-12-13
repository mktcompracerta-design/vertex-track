'use strict';
// Login por e-mail (Supabase Auth), cadastro com aprovação, recuperação de senha.
const crypto = require('node:crypto');
const { db, q, body, makeToken } = require('./_lib/core');

const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SITE = (process.env.SITE_URL || 'https://vertextrack.vercel.app').replace(/\/$/, '');
const mailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function gotrue(path, { method = 'POST', payload, bearer } = {}) {
  const h = { apikey: SB_KEY, 'Content-Type': 'application/json' };
  if (bearer) h.Authorization = 'Bearer ' + bearer;
  else if (SB_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SB_KEY;
  const r = await fetch(`${SB_URL}/auth/v1/${path}`, { method, headers: h, body: payload ? JSON.stringify(payload) : undefined });
  const t = await r.text();
  let d = {}; try { d = t ? JSON.parse(t) : {}; } catch { d = { msg: t }; }
  return { ok: r.ok, status: r.status, d };
}
const errMsg = (d) => String(d.error_description || d.msg || d.message || d.error || '').toLowerCase();

function translate(m) {
  if (/invalid login|invalid credentials|invalid_grant/.test(m)) return 'E-mail ou senha incorretos';
  if (/email not confirmed/.test(m)) return 'Confirme seu e-mail: abra o link que enviamos para você.';
  if (/already registered|already been registered|user already exists/.test(m)) return 'Este e-mail já tem cadastro. Use "Esqueci minha senha" se não lembrar a senha.';
  if (/password should be at least|weak password|password is too/.test(m)) return 'A senha precisa ter pelo menos 8 caracteres, com letras e números.';
  if (/rate limit|too many|security purposes/.test(m)) return 'Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.';
  if (/expired|invalid.*token|jwt/.test(m)) return 'O link expirou. Peça um novo em "Esqueci minha senha".';
  return 'Não foi possível concluir. Tente de novo em instantes.';
}

async function userRow(email) {
  const r = await db(`app_users?email=eq.${q(email)}&select=*`);
  return r && r[0];
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const a = String(req.query.a || '');
  const b = body(req);
  const email = String(b.email || b.user || '').trim().toLowerCase().slice(0, 160);
  const pass = String(b.password || '');
  await new Promise((r) => setTimeout(r, 300));
  try {
    if (a === 'login') {
      // acesso antigo (usuário/senha da Vercel) continua valendo enquanto o novo é testado
      const legacyUser = process.env.ADMIN_USER || 'admin', legacyPass = process.env.ADMIN_PASSWORD || '';
      if (!email.includes('@')) {
        if (legacyPass && same(email, legacyUser) && same(pass, legacyPass)) {
          return res.json({ ok: true, token: makeToken(30), me: { email: null, role: 'admin', name: 'Administrador' } });
        }
        return res.status(401).json({ ok: false, error: 'E-mail ou senha incorretos' });
      }
      if (!mailOk(email) || !pass) return res.status(401).json({ ok: false, error: 'E-mail ou senha incorretos' });
      const g = await gotrue('token?grant_type=password', { payload: { email, password: pass } });
      if (!g.ok) return res.status(401).json({ ok: false, error: translate(errMsg(g.d)) });
      const au = g.d.user || {};
      let u = await userRow(email);
      if (!u) {
        await db('app_users?on_conflict=email', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
          body: { email, auth_id: au.id || null, name: (au.user_metadata || {}).name || null } });
        u = await userRow(email);
      }
      if (u.status === 'pending') return res.status(403).json({ ok: false, error: 'Seu cadastro está aguardando a aprovação do administrador.' });
      if (u.status !== 'approved') return res.status(403).json({ ok: false, error: 'Seu acesso está bloqueado. Fale com o administrador.' });
      await db(`app_users?email=eq.${q(email)}`, { method: 'PATCH', prefer: 'return=minimal', body: { auth_id: u.auth_id || au.id || null, last_login: new Date().toISOString() } });
      const me = { email, role: u.role, name: u.name || (au.user_metadata || {}).name || null };
      return res.json({ ok: true, token: makeToken(30, me), me });
    }

    if (a === 'signup') {
      const name = String(b.name || '').trim().slice(0, 80);
      if (!mailOk(email)) return res.status(400).json({ ok: false, error: 'Informe um e-mail válido' });
      if (pass.length < 8 || !/[a-zA-Z]/.test(pass) || !/\d/.test(pass)) return res.status(400).json({ ok: false, error: 'A senha precisa ter pelo menos 8 caracteres, com letras e números.' });
      const g = await gotrue('signup?redirect_to=' + encodeURIComponent(SITE + '/#confirmado'), { payload: { email, password: pass, data: { name } } });
      if (!g.ok) return res.status(400).json({ ok: false, error: translate(errMsg(g.d)) });
      const au = g.d.user || g.d;
      await db('app_users?on_conflict=email', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
        body: { email, auth_id: au.id || null, name: name || null } });
      const u = await userRow(email);
      if (u && !u.name && name) await db(`app_users?email=eq.${q(email)}`, { method: 'PATCH', prefer: 'return=minimal', body: { name } });
      const needsConfirm = !g.d.session && !g.d.access_token;
      return res.json({ ok: true, confirm: needsConfirm, approved: !!(u && u.status === 'approved') });
    }

    if (a === 'recover') {
      if (mailOk(email)) await gotrue('recover?redirect_to=' + encodeURIComponent(SITE + '/#nova-senha'), { payload: { email } });
      // mesma resposta sempre, para não revelar quem tem cadastro
      return res.json({ ok: true });
    }

    if (a === 'reset') {
      const tok = String(b.access_token || '');
      if (!tok) return res.status(400).json({ ok: false, error: 'Link inválido. Peça um novo em "Esqueci minha senha".' });
      if (pass.length < 8 || !/[a-zA-Z]/.test(pass) || !/\d/.test(pass)) return res.status(400).json({ ok: false, error: 'A senha precisa ter pelo menos 8 caracteres, com letras e números.' });
      const g = await gotrue('user', { method: 'PUT', bearer: tok, payload: { password: pass } });
      if (!g.ok) return res.status(400).json({ ok: false, error: translate(errMsg(g.d)) });
      return res.json({ ok: true, email: (g.d.email || '') });
    }

    return res.status(400).json({ ok: false, error: 'acao' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'Erro no servidor. Tente de novo.' });
  }
};
