import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Link2,
  Server,
} from 'lucide-react';
import type { ServerConfig } from '../types';
import { decodeServerInviteCode } from '../utils/username';

interface ServerSetupScreenProps {
  initialConfig?: ServerConfig | null;
  onSaveConfig: (config: ServerConfig) => void;
  onCancel?: () => void;
}

const SQL_SNIPPET = `-- Run in Supabase SQL Editor
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  username text primary key check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null,
  phone text not null default '',
  phone_verified boolean not null default false,
  verification_code text not null default '',
  bio text not null default 'Hey there! I am using PulseChat.',
  password_hash text not null,
  password_salt text not null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists phone_verified boolean not null default false;
alter table public.profiles add column if not exists verification_code text not null default '';
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_username text not null references public.profiles(username) on delete cascade,
  receiver_username text not null references public.profiles(username) on delete cascade,
  kind text not null check (kind in ('text', 'image', 'video')),
  body text not null default '',
  media_url text not null default '',
  deleted_for_everyone boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.messages add column if not exists deleted_for_everyone boolean not null default false;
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
create table if not exists public.call_logs (
  id uuid primary key default gen_random_uuid(),
  caller_username text not null references public.profiles(username) on delete cascade,
  callee_username text not null references public.profiles(username) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  status text not null check (status in ('ringing', 'answered', 'missed', 'rejected', 'ended')),
  duration_seconds integer not null default 0,
  created_at timestamptz not null default now()
);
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
insert into storage.buckets (id, name, public) values ('pulse-media', 'pulse-media', true) on conflict (id) do nothing;
drop policy if exists "pulse_media_read" on storage.objects;
create policy "pulse_media_read" on storage.objects for select to anon, authenticated using (bucket_id = 'pulse-media');
drop policy if exists "pulse_media_insert" on storage.objects;
create policy "pulse_media_insert" on storage.objects for insert to anon, authenticated with check (bucket_id = 'pulse-media');
drop policy if exists "pulse_media_delete" on storage.objects;
create policy "pulse_media_delete" on storage.objects for delete to anon, authenticated using (bucket_id = 'pulse-media');
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.statuses;
alter publication supabase_realtime add table public.call_logs;
alter publication supabase_realtime add table public.profiles;`;

export const ServerSetupScreen: React.FC<ServerSetupScreenProps> = ({
  initialConfig,
  onSaveConfig,
  onCancel,
}) => {
  const [inviteCode, setInviteCode] = useState('');
  const [url, setUrl] = useState(initialConfig?.supabaseUrl ?? '');
  const [anonKey, setAnonKey] = useState(initialConfig?.supabaseAnonKey ?? '');
  const [showGuide, setShowGuide] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleApplyInvite = () => {
    setError(null);
    const decoded = decodeServerInviteCode(inviteCode);
    if (!decoded) {
      setError('Invalid invite link or code.');
      return;
    }
    onSaveConfig(decoded);
  };

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!url.trim().startsWith('https://') || !anonKey.trim()) {
      setError('Please enter a valid Supabase Project URL (https://...) and Anon Key.');
      return;
    }
    onSaveConfig({
      supabaseUrl: url.trim().replace(/\/+$/, ''),
      supabaseAnonKey: anonKey.trim(),
      turnUrl: initialConfig?.turnUrl,
      turnUsername: initialConfig?.turnUsername,
      turnCredential: initialConfig?.turnCredential,
    });
  };

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-950 via-emerald-950 to-slate-900 text-white px-5 py-8 safe-top safe-bottom">
      <div className="max-w-md mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="./logo.jpg"
              alt="PulseChat"
              className="w-12 h-12 rounded-2xl object-cover border border-white/15"
            />
            <div>
              <h1 className="text-xl font-bold">Connect PulseChat Server</h1>
              <p className="text-xs text-emerald-300">
                100% Free Supabase + WebRTC
              </p>
            </div>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-xs font-semibold text-slate-300 hover:text-white"
            >
              Back
            </button>
          )}
        </div>

        {error && (
          <div className="bg-rose-500/20 border border-rose-300/40 text-rose-100 rounded-xl p-3 text-xs">
            {error}
          </div>
        )}

        {/* Option 1: Friend Invite Code */}
        <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-4 space-y-2.5">
          <p className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
            <Link2 className="w-4 h-4" />
            <span>Have a Friend&apos;s Invite Link or Code?</span>
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Paste invite link or code..."
              className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950/60 border border-white/20 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleApplyInvite}
              disabled={!inviteCode.trim()}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold disabled:opacity-50"
            >
              Join
            </button>
          </div>
        </div>

        {/* Option 2: Own Free Supabase Project */}
        <form
          onSubmit={handleSubmitManual}
          className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-4 space-y-3"
        >
          <p className="text-xs font-bold text-white flex items-center gap-1.5">
            <Server className="w-4 h-4 text-emerald-300" />
            <span>Or Connect Your Free Supabase Project</span>
          </p>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Supabase Project URL
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://xyzcompany.supabase.co"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950/60 border border-white/20 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Supabase Anon Public Key
            </label>
            <input
              type="password"
              required
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              placeholder="eyJhbGciOi..."
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950/60 border border-white/20 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-white text-slate-950 font-bold text-sm"
          >
            Save &amp; Connect
          </button>
        </form>

        {/* 1-Minute Setup Guide + SQL Copy */}
        <div className="bg-slate-950/50 border border-white/10 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-emerald-200"
          >
            <span>First-time free Supabase setup (1 minute)</span>
            {showGuide ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          {showGuide && (
            <div className="px-4 pb-4 space-y-2.5 text-[11px] text-slate-300 border-t border-white/10 pt-3 leading-relaxed">
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Create a free project at{' '}
                  <a
                    href="https://supabase.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-300 underline inline-flex items-center gap-1"
                  >
                    supabase.com/dashboard
                    <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  (no credit card required).
                </li>
                <li>
                  Open <strong>SQL Editor</strong>, paste the setup SQL below,
                  and click <strong>Run</strong>.
                </li>
                <li>
                  Copy <strong>Project URL</strong> &amp;{' '}
                  <strong>anon public key</strong> from{' '}
                  <strong>Project Settings → API</strong> and paste above.
                </li>
              </ol>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(SQL_SNIPPET);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2000);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>SQL Copied! Paste in Supabase SQL Editor</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy SQL Setup Script</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
