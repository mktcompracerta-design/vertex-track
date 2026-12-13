-- Vertex Track: perfis do Facebook conectados pelo login do Facebook (estilo UTMify)
create table if not exists public.meta_profiles (
  id bigserial primary key,
  project_id text not null references public.projects(id) on delete cascade,
  fb_user_id text not null,
  fb_name text,
  access_token text not null,
  expires_at timestamptz,
  connected_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, fb_user_id)
);
alter table public.meta_profiles enable row level security;

alter table public.ad_accounts add column if not exists profile_id bigint references public.meta_profiles(id) on delete set null;
