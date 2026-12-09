import React, { useState } from 'react';
import { Check, Copy, LogOut, Server, Share2, User } from 'lucide-react';
import type { ServerConfig, UserProfile } from '../types';
import { encodeServerInviteCode } from '../utils/username';

interface SettingsTabProps {
  profile: UserProfile;
  serverConfig: ServerConfig;
  onSaveProfile: (patch: { display_name: string; bio: string }) => Promise<void>;
  onSaveTurn: (turn: {
    turnUrl?: string;
    turnUsername?: string;
    turnCredential?: string;
  }) => void;
  onOpenServerConfig: () => void;
  onSignOut: () => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  profile,
  serverConfig,
  onSaveProfile,
  onSaveTurn,
  onOpenServerConfig,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [turnUrl, setTurnUrl] = useState(serverConfig.turnUrl ?? '');
  const [turnUsername, setTurnUsername] = useState(
    serverConfig.turnUsername ?? '',
  );
  const [turnCredential, setTurnCredential] = useState(
    serverConfig.turnCredential ?? '',
  );

  const inviteCode = encodeServerInviteCode(serverConfig);
  const inviteLink = `https://pritam7748.github.io/pulse-chat/?cfg=${encodeURIComponent(inviteCode)}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await onSaveProfile({
        display_name: displayName.trim() || profile.username,
        bio: bio.trim(),
      });
      setSavedMsg('Profile updated.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Profile Settings */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs"
      >
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-emerald-700 text-white font-bold text-lg flex items-center justify-center">
            {profile.display_name.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">
              {profile.display_name}
            </p>
            <p className="text-xs text-emerald-700 font-semibold">
              @{profile.username}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Display Name
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            About / Bio
          </label>
          <input
            type="text"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>

        {savedMsg && <p className="text-xs text-emerald-700">{savedMsg}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5"
        >
          <User className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </form>

      {/* Invite Friends */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Share2 className="w-4 h-4 text-emerald-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Invite Friends to Chat &amp; Call
            </h3>
            <p className="text-[11px] text-slate-500">
              Share this link or code so friends join your exact server in 1 tap
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteLink);
              setCopiedInvite(true);
              setTimeout(() => setCopiedInvite(false), 2000);
            }}
            className="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            {copiedInvite ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Invite Link</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (navigator.share) {
                void navigator.share({
                  title: 'Join me on PulseChat',
                  text: `Chat & video call with me on PulseChat (@${profile.username})!`,
                  url: inviteLink,
                });
              } else {
                void navigator.clipboard.writeText(inviteCode);
                setCopiedInvite(true);
                setTimeout(() => setCopiedInvite(false), 2000);
              }
            }}
            className="py-2.5 px-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Invite</span>
          </button>
        </div>

        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(inviteCode);
            setCopiedInvite(true);
            setTimeout(() => setCopiedInvite(false), 2000);
          }}
          className="w-full py-2 px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Copy Short Invite Code (for Android APK)</span>
        </button>
      </section>

      {/* Optional Free TURN Server for Strict 4G Networks */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5 shadow-xs">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-slate-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Call Relay (Optional TURN)
            </h3>
            <p className="text-[11px] text-slate-500">
              Uses free Google STUN by default. Add Metered/OpenRelay TURN if a
              strict mobile network blocks video calls.
            </p>
          </div>
        </div>
        <input
          type="text"
          value={turnUrl}
          onChange={(e) => setTurnUrl(e.target.value)}
          placeholder="turn:global.relay.metered.ca:80"
          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={turnUsername}
            onChange={(e) => setTurnUsername(e.target.value)}
            placeholder="TURN username"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
          <input
            type="password"
            value={turnCredential}
            onChange={(e) => setTurnCredential(e.target.value)}
            placeholder="TURN credential"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            onSaveTurn({
              turnUrl: turnUrl.trim() || undefined,
              turnUsername: turnUsername.trim() || undefined,
              turnCredential: turnCredential.trim() || undefined,
            });
            setSavedMsg('Call server settings saved.');
          }}
          className="w-full py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
        >
          Save TURN Settings
        </button>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onOpenServerConfig}
          className="py-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold"
        >
          Switch Server
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
};
