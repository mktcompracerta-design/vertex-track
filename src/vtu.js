/* Vertex Track · contas (cadastro, recuperação de senha, usuários) */
(function () {
  'use strict';
  var V = window.__vtp;
  if (!V) return;
  var $ = function (q) { return document.querySelector(q); };
  var $$ = function (q) { return Array.prototype.slice.call(document.querySelectorAll(q)); };
  var c = V.c, resetToken = null;

  function mode(id) {
    $$('#vLogin .lgm').forEach(function (f) { f.classList.toggle('hide', f.id !== id); });
    $$('#vLogin .err').forEach(function (e) { e.textContent = ''; });
    var first = $('#' + id + ' input');
    if (first && window.innerWidth >= 1024) setTimeout(function () { first.focus(); }, 30);
  }
  function showLogin(id) {
    $('#vApp').classList.add('hide');
    $('#vLogin').classList.remove('hide');
    mode(id || 'mLogin');
  }
  function msg(title, text, btn) {
    $('#mmT').textContent = title;
    $('#mmP').textContent = text;
    $('#mmB').textContent = btn || 'Ir para o login';
    mode('mMsg');
  }
  function post(a, payload) {
    return fetch('/api/auth?a=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: 'Sem conexão. Tente de novo.' }; });
  }
  function busy(btn, on, txt) {
    btn.disabled = on;
    if (on) { btn.dataset.t = btn.textContent; btn.textContent = txt || 'Aguarde…'; } else if (btn.dataset.t) btn.textContent = btn.dataset.t;
  }
  function strong(p) { return p.length >= 8 && /[a-zA-Z]/.test(p) && /\d/.test(p); }

  /* ---------- telas de acesso ---------- */
  $$('#vLogin [data-mode]').forEach(function (l) {
    l.onclick = function (e) {
      e.preventDefault();
      if (l.dataset.mode === 'mForgot') $('#fe').value = $('#lu').value.trim();
      mode(l.dataset.mode);
    };
  });
  $$('#vLogin [data-pw]').forEach(function (b) {
    b.onclick = function () {
      var i = $('#' + b.dataset.pw), show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      b.classList.toggle('on', show);
      b.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    };
  });
  $('#mmB').onclick = function () { mode('mLogin'); };

  $('#sb').onclick = function () {
    var name = $('#sn').value.trim(), email = $('#se').value.trim(), p1 = $('#sp').value, p2 = $('#sp2').value, err = $('#sErr');
    err.textContent = '';
    if (!name) return (err.textContent = 'Informe seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return (err.textContent = 'Informe um e-mail válido.');
    if (!strong(p1)) return (err.textContent = 'A senha precisa ter pelo menos 8 caracteres, com letras e números.');
    if (p1 !== p2) return (err.textContent = 'As senhas não são iguais.');
    busy(this, true, 'Criando conta…');
    var btn = this;
    post('signup', { name: name, email: email, password: p1 }).then(function (r) {
      busy(btn, false);
      if (!r.ok) return (err.textContent = r.error || 'Não foi possível criar a conta.');
      $('#lu').value = email;
      if (r.confirm) msg('Confirme seu e-mail', 'Enviamos um link para ' + email + '. Abra o e-mail e confirme o cadastro.' + (r.approved ? ' Depois é só entrar.' : ' Depois, o administrador vai liberar o seu acesso.'));
      else msg('Cadastro enviado', r.approved ? 'Sua conta está pronta. Já pode entrar.' : 'Assim que o administrador aprovar, você poderá entrar com seu e-mail e senha.');
    });
  };
  $('#se').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('#sp').focus(); } };
  $('#sp2').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('#sb').click(); } };

  $('#fb').onclick = function () {
    var email = $('#fe').value.trim(), err = $('#fErr'), btn = this;
    err.textContent = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return (err.textContent = 'Informe um e-mail válido.');
    busy(btn, true, 'Enviando…');
    post('recover', { email: email }).then(function () {
      busy(btn, false);
      msg('Confira seu e-mail', 'Se ' + email + ' tiver cadastro, você vai receber um link para criar uma senha nova. Veja também a caixa de spam.');
    });
  };
  $('#fe').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('#fb').click(); } };

  $('#rb').onclick = function () {
    var p1 = $('#rp').value, p2 = $('#rp2').value, err = $('#rErr'), btn = this;
    err.textContent = '';
    if (!strong(p1)) return (err.textContent = 'A senha precisa ter pelo menos 8 caracteres, com letras e números.');
    if (p1 !== p2) return (err.textContent = 'As senhas não são iguais.');
    busy(btn, true, 'Salvando…');
    post('reset', { access_token: resetToken, password: p1 }).then(function (r) {
      busy(btn, false);
      if (!r.ok) return (err.textContent = r.error || 'Não foi possível salvar.');
      resetToken = null;
      if (r.email) $('#lu').value = r.email;
      msg('Senha alterada', 'Sua senha nova já vale. Entre com seu e-mail e a senha que você acabou de criar.');
    });
  };
  $('#rp2').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('#rb').click(); } };

  /* links que chegam por e-mail (recuperação e confirmação) */
  (function fromEmail() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    var p = new URLSearchParams(h.indexOf('=') > -1 ? h : '');
    var clean = function () { try { history.replaceState(null, '', location.pathname); } catch (e) {} };
    if (p.get('error') || p.get('error_description')) {
      clean();
      var expired = /expired|invalid/i.test(p.get('error_description') || p.get('error_code') || '');
      showLogin();
      return msg(expired ? 'Link expirado' : 'Não deu certo', expired ? 'Esse link já expirou ou já foi usado. Peça um novo em "Esqueci minha senha".' : 'Não foi possível abrir esse link. Tente de novo.', 'Voltar');
    }
    if (p.get('access_token') && p.get('type') === 'recovery') {
      resetToken = p.get('access_token');
      clean();
      return showLogin('mReset');
    }
    if (p.get('type') === 'signup' || h === 'confirmado' || p.get('access_token')) {
      clean();
      if (!V.n.token) { showLogin(); msg('E-mail confirmado', 'Seu e-mail foi confirmado. Se o seu acesso já foi liberado pelo administrador, é só entrar.'); }
    }
  })();

  /* ---------- quem está logado ---------- */
  function me() {
    var role = null;
    try { role = localStorage.getItem('vt_role'); } catch (e) {}
    paint(role);
    V.u('me').then(function (r) {
      var m = r.me || {};
      try { localStorage.setItem('vt_role', m.role || 'user'); if (m.name || m.email) localStorage.setItem('vt_user', m.name || m.email); } catch (e) {}
      var nm = String(m.name || m.email || 'Administrador').split('@')[0];
      $('#uName').textContent = nm.charAt(0).toUpperCase() + nm.slice(1);
      $('#uAv').textContent = nm.charAt(0).toUpperCase();
      paint(m.role);
      if (m.role === 'admin' && !ADMIN_PAGES[V.n.page]) V.b('pAdmin');
      else if (m.role !== 'admin' && ADMIN_PAGES[V.n.page]) V.b('pResumo');
    }).catch(function () {});
  }
  var ADMIN_PAGES = { pAdmin: 1, pUsers: 1 };
  function paint(role) {
    var adm = role === 'admin';
    document.body.classList.toggle('is-admin', adm);
    $('#uRole').textContent = adm ? 'Administrador' : role ? 'Usuário' : '—';
    $$('.adm').forEach(function (b) { b.classList.toggle('hide', !adm); });
  }

  /* ---------- página Usuários (administrador) ---------- */
  var PLANS = ['Gratuito', 'Básico', 'Pro', 'Agência'];
  var ST = { pending: ['Aguardando', 'pending'], approved: ['Liberado', 'approved'], blocked: ['Bloqueado', 'refunded'] };
  function when(t) { return t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'; }
  function show() {
    var box = $('#usBox');
    box.innerHTML = '<div class="card"><div class="empty">Carregando…</div></div>';
    V.u('users').then(function (r) {
      var us = r.users || [], ps = r.projects || [], meEmail = null;
      try { meEmail = (localStorage.getItem('vt_user') || '').toLowerCase(); } catch (e) {}
      var pend = us.filter(function (x) { return x.status === 'pending'; }).length;
      var opts = function (sel) {
        return '<option value="">Sem dono</option>' + us.filter(function (x) { return x.status === 'approved'; }).map(function (x) {
          return '<option value="' + c(x.email) + '"' + (x.email === sel ? ' selected' : '') + '>' + c(x.name ? x.name + ' · ' + x.email : x.email) + '</option>';
        }).join('');
      };
      box.innerHTML =
        (pend ? '<div class="alert"><div><b>' + pend + ' cadastro' + (pend > 1 ? 's' : '') + ' aguardando aprovação.</b></div></div>' : '') +
        '<div class="ulist">' + us.map(function (x) {
          var st = ST[x.status] || [x.status, 'gray'];
          var b = [];
          if (x.status !== 'approved') b.push('<button class="btn sm" data-u="' + c(x.email) + '" data-s="approved">Aprovar</button>');
          if (x.status !== 'blocked') b.push('<button class="btn sm ghost" data-u="' + c(x.email) + '" data-s="blocked">Bloquear</button>');
          b.push('<button class="btn sm ghost" data-u="' + c(x.email) + '" data-r="' + (x.role === 'admin' ? 'user' : 'admin') + '">' + (x.role === 'admin' ? 'Tirar admin' : 'Tornar admin') + '</button>');
          var plan = '<div class="uplan"><select data-plan="' + c(x.email) + '">' + PLANS.map(function (pl) { return '<option' + (pl === (x.plan || 'Gratuito') ? ' selected' : '') + '>' + pl + '</option>'; }).join('') + (PLANS.indexOf(x.plan) < 0 && x.plan ? '<option selected>' + c(x.plan) + '</option>' : '') + '</select>' +
            '<input data-price="' + c(x.email) + '" inputmode="decimal" value="' + (Number(x.price) || 0).toFixed(2).replace('.', ',') + '" aria-label="Valor mensal"><button class="btn sm" data-save="' + c(x.email) + '">Salvar plano</button></div>';
          return '<div class="urow"><div class="ui"><b>' + c(x.name || x.email.split('@')[0]) + (x.role === 'admin' ? ' <span class="chip approved">Admin</span>' : '') + '</b><small>' + c(x.email) +
            ' · cadastro ' + when(x.created_at) + ' · último acesso ' + when(x.last_login) + '</small></div>' +
            '<span class="chip ' + st[1] + '">' + st[0] + '</span><div class="ua">' + b.join('') + '</div>' + plan + '</div>';
        }).join('') + '</div>' +
        '<div class="card" style="margin-top:14px"><h3 style="margin:0 0 4px">Dono de cada projeto</h3><p class="muted" style="margin:0 0 12px">Cada usuário vê só os projetos dele. O administrador vê todos.</p>' +
        '<div class="ulist">' + ps.map(function (p) {
          return '<div class="urow"><div class="ui"><b>' + c(p.name) + '</b><small>#' + c(p.id) + '</small></div><div class="field" style="min-width:220px;flex:1"><select data-own="' + c(p.id) + '">' + opts(p.owner_email) + '</select></div></div>';
        }).join('') + '</div></div>';
      $$('#usBox [data-u]').forEach(function (bt) {
        bt.onclick = function () {
          var body = { email: bt.dataset.u };
          if (bt.dataset.s) body.status = bt.dataset.s;
          if (bt.dataset.r) body.role = bt.dataset.r;
          bt.disabled = true;
          V.u('user_set', {}, body).then(function () { V.d('Usuário atualizado'); show(); }).catch(function (e) { bt.disabled = false; V.d(e.message); });
        };
      });
      $$('#usBox [data-save]').forEach(function (bt) {
        bt.onclick = function () {
          var em = bt.dataset.save, pl = $('#usBox [data-plan="' + em + '"]').value, pr = Number(String($('#usBox [data-price="' + em + '"]').value).replace(/\./g, '').replace(',', '.'));
          if (!Number.isFinite(pr) || pr < 0) return V.d('Valor inválido');
          bt.disabled = true;
          V.u('user_set', {}, { email: em, plan: pl, price: pr }).then(function () { V.d('Plano salvo'); show(); }).catch(function (e) { bt.disabled = false; V.d(e.message); });
        };
      });
      $$('#usBox [data-own]').forEach(function (sl) {
        sl.onchange = function () {
          V.u('set_owner', {}, { project_id: sl.dataset.own, owner_email: sl.value }).then(function () { V.d('Dono do projeto atualizado'); }).catch(function (e) { V.d(e.message); });
        };
      });
    }).catch(function (e) { box.innerHTML = '<div class="card"><div class="empty">' + c(e.message) + '</div></div>'; });
  }
  $('#usRef').onclick = show;

  window.vtU = { me: me, show: show };
  if (V.n.token && !$('#vApp').classList.contains('hide')) me();
})();
