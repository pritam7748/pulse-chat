import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  Contact2,
  Copy,
  Download,
  FileText,
  Film,
  Image,
  Loader2,
  Mic,
  Paperclip,
  Phone,
  Reply,
  Send,
  ShieldCheck,
  Smile,
  Smartphone,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { pickDeviceContact } from '../services/contactsPicker';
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
import { EmojiPicker } from './EmojiPicker';
import { VoiceBubble } from './VoiceBubble';

export interface ReplyTarget {
  id: string;
  senderUsername: string;
  preview: string;
}

export interface ContactSharePayload {
  name: string;
  phone: string;
  username?: string;
}

interface ChatRoomProps {
  myUsername: string;
  peer: UserProfile;
  knownProfiles: UserProfile[];
  messages: ChatMessage[];
  peerActivity?: 'typing' | 'recording' | null;
  isBlocked?: boolean;
  onToggleBlock?: () => void;
  onBack: () => void;
  onTypingChange: (state: 'typing' | 'recording' | 'idle') => void;
  onSendText: (text: string, replyTo?: ReplyTarget | null) => Promise<void>;
  onSendMedia: (
    file: File,
    caption: string,
    replyTo?: ReplyTarget | null,
  ) => Promise<void>;
  onSendVoice: (
    file: File,
    durationSec: number,
    replyTo?: ReplyTarget | null,
  ) => Promise<void>;
  onSendContact: (
    contact: ContactSharePayload,
    replyTo?: ReplyTarget | null,
  ) => Promise<void>;
  onDeleteForMe: (messageId: string) => Promise<void>;
  onDeleteForEveryone: (messageId: string) => Promise<void>;
  onStartCall: (peer: UserProfile, callType: CallType) => void;
  onOpenContactChat?: (username: string) => Promise<void>;
}

function formatSeenFull(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return formatTimeShort(iso);
  }
}

export const ChatRoom: React.FC<ChatRoomProps> = ({
  myUsername,
  peer,
  knownProfiles,
  messages,
  peerActivity,
  isBlocked = false,
  onToggleBlock,
  onBack,
  onTypingChange,
  onSendText,
  onSendMedia,
  onSendVoice,
  onSendContact,
  onDeleteForMe,
  onDeleteForEveryone,
  onStartCall,
  onOpenContactChat,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [peerProfileOpen, setPeerProfileOpen] = useState(false);

  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [actionMsg, setActionMsg] = useState<ChatMessage | null>(null);
  const [confirmDeleteAllId, setConfirmDeleteAllId] = useState<string | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactUsername, setContactUsername] = useState('');
  const [contactPickerError, setContactPickerError] = useState<string | null>(
    null,
  );

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const [pendingMedia, setPendingMedia] = useState<{
    file: File;
    previewUrl: string;
    kind: 'image' | 'video' | 'document';
  } | null>(null);

  // Swipe-to-reply visual offset
  const [swipeState, setSwipeState] = useState<{
    id: string;
    offset: number;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const msgRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const lastTypingEmitRef = useRef<number>(0);
  const onTypingChangeRef = useRef(onTypingChange);
  onTypingChangeRef.current = onTypingChange;
  const edgeSwipeRef = useRef<{ startX: number; startY: number } | null>(null);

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
  }, [messages.length, peerActivity]);

  // Handle Android hardware back button / custom back dispatch gracefully
  useEffect(() => {
    const onBackEvent = () => {
      if (previewImage) {
        setPreviewImage(null);
        return;
      }
      if (peerProfileOpen) {
        setPeerProfileOpen(false);
        return;
      }
      if (confirmDeleteAllId) {
        setConfirmDeleteAllId(null);
        return;
      }
      if (actionMsg) {
        setActionMsg(null);
        return;
      }
      if (contactModalOpen) {
        setContactModalOpen(false);
        return;
      }
      if (emojiOpen) {
        setEmojiOpen(false);
        return;
      }
      if (attachMenuOpen) {
        setAttachMenuOpen(false);
        return;
      }
      onBack();
    };
    window.addEventListener('pulsechat:back', onBackEvent);
    return () => window.removeEventListener('pulsechat:back', onBackEvent);
  }, [
    previewImage,
    peerProfileOpen,
    confirmDeleteAllId,
    actionMsg,
    contactModalOpen,
    emojiOpen,
    attachMenuOpen,
    onBack,
  ]);

  // Clean up recorder ONLY when ChatRoom unmounts
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current?.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      onTypingChangeRef.current('idle');
    };
  }, []);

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

  const emitTyping = (val: string) => {
    if (!val.trim()) {
      onTypingChange('idle');
      return;
    }
    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1400) {
      lastTypingEmitRef.current = now;
      onTypingChange('typing');
    }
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

  const startVoiceRecording = async () => {
    if (recording || sending) return;
    setError(null);
    setAttachMenuOpen(false);
    setEmojiOpen(false);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not supported on this device/browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start(200);
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      onTypingChange('recording');
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 300);
    } catch {
      setError('Microphone permission is required for voice messages.');
    }
  };

  const cancelVoiceRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state === 'recording') {
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordStreamRef.current = null;
    recordChunksRef.current = [];
    setRecording(false);
    setRecordSeconds(0);
    onTypingChange('idle');
  };

  const finishAndSendVoice = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const durationSec = Math.max(
      1,
      Math.round((Date.now() - recordStartRef.current) / 1000),
    );
    const currentReply = replyTo;

    rec.onstop = () => {
      const mime = rec.mimeType || 'audio/webm';
      const blob = new Blob(recordChunksRef.current, { type: mime });
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
      recordChunksRef.current = [];
      mediaRecorderRef.current = null;
      setRecording(false);
      setRecordSeconds(0);
      onTypingChange('idle');

      if (blob.size < 400) return;
      const ext = mime.includes('mp4') ? 'm4a' : 'webm';
      const file = new File([blob], `voice_${Date.now()}.${ext}`, {
        type: mime,
      });
      setSending(true);
      void onSendVoice(file, durationSec, currentReply)
        .then(() => {
          setReplyTo(null);
        })
        .catch((err) => {
          setError(
            err instanceof Error ? err.message : 'Failed to send voice SMS.',
          );
        })
        .finally(() => setSending(false));
    };

    try {
      rec.stop();
    } catch {
      cancelVoiceRecording();
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);
    setAttachMenuOpen(false);
    setEmojiOpen(false);
    onTypingChange('idle');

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

  const lastSeenOutgoingId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (
        m.sender_username === myUsername &&
        Boolean(m.read_at) &&
        !m.deleted_for_everyone &&
        m.body !== '🚫 This message was deleted'
      ) {
        return m.id;
      }
    }
    return null;
  }, [messages, myUsername]);

  const sharedPhotos = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.kind === 'image' &&
          Boolean(m.media_url) &&
          !m.deleted_for_everyone,
      ),
    [messages],
  );

  const online = isUserOnline(peer.last_seen_at);

  return (
    <div
      className="fixed inset-0 z-40 bg-[#efeae2] flex flex-col"
      onTouchStart={(e) => {
        const t = e.touches[0];
        if (t && t.clientX < 28) {
          edgeSwipeRef.current = { startX: t.clientX, startY: t.clientY };
        } else {
          edgeSwipeRef.current = null;
        }
      }}
      onTouchEnd={(e) => {
        const start = edgeSwipeRef.current;
        edgeSwipeRef.current = null;
        const t = e.changedTouches[0];
        if (!start || !t) return;
        const dx = t.clientX - start.startX;
        const dy = Math.abs(t.clientY - start.startY);
        if (dx > 85 && dy < 60) {
          onBack();
        }
      }}
    >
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

          <button
            type="button"
            onClick={() => setPeerProfileOpen(true)}
            className="flex items-center gap-2.5 min-w-0 text-left rounded-xl px-1 py-0.5 hover:bg-white/10 transition"
          >
            <Avatar
              name={peer.display_name}
              src={peer.avatar_url}
              size="md"
              online={online}
            />
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{peer.display_name}</p>
              <p className="text-[11px] truncate">
                {peerActivity === 'recording' ? (
                  <span className="text-emerald-300 font-semibold animate-pulse">
                    recording voice...
                  </span>
                ) : peerActivity === 'typing' ? (
                  <span className="text-emerald-300 font-semibold animate-pulse">
                    typing...
                  </span>
                ) : (
                  <span className="text-emerald-200">
                    @{peer.username} ·{' '}
                    {online
                      ? 'Online'
                      : `Last seen ${formatRelativeTime(peer.last_seen_at)}`}
                  </span>
                )}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isBlocked}
            onClick={() => onStartCall(peer, 'video')}
            className="p-2.5 rounded-full hover:bg-white/15 active:bg-white/25 disabled:opacity-40"
            aria-label="Video Call"
          >
            <Video className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={isBlocked}
            onClick={() => onStartCall(peer, 'audio')}
            className="p-2.5 rounded-full hover:bg-white/15 active:bg-white/25 disabled:opacity-40"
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
          if (emojiOpen) setEmojiOpen(false);
        }}
      >
        {messages.length === 0 ? (
          <div className="bg-white/85 backdrop-blur rounded-2xl p-4 text-center text-xs text-slate-600 max-w-xs mx-auto mt-8 shadow-xs">
            Say hello to <strong>{peer.display_name}</strong> (@{peer.username})!
            <p className="text-[11px] text-slate-400 mt-1">
              Swipe right on any SMS to reply · Long-press for Delete / Reply /
              Seen time.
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
            const showSeenTime = mine && m.id === lastSeenOutgoingId && m.read_at;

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
                  if (!t || t.clientX < 28) return;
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
                  className={`relative max-w-[82%] rounded-2xl px-3 py-2 shadow-xs space-y-1.5 select-none transition-transform duration-75 ${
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

                      {m.kind === 'audio' && m.media_url && (
                        <VoiceBubble
                          src={m.media_url}
                          durationSec={m.audio_duration}
                          mine={mine}
                        />
                      )}

                      {m.kind === 'contact' && (
                        <div className="min-w-[215px] rounded-xl bg-black/5 border border-black/10 p-2.5 space-y-2">
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              name={m.contact_name || m.contact_username || 'C'}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {m.contact_name || 'Contact'}
                              </p>
                              {m.contact_username && (
                                <p className="text-[11px] text-emerald-700 font-semibold truncate">
                                  @{m.contact_username}
                                </p>
                              )}
                              {m.contact_phone && (
                                <p className="text-[11px] text-slate-600 truncate">
                                  {m.contact_phone}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-1.5 pt-1 border-t border-black/10">
                            {m.contact_username && onOpenContactChat && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onOpenContactChat(m.contact_username!)
                                }
                                className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                              >
                                Message
                              </button>
                            )}
                            {m.contact_phone && (
                              <a
                                href={`tel:${m.contact_phone}`}
                                className="flex-1 py-1.5 rounded-lg bg-white text-slate-800 border border-slate-200 text-[11px] font-bold text-center"
                              >
                                Call
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void navigator.clipboard?.writeText(
                                  m.contact_phone ||
                                    (m.contact_username
                                      ? `@${m.contact_username}`
                                      : m.contact_name || ''),
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-[11px] font-semibold"
                            >
                              Copy
                            </button>
                          </div>
                        </div>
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

                  <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500">
                    {showSeenTime && (
                      <span className="text-sky-700 font-semibold mr-1">
                        Seen {formatTimeShort(m.read_at!)}
                      </span>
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

        {peerActivity && (
          <div className="flex justify-start">
            <div className="bg-white rounded-2xl rounded-tl-xs px-3.5 py-2 shadow-xs flex items-center gap-1.5 text-xs text-slate-500">
              {peerActivity === 'recording' ? (
                <>
                  <Mic className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                  <span>Recording voice...</span>
                </>
              ) : (
                <div className="flex items-center gap-1 py-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:0.3s]" />
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Attachment Type Picker Sheet */}
      {attachMenuOpen && (
        <div className="bg-white border-t border-slate-200 px-3 py-3 grid grid-cols-4 gap-2 shadow-md">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-purple-600 text-white flex items-center justify-center shadow-sm">
              <Image className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-slate-700">
              Photo
            </span>
          </button>

          <button
            type="button"
            onClick={() => videoInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-sm">
              <Film className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-slate-700">
              Video
            </span>
          </button>

          <button
            type="button"
            onClick={() => docInputRef.current?.click()}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-slate-700">
              Document
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAttachMenuOpen(false);
              setContactModalOpen(true);
            }}
            className="flex flex-col items-center gap-1.5 py-2 rounded-2xl hover:bg-slate-50"
          >
            <span className="w-11 h-11 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-sm">
              <Contact2 className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-slate-700">
              Contact
            </span>
          </button>
        </div>
      )}

      {/* Built-in Emoji Library */}
      {emojiOpen && (
        <EmojiPicker
          onSelect={(emoji) => {
            const next = text + emoji;
            setText(next);
            emitTyping(next);
          }}
        />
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
                    ? 'Auto-compressed photo · fast upload'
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

      {/* Composer / Blocked / Voice Recorder Bar */}
      {isBlocked ? (
        <div className="bg-slate-900 text-white px-4 py-3 safe-bottom flex items-center justify-between gap-3 border-t border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <Ban className="w-4 h-4 text-rose-400 shrink-0" />
            <p className="text-xs truncate">
              You blocked <strong>@{peer.username}</strong>. Messages &amp; calls
              are disabled.
            </p>
          </div>
          {onToggleBlock && (
            <button
              type="button"
              onClick={onToggleBlock}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold shrink-0"
            >
              Unblock
            </button>
          )}
        </div>
      ) : recording ? (
        <div className="bg-[#f0f2f5] px-3 py-2 safe-bottom flex items-center justify-between gap-3 border-t border-slate-200">
          <button
            type="button"
            onClick={cancelVoiceRecording}
            className="p-2.5 rounded-full bg-rose-100 text-rose-700 hover:bg-rose-200 shrink-0"
            aria-label="Cancel voice message"
          >
            <Trash2 className="w-5 h-5" />
          </button>
          <div className="flex-1 flex items-center gap-2 bg-white px-4 py-2.5 rounded-full border border-rose-200">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
            <span className="text-sm font-bold text-slate-800">
              {Math.floor(recordSeconds / 60)}:
              {String(recordSeconds % 60).padStart(2, '0')}
            </span>
            <span className="text-xs text-slate-500">Recording voice...</span>
          </div>
          <button
            type="button"
            onClick={finishAndSendVoice}
            className="p-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shrink-0"
            aria-label="Send voice message"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSend(e)}
          className="bg-[#f0f2f5] px-2.5 py-2 safe-bottom flex items-center gap-1.5 border-t border-slate-200"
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
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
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
            onClick={() => {
              setEmojiOpen(false);
              setAttachMenuOpen((prev) => !prev);
            }}
            className={`p-2.5 rounded-full shadow-xs shrink-0 transition ${
              attachMenuOpen
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 hover:text-emerald-700'
            }`}
            aria-label="Attach photo, video, document, or contact"
          >
            <Paperclip className="w-5 h-5" />
          </button>

          <div className="flex-1 flex items-center bg-white border border-slate-200 rounded-full pl-2 pr-3 focus-within:ring-2 focus-within:ring-emerald-500">
            <button
              type="button"
              onClick={() => {
                setAttachMenuOpen(false);
                setEmojiOpen((prev) => !prev);
              }}
              className={`p-1.5 rounded-full shrink-0 transition ${
                emojiOpen
                  ? 'text-emerald-600'
                  : 'text-slate-500 hover:text-emerald-600'
              }`}
              aria-label="Emoji picker"
            >
              <Smile className="w-5 h-5" />
            </button>
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                emitTyping(e.target.value);
              }}
              onFocus={() => setAttachMenuOpen(false)}
              onBlur={() => onTypingChange('idle')}
              placeholder={
                pendingMedia
                  ? 'Add a caption...'
                  : replyTo
                    ? `Reply to @${replyTo.senderUsername}...`
                    : 'Message...'
              }
              className="flex-1 px-2 py-2.5 bg-transparent text-sm focus:outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => {
                setAttachMenuOpen(false);
                setEmojiOpen(false);
                cameraInputRef.current?.click();
              }}
              className="p-1.5 rounded-full text-slate-500 hover:text-emerald-600 shrink-0 transition"
              aria-label="Open camera to capture photo"
              title="Take Photo"
            >
              <Camera className="w-5 h-5" />
            </button>
          </div>

          {text.trim() || pendingMedia ? (
            <button
              type="submit"
              disabled={sending}
              className="p-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50 shrink-0"
              aria-label="Send"
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={sending}
              onClick={() => void startVoiceRecording()}
              className="p-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50 shrink-0"
              aria-label="Record voice message"
              title="Send Voice SMS"
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>
          )}
        </form>
      )}

      {/* Peer Profile Details Modal */}
      {peerProfileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setPeerProfileOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-700">Contact Info</h3>
              <button
                type="button"
                onClick={() => setPeerProfileOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col items-center text-center space-y-2">
              <button
                type="button"
                onClick={() => {
                  if (peer.avatar_url) setPreviewImage(peer.avatar_url);
                }}
                className={peer.avatar_url ? 'cursor-zoom-in' : 'cursor-default'}
              >
                <Avatar
                  name={peer.display_name}
                  src={peer.avatar_url}
                  size="xl"
                  online={online}
                />
              </button>
              <div>
                <p className="text-lg font-extrabold text-slate-900 flex items-center justify-center gap-1.5">
                  <span>{peer.display_name}</span>
                  {peer.phone_verified && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  )}
                </p>
                <p className="text-xs font-semibold text-emerald-700">
                  @{peer.username}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {online
                    ? 'Online now'
                    : `Last seen ${formatRelativeTime(peer.last_seen_at)}`}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPeerProfileOpen(false);
                  onStartCall(peer, 'audio');
                }}
                className="py-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Audio Call</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPeerProfileOpen(false);
                  onStartCall(peer, 'video');
                }}
                className="py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Video Call</span>
              </button>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 space-y-2 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">
                  About
                </p>
                <p className="text-slate-800 mt-0.5">
                  {peer.bio || 'Hey there! I am using PulseChat.'}
                </p>
              </div>
              {peer.phone && (
                <div className="pt-2 border-t border-slate-200/70">
                  <p className="text-[10px] font-bold uppercase text-slate-400">
                    Phone
                  </p>
                  <p className="text-slate-800 font-medium mt-0.5">
                    {peer.phone}
                  </p>
                </div>
              )}
            </div>

            {sharedPhotos.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500">
                  Shared Photos ({sharedPhotos.length})
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {sharedPhotos.slice(-8).map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setPreviewImage(photo.media_url)}
                      className="w-14 h-14 rounded-xl overflow-hidden shrink-0 border border-slate-200"
                    >
                      <img
                        src={photo.media_url}
                        alt="Shared"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onToggleBlock && (
              <button
                type="button"
                onClick={() => {
                  onToggleBlock();
                  setPeerProfileOpen(false);
                }}
                className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border ${
                  isBlocked
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {isBlocked ? (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Unblock @{peer.username}</span>
                  </>
                ) : (
                  <>
                    <Ban className="w-4 h-4" />
                    <span>Block @{peer.username}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Share Contact Modal */}
      {contactModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setContactModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-600" />
                <span>Share Contact</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setContactPickerError(null);
                  setContactModalOpen(false);
                }}
                className="p-1.5 rounded-full hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={sending}
              onClick={async () => {
                setContactPickerError(null);
                try {
                  const picked = await pickDeviceContact();
                  if (!picked) return;
                  setSending(true);
                  await onSendContact(
                    { name: picked.name, phone: picked.phone },
                    replyTo,
                  );
                  setReplyTo(null);
                  setContactModalOpen(false);
                } catch (err) {
                  setContactPickerError(
                    err instanceof Error
                      ? err.message
                      : 'Unable to open phone contacts.',
                  );
                } finally {
                  setSending(false);
                }
              }}
              className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
            >
              <Smartphone className="w-4 h-4" />
              <span>Pick from Phone Contacts</span>
            </button>

            {contactPickerError && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {contactPickerError}
              </p>
            )}

            {knownProfiles.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500">
                  PulseChat Contacts (1-Tap Send)
                </p>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-2xl">
                  {knownProfiles
                    .filter((p) => p.username !== myUsername)
                    .map((p) => (
                      <button
                        key={p.username}
                        type="button"
                        disabled={sending}
                        onClick={async () => {
                          setSending(true);
                          try {
                            await onSendContact(
                              {
                                name: p.display_name,
                                phone: p.phone || '',
                                username: p.username,
                              },
                              replyTo,
                            );
                            setReplyTo(null);
                            setContactModalOpen(false);
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : 'Failed to share contact.',
                            );
                          } finally {
                            setSending(false);
                          }
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar
                            name={p.display_name}
                            src={p.avatar_url}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {p.display_name}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              @{p.username} {p.phone ? `· ${p.phone}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                          Share
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}

            <form
              className="space-y-2.5 pt-1 border-t border-slate-100"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!contactName.trim() && !contactPhone.trim()) return;
                setSending(true);
                try {
                  await onSendContact(
                    {
                      name: contactName.trim() || contactUsername.trim() || 'Contact',
                      phone: contactPhone.trim(),
                      username: contactUsername
                        .trim()
                        .replace(/^@+/, '')
                        .toLowerCase() || undefined,
                    },
                    replyTo,
                  );
                  setContactName('');
                  setContactPhone('');
                  setContactUsername('');
                  setReplyTo(null);
                  setContactModalOpen(false);
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Failed to share contact.',
                  );
                } finally {
                  setSending(false);
                }
              }}
            >
              <p className="text-[11px] font-bold text-slate-500">
                Or Enter Any Contact
              </p>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Contact Name *"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Phone Number (e.g. +919876543210)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <input
                type="text"
                value={contactUsername}
                onChange={(e) => setContactUsername(e.target.value)}
                placeholder="@username (optional)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                type="submit"
                disabled={sending || !contactName.trim()}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
              >
                {sending ? 'Sending...' : 'Send Contact Card'}
              </button>
            </form>
          </div>
        </div>
      )}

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
            <div className="px-2 py-1.5 border-b border-slate-100 space-y-0.5">
              <p className="text-[11px] font-bold text-emerald-700">
                @{actionMsg.sender_username} ·{' '}
                {formatTimeShort(actionMsg.created_at)}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {summarizeMessagePreview(actionMsg)}
              </p>
              {actionMsg.sender_username === myUsername && (
                <p className="text-[11px] text-sky-700 font-semibold flex items-center gap-1 pt-0.5">
                  {actionMsg.read_at ? (
                    <>
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Seen · {formatSeenFull(actionMsg.read_at)}</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5 text-slate-400" />
                      <span className="text-slate-500">
                        Delivered · Not seen yet
                      </span>
                    </>
                  )}
                </p>
              )}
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
