import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  ImagePlus,
  Loader2,
  Phone,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { CallType, ChatMessage, UserProfile } from '../types';
import {
  formatRelativeTime,
  formatTimeShort,
  isUserOnline,
} from '../utils/username';

interface ChatRoomProps {
  myUsername: string;
  peer: UserProfile;
  messages: ChatMessage[];
  onBack: () => void;
  onSendText: (text: string) => Promise<void>;
  onSendMedia: (file: File, caption: string) => Promise<void>;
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
  onDeleteForEveryone,
  onStartCall,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<{
    file: File;
    previewUrl: string;
    isVideo: boolean;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);

    if (pendingMedia) {
      setSending(true);
      try {
        await onSendMedia(pendingMedia.file, text.trim());
        URL.revokeObjectURL(pendingMedia.previewUrl);
        setPendingMedia(null);
        setText('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send media.');
      } finally {
        setSending(false);
      }
      return;
    }

    if (!text.trim()) return;
    setSending(true);
    try {
      await onSendText(text.trim());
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
          <div className="w-10 h-10 rounded-full bg-emerald-600 font-bold text-base flex items-center justify-center shrink-0">
            {peer.display_name.slice(0, 1).toUpperCase()}
          </div>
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
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {messages.length === 0 ? (
          <div className="bg-white/85 backdrop-blur rounded-2xl p-4 text-center text-xs text-slate-600 max-w-xs mx-auto mt-8 shadow-xs">
            Say hello to <strong>{peer.display_name}</strong> (@{peer.username})!
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_username === myUsername;
            const isDeleted =
              Boolean(m.deleted_for_everyone) ||
              m.body === '🚫 This message was deleted';

            return (
              <div
                key={m.id}
                className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`group relative max-w-[82%] rounded-2xl px-3 py-2 shadow-xs space-y-1.5 ${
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

                      {m.body && (
                        <p className="text-sm whitespace-pre-wrap break-words leading-snug">
                          {m.body}
                        </p>
                      )}
                    </>
                  )}

                  <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
                    {mine && !isDeleted && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(m.id)}
                        className="p-0.5 rounded hover:bg-black/10 text-slate-500 hover:text-rose-600"
                        aria-label="Delete message"
                        title="Delete for everyone"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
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

      {/* Media Preview Bar */}
      {pendingMedia && (
        <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {pendingMedia.isVideo ? (
              <video
                src={pendingMedia.previewUrl}
                className="w-12 h-12 rounded-lg object-cover bg-black"
              />
            ) : (
              <img
                src={pendingMedia.previewUrl}
                alt="Preview"
                className="w-12 h-12 rounded-lg object-cover"
              />
            )}
            <p className="text-xs truncate">
              Ready to send {pendingMedia.isVideo ? 'video' : 'image'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              URL.revokeObjectURL(pendingMedia.previewUrl);
              setPendingMedia(null);
            }}
            className="p-1.5 rounded-full hover:bg-white/10"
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
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              setPendingMedia({
                file,
                previewUrl: URL.createObjectURL(file),
                isVideo: file.type.startsWith('video/'),
              });
            }
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="p-2.5 rounded-full bg-white text-slate-600 hover:text-emerald-700 shadow-xs shrink-0"
          aria-label="Attach image or video"
        >
          <ImagePlus className="w-5 h-5" />
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={pendingMedia ? 'Add a caption...' : 'Message...'}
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

      {/* Confirm Delete for Everyone Modal */}
      {confirmDeleteId && (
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
                onClick={() => setConfirmDeleteId(null)}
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
                    await onDeleteForEveryone(confirmDeleteId);
                    setConfirmDeleteId(null);
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : 'Delete failed.',
                    );
                    setConfirmDeleteId(null);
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
