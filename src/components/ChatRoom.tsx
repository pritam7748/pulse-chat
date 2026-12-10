import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Copy,
  Download,
  FileText,
  Film,
  Image,
  Loader2,
  Paperclip,
  Phone,
  Reply,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { CallType, ChatMessage, UserProfile } from '../types';
import {
  formatFileSize,
  summarizeMessagePreview,
} from '../utils/messageCodec';
import {
  formatRelativeTime,
  formatTimeShort,
  isUserOnline,
} from '../utils/username';
import { Avatar } from './Avatar';

export interface ReplyTarget {
  id: string;
  senderUsername: string;
  preview: string;
}

interface ChatRoomProps {
  myUsername: string;
  peer: UserProfile;
  messages: ChatMessage[];
  onBack: () => void;
  onSendText: (text: string, replyTo?: ReplyTarget | null) => Promise<void>;
  onSendMedia: (
    file: File,
    caption: string,
    replyTo?: ReplyTarget | null,
  ) => Promise<void>;
  onDeleteForMe: (messageId: string) => Promise<void>;
  onDeleteForEveryone: (messageId: string) => Promise<void>;
  onStartCall: (peer: UserProfile, callType: CallType) => void;
}

export const ChatRoom: React.FC<ChatRoomProps> = ({
  myUsername,
  peer,
  messages,
  onBack,
  onSendText,
  onSendMedia,
  onDeleteForMe,
  onDeleteForEveryone,
  onStartCall,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [actionMsg, setActionMsg] = useState<ChatMessage | null>(null);
  const [confirmDeleteAllId, setConfirmDeleteAllId] = useState<string | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<{
    file: File;
    previewUrl: string;
    kind: 'image' | 'video' | 'document';
  } | null>(null);

  // Swipe-to-reply visual offset for active message
  const [swipeState, setSwipeState] = useState<{
    id: string;
    offset: number;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const msgRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const gestureRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    swiping: boolean;
    longPressTriggered: boolean;
    timer: number | null;
  } | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const clearGestureTimer = () => {
    if (gestureRef.current?.timer) {
      window.clearTimeout(gestureRef.current.timer);
      gestureRef.current.timer = null;
    }
  };

  const triggerReply = (msg: ChatMessage) => {
    setReplyTo({
      id: msg.id,
      senderUsername: msg.sender_username,
      preview: summarizeMessagePreview(msg),
    });
    setActionMsg(null);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const scrollToMessage = (id?: string | null) => {
    if (!id) return;
    const el = msgRefs.current.get(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(id);
    window.setTimeout(() => setHighlightedId(null), 1300);
  };

  const handlePickFile = (
    file: File | undefined,
    forcedKind?: 'image' | 'video' | 'document',
  ) => {
    setAttachMenuOpen(false);
    if (!file) return;
    const detected: 'image' | 'video' | 'document' =
      forcedKind ??
      (file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('image/')
          ? 'image'
          : 'document');
    setPendingMedia({
      file,
      previewUrl: detected === 'document' ? '' : URL.createObjectURL(file),
      kind: detected,
    });
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);
    setAttachMenuOpen(false);

    if (pendingMedia) {
      setSending(true);
      try {
        await onSendMedia(pendingMedia.file, text.trim(), replyTo);
        if (pendingMedia.previewUrl) {
          URL.revokeObjectURL(pendingMedia.previewUrl);
        }
        setPendingMedia(null);
        setReplyTo(null);
        setText('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send file.');
      } finally {
        setSending(false);
      }
      return;
    }

    if (!text.trim()) return;
    setSending(true);
    try {
      await onSendText(text.trim(), replyTo);
      setReplyTo(null);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const online = isUserOnline(peer.last_seen_at);

  return (
    <div className="fixed inset-0 z-40 bg-[#efeae2] flex flex-col">
      {/* Header */}
      <header className="bg-emerald-900 text-white px-3 py-2.5 safe-top shadow-sm flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-full hover:bg-white/10 shrink-0"
            aria-label="Back to chats"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <Avatar
            name={peer.display_name}
            src={peer.avatar_url}
            size="md"
            online={online}
          />
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{peer.display_name}</p>
            <p className="text-[11px] text-emerald-200 truncate">
              @{peer.username} ·{' '}
              {online
                ? 'Online'
                : `Last seen ${formatRelativeTime(peer.last_seen_at)}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onStartCall(peer, 'video')}
            className="p-2.5 rounded-full hover:bg-white/15 active:bg-white/25"
            aria-label="Video Call"
          >
            <Video className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall(peer, 'audio')}
            className="p-2.5 rounded-full hover:bg-white/15 active:bg-white/25"
            aria-label="Audio Call"
          >
            <Phone className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Messages Area */}
      <div
        className="flex-1 overflow-y-auto px-3 py-3 space-y-2"
        onClick={() => {
          if (attachMenuOpen) setAttachMenuOpen(false);
        }}
      >
        {messages.length === 0 ? (
          <div className="bg-white/85 backdrop-blur rounded-2xl p-4 text-center text-xs text-slate-600 max-w-xs mx-auto mt-8 shadow-xs">
            Say hello to <strong>{peer.display_name}</strong> (@{peer.username})!
            <p className="text-[11px] text-slate-400 mt-1">
              Tip: Swipe right on any message to reply, or press &amp; hold for options.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_username === myUsername;
            const isDeleted =
              Boolean(m.deleted_for_everyone) ||
              m.body === '🚫 This message was deleted';
            const swipeOffset = swipeState?.id === m.id ? swipeState.offset : 0;
            const isHighlighted = highlightedId === m.id;

            return (
              <div
                key={m.id}
                ref={(el) => {
                  if (el) msgRefs.current.set(m.id, el);
                  else msgRefs.current.delete(m.id);
                }}
                className={`relative flex items-center touch-pan-y transition-colors rounded-xl ${
                  mine ? 'justify-end' : 'justify-start'
                } ${isHighlighted ? 'bg-emerald-400/25' : ''}`}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (!t) return;
                  clearGestureTimer();
                  const timer = window.setTimeout(() => {
                    if (gestureRef.current?.id === m.id) {
                      gestureRef.current.longPressTriggered = true;
                      setSwipeState(null);
                      setActionMsg(m);
                    }
                  }, 480);
                  gestureRef.current = {
                    id: m.id,
                    startX: t.clientX,
                    startY: t.clientY,
                    swiping: false,
                    longPressTriggered: false,
                    timer,
                  };
                }}
                onTouchMove={(e) => {
                  const g = gestureRef.current;
                  const t = e.touches[0];
                  if (!g || g.id !== m.id || !t) return;
                  const dx = t.clientX - g.startX;
                  const dy = Math.abs(t.clientY - g.startY);
                  if (Math.abs(dx) > 10 || dy > 10) {
                    clearGestureTimer();
                  }
                  if (!isDeleted && dx > 12 && dx > dy * 1.3) {
                    g.swiping = true;
                    setSwipeState({
                      id: m.id,
                      offset: Math.min(72, dx),
                    });
                  }
                }}
                onTouchEnd={() => {
                  clearGestureTimer();
                  const g = gestureRef.current;
                  if (
                    g &&
                    g.id === m.id &&
                    g.swiping &&
                    swipeState?.id === m.id &&
                    swipeState.offset >= 46 &&
                    !isDeleted
                  ) {
                    triggerReply(m);
                  }
                  gestureRef.current = null;
                  setSwipeState(null);
                }}
                onTouchCancel={() => {
                  clearGestureTimer();
                  gestureRef.current = null;
                  setSwipeState(null);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setActionMsg(m);
                }}
              >
                {swipeOffset > 8 && (
                  <div
                    className="absolute left-2 flex items-center justify-center w-8 h-8 rounded-full bg-emerald-600/90 text-white shadow-sm"
                    style={{
                      opacity: Math.min(1, swipeOffset / 46),
                    }}
                  >
                    <Reply className="w-4 h-4" />
                  </div>
                )}

                <div
                  style={{
                    transform: swipeOffset
                      ? `translateX(${swipeOffset}px)`
                      : undefined,
                  }}
                  className={`group relative max-w-[82%] rounded-2xl px-3 py-2 shadow-xs space-y-1.5 select-none transition-transform duration-75 ${
                    mine
                      ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-xs'
                      : 'bg-white text-slate-900 rounded-tl-xs'
                  }`}
                >
                  {isDeleted ? (
                    <p className="text-xs italic text-slate-500 flex items-center gap-1.5 py-0.5">
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>This message was deleted</span>
                    </p>
                  ) : (
                    <>
                      {(m.reply_preview || m.reply_sender) && (
                        <button
                          type="button"
                          onClick={() => scrollToMessage(m.reply_to_id)}
                          className="w-full text-left border-l-4 border-emerald-600 bg-black/5 rounded-lg px-2.5 py-1.5"
                        >
                          <p className="text-[11px] font-bold text-emerald-800 truncate">
                            @{m.reply_sender || 'user'}
                          </p>
                          <p className="text-xs text-slate-600 truncate">
                            {m.reply_preview || 'Message'}
                          </p>
                        </button>
                      )}

                      {m.kind === 'image' && m.media_url && (
                        <button
                          type="button"
                          onClick={() => setPreviewImage(m.media_url)}
                          className="block overflow-hidden rounded-xl"
                        >
                          <img
                            src={m.media_url}
                            alt={m.body || 'Shared photo'}
                            className="max-h-64 w-auto rounded-xl object-cover"
                          />
                        </button>
                      )}

                      {m.kind === 'video' && m.media_url && (
                        <video
                          src={m.media_url}
                          controls
                          playsInline
                          className="max-h-64 w-full rounded-xl bg-black"
                        />
                      )}

                      {m.kind === 'document' && m.media_url && (
                        <a
                          href={m.media_url}
                          download={m.file_name || 'document'}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2.5 p-2.5 rounded-xl bg-black/5 hover:bg-black/10 border border-black/10 transition"
                        >
                          <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {m.file_name || 'Document'}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formatFileSize(m.file_size) || 'Tap to open'}
                            </p>
                          </div>
                          <Download className="w-4 h-4 text-emerald-700 shrink-0" />
                        </a>
                      )}

                      {m.body && (
                        <p className="text-sm whitespace-pre-wrap break-words leading-snug select-text">
                          {m.body}
                        </p>
                      )}
                    </>
                  )}

                  <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
                    {!isDeleted && (
                      <button
                        type="button"
                        onClick={() => triggerReply(m)}
                        className="p-0.5 rounded hover:bg-black/10 text-slate-500 hover:text-emerald-700 opacity-75 group-hover:opacity-100"
                        aria-label="Reply"
                        title="Reply"
                      >
                        <Reply className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActionMsg(m)}
                      className="p-0.5 rounded hover:bg-black/10 text-slate-500 hover:text-rose-600 opacity-75 group-hover:opacity-100"
                      aria-label="Message options"
                      title="Delete / Options"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <span>{formatTimeShort(m.created_at)}</span>
                    {mine &&
                      !isDeleted &&
                      (m.read_at ? (
                        <CheckCheck className="w-3.5 h-3.5 text-sky-600" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-slate-400" />
                      ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Attachment Type Picker Sheet */}
      {attachMenuOpen && (
        <div className="bg-white border-t border-slate-200 px-4 py-3 grid grid-cols-3 gap-3 shadow-md">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-purple-600 text-white flex items-center justify-center shadow-sm">
              <Image className="w-5 h-5" />
            </span>
            <span className="text-xs font-semibold text-slate-700">Photo</span>
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-sm">
              <Film className="w-5 h-5" />
            </span>
            <span className="text-xs font-semibold text-slate-700">Video</span>
          </button>

          <button
            type="button"
            onClick={() => docInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-xs font-semibold text-slate-700">
              Document
            </span>
          </button>
        </div>
      )}

      {/* Reply Bar */}
      {replyTo && (
        <div className="bg-white border-t border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
          <div className="border-l-4 border-emerald-600 pl-2.5 min-w-0">
            <p className="text-[11px] font-bold text-emerald-800 truncate">
              Replying to @{replyTo.senderUsername}
            </p>
            <p className="text-xs text-slate-600 truncate">{replyTo.preview}</p>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 shrink-0"
            aria-label="Cancel reply"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Media / Document Preview Bar */}
      {pendingMedia && (
        <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {pendingMedia.kind === 'video' ? (
              <video
                src={pendingMedia.previewUrl}
                className="w-12 h-12 rounded-lg object-cover bg-black shrink-0"
              />
            ) : pendingMedia.kind === 'image' ? (
              <img
                src={pendingMedia.previewUrl}
                alt="Preview"
                className="w-12 h-12 rounded-lg object-cover shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">
                {pendingMedia.file.name}
              </p>
              <p className="text-[11px] text-slate-300">
                {pendingMedia.kind === 'video'
                  ? 'Ready to send video'
                  : pendingMedia.kind === 'image'
                    ? 'Ready to send photo'
                    : `Document · ${formatFileSize(pendingMedia.file.size)}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (pendingMedia.previewUrl) {
                URL.revokeObjectURL(pendingMedia.previewUrl);
              }
              setPendingMedia(null);
            }}
            className="p-1.5 rounded-full hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-rose-600 text-white px-4 py-2 text-xs">{error}</div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="bg-[#f0f2f5] px-2.5 py-2 safe-bottom flex items-center gap-2 border-t border-slate-200"
      >
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handlePickFile(e.target.files?.[0], 'image');
            e.target.value = '';
          }}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={(e) => {
            handlePickFile(e.target.files?.[0], 'video');
            e.target.value = '';
          }}
        />
        <input
          ref={docInputRef}
          type="file"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar,.apk,application/*,audio/*,text/*"
          className="hidden"
          onChange={(e) => {
            handlePickFile(e.target.files?.[0], 'document');
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => setAttachMenuOpen((prev) => !prev)}
          className={`p-2.5 rounded-full shadow-xs shrink-0 transition ${
            attachMenuOpen
              ? 'bg-emerald-600 text-white'
              : 'bg-white text-slate-600 hover:text-emerald-700'
          }`}
          aria-label="Attach photo, video, or document"
        >
          <Paperclip className="w-5 h-5" />
        </button>

        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            pendingMedia
              ? 'Add a caption...'
              : replyTo
                ? `Reply to @${replyTo.senderUsername}...`
                : 'Message...'
          }
          className="flex-1 px-4 py-2.5 rounded-full bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />

        <button
          type="submit"
          disabled={sending || (!text.trim() && !pendingMedia)}
          className="p-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50 shrink-0"
          aria-label="Send"
        >
          {sending ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Send className="w-5 h-5" />
          )}
        </button>
      </form>

      {/* Long-Press Message Action Sheet */}
      {actionMsg && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setActionMsg(null)}
        >
          <div
            className="bg-white w-full max-w-xs rounded-3xl p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-2 py-1.5 border-b border-slate-100">
              <p className="text-[11px] font-bold text-emerald-700">
                @{actionMsg.sender_username}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {summarizeMessagePreview(actionMsg)}
              </p>
            </div>

            {!(
              Boolean(actionMsg.deleted_for_everyone) ||
              actionMsg.body === '🚫 This message was deleted'
            ) && (
              <>
                <button
                  type="button"
                  onClick={() => triggerReply(actionMsg)}
                  className="w-full py-2.5 px-3 rounded-xl hover:bg-slate-100 text-slate-800 text-sm font-semibold flex items-center gap-2.5"
                >
                  <Reply className="w-4 h-4 text-emerald-600" />
                  <span>Reply</span>
                </button>

                {actionMsg.body && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(actionMsg.body);
                      setActionMsg(null);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl hover:bg-slate-100 text-slate-800 text-sm font-semibold flex items-center gap-2.5"
                  >
                    <Copy className="w-4 h-4 text-slate-600" />
                    <span>Copy Text</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await onDeleteForMe(actionMsg.id);
                } finally {
                  setDeleting(false);
                  setActionMsg(null);
                }
              }}
              className="w-full py-2.5 px-3 rounded-xl hover:bg-rose-50 text-rose-700 text-sm font-semibold flex items-center gap-2.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete for Me</span>
            </button>

            {actionMsg.sender_username === myUsername &&
              !(
                Boolean(actionMsg.deleted_for_everyone) ||
                actionMsg.body === '🚫 This message was deleted'
              ) && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    const id = actionMsg.id;
                    setActionMsg(null);
                    setConfirmDeleteAllId(id);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 text-sm font-bold flex items-center gap-2.5"
                >
                  <Ban className="w-4 h-4" />
                  <span>Delete for Everyone</span>
                </button>
              )}

            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold mt-1"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Confirm Delete for Everyone Modal */}
      {confirmDeleteAllId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xs rounded-3xl p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">
              Delete for Everyone?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This message will be permanently removed for both you and{' '}
              <strong>@{peer.username}</strong>.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteAllId(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteForEveryone(confirmDeleteAllId);
                    setConfirmDeleteAllId(null);
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : 'Delete failed.',
                    );
                    setConfirmDeleteAllId(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                {deleting ? 'Deleting...' : 'Delete for All'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white safe-top"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewImage}
            alt="Full view"
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};
