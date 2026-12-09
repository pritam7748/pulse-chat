import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AtSign, Download, Lock, Phone, Settings2, Smartphone, User } from 'lucide-react';
import { APP_CONFIG, hasConfiguredAppConfig } from '../config';

interface AuthScreenProps {
  loading: boolean;
  error: string | null;
  onRegister: (input: {
    username: string;
    password: string;
    displayName: string;
    phone: string;
  }) => void;
  onSignIn: (input: { username: string; password: string }) => void;
  onOpenServerConfig?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  loading,
  error,
  onRegister,
  onSignIn,
  onOpenServerConfig,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (mode === 'register') {
      onRegister({ username, password, displayName, phone });
    } else {
      onSignIn({ username, password });
    }
  };

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-950 via-emerald-950 to-slate-900 text-white flex flex-col justify-between px-5 py-8 safe-top safe-bottom">
      <div className="max-w-md w-full mx-auto space-y-5 mt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="./logo.jpg"
              alt="PulseChat"
              className="w-14 h-14 rounded-2xl object-cover border border-white/15 shadow-lg"
            />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">PulseChat</h1>
              <p className="text-xs text-emerald-300 font-medium">
                Live Chat, Audio/Video Calls &amp; Status
              </p>
            </div>
          </div>
          {!hasConfiguredAppConfig() && onOpenServerConfig && (
            <button
              type="button"
              onClick={onOpenServerConfig}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200"
              aria-label="Server settings"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {!Capacitor.isNativePlatform() && (
          <a
            href={APP_CONFIG.apkDownloadUrl}
            download="PulseChat.apk"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  Download PulseChat Android App
                </p>
                <p className="text-[11px] text-emerald-200 truncate">
                  Install the latest signed APK for background calls
                </p>
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold flex items-center gap-1 shrink-0">
              <Download className="w-3.5 h-3.5" />
              <span>APK</span>
            </span>
          </a>
        )}

        <div className="grid grid-cols-2 gap-2 bg-white/10 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`py-2.5 rounded-xl text-xs font-bold transition ${
              mode === 'register'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-200'
            }`}
          >
            Create @Username
          </button>
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`py-2.5 rounded-xl text-xs font-bold transition ${
              mode === 'login'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-200'
            }`}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div className="bg-rose-500/20 border border-rose-300/40 text-rose-100 rounded-xl p-3 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-emerald-200 mb-1">
              Username *
            </label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-emerald-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) =>
                  setUsername(
                    e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                  )
                }
                placeholder="pritam_77"
                autoCapitalize="none"
                autoCorrect="off"
                className="w-full pl-10 pr-3 py-3 rounded-xl bg-slate-950/60 border border-white/20 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              3–20 characters: lowercase letters, numbers, or _
            </p>
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-emerald-200 mb-1">
                  Display Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-emerald-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Pritam Sarkar"
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-slate-950/60 border border-white/20 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-200 mb-1">
                  Phone Number (For Free Reverse Verification) *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-emerald-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-slate-950/60 border border-white/20 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-emerald-200 mb-1">
              Password *
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-emerald-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 4 characters"
                className="w-full pl-10 pr-3 py-3 rounded-xl bg-slate-950/60 border border-white/20 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shadow-lg active:scale-[0.99] transition disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'register'
                ? 'Create Account & Verify Phone'
                : 'Sign In'}
          </button>
        </form>
      </div>

      <p className="text-center text-[11px] text-slate-400 mt-6">
        English UI · ₹0 Reverse Verification · Free WebRTC Calls
      </p>
    </div>
  );
};
