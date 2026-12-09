import React from 'react';
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Video,
} from 'lucide-react';
import type { CallLogEntry, CallType, UserProfile } from '../types';
import { formatRelativeTime } from '../utils/username';

interface CallsTabProps {
  myUsername: string;
  profiles: UserProfile[];
  callLogs: CallLogEntry[];
  onStartCall: (peer: UserProfile, callType: CallType) => void;
}

function formatDuration(sec: number): string {
  if (sec <= 0) return '0s';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export const CallsTab: React.FC<CallsTabProps> = ({
  myUsername,
  profiles,
  callLogs,
  onStartCall,
}) => {
  return (
    <div className="space-y-3 pb-6">
      <h2 className="text-sm font-bold text-slate-700 px-1">Recent Calls</h2>

      {callLogs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-2">
          <Phone className="w-9 h-9 mx-auto text-slate-300" />
          <p className="text-sm font-bold text-slate-700">No calls yet</p>
          <p className="text-xs text-slate-400">
            Open any chat to start a free HD Audio or Video Call.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
          {callLogs.map((log) => {
            const outgoing = log.caller_username === myUsername;
            const peerUsername = outgoing
              ? log.callee_username
              : log.caller_username;
            const peerProfile: UserProfile = profiles.find(
              (p) => p.username === peerUsername,
            ) ?? {
              username: peerUsername,
              display_name: peerUsername,
              phone: '',
              phone_verified: false,
              verification_code: '',
              bio: '',
              last_seen_at: '',
              created_at: '',
            };
            const missed =
              log.status === 'missed' || log.status === 'rejected';

            return (
              <div
                key={log.id}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
                    {peerProfile.display_name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-bold truncate ${
                        missed && !outgoing ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {peerProfile.display_name}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        @{peerUsername}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      {missed ? (
                        <PhoneMissed className="w-3.5 h-3.5 text-rose-500" />
                      ) : outgoing ? (
                        <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>
                        {outgoing ? 'Outgoing' : 'Incoming'} ·{' '}
                        {formatRelativeTime(log.created_at)}
                        {log.duration_seconds > 0
                          ? ` · ${formatDuration(log.duration_seconds)}`
                          : ''}
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartCall(peerProfile, log.call_type)}
                  className="p-2.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 shrink-0"
                  aria-label={`Call ${peerUsername} back`}
                >
                  {log.call_type === 'video' ? (
                    <Video className="w-4 h-4" />
                  ) : (
                    <Phone className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
