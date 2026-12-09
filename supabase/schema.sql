-- MIRAVISION · esquema do Supabase
-- Rode este arquivo inteiro no SQL Editor do Supabase (pode rodar de novo sem problema).
-- Depois rode, trocando pelo SEU e-mail do Google:
--   insert into public.app_owner (email) values ('seu-email@gmail.com') on conflict do nothing;

-- ───────────────────────── dona do canal ─────────────────────────
create table if not exists public.app_owner (
  email text primary key
);
alter table public.app_owner enable row level security;
-- sem políticas: ninguém lê nem altera essa tabela pela API.

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_owner
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

-- Bloqueia o cadastro de qualquer e-mail que não seja o da dona.
create or replace function public.only_owner_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.app_owner where lower(email) = lower(new.email)) then
    raise exception 'Canal privado: este e-mail não tem acesso.';
  end if;
  return new;
end;
$$;
drop trigger if exists only_owner_signup on auth.users;
create trigger only_owner_signup
  before insert on auth.users
  for each row execute function public.only_owner_signup();

-- ───────────────────────── tabelas ─────────────────────────
create table if not exists public.groups (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  color text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null default 'task' check (kind in ('task', 'event')),
  title text not null,
  description text not null default '',
  group_id uuid references public.groups on delete set null,
  date date,
  start_time text,
  end_time text,
  end_date date,
  recurrence text not null default 'none',
  done boolean not null default false,
  done_at timestamptz,
  how_it_went text not null default '',
  deleted_at timestamptz,
  gcal_id text,
  gcal_etag text,
  gcal_synced_at text,
  created_at timestamptz not null default now(),
  updated_at text not null
);
create index if not exists tasks_user_date on public.tasks (user_id, date);

create table if not exists public.day_notes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  text text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

create table if not exists public.photos (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  caption text not null default '',
  path text not null,
  thumb_path text not null,
  taken_at timestamptz,
  source text not null default 'upload',
  created_at timestamptz not null default now()
);
create index if not exists photos_user_date on public.photos (user_id, date);

create table if not exists public.playlists (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  url text not null,
  name text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  nick text not null default '',
  bio text not null default '',
  avatar_path text,
  font text not null default 'redacao',
  background text not null default 'preto',
  effects text not null default 'medio',
  learning jsonb not null default '{}'::jsonb,
  gcal_sync_token text,
  gcal_last_sync timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.google_tokens (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);

-- várias agendas do Google (para quem rodou uma versão antiga deste arquivo)
alter table public.tasks add column if not exists gcal_calendar_id text;
alter table public.tasks add column if not exists gcal_ical_uid text;
alter table public.profiles add column if not exists gcal_calendars jsonb not null default '[]'::jsonb;
alter table public.profiles add column if not exists gcal_default text;
alter table public.profiles add column if not exists gcal_primary_id text;
alter table public.profiles add column if not exists gcal_sync_tokens jsonb not null default '{}'::jsonb;
-- "não fiz", séries do Google e limite de 12 meses para a frente
alter table public.tasks add column if not exists missed boolean not null default false;
alter table public.tasks add column if not exists gcal_recurring_id text;
alter table public.profiles add column if not exists gcal_horizon text;
alter table public.tasks add column if not exists gcal_event_type text;

-- bloco de notas: um texto por pessoa; "version" evita que um aparelho apague o texto do outro
create table if not exists public.notepad (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  body text not null default '',
  version integer not null default 0,
  updated_at timestamptz not null default now()
);

-- ───────────────────────── Row Level Security ─────────────────────────
do $$
declare t text;
begin
  foreach t in array array['groups','tasks','day_notes','photos','playlists','profiles','google_tokens','notepad'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "so a dona" on public.%I', t);
    execute format(
      'create policy "so a dona" on public.%I for all to authenticated
         using (user_id = auth.uid() and public.is_owner())
         with check (user_id = auth.uid() and public.is_owner())', t);
  end loop;
end $$;

-- ───────────────────────── fotos privadas ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memorias', 'memorias', false, 52428800, array['image/webp','video/mp4','video/quicktime','video/webm','video/3gpp','video/x-m4v'])
on conflict (id) do update set public = false;

-- vídeos nas Memórias (até 50 MB cada, o máximo do plano gratuito). Rodar este trecho
-- sozinho também serve para um projeto que já existia:
update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array['image/webp','video/mp4','video/quicktime','video/webm','video/3gpp','video/x-m4v']
 where id = 'memorias';

drop policy if exists "memorias da dona" on storage.objects;
create policy "memorias da dona" on storage.objects for all to authenticated
  using (
    bucket_id = 'memorias'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_owner()
  )
  with check (
    bucket_id = 'memorias'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_owner()
  );

-- ───────────────────────── permissões de acesso
-- Projetos novos do Supabase não liberam tabelas automaticamente. A conta logada
-- (papel "authenticated") recebe acesso às tabelas, e o RLS acima continua
-- deixando passar só as linhas da dona. Visitantes sem login (papel "anon") não recebem nada.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.groups, public.tasks, public.day_notes, public.photos,
  public.playlists, public.profiles, public.google_tokens, public.notepad
to authenticated;
