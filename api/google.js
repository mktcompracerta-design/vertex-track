'use strict';
// Google Ads: recebe gastos do Script do Google Ads e entrega as vendas para importar como conversão.
// Autenticação: ?pid=PROJETO&key=CHAVE_DO_WEBHOOK
const { db, q, getProject, cors, body } = require('./_lib/core');

const TZ = 'America/Sao_Paulo';
const fmtTime = (d) => new Date(d).toLocaleString('sv-SE', { timeZone: TZ }).slice(0, 19);
const str = (v, n = 200) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, n));
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

module.exports = async (req, res) => {
  cors(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const pid = String(req.query.pid || '').slice(0, 64);
  const key = String(req.query.key || '');
  const a = String(req.query.a || 'ping');
  try {
    const p = await getProject(pid);
    if (!p || !key || p.webhook_key !== key) return res.status(401).json({ ok: false, error: 'unauthorized' });
    const g = p.google || {};

    if (a === 'ping') return res.status(200).json({ ok: true, project: p.name });

    if (a === 'insights') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false });
      const b = body(req);
      const acc = b.account || {};
      const accId = String(acc.id || '').replace(/\D/g, '');
      if (!accId) return res.status(400).json({ ok: false, error: 'conta' });
      await db('ad_accounts?on_conflict=project_id,account_id', {
        method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
        body: { project_id: pid, account_id: accId, name: str(acc.name, 120) || accId, platform: 'google' },
      });
      const now = new Date().toISOString();
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 20000).map((r) => ({
        project_id: pid, account_id: accId, platform: 'google',
        date: String(r.date || '').slice(0, 10),
        campaign_id: str(r.campaign_id, 40), campaign_name: str(r.campaign_name),
        adset_id: str(r.adset_id, 40), adset_name: str(r.adset_name),
        ad_id: str(r.ad_id, 60), ad_name: str(r.ad_name),
        spend: Math.round(num(r.spend) * 100) / 100,
        impressions: Math.round(num(r.impressions)), clicks: Math.round(num(r.clicks)),
        link_clicks: Math.round(num(r.clicks)), landing_views: 0, updated_at: now,
      })).filter((r) => r.ad_id && /^\d{4}-\d{2}-\d{2}$/.test(r.date));
      for (let i = 0; i < rows.length; i += 500) {
        await db('ad_insights?on_conflict=project_id,ad_id,date', {
          method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: rows.slice(i, i + 500),
        });
      }
      return res.status(200).json({ ok: true, rows: rows.length });
    }

    if (a === 'conversions') {
      const name = g.conv_name || 'Compra Vertex Track';
      if (g.upload === false) return res.status(200).json({ ok: true, name, rows: [] });
      const since = new Date(Date.now() - 88 * 864e5).toISOString();
      const rows = await db(`orders?project_id=eq.${q(pid)}&status=eq.approved&gclid=not.is.null&g_sent_at=is.null&approved_at=gte.${q(since)}&order=approved_at.asc&limit=1000&select=id,order_id,gclid,value,currency,approved_at`);
      return res.status(200).json({
        ok: true, name, tz: TZ,
        rows: (rows || []).map((r) => ({
          id: r.id, order_id: r.order_id, gclid: r.gclid, value: Number(r.value) || 0,
          currency: r.currency || p.currency || 'BRL', time: fmtTime(r.approved_at),
        })),
      });
    }

    if (a === 'ack') {
      if (req.method !== 'POST') return res.status(405).json({ ok: false });
      const ids = (body(req).ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 1000);
      if (ids.length) {
        await db(`orders?project_id=eq.${q(pid)}&id=in.(${ids.join(',')})`, {
          method: 'PATCH', prefer: 'return=minimal', body: { g_sent_at: new Date().toISOString() },
        });
      }
      return res.status(200).json({ ok: true, marked: ids.length });
    }

    return res.status(400).json({ ok: false, error: 'acao' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message).slice(0, 200) });
  }
};
