-- Exclui um projeto e todos os dados ligados a ele (qualquer tabela com coluna project_id)
create or replace function vt_delete_project(p_project text) returns json
language plpgsql security definer set search_path = public as $$
declare t record; n int; tot int := 0;
begin
  if p_project is null or p_project = '' then raise exception 'projeto inválido'; end if;
  for t in select c.table_name from information_schema.columns c
           join information_schema.tables tb on tb.table_schema=c.table_schema and tb.table_name=c.table_name and tb.table_type='BASE TABLE'
           where c.table_schema='public' and c.column_name='project_id' and c.table_name <> 'projects'
  loop
    execute format('delete from public.%I where project_id = $1', t.table_name) using p_project;
    get diagnostics n = row_count; tot := tot + n;
  end loop;
  delete from projects where id = p_project;
  get diagnostics n = row_count;
  return json_build_object('project', n, 'rows', tot);
end $$;
revoke execute on function vt_delete_project(text) from public, anon, authenticated;
grant execute on function vt_delete_project(text) to service_role;
