/* Vertex Track · notificações no celular */
(function () {
  'use strict';
  var V = window.__vtp;
  if (!V) return;
  var $ = function (q) { return document.querySelector(q); };
  var ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var reg = null;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(function (r) { reg = r; }).catch(function () {});
  }
  function key(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4), s = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function current() {
    if (!ok) return Promise.resolve(null);
    return navigator.serviceWorker.ready.then(function (r) { reg = r; return r.pushManager.getSubscription(); }).catch(function () { return null; });
  }
  function row(label, sub, id, on) {
    return '<div class="row-sw"><div><b>' + label + '</b><small>' + sub + '</small></div><button class="sw' + (on ? ' on' : '') + '" id="' + id + '" aria-label="' + label + '"></button></div>';
  }

  function render() {
    var box = $('#nRoot');
    if (!ok && !(ios && !standalone)) {
      box.innerHTML = '<div class="card"><div class="empty">Este navegador não aceita notificações. No celular, use o Vertex Track instalado na tela inicial.</div></div>';
      return;
    }
    if (ios && !standalone) {
      box.innerHTML = '<div class="card"><h3 style="margin:0 0 6px">Instale o app para receber notificações</h3>' +
        '<p class="muted">No iPhone, as notificações só funcionam com o Vertex Track salvo na Tela de Início (iOS 16.4 ou mais novo).</p>' +
        '<ol class="muted" style="margin:10px 0 0 18px;line-height:1.7"><li>Abra <b>vertextrack.vercel.app</b> no <b>Safari</b></li><li>Toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b></li><li>Abra o Vertex Track pelo ícone e volte nesta tela</li></ol></div>';
      return;
    }
    box.innerHTML = '<div class="card"><div class="pagehead" style="margin:0 0 6px"><div><h3 style="margin:0">Notificações neste aparelho</h3><div class="sub" id="nSt">Verificando…</div></div></div>' +
      row('Venda aprovada e Pix pago', 'Avisa na hora em que o pagamento é confirmado', 'nAp', true) +
      row('Pix gerado', 'Avisa quando o cliente gera o Pix ou o boleto', 'nPe', true) +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px"><button class="btn" id="nOn">Ativar notificações</button><button class="btn ghost" id="nTest">Enviar teste</button><button class="btn ghost" id="nOff">Desativar</button></div>' +
      '<p class="muted" style="margin-top:12px" id="nTip"></p></div>';
    ['#nAp', '#nPe'].forEach(function (q) { $(q).onclick = function () { this.classList.toggle('on'); }; });
    $('#nOn').onclick = enable;
    $('#nTest').onclick = function () {
      var b = this; b.disabled = true;
      V.u('push_test', {}, {}).then(function (r) { V.d(r.sent ? 'Teste enviado. Deve chegar em segundos.' : 'Nenhum aparelho ativo. Toque em Ativar notificações.'); })
        .catch(function (e) { V.d(e.message); }).then(function () { b.disabled = false; });
    };
    $('#nOff').onclick = function () {
      current().then(function (s) {
        if (!s) return V.d('Já está desativado neste aparelho');
        var ep = s.endpoint;
        return s.unsubscribe().then(function () { return V.u('push_unsub', {}, { endpoint: ep }); }).then(function () { V.d('Notificações desativadas neste aparelho'); state(); });
      }).catch(function (e) { V.d(e.message); });
    };
    state();
  }
  function state() {
    var perm = window.Notification ? Notification.permission : 'default';
    current().then(function (s) {
      var st = $('#nSt'), tip = $('#nTip');
      if (!st) return;
      if (perm === 'denied') {
        st.innerHTML = '<span class="chip refunded">Bloqueadas</span>';
        tip.textContent = ios ? 'Libere em Ajustes do iPhone → Notificações → Vertex Track.' : 'Libere as notificações deste site nas configurações do navegador.';
      } else if (s) {
        st.innerHTML = '<span class="chip approved">Ativadas neste aparelho</span>';
        tip.textContent = 'Toque em "Enviar teste" para ver como chega. Para mudar o que recebe, ajuste as chaves e toque em Ativar de novo.';
      } else {
        st.innerHTML = '<span class="chip gray">Desativadas</span>';
        tip.textContent = 'Toque em "Ativar notificações" e permita quando o aparelho perguntar.';
      }
    });
  }
  function enable() {
    var b = $('#nOn');
    b.disabled = true;
    var done = function () { b.disabled = false; };
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { state(); throw new Error('Permissão não concedida'); }
      return Promise.all([navigator.serviceWorker.ready, V.u('push_key')]);
    }).then(function (x) {
      reg = x[0];
      return reg.pushManager.getSubscription().then(function (s) {
        return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(x[1].key) });
      });
    }).then(function (s) {
      return V.u('push_sub', {}, { sub: s.toJSON(), approved: $('#nAp').classList.contains('on'), pending: $('#nPe').classList.contains('on') });
    }).then(function () { V.d('Notificações ativadas!'); state(); })
      .catch(function (e) { V.d(e.message || 'Não foi possível ativar'); })
      .then(done);
  }

  // clique na notificação abre os pedidos
  function fromNotification() {
    if (location.hash === '#pedidos' && V.n.token) {
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
      setTimeout(function () { V.b('pVendas'); }, 600);
    }
  }
  fromNotification();
  window.addEventListener('hashchange', fromNotification);

  window.vtN = { show: render };
})();
