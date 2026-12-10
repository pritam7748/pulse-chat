import React, { useMemo, useState } from 'react';
import {
  AtSign,
  Camera,
  CheckCircle2,
  Contact2,
  FileText,
  Film,
  MessageSquarePlus,
  Mic,
  Search,
  UserCheck,
} from 'lucide-react';
import type { ChatMessage, UserProfile } from '../types';
import { formatTimeShort, isUserOnline } from '../utils/username';
import { Avatar } from './Avatar';

interface ChatsTabProps {
  myUsername: string;
  isAdmin: boolean;
  profiles: UserProfile[];
  messages: ChatMessage[];
  onOpenChat: (peer: UserProfile) => void;
  onLookupExactUser: (username: string) => Promise<UserProfile | null>;
}

export const ChatsTab: React.FC<ChatsTabProps> = ({
  myUsername,
  isAdmin,
  profiles,
  messages,
  onOpenChat,
  onLookupExactUser,
}) => {
  const [search, setSearch] = useState('');
  const [exactUsernameInput, setExactUsernameInput] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const { activeChats, adminDirectory } = useMemo(() => {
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
        msg.receiver_username === myUsername &&
        msg.read_at === null &&
        !msg.deleted_for_everyone;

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
    const directory: UserProfile[] = [];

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
      } else if (isAdmin) {
        directory.push(p);
      }
    }

    active.sort((a, b) =>
      b.lastMsg.created_at.localeCompare(a.lastMsg.created_at),
    );

    return { activeChats: active, adminDirectory: directory };
  }, [profiles, messages, myUsername, search, isAdmin]);

  const handleExactStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exactUsernameInput.trim() || lookingUp) return;
    setLookingUp(true);
    setLookupError(null);
    try {
      const found = await onLookupExactUser(exactUsernameInput.trim());
      if (!found) {
        setLookupError('Cannot start chat with that @username right now.');
      } else {
        setExactUsernameInput('');
        onOpenChat(found);
      }
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : 'Unable to start chat.',
      );
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <div className="space-y-3.5 pb-6">
      {/* Start Chat by Exact @username (for privacy of normal users) */}
      <form
        onSubmit={(e) => void handleExactStart(e)}
        className="bg-white rounded-2xl border border-slate-200/80 p-3 space-y-2 shadow-xs"
      >
        <p className="text-[11px] font-bold text-slate-600">
          Start Chat by Exact @username
        </p>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <AtSign className="w-3.5 h-3.5 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={exactUsernameInput}
              onChange={(e) =>
                setExactUsernameInput(
                  e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                )
              }
              placeholder="Enter friend's exact username..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={lookingUp || !exactUsernameInput.trim()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
          >
            {lookingUp ? '...' : 'Chat'}
          </button>
        </div>
        {lookupError && (
          <p className="text-[11px] text-rose-600">{lookupError}</p>
        )}
      </form>

      {/* Search existing chats */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter your chats..."
          className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      {/* Recent Conversations */}
      {activeChats.length > 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
          {activeChats.map(({ profile, lastMsg, unread }) => {
            const online = isUserOnline(profile.last_seen_at);
            const deleted = Boolean(lastMsg.deleted_for_everyone);
            return (
              <button
                key={profile.username}
                type="button"
                onClick={() => onOpenChat(profile)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 text-left transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={profile.display_name}
                    src={profile.avatar_url}
                    size="lg"
                    online={online}
                  />

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {profile.display_name}
                      </p>
                      {profile.phone_verified && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      <span className="text-[11px] text-slate-400">
                        @{profile.username}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate flex items-center gap-1 mt-0.5">
                      {deleted ? (
                        <span className="italic">This message was deleted</span>
                      ) : lastMsg.kind === 'image' ? (
                        <>
                          <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{lastMsg.body || 'Photo'}</span>
                        </>
                      ) : lastMsg.kind === 'video' ? (
                        <>
                          <Film className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{lastMsg.body || 'Video'}</span>
                        </>
                      ) : lastMsg.kind === 'audio' ? (
                        <>
                          <Mic className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Voice message</span>
                        </>
                      ) : lastMsg.kind === 'contact' ? (
                        <>
                          <Contact2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            {lastMsg.contact_name
                              ? `Contact: ${lastMsg.contact_name}`
                              : 'Shared contact'}
                          </span>
                        </>
                      ) : lastMsg.kind === 'document' ? (
                        <>
                          <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            {lastMsg.file_name || lastMsg.body || 'Document'}
                          </span>
                        </>
                      ) : (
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
      ) : (
        !isAdmin && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-2">
            <MessageSquarePlus className="w-9 h-9 mx-auto text-slate-300" />
            <p className="text-sm font-bold text-slate-700">No chats yet</p>
            <p className="text-xs text-slate-400">
              Enter your friend&apos;s exact @username above to start chatting or
              calling.
            </p>
          </div>
        )
      )}

      {/* Admin-Only Full Registered User Directory */}
      {isAdmin && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-500 px-1 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              Registered Directory (Admin Only · {adminDirectory.length})
            </span>
          </p>

          {adminDirectory.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-6 text-center text-xs text-slate-400">
              No other registered users yet.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
              {adminDirectory.map((p) => {
                const online = isUserOnline(p.last_seen_at);
                return (
                  <button
                    key={p.username}
                    type="button"
                    onClick={() => onOpenChat(p)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={p.display_name}
                        src={p.avatar_url}
                        size="md"
                        online={online}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{p.display_name}</span>
                          {p.phone_verified ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Pending
                            </span>
                          )}
                          <span className="text-xs font-normal text-slate-400">
                            @{p.username}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {p.phone || p.bio}
                        </p>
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
      )}
    </div>
  );
};
