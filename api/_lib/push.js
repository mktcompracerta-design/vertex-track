'use strict';
// Notificações no celular (Web Push): venda aprovada, Pix gerado, Pix pago.
const webpush = require('web-push');
const { db, q } = require('./core');

let VAPID = null;
async function vapid() {
  if (VAPID) return VAPID;
  let [row] = await db('app_config?key=eq.vapid&select=value');
  if (!row) {
    // gerada no servidor e guardada no banco: a chave privada nunca sai daqui
    const k = webpush.generateVAPIDKeys();
    await db('app_config?on_conflict=key', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: { key: 'vapid', value: { publicKey: k.publicKey, privateKey: k.privateKey } } });
    [row] = await db('app_config?key=eq.vapid&select=value');
  }
  VAPID = row.value;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:mktcompracerta@gmail.com', VAPID.publicKey, VAPID.privateKey);
  return VAPID;
}
async function publicKey() { return (await vapid()).publicKey; }

async function sendTo(email, payload, kind) {
  await vapid();
  const subs = await db(`push_subs?user_email=eq.${q(email)}&select=*`);
  let sent = 0;
  for (const s of subs || []) {
    if (kind && s.prefs && s.prefs[kind] === false) continue;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400, urgency: 'high' });
      sent++;
      await db(`push_subs?id=eq.${s.id}`, { method: 'PATCH', prefer: 'return=minimal', body: { last_ok: new Date().toISOString(), fails: 0 } });
    } catch (e) {
      const gone = e && (e.statusCode === 404 || e.statusCode === 410);
      if (gone || (s.fails || 0) >= 5) await db(`push_subs?id=eq.${s.id}`, { method: 'DELETE' }).catch(() => {});
      else await db(`push_subs?id=eq.${s.id}`, { method: 'PATCH', prefer: 'return=minimal', body: { fails: (s.fails || 0) + 1 } }).catch(() => {});
    }
  }
  return sent;
}

const brl = (v, cur) => {
  try { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: cur || 'BRL' }).format(Number(v) || 0); } catch { return 'R$ ' + (Number(v) || 0).toFixed(2); }
};

// prev: status anterior do pedido (ou null); now: status novo
async function notifyOrder(project, order, prev, now) {
  if (!order || prev === now || !/^(pending|approved)$/.test(now)) return 0;
  const [p] = await db(`projects?id=eq.${q(project.id)}&select=name,owner_email`);
  if (!p || !p.owner_email) return 0;
  const pm = String(order.payment_method || '').toLowerCase();
  const isPix = /pix/.test(pm);
  const value = brl(order.value, order.currency || project.currency);
  let title, kind;
  if (now === 'pending') {
    kind = 'pending';
    title = isPix ? 'Pix gerado ⏳' : /boleto|billet/.test(pm) ? 'Boleto gerado ⏳' : 'Pagamento pendente ⏳';
  } else {
    kind = 'approved';
    title = isPix && prev === 'pending' ? 'Pix pago! 💰' : 'Venda aprovada! 💰';
  }
  const who = order.customer_name ? String(order.customer_name).split(' ')[0] : null;
  const body = [value, order.product_name || null, p.name, who].filter(Boolean).join(' · ');
  return sendTo(p.owner_email, { title, body, tag: `vt-${order.id}-${now}`, url: '/#pedidos' }, kind);
}

module.exports = { publicKey, sendTo, notifyOrder };
