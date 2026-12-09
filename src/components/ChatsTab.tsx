import React, { useMemo, useState } from 'react';
import {
  Camera,
  Film,
  MessageSquarePlus,
  Search,
  UserCheck,
} from 'lucide-react';
import type { ChatMessage, UserProfile } from '../types';
import { formatTimeShort, isUserOnline } from '../utils/username';

interface ChatsTabProps {
  myUsername: string;
  profiles: UserProfile[];
  messages: ChatMessage[];
  onOpenChat: (peer: UserProfile) => void;
}

export const ChatsTab: React.FC<ChatsTabProps> = ({
  myUsername,
  profiles,
  messages,
  onOpenChat,
}) => {
  const [search, setSearch] = useState('');

  const { activeChats, otherPeople } = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, '');

    const byPeer = new Map<
      string,
      { lastMsg: ChatMessage; unread: number }
    >();

    for (const msg of messages) {
      const peer =
        msg.sender_username === myUsername
          ? msg.receiver_username
          : msg.sender_username;
      const existing = byPeer.get(peer);
      const isUnread =
        msg.receiver_username === myUsername && msg.read_at === null;

      if (!existing) {
        byPeer.set(peer, { lastMsg: msg, unread: isUnread ? 1 : 0 });
      } else {
        const newer =
          msg.created_at > existing.lastMsg.created_at ? msg : existing.lastMsg;
        byPeer.set(peer, {
          lastMsg: newer,
          unread: existing.unread + (isUnread ? 1 : 0),
        });
      }
    }

    const active: Array<{
      profile: UserProfile;
      lastMsg: ChatMessage;
      unread: number;
    }> = [];
    const others: UserProfile[] = [];

    for (const p of profiles) {
      if (
        q &&
        !p.username.includes(q) &&
        !p.display_name.toLowerCase().includes(q)
      ) {
        continue;
      }
      const chatInfo = byPeer.get(p.username);
      if (chatInfo) {
        active.push({ profile: p, ...chatInfo });
      } else {
        others.push(p);
      }
    }

    active.sort((a, b) =>
      b.lastMsg.created_at.localeCompare(a.lastMsg.created_at),
    );

    return { activeChats: active, otherPeople: others };
  }, [profiles, messages, myUsername, search]);

  return (
    <div className="space-y-3.5 pb-6">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search @username or name..."
          className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      {/* Recent Conversations */}
      {activeChats.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
          {activeChats.map(({ profile, lastMsg, unread }) => {
            const online = isUserOnline(profile.last_seen_at);
            return (
              <button
                key={profile.username}
                type="button"
                onClick={() => onOpenChat(profile)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 text-left transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-lg flex items-center justify-center">
                      {profile.display_name.slice(0, 1).toUpperCase()}
                    </div>
                    {online && (
                      <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {profile.display_name}
                      </p>
                      <span className="text-[11px] text-slate-400">
                        @{profile.username}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate flex items-center gap-1 mt-0.5">
                      {lastMsg.kind === 'image' && (
                        <>
                          <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{lastMsg.body || 'Photo'}</span>
                        </>
                      )}
                      {lastMsg.kind === 'video' && (
                        <>
                          <Film className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{lastMsg.body || 'Video'}</span>
                        </>
                      )}
                      {lastMsg.kind === 'text' && (
                        <span>
                          {lastMsg.sender_username === myUsername ? 'You: ' : ''}
                          {lastMsg.body}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0 space-y-1">
                  <p className="text-[10px] font-medium text-slate-400">
                    {formatTimeShort(lastMsg.created_at)}
                  </p>
                  {unread > 0 && (
                    <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                      {unread}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* People Directory */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-slate-500 px-1 flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>People on PulseChat ({otherPeople.length})</span>
        </p>

        {otherPeople.length === 0 && activeChats.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-2">
            <MessageSquarePlus className="w-9 h-9 mx-auto text-slate-300" />
            <p className="text-sm font-bold text-slate-700">
              No other users found yet
            </p>
            <p className="text-xs text-slate-400">
              Share your server invite link from Settings so friends can join
              with their @username!
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
            {otherPeople.map((p) => {
              const online = isUserOnline(p.last_seen_at);
              return (
                <button
                  key={p.username}
                  type="button"
                  onClick={() => onOpenChat(p)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-full bg-slate-800 text-white font-bold text-sm flex items-center justify-center">
                        {p.display_name.slice(0, 1).toUpperCase()}
                      </div>
                      {online && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-white" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {p.display_name}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          @{p.username}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 truncate">{p.bio}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 shrink-0">
                    Chat
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
