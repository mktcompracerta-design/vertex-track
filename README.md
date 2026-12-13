# Vertex Track

Rastreamento avançado (Meta Ads + Google Ads) com Supabase e Vercel.

- `t.js`: script das páginas (UTMs, fbclid, gclid, pixel do Meta, tag do Google)
- `api/`: eventos, webhook de vendas, painel, Google Ads Script (`api/google.js`)
- `app.bin`: painel (gzip de `src/app.html`)
- `sql/`: migrações do Supabase
