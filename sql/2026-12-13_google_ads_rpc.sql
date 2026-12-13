-- Relatórios por plataforma (Meta / Google)
drop function if exists public.vt_breakdown(text, timestamptz, timestamptz, text);
create or replace function public.vt_breakdown(p_project text, p_from timestamptz, p_to timestamptz, p_level text, p_platform text default null)
returns table(id text, name text, parent text, spend numeric, impressions bigint, clicks bigint, sales bigint, revenue numeric, pending bigint, checkouts bigint)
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
    group by 1)
  select coalesce(ins.k, ord.k), coalesce(ins.nm, ord.nm), ins.par,
         coalesce(ins.sp, 0), coalesce(ins.im, 0), coalesce(ins.cl, 0),
         coalesce(ord.ss, 0), coalesce(ord.rr, 0), coalesce(ord.pe, 0), coalesce(ic.ch, 0)
  from ins full join ord on ins.k = ord.k
  left join ic on ic.k = coalesce(ins.k, ord.k)
  where coalesce(ins.k, ord.k) is not null and coalesce(ins.k, ord.k) <> ''
  order by coalesce(ins.sp, 0) desc, coalesce(ord.rr, 0) desc;
$$;

-- Resumo geral: fonte "google" reconhecida, gasto por plataforma quando filtra a fonte, imposto do Meta só sobre gasto do Meta
create or replace function public.vt_dash(p_project text, p_from timestamptz, p_to timestamptz, p_f jsonb default '{}'::jsonb)
returns json language sql stable set search_path = public as $$
  with p as (select * from projects where id = p_project),
  d1 as (select (p_from at time zone 'America/Sao_Paulo')::date as dfrom,
                ((p_to - interval '1 second') at time zone 'America/Sao_Paulo')::date as dto),
  acc_c as (select distinct campaign_id from ad_insights
            where project_id = p_project and nullif(p_f->>'account','') is not null and account_id = p_f->>'account'),
  o as (
    select *, coalesce(nullif(utm->>'utm_source',''), case when traffic = 'google' then 'google' when attribution in ('sck','email','ip') then 'FB' else 'Orgânico' end) as src,
           coalesce(nullif(payment_method,''),'outros') as pm
    from orders
    where project_id = p_project and created_at >= p_from and created_at < p_to
      and (nullif(p_f->>'platform','') is null or platform = p_f->>'platform')
      and (nullif(p_f->>'product','') is null or coalesce(product_name,'Sem nome') = p_f->>'product')
      and (nullif(p_f->>'account','') is null or campaign_id in (select campaign_id from acc_c))
  ),
  o2 as (select * from o where nullif(p_f->>'source','') is null or src = p_f->>'source'),
  a as (select * from o2 where status = 'approved'),
  ins as (select i.* from ad_insights i, d1 where i.project_id = p_project and i.date between d1.dfrom and d1.dto
          and (nullif(p_f->>'account','') is null or i.account_id = p_f->>'account')
          and (nullif(p_f->>'source','') is null
               or (lower(p_f->>'source') ~ '(google|adwords|youtube)' and i.platform = 'google')
               or (lower(p_f->>'source') ~ '^(fb|facebook|ig|instagram|meta)$' and i.platform = 'meta')
               or (lower(p_f->>'source') !~ '(google|adwords|youtube)' and lower(p_f->>'source') !~ '^(fb|facebook|ig|instagram|meta)$'))),
  ex as (select coalesce(sum(e.amount),0) as v from expenses e, d1 where e.project_id = p_project and e.date between d1.dfrom and d1.dto),
  k as (
    select
      coalesce((select sum(value) from a),0) as gross,
      (select count(*) from a) as sales,
      coalesce((select sum(value*(p.gateway_fee_rate/100)+p.gateway_fee_fixed) from a, p),0) as fees,
      coalesce((select sum(spend) from ins),0) as spend,
      coalesce((select sum(spend) from ins where platform = 'meta'),0) as meta_spend,
      coalesce((select sum(value) from o2 where status='pending'),0) as pending_value,
      (select count(*) from o2 where status='pending') as pending,
      coalesce((select sum(value) from o2 where status='refunded'),0) as refund_value,
      (select count(*) from o2 where status='refunded') as refunds,
      coalesce((select sum(value) from o2 where status='chargeback'),0) as cb_value,
      (select count(*) from o2 where status='chargeback') as cbs,
      (select count(*) from a where is_upsell) as upsells,
      (select max(tax_rate) from p) as tax_rate,
      (select max(meta_tax_rate) from p) as meta_tax_rate,
      (select max(product_cost) from p) as product_cost,
      (select v from ex) as extra
  ),
  kk as (
    select k.*,
      gross - fees as net,
      gross * tax_rate/100 as tax,
      meta_spend * meta_tax_rate/100 as meta_tax,
      sales * product_cost as cost
    from k
  ),
  kp as (select kk.*, net - spend - meta_tax - tax - cost - extra as profit from kk),
  ev as (select event_name, count(distinct coalesce(vid,event_id)) as n from events
         where project_id = p_project and created_at >= p_from and created_at < p_to group by 1)
  select json_build_object(
    'kpi', (select json_build_object(
        'gross', gross, 'net', net, 'sales', sales, 'fees', fees, 'spend', spend, 'meta_spend', meta_spend,
        'pending_value', pending_value, 'pending', pending,
        'refund_value', refund_value, 'refunds', refunds, 'cb_value', cb_value, 'cbs', cbs,
        'refund_rate', case when sales+refunds+cbs>0 then round(100.0*refunds/(sales+refunds+cbs),1) else 0 end,
        'cb_rate', case when sales+refunds+cbs>0 then round(100.0*cbs/(sales+refunds+cbs),1) else 0 end,
        'tax', tax, 'meta_tax', meta_tax, 'tax_total', tax + meta_tax, 'cost', cost, 'extra', extra, 'profit', profit,
        'roas', case when spend>0 then round(net/spend,2) end,
        'roi', case when (spend+meta_tax+cost+extra)>0 then round(profit/(spend+meta_tax+cost+extra),2) end,
        'margin', case when gross>0 then round(100*profit/gross,1) end,
        'cpa', case when sales>0 and spend>0 then round(spend/sales,2) end,
        'ticket', case when sales>0 then round(gross/sales,2) end,
        'upsells', upsells, 'meta_tax_rate', meta_tax_rate, 'tax_rate', tax_rate,
        'visitors', coalesce((select n from ev where event_name='PageView'),0),
        'checkouts', coalesce((select n from ev where event_name='InitiateCheckout'),0)
      ) from kp),
    'payments', (select json_agg(t order by t.method) from (
        select m.method,
          count(o2.id) filter (where o2.status='approved') as approved,
          count(o2.id) filter (where o2.status in ('approved','pending','canceled')) as total,
          coalesce(sum(o2.value) filter (where o2.status='approved'),0) as revenue
        from (values ('pix'),('card'),('boleto'),('outros')) m(method)
        left join o2 on o2.pm = m.method
        group by m.method) t),
    'products', (select json_agg(t order by t.revenue desc) from (
        select coalesce(product_name,'Sem nome') as name, count(*) as sales, sum(value) as revenue
        from a group by 1) t),
    'sources', (select json_agg(t order by t.revenue desc) from (
        select src as name, count(*) as sales, sum(value) as revenue from a group by 1) t),
    'daily', (select json_agg(t order by t.day) from (
        select coalesce(x.day, y.day) as day, coalesce(x.revenue,0) as revenue, coalesce(x.sales,0) as sales, coalesce(y.spend,0) as spend
        from (select (coalesce(approved_at,created_at) at time zone 'America/Sao_Paulo')::date as day, sum(value) as revenue, count(*) as sales from a group by 1) x
        full join (select date as day, sum(spend) as spend from ins group by 1) y on x.day = y.day) t),
    'hourly', (select json_agg(t order by t.hour) from (
        select extract(hour from (coalesce(approved_at,created_at) at time zone 'America/Sao_Paulo'))::int as hour, count(*) as sales, sum(value) as revenue
        from a group by 1) t),
    'accounts', (select json_agg(t order by t.spend desc) from (
        select ac.account_id, coalesce(ac.name, ac.account_id) as name, ac.platform,
          coalesce((select sum(spend) from ad_insights i, d1 where i.project_id=p_project and i.account_id=ac.account_id and i.date between d1.dfrom and d1.dto),0) as spend,
          (select count(*) from orders x where x.project_id=p_project and x.status='approved' and x.created_at>=p_from and x.created_at<p_to
             and x.campaign_id in (select distinct campaign_id from ad_insights where project_id=p_project and account_id=ac.account_id)) as sales,
          coalesce((select sum(value) from orders x where x.project_id=p_project and x.status='approved' and x.created_at>=p_from and x.created_at<p_to
             and x.campaign_id in (select distinct campaign_id from ad_insights where project_id=p_project and account_id=ac.account_id)),0) as revenue
        from ad_accounts ac where ac.project_id = p_project) t),
    'options', json_build_object(
        'platforms', (select json_agg(distinct platform) from orders where project_id=p_project),
        'products', (select json_agg(distinct coalesce(product_name,'Sem nome')) from orders where project_id=p_project),
        'sources', (select json_agg(distinct coalesce(nullif(utm->>'utm_source',''), case when traffic = 'google' then 'google' when attribution in ('sck','email','ip') then 'FB' else 'Orgânico' end)) from orders where project_id=p_project),
        'accounts', (select json_agg(json_build_object('id',account_id,'name',coalesce(name,account_id))) from ad_accounts where project_id=p_project))
  );
$$;

-- Resumo do Google Ads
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
          count(distinct vid) filter (where event_name = 'InitiateCheckout') as ics
        from events where project_id = p_project and created_at >= p_from and created_at < p_to and public.vt_traffic(utm) = 'google'
        group by 1),
  r as (select key, count(*) filter (where status = 'approved') as sales,
          coalesce(sum(value) filter (where status = 'approved'),0) as revenue,
          count(*) filter (where status = 'pending') as pending
        from o group by key)
  select coalesce(json_agg(t order by t.revenue desc, t.views desc), '[]'::json) from (
    select coalesce(r.key, e.key) as key, coalesce(r.sales,0) as sales, coalesce(r.revenue,0) as revenue,
           coalesce(r.pending,0) as pending, coalesce(e.views,0) as views, coalesce(e.ics,0) as ics
    from r full join e on r.key = e.key) t;
$$;

revoke all on function public.vt_breakdown(text,timestamptz,timestamptz,text,text), public.vt_dash(text,timestamptz,timestamptz,jsonb),
  public.vt_gsummary(text,timestamptz,timestamptz), public.vt_gdim(text,timestamptz,timestamptz,text) from public, anon, authenticated;
grant execute on function public.vt_breakdown(text,timestamptz,timestamptz,text,text), public.vt_dash(text,timestamptz,timestamptz,jsonb),
  public.vt_gsummary(text,timestamptz,timestamptz), public.vt_gdim(text,timestamptz,timestamptz,text) to service_role;
