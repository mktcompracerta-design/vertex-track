import os, sys, gzip, hashlib
SRC = '/home/claude/orig/app.html'
OUT = '/home/claude/build/out'

def rep(s, old, new, count=1, name=''):
    n = s.count(old)
    if n != count:
        sys.exit(f'[{name}] esperado {count}x, achei {n}x: {old[:90]!r}')
    return s.replace(old, new)

s = open(SRC, encoding='utf-8').read()

# --- menu lateral/inferior: Google ativo (aparece também no celular)
s = rep(s, '<button class="dk dis" data-soon="Google"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg>Google<span class="soon">em breve</span></button>',
        '<button data-p="pGoogle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20.6 12.2c0-.6-.1-1.2-.2-1.8H12v3.5h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.6z"/><path d="M12 21c2.4 0 4.5-.8 5.9-2.2L15 16.6c-.8.5-1.8.9-3 .9a5.3 5.3 0 0 1-5-3.6H4v2.3A9 9 0 0 0 12 21z"/><path d="M7 13.9a5.4 5.4 0 0 1 0-3.4V8.2H4a9 9 0 0 0 0 8z"/><path d="M12 6.6c1.3 0 2.5.5 3.4 1.3L18 5.4A9 9 0 0 0 4 8.2l3 2.3a5.3 5.3 0 0 1 5-3.9z"/></svg>Google</button>', name='nav')

# --- página Google
s = rep(s, '<section id="pVendas" class="hide">', '<section id="pGoogle" class="hide"><div id="gRoot"></div></section><section id="pVendas" class="hide">', name='section')

# --- UTMs → códigos e Integrações → anúncios: Google sai do "em breve"
GRID = '<div class="dash" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))"><div class="card"><div class="net"><div class="ic" style="background:#34a853">G</div><div><b>Google Ads</b><span class="chip gray">Em breve</span></div></div></div>'
GRID2 = '<div class="dash" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">'
assert s.count(GRID) == 2, s.count(GRID)
utm_card = ('<div class="card" style="margin-top:12px"><div class="net"><div class="ic" style="background:#34a853">G</div><div><b>Google Ads</b>'
            '<span class="muted">Cole em Administrador → Configurações da conta → Rastreamento → "Modelo de rastreamento". Mostra campanha, grupo, anúncio, palavra-chave, dispositivo e rede de cada venda.</span></div></div>'
            '<div class="code" id="utmG"></div><button class="btn sm" style="margin-top:10px" data-copy="utmG">Copiar código</button></div>')
i = s.find(GRID); s = s[:i] + utm_card + GRID2 + s[i+len(GRID):]
i = s.find(GRID); s = s[:i] + '<div class="card" id="gInteg" style="margin-top:12px"></div>' + GRID2 + s[i+len(GRID):]

# --- JS principal
s = rep(s, 'pMeta:"Meta Ads",pVendas:"Pedidos"', 'pMeta:"Meta Ads",pGoogle:"Google Ads",pVendas:"Pedidos"', name='title')
s = rep(s, '({pResumo:A,pMeta:R,pVendas:F,pUtm:q,pInteg:Z,pTaxas:Q,pDesp:X,pRast:tt}[a]',
        '({pResumo:A,pMeta:R,pGoogle:function(){window.vtG&&vtG.show()},pVendas:F,pUtm:q,pInteg:function(){Z(),window.vtG&&vtG.integ()},pTaxas:Q,pDesp:X,pRast:tt}[a]', name='pages')
# Meta: contas só do Meta
s = rep(s, 'n.bd.account=(t.dash.accounts||[]).map(', 'n.bd.account=(t.dash.accounts||[]).filter(function(t){return"google"!==t.platform}).map(', name='meta.acc')
s = rep(s, 't("#acList").innerHTML=(a.accounts||[]).map(', 't("#acList").innerHTML=(a.accounts||[]).filter(function(t){return"google"!==t.platform}).map(', name='integ.acc')
# Resumo: nome da fonte Google
s = rep(s, 'a="FB"===t.name?"Meta Ads":t.name', 'a={FB:"Meta Ads",google:"Google Ads"}[t.name]||t.name', name='src')
# Gastos: dica
s = rep(s, 'spend:"Gasto do Meta Ads no período"', 'spend:"Gasto no Meta Ads e no Google Ads no período"', name='tip')
# Pedidos: mostra quando a venda veio do Google e se foi enviada ao Google
s = rep(s, "(O[t.attribution]||\"—\")+\"</span>\"",
        "(\"google\"===t.traffic?\"Google · \":\"\")+(O[t.attribution]||\"—\")+\"</span>\"+(\"google\"===t.traffic&&t.g_sent_at?'<span class=\"chip approved\">Google ✓</span>':\"\")", name='orders')
# expõe utilitários para o módulo do Google
s = rep(s, 'n.token?et():p()}()</script>',
        'window.__vtp={u:u,b:b,n:n,_:_,g:g,d:d,c:c,s:s,i:i,r:r,M:M,K:K},n.token?et():p()}()</script><script>' + open('/home/claude/build/new/vtg.js', encoding='utf-8').read() + '</script>', name='expose')

open(os.path.join(OUT, 'app.html'), 'w', encoding='utf-8').write(s)
raw = s.encode('utf-8')
gz = gzip.compress(raw, 9, mtime=0)
open(os.path.join(OUT, 'app.bin'), 'wb').write(gz)
print('app ok', len(raw), 'gz', len(gz), hashlib.sha1(gz).hexdigest())
