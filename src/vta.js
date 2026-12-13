/* Vertex Track · visão da plataforma (administrador) */
(function () {
  'use strict';
  var V = window.__vtp;
  if (!V) return;
  var $ = function (q) { return document.querySelector(q); };
  var $$ = function (q) { return Array.prototype.slice.call(document.querySelectorAll(q)); };
  var c = V.c, money = V.s, int = V.i, built = false;

  function fmtDay(d) { var p = String(d).split('-'); return p[2] + '/' + p[1]; }
  function chart(rows, key, opt) {
    opt = opt || {};
    var W = 640, H = 200, P = { l: 8, r: 8, t: 14, b: 24 };
    var vals = rows.map(function (r) { return Number(r[key] || 0); });
    var max = Math.max.apply(null, vals.concat([opt.min || 1]));
    var n = rows.length || 1, bw = (W - P.l - P.r) / n;
    var y = function (v) { return P.t + (H - P.t - P.b) * (1 - v / max); };
    var grid = [0, .5, 1].map(function (f) {
      var yy = P.t + (H - P.t - P.b) * f;
      return '<line x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-width="1"/>';
    }).join('');
    var body;
    if (opt.line) {
      var pts = rows.map(function (r, i) { return (P.l + bw * i + bw / 2).toFixed(1) + ',' + y(Number(r[key] || 0)).toFixed(1); });
      body = '<polyline fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + pts.join(' ') + '"/>' +
        (pts.length ? '<circle cx="' + pts[pts.length - 1].split(',')[0] + '" cy="' + pts[pts.length - 1].split(',')[1] + '" r="4" fill="var(--blue)"/>' : '');
    } else {
      body = rows.map(function (r, i) {
        var v = Number(r[key] || 0), h = (H - P.t - P.b) * v / max;
        return '<rect x="' + (P.l + bw * i + bw * .18).toFixed(1) + '" y="' + (H - P.b - h).toFixed(1) + '" width="' + Math.max(1, bw * .64).toFixed(1) + '" height="' + Math.max(v ? 2 : 0, h).toFixed(1) + '" rx="2" fill="' + (opt.color || 'var(--blue)') + '"><title>' + fmtDay(r.day) + ': ' + (opt.fmt ? opt.fmt(v) : int(v)) + '</title></rect>';
      }).join('');
    }
    var step = Math.max(1, Math.ceil(n / 6));
    var lbl = rows.map(function (r, i) {
      return i % step === 0 || i === n - 1 ? '<text x="' + (P.l + bw * i + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11" fill="var(--tx3)">' + fmtDay(r.day) + '</text>' : '';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="display:block;height:auto" role="img">' + grid + body + lbl + '</svg>';
  }

  function build() {
    if (built) return;
    built = true;
    var per = $('#fPer').innerHTML.replace('<option value="custom">Personalizado</option>', '');
    $('#aRoot').innerHTML =
      '<div class="card" style="margin-bottom:12px"><div class="pagehead" style="margin:0 0 10px"><div><h1 style="font-size:18px">Plataforma Vertex Track</h1><div class="sub" id="aSub">—</div></div>' +
      '<button class="btn" id="aRef"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/></svg>Atualizar</button></div>' +
      '<div class="filters"><div class="field"><label for="aPer">Período</label><select id="aPer">' + per + '</select></div></div></div>' +
      '<div id="aWarn"></div><div class="dash" id="aK"></div>' +
      '<div class="dash" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:12px">' +
      '<div class="card"><h3 style="margin:0 0 2px">Receita mensal (MRR)</h3><p class="muted" style="margin:0 0 10px" id="aMrrS">—</p><div id="aC1"></div></div>' +
      '<div class="card"><h3 style="margin:0 0 2px">Novos usuários</h3><p class="muted" style="margin:0 0 10px">Cadastros por dia</p><div id="aC2"></div></div>' +
      '<div class="card"><h3 style="margin:0 0 2px">Eventos rastreados</h3><p class="muted" style="margin:0 0 10px">Visitas, leads e checkouts de todos os projetos</p><div id="aC3"></div></div>' +
      '<div class="card"><h3 style="margin:0 0 2px">Receita por plano</h3><p class="muted" style="margin:0 0 10px">Usuários liberados</p><div id="aPlans"></div></div>' +
      '</div>' +
      '<div class="card" style="margin-top:12px"><div class="pagehead" style="margin:0 0 10px"><div><h3 style="margin:0">Projetos mais ativos</h3><div class="sub">No período</div></div><button class="btn sm ghost" data-goto="pUsers">Gerenciar usuários</button></div><div class="tbl-w"><table class="tbl" id="aTop"></table></div></div>';
    $('#aPer').value = '30';
    $('#aPer').onchange = load;
    $('#aRef').onclick = load;
    $$('#aRoot [data-goto]').forEach(function (b) { b.onclick = function () { V.b(b.dataset.goto); }; });
  }

  function load() {
    var p = V.g($('#aPer')), btn = $('#aRef');
    btn.classList.add('spin');
    $('#aSub').textContent = 'Carregando…';
    V.u('platform', { from: p.from, to: p.to }).then(function (r) {
      var d = r.p || {}, rows = d.daily || [];
      $('#aSub').textContent = 'Período: ' + $('#aPer').selectedOptions[0].text + ' · ' + int(d.users) + ' usuários · ' + int(d.projects) + ' projetos';
      $('#aWarn').innerHTML = d.pending ? '<div class="alert"><div><b>' + int(d.pending) + ' cadastro' + (d.pending > 1 ? 's' : '') + ' aguardando aprovação.</b><p style="margin-top:6px"><a href="#" id="aGoU">Ver usuários</a></p></div></div>' : '';
      var gu = $('#aGoU'); if (gu) gu.onclick = function (e) { e.preventDefault(); V.b('pUsers'); };
      $('#aK').innerHTML =
        V.M('Receita mensal (MRR)', money(d.mrr), { hero: 1, s: int(d.paying) + ' assinante' + (d.paying == 1 ? '' : 's') + ' · anual ' + money(d.arr), tip: 'Soma do valor mensal dos usuários liberados com plano pago' }) +
        V.M('Usuários', int(d.users), { s: int(d.approved) + ' liberados · ' + int(d.pending) + ' aguardando · ' + int(d.blocked) + ' bloqueados' }) +
        V.M('Novos no período', int(d.new_users), { s: int(d.active) + ' ativos nos últimos 7 dias' }) +
        V.M('Ticket médio', d.ticket ? money(d.ticket) : 'N/A', { s: 'por assinante / mês' }) +
        V.M('Projetos', int(d.projects), { s: 'ofertas e clientes cadastrados' }) +
        V.M('Eventos rastreados', int(d.events), { s: int(d.leads) + ' leads no período' }) +
        V.M('Vendas rastreadas', money(d.sales_value), { s: int(d.sales) + ' vendas de todos os projetos' }) +
        V.M('Gasto em anúncios', money(d.spend), { s: 'Meta + Google, todos os projetos' });
      $('#aMrrS').textContent = 'Hoje: ' + money(d.mrr) + ' por mês · ' + money(d.arr) + ' por ano';
      $('#aC1').innerHTML = chart(rows, 'mrr', { line: 1, min: 100 });
      $('#aC2').innerHTML = chart(rows, 'new_users', { min: 2 });
      $('#aC3').innerHTML = chart(rows, 'events', { min: 5 });
      var plans = d.plans || [], maxm = Math.max.apply(null, plans.map(function (x) { return Number(x.mrr) || 0; }).concat([1]));
      $('#aPlans').innerHTML = plans.length ? plans.map(function (x) {
        return '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-weight:700"><span>' + c(x.plan) + ' <span class="muted">· ' + int(x.users) + ' usuário' + (x.users == 1 ? '' : 's') + '</span></span><span>' + money(x.mrr) + '</span></div>' +
          '<div style="height:8px;border-radius:6px;background:var(--card2);margin-top:6px;overflow:hidden"><div style="height:100%;width:' + (100 * (Number(x.mrr) || 0) / maxm).toFixed(1) + '%;background:var(--blue)"></div></div></div>';
      }).join('') + '<p class="muted" style="margin-top:10px">Defina plano e valor de cada usuário em Usuários.</p>' : '<div class="empty">Nenhum plano ainda</div>';
      var top = d.top || [];
      $('#aTop').innerHTML = '<thead><tr><th class="l">Projeto</th><th class="l">Dono</th><th>Eventos</th><th>Vendas</th></tr></thead><tbody>' +
        (top.length ? top.map(function (t) { return '<tr><td class="l nm">' + c(t.name) + '<small>#' + c(t.id) + '</small></td><td class="l">' + c(t.owner_email || '—') + '</td><td>' + int(t.events) + '</td><td>' + int(t.sales) + '</td></tr>'; }).join('') : '<tr><td colspan="4"><div class="empty">Nenhum projeto</div></td></tr>') + '</tbody>';
    }).catch(function (e) { if (e.message !== 'login') V.d(e.message); })
      .then(function () { btn.classList.remove('spin'); });
  }

  function show() { build(); load(); }
  window.vtA = { show: show };
})();
