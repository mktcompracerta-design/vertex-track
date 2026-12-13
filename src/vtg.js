/* Vertex Track · Google Ads (painel) */
(function () {
  'use strict';
  var V = window.__vtp;
  if (!V) return;
  var $ = function (q) { return document.querySelector(q); };
  var $$ = function (q) { return Array.prototype.slice.call(document.querySelectorAll(q)); };
  var c = V.c, money = V.s, int = V.i, num = V.r;
  var UTM_G = '{lpurl}?utm_source=google&utm_campaign={campaignid}&utm_medium={adgroupid}&utm_content={creative}&utm_term={placement}::{keyword}&keyword={keyword}&device={device}&network={network}';
  var LV = {
    campaign: ['Campanhas', 'campanhas', 'Campanha'],
    adset: ['Grupos de anúncios', 'grupos', 'Grupo de anúncios'],
    ad: ['Anúncios', 'anúncios', 'Anúncio'],
    keyword: ['Palavras-chave', 'palavras-chave', 'Palavra-chave'],
    device: ['Dispositivos', 'dispositivos', 'Dispositivo'],
    network: ['Redes', 'redes', 'Rede']
  };
  var DEV = { m: 'Celular', t: 'Tablet', c: 'Computador' };
  var NET = { g: 'Pesquisa Google', s: 'Parceiros de pesquisa', d: 'Display', ytv: 'YouTube', vp: 'Parceiros de vídeo', x: 'Performance Max', gtv: 'Google TV' };
  var st = { level: 'campaign', rows: [], sum: null, built: false };

  function ago(t) {
    if (!t) return null;
    var m = Math.round((Date.now() - new Date(t).getTime()) / 6e4);
    if (m < 2) return 'agora mesmo';
    if (m < 60) return 'há ' + m + ' min';
    var h = Math.round(m / 60);
    if (h < 48) return 'há ' + h + ' h';
    return 'há ' + Math.round(h / 24) + ' dias';
  }
  function calc(t) {
    var p = V._(), fee = (p.gateway_fee_rate || 0) / 100;
    var rev = Number(t.revenue || 0), sp = Number(t.spend || 0), net = rev * (1 - fee), profit = net - sp;
    return { net: net, profit: profit, roas: sp > 0 ? net / sp : null, cpa: t.sales && sp ? sp / t.sales : null };
  }
  function leadKinds(o) {
    var k = Object.keys(o || {});
    return k.length ? k.map(function (x) { return x + ' ' + int(o[x]); }).join(' · ') : '';
  }
  function cls(r) { return r == null ? '' : r >= 2 ? 'pos' : r >= 1 ? 'wrn' : 'neg'; }
  function label(level, key) {
    if (level === 'device') return DEV[key] || key;
    if (level === 'network') return NET[key] || key;
    return key;
  }

  /* ---------- página Google ---------- */
  function build() {
    if (st.built) return;
    st.built = true;
    var per = $('#fPer').innerHTML.replace('<option value="custom">Personalizado</option>', '');
    $('#gRoot').innerHTML =
      '<div class="tabs" id="gTabs">' + Object.keys(LV).map(function (k, i) {
        return '<button data-g="' + k + '"' + (i ? '' : ' class="on"') + '>' + LV[k][0] + '</button>';
      }).join('') + '</div>' +
      '<div id="gWarn"></div>' +
      '<div class="card" style="margin-bottom:12px"><div class="pagehead" style="margin:0 0 10px"><div>' +
      '<span class="chip approved" id="gChip">Google Ads</span><div class="sub" id="gSub">—</div></div>' +
      '<button class="btn" id="gRef"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5"/></svg>Atualizar</button></div>' +
      '<div class="filters"><div class="field"><label for="gSearch">Nome</label><input id="gSearch" placeholder="Filtrar por nome"></div>' +
      '<div class="field"><label for="gPer">Período</label><select id="gPer">' + per + '</select></div>' +
      '<div class="field"><label for="gSort">Ordenar por</label><select id="gSort"><option value="spend">Gastos</option><option value="revenue">Faturamento</option><option value="leads">Leads</option><option value="sales">Vendas</option><option value="profit">Lucro</option><option value="roas">ROAS</option></select></div></div></div>' +
      '<div class="dash" id="gK" style="margin-top:0;margin-bottom:12px"></div>' +
      '<div class="only-d"><div class="tbl-w"><table class="tbl" id="gTable"></table></div></div><div class="mcards only-m" id="gList"></div>';
    $$('#gTabs button').forEach(function (b) {
      b.onclick = function () {
        $$('#gTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        st.level = b.dataset.g; loadRows();
      };
    });
    $('#gPer').value = '7';
    $('#gPer').onchange = load;
    $('#gRef').onclick = load;
    ['#gSearch', '#gSort'].forEach(function (q) { $(q).oninput = render; $(q).onchange = render; });
  }

  function show() { build(); load(); }

  function load() {
    var p = V.g($('#gPer')), btn = $('#gRef');
    btn.classList.add('spin');
    $('#gSub').textContent = 'Carregando…';
    V.u('gsummary', { from: p.from, to: p.to }).then(function (r) {
      st.sum = r.g; kpis();
    }).catch(function (e) { if (e.message !== 'login') V.d(e.message); })
      .then(function () { btn.classList.remove('spin'); });
    loadRows();
  }

  function loadRows() {
    var p = V.g($('#gPer')), lv = st.level;
    $('#gSub').textContent = 'Carregando…';
    var req = /^(keyword|device|network)$/.test(lv)
      ? V.u('gdim', { dim: lv, from: p.from, to: p.to }).then(function (r) {
        return (r.rows || []).map(function (x) { return { id: x.key, name: label(lv, x.key), sales: x.sales, revenue: x.revenue, pending: x.pending, views: x.views, checkouts: x.ics, leads: x.leads, spend: 0, clicks: 0, dim: 1 }; });
      })
      : V.u('breakdown', { ch: 'google', level: lv, from: p.from, to: p.to }).then(function (r) { return r.rows || []; });
    req.then(function (rows) { if (lv === st.level) { st.rows = rows; render(); } })
      .catch(function (e) { if (e.message !== 'login') V.d(e.message); });
  }

  function kpis() {
    var g = st.sum || {}, set = g.settings || {}, acc = g.accounts || [];
    var k = calc({ revenue: g.revenue, spend: g.spend, sales: g.sales });
    var profit = k.net - Number(g.spend || 0) - Number(g.tax || 0) - Number(g.cost || 0);
    var cpc = g.clicks ? g.spend / g.clicks : null;
    $('#gChip').textContent = acc.length ? '✓ ' + acc.map(function (a) { return a.name; }).join(', ') : 'Google Ads';
    $('#gChip').className = 'chip ' + (acc.length ? 'approved' : 'gray');
    var warn = [];
    if (!acc.length) warn.push('<b>Falta ligar o Google Ads.</b><p>Cole o modelo de rastreamento e o script do Google Ads (Integrações → Anúncios). Sem isso as vendas não aparecem por campanha e os gastos ficam zerados.</p><p style="margin-top:6px"><a href="#" data-go="pInteg">Configurar agora</a></p>');
    else if (g.last_sync && Date.now() - new Date(g.last_sync).getTime() > 3 * 3600e3) warn.push('<b>O script do Google Ads não envia dados ' + ago(g.last_sync) + '.</b><p>Confira se ele está programado para rodar a cada hora no Google Ads.</p>');
    $('#gWarn').innerHTML = warn.length ? '<div class="alert"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/></svg><div>' + warn.join('') + '</div></div>' : '';
    var up = set.upload === false ? 'Envio desligado' : int(g.uploaded) + ' de ' + int(g.with_gclid) + ' com clique do Google';
    $('#gK').innerHTML =
      V.M('Gastos', money(g.spend), { s: int(g.clicks) + ' cliques' + (cpc ? ' · CPC ' + money(cpc) : '') }) +
      V.M('Faturamento', money(g.revenue), { s: int(g.sales) + ' vendas' }) +
      V.M('ROAS', k.roas == null ? 'N/A' : num(k.roas), { cls: cls(k.roas), bad: k.roas != null && k.roas < 1 }) +
      V.M('Lucro', money(profit), { cls: profit < 0 ? 'neg' : profit > 0 ? 'pos' : '', bad: profit < 0, tip: 'Faturamento líquido − gastos do Google − impostos − custo dos produtos' }) +
      V.M('CPA', k.cpa ? money(k.cpa) : 'N/A', { s: 'custo por venda' }) +
      V.M('Pendentes', money(g.pending_value), { s: int(g.pending) + ' Pix/boletos gerados', cls: 'wrn' }) +
      V.M('Leads', int(g.leads), { s: leadKinds(g.lead_kinds) || 'cliques no WhatsApp, ligação e formulário', tip: 'Pessoas que vieram de um anúncio do Google e clicaram no WhatsApp, na ligação ou enviaram um formulário no site' }) +
      V.M('Custo por lead', g.leads && g.spend ? money(g.spend / g.leads) : 'N/A', { s: g.clicks ? num(100 * (g.leads || 0) / g.clicks, 1) + '% dos cliques viraram lead' : 'gasto ÷ leads' }) +
      V.M('Visitas do Google', int(g.views), { s: int(g.ics) + ' checkouts iniciados' }) +
      V.M('Vendas enviadas ao Google', int(g.uploaded), { s: up, tip: 'Vendas aprovadas importadas como conversão no Google Ads pelo script' });
  }

  function render() {
    var lv = st.level, dim = /^(keyword|device|network)$/.test(lv);
    var q = $('#gSearch').value.trim().toLowerCase(), sort = $('#gSort').value;
    var rows = st.rows.filter(function (t) { return !q || String(t.name || t.id).toLowerCase().indexOf(q) > -1; });
    rows.forEach(function (t) { t._c = calc(t); });
    rows.sort(function (a, b) {
      var x = sort === 'profit' || sort === 'roas' ? a._c[sort] : a[sort], y = sort === 'profit' || sort === 'roas' ? b._c[sort] : b[sort];
      return (Number(y) || 0) - (Number(x) || 0);
    });
    $('#gSub').textContent = 'Período: ' + $('#gPer').selectedOptions[0].text + ' · ' + rows.length + ' ' + LV[lv][1] +
      (st.sum && st.sum.last_sync ? ' · gastos atualizados ' + ago(st.sum.last_sync) : '');
    var empty = '<div class="empty">Nenhum resultado no período.<br><span class="muted">' +
      (dim ? 'Esses dados vêm do modelo de rastreamento do Google Ads (keyword, device e network).' : 'Os gastos chegam pelo script do Google Ads; as vendas, pelo modelo de rastreamento.') + '</span></div>';
    var tot = { spend: 0, revenue: 0, sales: 0, clicks: 0, checkouts: 0, views: 0, pending: 0, leads: 0 };
    rows.forEach(function (t) { Object.keys(tot).forEach(function (k) { tot[k] += Number(t[k] || 0); }); });
    var tc = calc(tot);
    var head, line, totRow;
    if (dim) {
      head = '<th class="l">' + LV[lv][2] + '</th><th>Leads</th><th>Vendas</th><th>Faturamento</th><th>Pendentes</th><th>Visitas</th><th>ICs</th><th>Conv.</th>';
      line = function (t) {
        return '<td class="l nm">' + c(t.name) + '</td><td>' + int(t.leads) + '</td><td>' + int(t.sales) + '</td><td>' + money(t.revenue) + '</td><td>' + int(t.pending) + '</td><td>' + int(t.views) + '</td><td>' + int(t.checkouts) + '</td><td>' + (t.views ? num(100 * t.sales / t.views, 1) + '%' : 'N/A') + '</td>';
      };
      totRow = '<td class="l">' + rows.length + ' ' + LV[lv][1] + '</td><td>' + int(tot.leads) + '</td><td>' + int(tot.sales) + '</td><td>' + money(tot.revenue) + '</td><td>' + int(tot.pending) + '</td><td>' + int(tot.views) + '</td><td>' + int(tot.checkouts) + '</td><td>' + (tot.views ? num(100 * tot.sales / tot.views, 1) + '%' : 'N/A') + '</td>';
    } else {
      head = '<th class="l">' + LV[lv][2] + '</th><th>Leads</th><th>Custo/lead</th><th>Vendas</th><th>CPA</th><th>Gastos</th><th>Faturamento</th><th>Lucro</th><th>ROAS</th><th>Cliques</th><th>CPC</th><th>Conv.</th><th>ICs</th>';
      line = function (t) {
        var k = t._c;
        return '<td class="l nm">' + c(t.name || t.id) + '<small>' + (t.parent ? c(t.parent) + ' · ' : '') + '#' + c(t.id) + '</small></td><td>' + int(t.leads) + '</td><td>' + (t.leads && t.spend ? money(t.spend / t.leads) : 'N/A') + '</td><td>' + int(t.sales) + '</td><td>' + (k.cpa ? money(k.cpa) : 'N/A') + '</td><td>' + money(t.spend) + '</td><td>' + money(t.revenue) + '</td><td class="' + (k.profit < 0 ? 'neg' : k.profit > 0 ? 'pos' : '') + '">' + money(k.profit) + '</td><td class="' + cls(k.roas) + '">' + num(k.roas) + '</td><td>' + int(t.clicks) + '</td><td>' + (t.clicks ? money(t.spend / t.clicks) : 'N/A') + '</td><td>' + (t.clicks ? num(100 * t.sales / t.clicks, 1) + '%' : 'N/A') + '</td><td>' + int(t.checkouts) + '</td>';
      };
      totRow = '<td class="l">' + rows.length + ' ' + LV[lv][1] + '</td><td>' + int(tot.leads) + '</td><td>' + (tot.leads && tot.spend ? money(tot.spend / tot.leads) : 'N/A') + '</td><td>' + int(tot.sales) + '</td><td>' + (tc.cpa ? money(tc.cpa) : 'N/A') + '</td><td>' + money(tot.spend) + '</td><td>' + money(tot.revenue) + '</td><td class="' + (tc.profit < 0 ? 'neg' : 'pos') + '">' + money(tc.profit) + '</td><td class="' + cls(tc.roas) + '">' + num(tc.roas) + '</td><td>' + int(tot.clicks) + '</td><td>' + (tot.clicks ? money(tot.spend / tot.clicks) : 'N/A') + '</td><td>' + (tot.clicks ? num(100 * tot.sales / tot.clicks, 1) + '%' : 'N/A') + '</td><td>' + int(tot.checkouts) + '</td>';
    }
    var cols = dim ? 8 : 13;
    $('#gTable').innerHTML = '<thead><tr>' + head + '</tr></thead><tbody>' +
      (rows.length ? '<tr class="tot">' + totRow + '</tr>' + rows.map(function (t) { return '<tr>' + line(t) + '</tr>'; }).join('') : '<tr><td colspan="' + cols + '">' + empty + '</td></tr>') + '</tbody>';
    $('#gList').innerHTML = rows.length ? rows.map(function (t) {
      var k = t._c;
      var grid = dim
        ? '<div><span>Leads</span><b>' + int(t.leads) + '</b></div><div><span>Faturamento</span><b>' + money(t.revenue) + '</b></div><div><span>Vendas</span><b>' + int(t.sales) + '</b></div><div><span>Pendentes</span><b>' + int(t.pending) + '</b></div><div><span>Visitas</span><b>' + int(t.views) + '</b></div><div><span>ICs</span><b>' + int(t.checkouts) + '</b></div><div><span>Conv.</span><b>' + (t.views ? num(100 * t.sales / t.views, 1) + '%' : 'N/A') + '</b></div>'
        : '<div><span>Gastos</span><b>' + money(t.spend) + '</b></div><div><span>Leads</span><b>' + int(t.leads) + '</b></div><div><span>Custo/lead</span><b>' + (t.leads && t.spend ? money(t.spend / t.leads) : 'N/A') + '</b></div><div><span>Faturamento</span><b>' + money(t.revenue) + '</b></div><div><span>Vendas</span><b>' + int(t.sales) + '</b></div><div><span>Lucro</span><b class="' + (k.profit > 0 ? 'pos' : k.profit < 0 ? 'neg' : '') + '">' + money(k.profit) + '</b></div><div><span>CPA</span><b>' + (k.cpa ? money(k.cpa) : 'N/A') + '</b></div><div><span>Cliques</span><b>' + int(t.clicks) + '</b></div>';
      return '<div class="mc"><div class="mc-h"><div class="nm"><b>' + c(t.name || t.id) + '</b><small>' + (dim ? '' : (t.parent ? c(t.parent) + ' · ' : '') + '#' + c(t.id)) + '</small></div>' +
        (dim ? '' : '<div class="ro"><b class="' + cls(k.roas) + '">' + num(k.roas) + '</b><small>ROAS</small></div>') + '</div><div class="mc-g">' + grid + '</div></div>';
    }).join('') : '<div class="card">' + empty + '</div>';
  }

  /* ---------- Integrações → Google Ads ---------- */
  function script(p, name) {
    var url = location.origin + '/api/google?pid=' + encodeURIComponent(p.id) + '&key=' + encodeURIComponent(p.webhook_key || '');
    return [
      '/* Vertex Track · Google Ads (' + (p.name || p.id) + ')',
      '   Envia os gastos para o painel e importa as vendas aprovadas como conversão.',
      '   Programe para rodar "A cada hora". */',
      "var VT = '" + url + "';",
      '',
      'function main() {',
      '  enviarGastos();',
      '  enviarVendas();',
      '}',
      '',
      'function dia(atras) {',
      '  return Utilities.formatDate(new Date(Date.now() - atras * 864e5), AdsApp.currentAccount().getTimeZone(), "yyyy-MM-dd");',
      '}',
      '',
      'function linha(r, semGrupo) {',
      '  var m = r.metrics || {};',
      '  return {',
      '    date: r.segments.date, campaign_id: String(r.campaign.id), campaign_name: r.campaign.name,',
      '    adset_id: semGrupo ? null : String(r.adGroup.id), adset_name: semGrupo ? null : r.adGroup.name,',
      "    ad_id: semGrupo ? 'c' + r.campaign.id : String(r.adGroupAd.ad.id),",
      "    ad_name: semGrupo ? 'Performance Max' : (r.adGroupAd.ad.name || 'Anúncio ' + r.adGroupAd.ad.id),",
      '    spend: Number(m.costMicros || 0) / 1e6, impressions: Number(m.impressions || 0), clicks: Number(m.clicks || 0)',
      '  };',
      '}',
      '',
      'function enviarGastos() {',
      '  var conta = AdsApp.currentAccount(), linhas = [], it;',
      '  var periodo = "segments.date BETWEEN \'" + dia(6) + "\' AND \'" + dia(0) + "\'";',
      '  it = AdsApp.search("SELECT segments.date, campaign.id, campaign.name, ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.name, " +',
      '    "metrics.cost_micros, metrics.impressions, metrics.clicks FROM ad_group_ad WHERE " + periodo + " AND metrics.impressions > 0");',
      '  while (it.hasNext()) linhas.push(linha(it.next(), false));',
      '  // Performance Max não tem grupos de anúncios: entra pela campanha',
      '  it = AdsApp.search("SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.impressions, metrics.clicks FROM campaign WHERE " +',
      '    periodo + " AND campaign.advertising_channel_type = \'PERFORMANCE_MAX\' AND metrics.impressions > 0");',
      '  while (it.hasNext()) linhas.push(linha(it.next(), true));',
      '  for (var i = 0; i === 0 || i < linhas.length; i += 2000) {',
      "    var r = UrlFetchApp.fetch(VT + '&a=insights', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,",
      '      payload: JSON.stringify({ account: { id: conta.getCustomerId(), name: conta.getName() }, rows: linhas.slice(i, i + 2000) }) });',
      "    Logger.log('Gastos enviados: ' + r.getContentText());",
      '  }',
      '}',
      '',
      'function enviarVendas() {',
      "  var r = UrlFetchApp.fetch(VT + '&a=conversions', { muteHttpExceptions: true }), d = JSON.parse(r.getContentText());",
      "  if (!d.ok) { Logger.log('Erro ao buscar vendas: ' + r.getContentText()); return; }",
      "  if (!d.rows.length) { Logger.log('Nenhuma venda nova para enviar ao Google.'); return; }",
      "  var up = AdsApp.bulkUploads().newCsvUpload(['Google Click Id', 'Conversion Name', 'Conversion Time', 'Conversion Value', 'Conversion Currency'],",
      "    { moneyInMicros: false, timeZone: d.tz || 'America/Sao_Paulo' });",
      '  up.forOfflineConversions();',
      "  up.setFileName('Vertex Track ' + dia(0));",
      '  d.rows.forEach(function (v) {',
      "    up.append({ 'Google Click Id': v.gclid, 'Conversion Name': d.name, 'Conversion Time': v.time, 'Conversion Value': v.value, 'Conversion Currency': v.currency });",
      '  });',
      '  up.apply();',
      "  if (AdsApp.getExecutionInfo().isPreview()) { Logger.log('Visualização: ' + d.rows.length + ' venda(s) seriam enviadas como \"' + d.name + '\".'); return; }",
      "  UrlFetchApp.fetch(VT + '&a=ack', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,",
      '    payload: JSON.stringify({ ids: d.rows.map(function (v) { return v.id; }) }) });',
      "  Logger.log(d.rows.length + ' venda(s) enviadas ao Google como \"' + d.name + '\".');",
      '}'
    ].join('\n');
  }

  function integ() {
    var box = $('#gInteg');
    if (!box) return;
    var p = V._(), g = p.google || {}, name = g.conv_name || 'Compra Vertex Track';
    box.innerHTML =
      '<div class="net"><div class="ic" style="background:#34a853">G</div><div><b>Google Ads</b><span class="muted">Vendas por campanha, grupo, anúncio e palavra-chave, gastos no painel e vendas enviadas ao Google para otimizar</span></div><span class="chip gray" id="giSt">…</span></div>' +
      '<div class="muted" id="giInfo" style="margin-top:10px"></div>' +
      '<h3 style="margin-top:18px">1. Modelo de rastreamento</h3>' +
      '<p class="muted" style="margin-top:4px">No Google Ads: <b>Administrador → Configurações da conta → Rastreamento → Modelo de rastreamento</b>. Cole, salve e deixe a <b>tagging automática</b> ligada. Vale para todas as campanhas da conta.</p>' +
      '<div class="code" id="giUtm"></div><button class="btn sm" style="margin-top:10px" data-copy="giUtm">Copiar modelo</button>' +
      '<h3 style="margin-top:18px">2. Ação de conversão de compra</h3>' +
      '<p class="muted" style="margin-top:4px">No Google Ads: <b>Metas → Conversões → Nova ação de conversão → Importar → Outras fontes de dados ou CRM → Acompanhar conversões de cliques</b>. Categoria <b>Compra</b>, valor <b>"usar valores diferentes para cada conversão"</b>, e use exatamente este nome:</p>' +
      '<div class="form" style="grid-template-columns:1fr"><div class="field"><label for="giName">Nome da conversão no Google Ads</label><input id="giName" value="' + c(name) + '"></div></div>' +
      '<div class="row-sw" style="margin-top:6px"><div><b>Enviar vendas aprovadas ao Google</b><small>Só vendas de quem clicou num anúncio do Google (gclid)</small></div><button class="sw' + (g.upload === false ? '' : ' on') + '" id="giUp" aria-label="Enviar vendas ao Google"></button></div>' +
      '<h3 style="margin-top:18px">3. Script do Google Ads</h3>' +
      '<p class="muted" style="margin-top:4px">No Google Ads: <b>Ferramentas → Ações em massa → Scripts → botão +</b>. Apague o que estiver lá, cole o script, clique em <b>Autorizar</b>, depois em <b>Visualizar</b> para testar, <b>Salvar</b>, e em Frequência escolha <b>A cada hora</b>. Ele envia os gastos e as vendas sozinho.</p>' +
      '<div class="code" id="giScr" style="max-height:220px;overflow:auto"></div><button class="btn sm" style="margin-top:10px" data-copy="giScr">Copiar script</button>' +
      '<h3 style="margin-top:18px">4. Tag do Google na página <span class="muted">opcional</span></h3>' +
      '<p class="muted" style="margin-top:4px">O script da página carrega a tag do Google, guarda o clique do anúncio e marca o checkout iniciado. Pegue o ID (AW-…) e os rótulos em Metas → Conversões → ação de conversão de site → Configuração da tag → "Instalar a tag você mesmo". Não instale outra tag do Google na página.</p>' +
      '<div class="form"><div class="field"><label for="giAw">ID da tag (AW-…)</label><input id="giAw" placeholder="AW-123456789" value="' + c(g.aw || '') + '"></div>' +
      '<div class="field"><label for="giIc">Rótulo: checkout iniciado</label><input id="giIc" placeholder="AbC-D_efG-h12_34" value="' + c(g.ic || '') + '"></div>' +
      '<div class="field"><label for="giLead">Rótulo: lead (opcional)</label><input id="giLead" value="' + c(g.lead || '') + '"></div></div>' +
      '<button class="btn" id="giSave" style="margin-top:14px">Salvar Google Ads</button>';
    $('#giUtm').textContent = UTM_G;
    $('#giScr').textContent = script(p, name);
    $('#giUp').onclick = function () { this.classList.toggle('on'); };
    $('#giSave').onclick = function () {
      V.u('save_google', {}, { aw: $('#giAw').value, ic: $('#giIc').value, lead: $('#giLead').value, conv_name: $('#giName').value, upload: $('#giUp').classList.contains('on') })
        .then(function () { V.d('Google Ads salvo. Vale nas páginas em até 2 minutos.'); return V.K(); })
        .then(function () { if (V.n.page === 'pInteg') integ(); })
        .catch(function (e) { V.d(e.message); });
    };
    var p0 = V.g($('#fPer'));
    V.u('gsummary', { from: new Date(Date.now() - 30 * 864e5).toISOString(), to: p0.to }).then(function (r) {
      var s = r.g || {}, acc = s.accounts || [];
      var el = $('#giSt');
      if (!el) return;
      el.className = 'chip ' + (acc.length ? 'approved' : 'gray');
      el.textContent = acc.length ? 'Conectado' : 'Não conectado';
      $('#giInfo').innerHTML = acc.length
        ? 'Conta: <b>' + acc.map(function (a) { return c(a.name) + ' (#' + c(a.id) + ')'; }).join(', ') + '</b> · gastos atualizados ' + (ago(s.last_sync) || '—') +
          ' · vendas enviadas: ' + int(s.uploaded) + ' (últimos 30 dias)' + (s.to_upload ? ' · aguardando o script: ' + int(s.to_upload) : '') +
          (s.last_upload ? ' · último envio ' + ago(s.last_upload) : '')
        : 'Siga os passos abaixo. A conta aparece aqui como conectada quando o script rodar pela primeira vez.';
    }).catch(function () {});
  }

  /* ---------- UTMs → códigos ---------- */
  function codes() { var el = $('#utmG'); if (el) el.textContent = UTM_G; }

  window.vtG = { show: show, integ: integ };
  codes();
})();
