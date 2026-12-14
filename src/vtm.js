/* Vertex Track · Meta Ads: conectar perfil do Facebook (painel) */
(function () {
  'use strict';
  var V = window.__vtp;
  if (!V) return;
  var $ = function (q) { return document.querySelector(q); };
  var c = V.c;
  var ST = { 1: ['Ativa', 'approved'], 2: ['Desativada', 'canceled'], 3: ['Pagamento pendente', 'pending'], 7: ['Em análise', 'pending'], 9: ['Em período de carência', 'pending'], 100: ['Encerrando', 'canceled'], 101: ['Encerrada', 'canceled'] };

  function api(a, payload) {
    var p = new URLSearchParams({ a: a, pid: V.n.pid || '' });
    return fetch('/api/meta?' + p, {
      method: payload ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + V.n.token, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(Object.assign({ project_id: V.n.pid }, payload)) : undefined
    }).then(function (r) { return r.json(); }).then(function (d) { if (!d.ok) throw new Error(d.error || 'erro'); return d; });
  }
  function until(t) {
    if (!t) return '';
    var d = Math.round((new Date(t).getTime() - Date.now()) / 864e5);
    return d < 0 ? ' · <span class="neg">conexão expirada: conecte de novo</span>' : d < 10 ? ' · <span class="wrn">reconecte em ' + d + ' dias</span>' : '';
  }

  var linkHtml = '';
  function render(d) {
    var box = $('#mConn');
    if (!box) return;
    var h = '<div style="margin-top:12px"><button class="btn sm" id="mLink"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/></svg>Adicionar perfil do Facebook</button>'
      + ' <button class="btn sm ghost" id="mRef">Atualizar</button> <button class="btn sm ghost" id="mSync">Sincronizar gastos agora</button></div><div id="mLinkBox">' + linkHtml + '</div>';
    if (d && d.configured === false) h += '<div class="alert" style="margin-top:12px"><div><b>App da Meta ainda não configurado</b><p>Falta configurar o app da Vertex Track na Meta (META_APP_ID e META_APP_SECRET na Vercel).</p></div></div>';
    (d && d.profiles || []).forEach(function (p) {
      h += '<div class="list-i" style="display:block"><div style="display:flex;align-items:center;gap:10px"><div class="nm"><b>' + c(p.name || p.fb_user_id) + '</b><small>Perfil do Facebook · ' + (p.accounts || []).length + ' contas' + until(p.expires_at) + '</small></div>'
        + '<button class="btn sm ghost" data-mdel="' + p.id + '">Desconectar</button></div>';
      if (p.error) h += '<div class="err">' + c(p.error) + ' · gere um novo link e conecte este perfil de novo.</div>';
      (p.accounts || []).forEach(function (a) {
        var s = ST[a.status] || ['Status ' + a.status, 'gray'];
        h += '<div class="row-sw"><div><b>' + c(a.name) + '</b><small>#' + c(a.account_id) + (a.business ? ' · ' + c(a.business) : '') + ' · <span class="chip ' + s[1] + '">' + s[0] + '</span></small></div>'
          + '<button class="sw' + (a.on ? ' on' : '') + '" data-mtog="' + c(a.account_id) + '" data-mprof="' + p.id + '" data-mname="' + c(a.name) + '" aria-label="Ativar conta"></button></div>';
      });
      h += '</div>';
    });
    if (d && d.profiles && !d.profiles.length) h += '<div class="empty">Nenhum perfil conectado ainda</div>';
    box.innerHTML = h;
  }

  function load() {
    var box = $('#mConn');
    if (!box) return;
    if (!box.innerHTML) box.innerHTML = '<div class="skel"></div>';
    return api('profiles').then(render).catch(function (e) { render(null); V.d(e.message); });
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('#mLink,#mRef,#mSync,#mCopy,[data-mtog],[data-mdel]');
    if (!t) return;
    if (t.id === 'mRef') return load();
    if (t.id === 'mSync') {
      t.disabled = true; t.textContent = 'Sincronizando…';
      api('sync').then(function (d) {
        var r = d.result || [], err = r.filter(function (x) { return x.error; });
        var n = r.reduce(function (a, x) { return a + (x.rows || 0); }, 0);
        V.d(err.length ? 'Erro: ' + err[0].error : n + ' linhas de gastos atualizadas');
        if (V.K) V.K();
      }).catch(function (e) { V.d(e.message); }).then(function () { t.disabled = false; t.textContent = 'Sincronizar gastos agora'; });
      return;
    }
    if (t.id === 'mLink') {
      t.disabled = true;
      api('link').then(function (d) {
        linkHtml = '<div class="alert ok" style="margin-top:12px;display:block"><b>Link de conexão gerado</b>'
          + '<p>Abra este link no navegador onde o Facebook que tem as contas de anúncio está logado, autorize e depois volte aqui e toque em "Atualizar". O link vale por 2 horas.</p>'
          + '<div class="code" id="mUrl">' + c(d.url) + '</div>'
          + '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn sm" id="mCopy">Copiar link</button><a class="btn sm ghost" href="' + c(d.url) + '" target="_blank" rel="noopener" style="text-decoration:none">Abrir neste navegador</a></div></div>';
        $('#mLinkBox').innerHTML = linkHtml;
      }).catch(function (e) { V.d(e.message); }).then(function () { t.disabled = false; });
      return;
    }
    if (t.id === 'mCopy') {
      var u = $('#mUrl').textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { V.d('Link copiado'); }, function () { V.d('Selecione o link e copie'); });
      return;
    }
    if (t.dataset.mtog) {
      var on = !t.classList.contains('on');
      t.classList.toggle('on', on);
      api('toggle', { account_id: t.dataset.mtog, profile_id: Number(t.dataset.mprof), name: t.dataset.mname, on: on })
        .then(function (d) { var s = d.sync || {}; V.d(!on ? 'Conta desativada' : s.error ? 'Conta ativada, mas o Meta recusou puxar os gastos: ' + s.error : 'Conta ativada · ' + (s.rows || 0) + ' linhas de gastos dos últimos 30 dias'); if (V.K) V.K(); })
        .catch(function (e) { t.classList.toggle('on', !on); V.d(e.message); });
      return;
    }
    if (t.dataset.mdel && confirm('Desconectar este perfil? As contas de anúncio dele deixam de ser sincronizadas.')) {
      api('del_profile', { id: Number(t.dataset.mdel) }).then(function () { V.d('Perfil desconectado'); load(); if (V.K) V.K(); }).catch(function (e) { V.d(e.message); });
    }
  });

  window.vtM = { show: load };
})();
