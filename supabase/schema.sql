-- PulseChat Free Supabase Schema
-- Run this once in Supabase Dashboard -> SQL Editor

create extension if not exists pgcrypto;

-- 1. User profiles with unique @username
create table if not exists public.profiles (
  username text primary key check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null,
  phone text not null default '',
  phone_verified boolean not null default false,
  verification_code text not null default '',
  bio text not null default 'Hey there! I am using PulseChat.',
  avatar_url text not null default '',
  password_hash text not null,
  password_salt text not null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists phone_verified boolean not null default false;
alter table public.profiles add column if not exists verification_code text not null default '';
alter table public.profiles add column if not exists avatar_url text not null default '';

-- 2. Live 1-to-1 chat messages (text, image, video, document)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_username text not null references public.profiles(username) on delete cascade,
  receiver_username text not null references public.profiles(username) on delete cascade,
  kind text not null check (kind in ('text', 'image', 'video', 'document')),
  body text not null default '',
  media_url text not null default '',
  file_name text not null default '',
  file_size bigint not null default 0,
  reply_to_id uuid,
  reply_sender text not null default '',
  reply_preview text not null default '',
  deleted_for text[] not null default '{}',
  deleted_for_everyone boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists deleted_for_everyone boolean not null default false;
alter table public.messages add column if not exists file_name text not null default '';
alter table public.messages add column if not exists file_size bigint not null default 0;
alter table public.messages add column if not exists reply_to_id uuid;
alter table public.messages add column if not exists reply_sender text not null default '';
alter table public.messages add column if not exists reply_preview text not null default '';
alter table public.messages add column if not exists deleted_for text[] not null default '{}';
alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'image', 'video', 'document'));

create index if not exists idx_messages_pair_time
  on public.messages (sender_username, receiver_username, created_at);

-- 3. 24-hour WhatsApp-style Status updates
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  username text not null references public.profiles(username) on delete cascade,
  display_name text not null,
  kind text not null check (kind in ('text', 'image', 'video')),
  text_content text not null default '',
  bg_color text not null default '#065f46',
  media_url text not null default '',
  caption text not null default '',
  viewers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists idx_statuses_expires
  on public.statuses (expires_at);

-- 4. Call history logs (audio & video)
create table if not exists public.call_logs (
  id uuid primary key default gen_random_uuid(),
  caller_username text not null references public.profiles(username) on delete cascade,
  callee_username text not null references public.profiles(username) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  status text not null check (status in ('ringing', 'answered', 'missed', 'rejected', 'ended')),
  duration_seconds integer not null default 0,
  created_at timestamptz not null default now()
);

-- Enable RLS with open anon policies for client app
grant usage on schema public to anon, authenticated;
grant all on table public.profiles, public.messages, public.statuses, public.call_logs to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.messages enable row level security;
alter table public.statuses enable row level security;
alter table public.call_logs enable row level security;

drop policy if exists "pulse_profiles_all" on public.profiles;
create policy "pulse_profiles_all" on public.profiles for all to anon, authenticated using (true) with check (true);

drop policy if exists "pulse_messages_all" on public.messages;
create policy "pulse_messages_all" on public.messages for all to anon, authenticated using (true) with check (true);

drop policy if exists "pulse_statuses_all" on public.statuses;
create policy "pulse_statuses_all" on public.statuses for all to anon, authenticated using (true) with check (true);

drop policy if exists "pulse_call_logs_all" on public.call_logs;
create policy "pulse_call_logs_all" on public.call_logs for all to anon, authenticated using (true) with check (true);

-- Storage bucket for chat & status images/videos
insert into storage.buckets (id, name, public)
values ('pulse-media', 'pulse-media', true)
on conflict (id) do nothing;

drop policy if exists "pulse_media_read" on storage.objects;
create policy "pulse_media_read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'pulse-media');

drop policy if exists "pulse_media_insert" on storage.objects;
create policy "pulse_media_insert" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'pulse-media');

drop policy if exists "pulse_media_delete" on storage.objects;
create policy "pulse_media_delete" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'pulse-media');

-- Enable Realtime replication
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.statuses;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.call_logs;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end $$;
