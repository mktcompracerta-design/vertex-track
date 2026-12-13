import os, shutil, sys
SRC = '/home/claude/orig'
OUT = '/home/claude/build/out'

def rep(s, old, new, count=1, name=''):
    n = s.count(old)
    if n != count:
        sys.exit(f'[{name}] esperado {count}x, achei {n}x: {old[:80]!r}')
    return s.replace(old, new)

def load(p): return open(os.path.join(SRC, p), encoding='utf-8').read()
def save(p, s):
    fp = os.path.join(OUT, p); os.makedirs(os.path.dirname(fp), exist_ok=True)
    open(fp, 'w', encoding='utf-8').write(s)

# ---------- t.js (script da página) ----------
s = load('t.js')
GKEYS = '"gclid","gbraid","wbraid","gad_source","gad_campaignid","keyword","device","network"'
s = rep(s, '"src","fbclid","gclid"]', '"src","fbclid",' + GKEYS + ']', name='t.keys')
# clique do Google sem UTM também conta como origem de anúncio
s = rep(s, 'X=Object.keys(d).some(function(t){return t.indexOf("utm_")===0})',
        'X=Object.keys(d).some(function(t){return t.indexOf("utm_")===0||/^(gclid|gbraid|wbraid)$/.test(t)})', name='t.X')
# Tag do Google (conversion linker + conversões de InitiateCheckout/Lead)
GT = ('function gt(){var g=s.google;if(!g||!g.aw)return;try{if(!i.gtag){i.dataLayer=i.dataLayer||[];i.gtag=function(){i.dataLayer.push(arguments)};'
      'var e=c.createElement("script");e.async=!0,e.src="https://www.googletagmanager.com/gtag/js?id="+encodeURIComponent(g.aw),c.head.appendChild(e),i.gtag("js",new Date)}'
      'f.em&&i.gtag("set","user_data",{email:f.em}),i.gtag("config",g.aw)}catch{}}'
      'function gc(t,e){var g=s.google,l=g&&g.aw&&{InitiateCheckout:g.ic,Lead:g.lead}[t];if(!l||!i.gtag)return;'
      'try{var o={send_to:g.aw+"/"+l};e&&e.value&&(o.value=e.value,o.currency=e.currency||s.currency||"BRL"),i.gtag("event","conversion",o)}catch{}}')
s = rep(s, 'function p(t,e,r){', GT + 'function p(t,e,r){', name='t.gtfn')
s = rep(s, 'q=!1,M({pid:b,vid:v,ev:t,', 'q=!1,gc(t,a),M({pid:b,vid:v,ev:t,', name='t.gc')
s = rep(s, 's.pixels.length&&et(),w=!0,', 's.pixels.length&&et(),gt(),w=!0,', name='t.gtcall')
save('t.js', s)

# ---------- api/e.js (eventos) ----------
s = load('api/e.js')
s = rep(s, '/^(utm_\\w+|src|sck|fbclid|gclid)$/', '/^(utm_\\w+|src|sck|fbclid|gclid|gbraid|wbraid|gad_source|gad_campaignid|keyword|device|network)$/', name='e.re')
s = rep(s, 'g=c&&Object.keys(c).some(o=>o.startsWith("utm_"))', 'g=c&&Object.keys(c).some(o=>o.startsWith("utm_")||/^(gclid|gbraid|wbraid)$/.test(o))', name='e.g')
save('api/e.js', s)

# ---------- api/_lib/parse.js (parâmetros vindos do checkout) ----------
s = load('api/_lib/parse.js')
s = rep(s, '/^(utm_source|utm_medium|utm_campaign|utm_content|utm_term|src|sck|xcod|fbclid)$/',
        '/^(utm_source|utm_medium|utm_campaign|utm_content|utm_term|src|sck|xcod|fbclid|gclid|gbraid|wbraid|gad_campaignid|keyword|device|network)$/', name='parse.keys')
s = rep(s, '/[?&](utm_|sck=|src=)/', '/[?&](utm_|sck=|src=|gclid=)/', name='parse.url')
s = rep(s, '/^(utm_\\w+|src|sck)$/.test(d)', '/^(utm_\\w+|src|sck|gclid|gbraid|wbraid|gad_campaignid|keyword|device|network)$/.test(d)', name='parse.urlkeys')
save('api/_lib/parse.js', s)

# ---------- api/webhook.js (venda ligada à campanha do Google) ----------
s = load('api/webhook.js')
GFN = ('function isG(u){if(!u)return!1;const s=String(u.utm_source||"").toLowerCase();if(/^(fb|facebook|ig|instagram|meta|an|msg)$/.test(s))return!1;'
       'return/google|adwords|youtube/.test(s)||!!(u.gclid||u.gbraid||u.wbraid)}'
       'async function gAttr(pid,u){const f=v=>{v=String(v||"").trim();return/^\\d+$/.test(v)?{id:v,name:null}:{id:null,name:v||null}},'
       'o={campaign:f(u.utm_campaign),adset:f(u.utm_medium),ad:f(u.utm_content)};'
       '!o.campaign.id&&/^\\d+$/.test(String(u.gad_campaignid||""))&&(o.campaign.id=String(u.gad_campaignid));'
       'try{for(const[k,v,l]of[["ad_id",o.ad.id,3],["adset_id",o.adset.id,2],["campaign_id",o.campaign.id,1]]){if(!v)continue;'
       'const[r]=await db(`ad_insights?project_id=eq.${q(pid)}&platform=eq.google&${k}=eq.${q(v)}&order=date.desc&limit=1&select=campaign_id,campaign_name,adset_id,adset_name,ad_name`);'
       'if(r){o.campaign.id=o.campaign.id||r.campaign_id;o.campaign.name=r.campaign_name||o.campaign.name;'
       'if(l>=2){o.adset.id=o.adset.id||r.adset_id;o.adset.name=r.adset_name||o.adset.name}l===3&&(o.ad.name=r.ad_name||o.ad.name);break}}}catch{}return o}')
s = rep(s, 'async function findVisitor(', GFN + 'async function findVisitor(', name='wh.fn')
s = rep(s, 'h=splitUtm(i&&i.utm_campaign),g=splitUtm(i&&i.utm_medium),y=splitUtm(i&&i.utm_content),',
        'G=isG(i)?await gAttr(s,i):null,h=G?G.campaign:splitUtm(i&&i.utm_campaign),g=G?G.adset:splitUtm(i&&i.utm_medium),y=G?G.ad:splitUtm(i&&i.utm_content),', name='wh.attr')
s = rep(s, 'placement:i&&i.utm_term||null,', 'placement:G?[i.network,i.device,i.keyword||String(i.utm_term||"").split("::")[1]].filter(Boolean).join(" · ")||i.utm_term||null:i&&i.utm_term||null,', name='wh.place')
save('api/webhook.js', s)

# ---------- api/_lib/meta-sync.js (contas do Meta não podem pegar as do Google) ----------
s = load('api/_lib/meta-sync.js')
s = rep(s, 'ad_accounts?project_id=eq.${q(o)}&select=*', 'ad_accounts?project_id=eq.${q(o)}&platform=eq.meta&select=*', name='ms.sync')
s = rep(s, 'ad_accounts?project_id=eq.${q(o)}&select=access_token&limit=1', 'ad_accounts?project_id=eq.${q(o)}&platform=eq.meta&select=access_token&limit=1', count=2, name='ms.tok')
save('api/_lib/meta-sync.js', s)

# ---------- api/admin.js ----------
s = load('api/admin.js')
s = rep(s, 'rpc("vt_breakdown",{p_project:n,p_from:u,p_to:_,p_level:t})', 'rpc("vt_breakdown",{p_project:n,p_from:u,p_to:_,p_level:t,p_platform:r.query.ch==="google"?"google":"meta"})', name='ad.bd')
s = rep(s, 'customer_phone,attribution,campaign_name,adset_name,ad_name,placement,created_at,approved_at`',
        'customer_phone,attribution,campaign_name,adset_name,ad_name,placement,created_at,approved_at,traffic,gclid,g_sent_at`', name='ad.orders')
GADM = ('case"gsummary":return o.json({ok:!0,g:await rpc("vt_gsummary",{p_project:n,p_from:u,p_to:_})});'
        'case"gdim":return o.json({ok:!0,rows:await rpc("vt_gdim",{p_project:n,p_from:u,p_to:_,p_dim:String(r.query.dim||"keyword")})});'
        'case"save_google":{let t=String(e.aw||"").trim().toUpperCase().replace(/\\s/g,"");/^\\d/.test(t)&&(t="AW-"+t);'
        'const g={aw:/^AW-\\d{6,14}$/.test(t)?t:null,ic:String(e.ic||"").trim().slice(0,80)||null,lead:String(e.lead||"").trim().slice(0,80)||null,'
        'conv_name:String(e.conv_name||"").trim().slice(0,100)||"Compra Vertex Track",upload:e.upload!==!1};'
        'if(t&&!g.aw)return o.status(400).json({ok:!1,error:"ID da tag inválido. Use o formato AW-123456789"});'
        'return await db(`projects?id=eq.${q(n)}`,{method:"PATCH",prefer:"return=minimal",body:{google:g}}),o.json({ok:!0,google:g})}'
        'case"g_reset":{const t=(e.ids||[]).map(Number).filter(Number.isInteger).slice(0,500);'
        'return t.length&&await db(`orders?project_id=eq.${q(n)}&id=in.(${t.join(",")})`,{method:"PATCH",prefer:"return=minimal",body:{g_sent_at:null}}),o.json({ok:!0})}')
s = rep(s, 'default:return o.status(400).json({ok:!1,error:"acao"})', GADM + 'default:return o.status(400).json({ok:!1,error:"acao"})', name='ad.cases')
s = rep(s, 'ad_accounts?select=id,project_id,account_id,name,access_token")', 'ad_accounts?select=id,project_id,account_id,name,access_token,platform")', name='ad.accplat')
save('api/admin.js', s)

# arquivos novos
for p in ['api/google.js', 'api/config.js']:
    shutil.copy(os.path.join('/home/claude/build/new', p), os.path.join(OUT, p))
print('api ok')
