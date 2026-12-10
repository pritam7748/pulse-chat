import React, { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Ban,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  LogOut,
  Server,
  Share2,
  ShieldCheck,
  User,
} from 'lucide-react';
import { APP_CONFIG, hasConfiguredAppConfig, isAdminUsername } from '../config';
import type { ServerConfig, UserProfile } from '../types';
import { encodeServerInviteCode } from '../utils/username';
import { Avatar } from './Avatar';

interface SettingsTabProps {
  profile: UserProfile;
  serverConfig: ServerConfig;
  pendingVerifications: UserProfile[];
  blockedUsernames: string[];
  onUnblockUser: (username: string) => void;
  onApproveVerification: (username: string) => Promise<void>;
  onRejectVerification: (username: string) => Promise<void>;
  onUploadAvatar: (file: File) => Promise<void>;
  onSaveProfile: (patch: {
    display_name: string;
    bio: string;
    phone: string;
  }) => Promise<void>;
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
  pendingVerifications,
  blockedUsernames,
  onUnblockUser,
  onApproveVerification,
  onRejectVerification,
  onUploadAvatar,
  onSaveProfile,
  onSaveTurn,
  onOpenServerConfig,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [phone, setPhone] = useState(profile.phone);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [approvingUser, setApprovingUser] = useState<string | null>(null);

  const [turnUrl, setTurnUrl] = useState(serverConfig.turnUrl ?? '');
  const [turnUsername, setTurnUsername] = useState(
    serverConfig.turnUsername ?? '',
  );
  const [turnCredential, setTurnCredential] = useState(
    serverConfig.turnCredential ?? '',
  );

  const inviteCode = encodeServerInviteCode(serverConfig);
  const inviteLink = `https://pritam7748.github.io/pulse-chat/?cfg=${encodeURIComponent(inviteCode)}`;
  const isAdmin = isAdminUsername(profile.username);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await onSaveProfile({
        display_name: displayName.trim() || profile.username,
        bio: bio.trim(),
        phone: phone.trim(),
      });
      setSavedMsg('Profile updated.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Admin Phone Verification Requests */}
      {isAdmin && (
        <section className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Reverse Phone Verifications ({pendingVerifications.length})
              </h3>
            </div>
          </div>

          {pendingVerifications.length === 0 ? (
            <p className="text-xs text-slate-500">
              No pending phone verification requests right now.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingVerifications.map((u) => (
                <div
                  key={u.username}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      @{u.username} ({u.display_name})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {u.phone || 'No phone'} · Code:{' '}
                      <span className="font-mono font-bold text-emerald-700">
                        {u.verification_code}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={approvingUser === u.username}
                      onClick={async () => {
                        setApprovingUser(u.username);
                        try {
                          await onApproveVerification(u.username);
                        } finally {
                          setApprovingUser(null);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {approvingUser === u.username ? '...' : 'Verify ✓'}
                    </button>
                    <button
                      type="button"
                      disabled={approvingUser === u.username}
                      onClick={async () => {
                        setApprovingUser(u.username);
                        try {
                          await onRejectVerification(u.username);
                        } finally {
                          setApprovingUser(null);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
                    >
                      Reject ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Profile Settings */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs"
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar
              name={profile.display_name}
              src={profile.avatar_url}
              size="xl"
            />
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setUploadingAvatar(true);
                setSavedMsg(null);
                try {
                  await onUploadAvatar(file);
                  setSavedMsg('Profile picture updated!');
                } catch (err) {
                  setSavedMsg(
                    err instanceof Error
                      ? err.message
                      : 'Failed to update profile picture.',
                  );
                } finally {
                  setUploadingAvatar(false);
                }
              }}
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => avatarInputRef.current?.click()}
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white border-2 border-white flex items-center justify-center shadow-sm"
              aria-label="Change profile picture"
              title="Change profile picture"
            >
              {uploadingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <span>{profile.display_name}</span>
              {profile.phone_verified && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              )}
            </p>
            <p className="text-xs text-emerald-700 font-semibold">
              @{profile.username}
            </p>
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => avatarInputRef.current?.click()}
              className="text-[11px] font-semibold text-emerald-700 hover:underline mt-0.5"
            >
              {uploadingAvatar ? 'Uploading photo...' : 'Change Profile Photo'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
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
              Phone Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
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
              {hasConfiguredAppConfig()
                ? 'Your server is built into the app—friends just open the link or APK and create their @username!'
                : 'Share this link or code so friends join your exact server in 1 tap'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(
                hasConfiguredAppConfig()
                  ? 'https://pritam7748.github.io/pulse-chat/'
                  : inviteLink,
              );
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
                <span>Copy App Link</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              const targetUrl = hasConfiguredAppConfig()
                ? 'https://pritam7748.github.io/pulse-chat/'
                : inviteLink;
              if (navigator.share) {
                void navigator.share({
                  title: 'Join me on PulseChat',
                  text: `Chat & video call with me on PulseChat (@${profile.username})!`,
                  url: targetUrl,
                });
              } else {
                void navigator.clipboard.writeText(targetUrl);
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

        {!Capacitor.isNativePlatform() && (
          <a
            href={APP_CONFIG.apkDownloadUrl}
            download="PulseChat.apk"
            target="_blank"
            rel="noreferrer"
            className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Android App (APK)</span>
          </a>
        )}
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
              Uses free Google &amp; Cloudflare STUN by default. If mobile data
              (4G CGNAT) or Brave Shields blocks calls, create a free relay at{' '}
              <a
                href="https://www.metered.ca/tools/openrelay/"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-700 underline font-semibold"
              >
                metered.ca/tools/openrelay
              </a>{' '}
              and paste credentials below.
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

      {/* Blocked Users */}
      {blockedUsernames.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5 shadow-xs">
          <div className="flex items-center gap-2">
            <Ban className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Blocked Users ({blockedUsernames.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {blockedUsernames.map((uname) => (
              <div
                key={uname}
                className="py-2 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-slate-800">
                  @{uname}
                </span>
                <button
                  type="button"
                  onClick={() => onUnblockUser(uname)}
                  className="px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex gap-2">
        {!hasConfiguredAppConfig() && (
          <button
            type="button"
            onClick={onOpenServerConfig}
            className="flex-1 py-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold"
          >
            Switch Server
          </button>
        )}
        <button
          type="button"
          onClick={onSignOut}
          className="flex-1 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
};
