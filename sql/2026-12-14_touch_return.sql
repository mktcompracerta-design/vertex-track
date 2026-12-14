-- vt_touch_r: igual ao vt_touch, mas devolve o que já se sabe do visitante
-- (fbc, fbp, e-mail e telefone em hash) para completar o evento enviado à Meta.
create or replace function public.vt_touch_r(p jsonb)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare r jsonb;
begin
  perform vt_touch(p);
  select jsonb_build_object('fbc', fbc, 'fbp', fbp, 'email_hash', email_hash, 'phone_hash', phone_hash)
    into r from visitors where vid = p->>'vid';
  return coalesce(r, '{}'::jsonb);
end;
$$;
