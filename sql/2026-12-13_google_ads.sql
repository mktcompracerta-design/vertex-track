-- Vertex Track: Google Ads (rastreamento, gastos e conversões)

-- 1) De qual plataforma veio a visita/venda
create or replace function public.vt_traffic(u jsonb) returns text
language sql immutable set search_path = public as $$
  select case
    when u is null then 'other'
    when lower(coalesce(u->>'utm_source','')) ~ '^(fb|facebook|ig|instagram|meta|an|msg)$' then 'meta'
    when lower(coalesce(u->>'utm_source','')) ~ '(google|adwords|youtube)' then 'google'
    when u ? 'gclid' or u ? 'gbraid' or u ? 'wbraid' then 'google'
    when u ? 'fbclid' then 'meta'
    else 'other' end
$$;

-- ID da campanha/conjunto/anúncio a partir das UTMs (Meta usa "nome|id", Google usa o id direto)
create or replace function public.vt_uid(u jsonb, lvl text) returns text
language sql immutable set search_path = public as $$
  select case
    when u is null then null
    when public.vt_traffic(u) = 'google' then
      case lvl
        when 'campaign' then coalesce(substring(u->>'utm_campaign' from '^\d+$'), substring(u->>'gad_campaignid' from '^\d+$'))
        when 'adset' then substring(u->>'utm_medium' from '^\d+$')
        else substring(u->>'utm_content' from '^\d+$') end
    else nullif(split_part(case lvl when 'campaign' then u->>'utm_campaign' when 'adset' then u->>'utm_medium' else u->>'utm_content' end, '|', 2), '')
  end
$$;

-- 2) Colunas novas
alter table public.orders add column if not exists traffic text generated always as (public.vt_traffic(utm)) stored;
alter table public.orders add column if not exists gclid text generated always as (nullif(utm->>'gclid','')) stored;
alter table public.orders add column if not exists g_sent_at timestamptz;
create index if not exists orders_gclid_pending on public.orders (project_id, approved_at) where gclid is not null and g_sent_at is null and status = 'approved';

alter table public.ad_insights add column if not exists platform text not null default 'meta';
create index if not exists ad_insights_platform on public.ad_insights (project_id, platform, date);

alter table public.ad_accounts add column if not exists platform text not null default 'meta';
alter table public.ad_accounts alter column access_token drop not null;

alter table public.projects add column if not exists google jsonb not null default '{}'::jsonb;
