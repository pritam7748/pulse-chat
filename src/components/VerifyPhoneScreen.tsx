import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  CheckCircle2,
  Download,
  LogOut,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import type { UserProfile } from '../types';

interface VerifyPhoneScreenProps {
  profile: UserProfile;
  onCheckStatus: () => Promise<void>;
  onSignOut: () => void;
}

export const VerifyPhoneScreen: React.FC<VerifyPhoneScreenProps> = ({
  profile,
  onCheckStatus,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);

  const verifierDigits = APP_CONFIG.verifierPhoneNumber.replace(/\D/g, '');
  const code = profile.verification_code || 'PULSE-0000';
  const messageText = `VERIFY @${profile.username} ${code} (${profile.phone || 'no-phone'})`;

  const whatsappUrl = `https://wa.me/${verifierDigits}?text=${encodeURIComponent(messageText)}`;
  const smsUrl = `sms:${verifierDigits}?body=${encodeURIComponent(messageText)}`;

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await onCheckStatus();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-950 via-emerald-950 to-slate-900 text-white flex flex-col justify-between px-5 py-8 safe-top safe-bottom">
      <div className="max-w-md w-full mx-auto space-y-5 mt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Verify Phone (₹0 Cost)</h1>
              <p className="text-xs text-emerald-300">
                @{profile.username} · {profile.phone || 'No phone'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="p-2 rounded-xl bg-white/10 text-slate-300 hover:text-white"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-5 space-y-3 text-center">
          <p className="text-xs text-slate-300">
            Reverse Verification: Send your unique code below via WhatsApp or
            your phone&apos;s SMS app to verify your number at zero SMS API
            cost.
          </p>
          <div className="bg-slate-950/70 border border-emerald-400/30 rounded-xl py-3 px-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Your Verification Code
            </p>
            <p className="text-2xl font-mono font-extrabold tracking-widest text-emerald-300 mt-1">
              {code}
            </p>
          </div>
          <p className="text-[11px] text-slate-400">
            Once received, your account unlocks automatically as soon as the
            admin approves your code.
          </p>
        </div>

        <div className="space-y-2.5">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Send Code via WhatsApp</span>
          </a>

          <a
            href={smsUrl}
            className="w-full py-3.5 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Smartphone className="w-4 h-4" />
            <span>Send Code via Default SMS App</span>
          </a>

          <button
            type="button"
            disabled={checking}
            onClick={() => void handleRefresh()}
            className="w-full py-3 px-4 rounded-xl bg-slate-900/70 border border-white/15 text-emerald-300 font-semibold text-xs flex items-center justify-center gap-2"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`}
            />
            <span>
              {checking ? 'Checking...' : 'I Sent It — Check Verification Status'}
            </span>
          </button>

          {!Capacitor.isNativePlatform() && (
            <a
              href={APP_CONFIG.apkDownloadUrl}
              download="PulseChat.apk"
              target="_blank"
              rel="noreferrer"
              className="w-full py-3 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 font-semibold text-xs flex items-center justify-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Android App (APK)</span>
            </a>
          )}
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5 mt-6">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        <span>Auto-unlocks live once verified</span>
      </p>
    </div>
  );
};
