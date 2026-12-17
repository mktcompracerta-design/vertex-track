-- Sincronização automática de gastos do Meta a cada 5 minutos.
-- O pg_cron chama a Edge Function sync-gastos (supabase/functions/sync-gastos) com a chave guardada no Vault.
create extension if not exists pg_net;
create extension if not exists pg_cron;
select vault.create_secret(encode(gen_random_bytes(24),'hex'), 'vt_sync_key', 'Chave da sincronização automática de gastos (sync-gastos)')
where not exists (select 1 from vault.secrets where name='vt_sync_key');
create or replace function public.vt_sync_key() returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'vt_sync_key' limit 1
$$;
revoke execute on function public.vt_sync_key() from public, anon, authenticated;
grant execute on function public.vt_sync_key() to service_role;

select cron.schedule('vt-sync-gastos', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://xgcmcooavnhzuqbivzog.supabase.co/functions/v1/sync-gastos',
    headers := jsonb_build_object('Content-Type','application/json','x-sync-key', public.vt_sync_key()),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
$$);
select cron.schedule('vt-limpa-net', '7 4 * * *', $$ delete from net._http_response where created < now() - interval '1 day' $$);
