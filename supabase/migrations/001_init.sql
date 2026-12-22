-- SecondBrain: initiales Schema
-- Ausführen im Supabase Dashboard → SQL Editor → New query → Run.
-- Die Migration ist für ein leeres Projekt gedacht.

-- ---------------------------------------------------------------------------
-- Hilfsfunktion: updated_at automatisch pflegen
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ordner (flach; parent_id kann später ergänzt werden)
-- ---------------------------------------------------------------------------
create table public.folders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 100),
  position   integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)            -- Ziel für zusammengesetzte Fremdschlüssel
);
create index folders_user_idx on public.folders (user_id, position);

-- ---------------------------------------------------------------------------
-- Notizen (folder_id null = Posteingang)
-- ---------------------------------------------------------------------------
create table public.notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  folder_id  uuid,
  title      text not null default '' check (char_length(title) <= 500),
  content    text not null default '' check (char_length(content) <= 200000),
  source     text not null default 'app' check (source in ('app', 'siri', 'api')),
  metadata   jsonb not null default '{}'::jsonb,   -- Platz für KI-Ergebnisse etc.
  search     tsvector generated always as (
               setweight(to_tsvector('german', coalesce(title, '')), 'A') ||
               setweight(to_tsvector('german', coalesce(content, '')), 'B')
             ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- Ordner muss demselben User gehören; beim Löschen des Ordners → Posteingang
  foreign key (folder_id, user_id)
    references public.folders (id, user_id)
    on delete set null (folder_id)
);
create index notes_user_updated_idx on public.notes (user_id, updated_at desc);
create index notes_folder_idx       on public.notes (folder_id);
create index notes_search_idx       on public.notes using gin (search);

-- ---------------------------------------------------------------------------
-- Tags (= Kategorien) und Zuordnung
-- ---------------------------------------------------------------------------
create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 50),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index tags_user_name_idx on public.tags (user_id, lower(name));

create table public.note_tags (
  note_id    uuid not null,
  tag_id     uuid not null,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (note_id, tag_id),
  foreign key (note_id, user_id) references public.notes (id, user_id) on delete cascade,
  foreign key (tag_id,  user_id) references public.tags  (id, user_id) on delete cascade
);
create index note_tags_tag_idx on public.note_tags (tag_id);

-- ---------------------------------------------------------------------------
-- API-Tokens für Siri/Kurzbefehle (nur SHA-256-Hash wird gespeichert)
-- ---------------------------------------------------------------------------
create table public.api_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 100),
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
create index api_tokens_user_idx on public.api_tokens (user_id);

-- ---------------------------------------------------------------------------
-- Trigger
-- ---------------------------------------------------------------------------
create trigger folders_updated_at before update on public.folders
  for each row execute function public.set_updated_at();
create trigger notes_updated_at before update on public.notes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Rechte + Row Level Security: jeder sieht nur seine eigenen Daten
-- ---------------------------------------------------------------------------
revoke all on public.folders, public.notes, public.tags, public.note_tags, public.api_tokens from anon;
grant select, insert, update, delete on public.folders, public.notes, public.tags, public.note_tags to authenticated;
grant select, insert, delete on public.api_tokens to authenticated;

alter table public.folders    enable row level security;
alter table public.notes      enable row level security;
alter table public.tags       enable row level security;
alter table public.note_tags  enable row level security;
alter table public.api_tokens enable row level security;

create policy "own folders" on public.folders for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own notes" on public.notes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own tags" on public.tags for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own note_tags" on public.note_tags for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own api_tokens select" on public.api_tokens for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own api_tokens insert" on public.api_tokens for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own api_tokens delete" on public.api_tokens for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Realtime für Sync zwischen Geräten
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.notes, public.folders, public.tags, public.note_tags;
