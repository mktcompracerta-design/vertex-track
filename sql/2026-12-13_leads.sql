-- Vertex Track: leads (clique no WhatsApp, ligação e formulário) por campanha do Google

drop function if exists public.vt_breakdown(text, timestamptz, timestamptz, text, text);
create or replace function public.vt_breakdown(p_project text, p_from timestamptz, p_to timestamptz, p_level text, p_platform text default null)
returns table(id text, name text, parent text, spend numeric, impressions bigint, clicks bigint, sales bigint, revenue numeric, pending bigint, checkouts bigint, leads bigint)
language sql stable set search_path = public as $$
  with ins as (
    select case p_level when 'campaign' then campaign_id when 'adset' then adset_id else ad_id end as k,
           max(case p_level when 'campaign' then campaign_name when 'adset' then adset_name else ad_name end) as nm,
           max(case p_level when 'campaign' then null when 'adset' then campaign_name else adset_name end) as par,
           sum(spend) as sp, sum(impressions)::bigint as im, sum(link_clicks)::bigint as cl
    from ad_insights where project_id = p_project
      and (p_platform is null or platform = p_platform)
      and date >= (p_from at time zone 'America/Sao_Paulo')::date and date <= ((p_to - interval '1 second') at time zone 'America/Sao_Paulo')::date
    group by 1),
  ord as (
    select case p_level when 'campaign' then campaign_id when 'adset' then adset_id else ad_id end as k,
           max(case p_level when 'campaign' then campaign_name when 'adset' then adset_name else ad_name end) as nm,
           count(*) filter (where status = 'approved') as ss,
           coalesce(sum(value) filter (where status = 'approved'), 0) as rr,
           count(*) filter (where status = 'pending') as pe
    from orders where project_id = p_project and created_at >= p_from and created_at < p_to
      and (p_platform is null or (p_platform = 'google') = (traffic = 'google'))
    group by 1),
  ic as (
    select public.vt_uid(utm, p_level) as k, count(distinct vid) as ch
    from events where project_id = p_project and event_name = 'InitiateCheckout' and created_at >= p_from and created_at < p_to
      and (p_platform is null or (p_platform = 'google') = (public.vt_traffic(utm) = 'google'))
    group by 1),
  ld as (
    select public.vt_uid(utm, p_level) as k, count(distinct vid) as n
    from events where project_id = p_project and event_name = 'Lead' and created_at >= p_from and created_at < p_to
      and (p_platform is null or (p_platform = 'google') = (public.vt_traffic(utm) = 'google'))
    group by 1)
  select coalesce(ins.k, ord.k, ld.k), coalesce(ins.nm, ord.nm), ins.par,
         coalesce(ins.sp, 0), coalesce(ins.im, 0), coalesce(ins.cl, 0),
         coalesce(ord.ss, 0), coalesce(ord.rr, 0), coalesce(ord.pe, 0), coalesce(ic.ch, 0), coalesce(ld.n, 0)
  from ins full join ord on ins.k = ord.k
  full join ld on ld.k = coalesce(ins.k, ord.k)
  left join ic on ic.k = coalesce(ins.k, ord.k, ld.k)
  where coalesce(ins.k, ord.k, ld.k) is not null and coalesce(ins.k, ord.k, ld.k) <> ''
  order by coalesce(ins.sp, 0) desc, coalesce(ord.rr, 0) desc;
$$;


create or replace function public.vt_gsummary(p_project text, p_from timestamptz, p_to timestamptz)
returns json language sql stable set search_path = public as $$
  with p as (select * from projects where id = p_project),
  d1 as (select (p_from at time zone 'America/Sao_Paulo')::date as dfrom, ((p_to - interval '1 second') at time zone 'America/Sao_Paulo')::date as dto),
  ins as (select i.* from ad_insights i, d1 where i.project_id = p_project and i.platform = 'google' and i.date between d1.dfrom and d1.dto),
  o as (select * from orders where project_id = p_project and traffic = 'google' and created_at >= p_from and created_at < p_to),
  a as (select * from o where status = 'approved'),
  ev as (select event_name, count(distinct coalesce(vid,event_id)) as n from events
         where project_id = p_project and created_at >= p_from and created_at < p_to and public.vt_traffic(utm) = 'google' group by 1)
  select json_build_object(
    'spend', coalesce((select sum(spend) from ins),0),
    'impressions', coalesce((select sum(impressions) from ins),0),
    'clicks', coalesce((select sum(clicks) from ins),0),
    'sales', (select count(*) from a),
    'revenue', coalesce((select sum(value) from a),0),
    'pending', (select count(*) from o where status = 'pending'),
    'pending_value', coalesce((select sum(value) from o where status = 'pending'),0),
    'fees', coalesce((select sum(a.value*(p.gateway_fee_rate/100)+p.gateway_fee_fixed) from a, p),0),
    'tax', coalesce((select sum(a.value)*max(p.tax_rate)/100 from a, p),0),
    'cost', coalesce((select count(*)*max(p.product_cost) from a, p),0),
    'views', coalesce((select n from ev where event_name = 'PageView'),0),
    'ics', coalesce((select n from ev where event_name = 'InitiateCheckout'),0),
    'leads', coalesce((select n from ev where event_name = 'Lead'),0),
    'lead_kinds', (select coalesce(json_object_agg(k, n), '{}'::json) from (
        select coalesce(meta->>'kind','Formulário') as k, count(distinct vid) as n from events
        where project_id = p_project and event_name = 'Lead' and created_at >= p_from and created_at < p_to
          and public.vt_traffic(utm) = 'google' group by 1) lk),
    'with_gclid', (select count(*) from a where gclid is not null),
    'uploaded', (select count(*) from a where g_sent_at is not null),
    'to_upload', (select count(*) from orders where project_id = p_project and status = 'approved' and gclid is not null
                  and g_sent_at is null and approved_at > now() - interval '88 days'),
    'last_sync', (select max(updated_at) from ad_insights where project_id = p_project and platform = 'google'),
    'last_upload', (select max(g_sent_at) from orders where project_id = p_project),
    'accounts', (select coalesce(json_agg(json_build_object('id', account_id, 'name', coalesce(name, account_id))), '[]'::json)
                 from ad_accounts where project_id = p_project and platform = 'google'),
    'settings', (select google from p),
    'daily', (select coalesce(json_agg(t order by t.day), '[]'::json) from (
        select coalesce(x.day, y.day) as day, coalesce(x.revenue,0) as revenue, coalesce(x.sales,0) as sales, coalesce(y.spend,0) as spend
        from (select (coalesce(approved_at,created_at) at time zone 'America/Sao_Paulo')::date as day, sum(value) as revenue, count(*) as sales from a group by 1) x
        full join (select date as day, sum(spend) as spend from ins group by 1) y on x.day = y.day) t)
  );
$$;

-- Google por palavra-chave, dispositivo ou rede (vem dos parâmetros do modelo de rastreamento)
create or replace function public.vt_gdim(p_project text, p_from timestamptz, p_to timestamptz, p_dim text)
returns json language sql stable set search_path = public as $$
  with kx as (select case when p_dim in ('keyword','device','network') then p_dim else 'keyword' end as d),
  o as (select x.*, coalesce(case (select d from kx)
            when 'keyword' then coalesce(nullif(x.utm->>'keyword',''), nullif(split_part(x.utm->>'utm_term','::',2),''))
            when 'device' then nullif(x.utm->>'device','')
            else nullif(x.utm->>'network','') end, '(não informado)') as key
        from orders x where x.project_id = p_project and x.traffic = 'google' and x.created_at >= p_from and x.created_at < p_to),
  e as (select coalesce(case (select d from kx)
            when 'keyword' then coalesce(nullif(utm->>'keyword',''), nullif(split_part(utm->>'utm_term','::',2),''))
            when 'device' then nullif(utm->>'device','')
            else nullif(utm->>'network','') end, '(não informado)') as key,
          count(distinct vid) filter (where event_name = 'PageView') as views,
          count(distinct vid) filter (where event_name = 'InitiateCheckout') as ics,
          count(distinct vid) filter (where event_name = 'Lead') as leads
        from events where project_id = p_project and created_at >= p_from and created_at < p_to and public.vt_traffic(utm) = 'google'
        group by 1),
  r as (select key, count(*) filter (where status = 'approved') as sales,
          coalesce(sum(value) filter (where status = 'approved'),0) as revenue,
          count(*) filter (where status = 'pending') as pending
        from o group by key)
  select coalesce(json_agg(t order by t.revenue desc, t.leads desc, t.views desc), '[]'::json) from (
    select coalesce(r.key, e.key) as key, coalesce(r.sales,0) as sales, coalesce(r.revenue,0) as revenue,
           coalesce(r.pending,0) as pending, coalesce(e.views,0) as views, coalesce(e.ics,0) as ics, coalesce(e.leads,0) as leads
    from r full join e on r.key = e.key) t;
$$;

revoke all on function public.vt_breakdown(text,timestamptz,timestamptz,text,text), public.vt_dash(text,timestamptz,timestamptz,jsonb),
  public.vt_gsummary(text,timestamptz,timestamptz), public.vt_gdim(text,timestamptz,timestamptz,text) from public, anon, authenticated;
grant execute on function public.vt_breakdown(text,timestamptz,timestamptz,text,text), public.vt_dash(text,timestamptz,timestamptz,jsonb),
  public.vt_gsummary(text,timestamptz,timestamptz), public.vt_gdim(text,timestamptz,timestamptz,text) to service_role;
