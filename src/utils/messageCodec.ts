import type { ChatMessage, MessageKind, StatusPost, StatusPrivacy } from '../types';

const STATUS_EVERYONE_TAG = '\u200B__PCPUB__';

export function encodeStatusPrivacyText(
  value: string,
  privacy: StatusPrivacy,
): string {
  const clean = value.startsWith(STATUS_EVERYONE_TAG)
    ? value.slice(STATUS_EVERYONE_TAG.length)
    : value;
  return privacy === 'everyone' ? `${STATUS_EVERYONE_TAG}${clean}` : clean;
}

export function decodeStatusPost(raw: StatusPost): StatusPost {
  const isTextPublic = Boolean(raw.text_content?.startsWith(STATUS_EVERYONE_TAG));
  const isCaptionPublic = Boolean(raw.caption?.startsWith(STATUS_EVERYONE_TAG));
  const privacy: StatusPrivacy =
    raw.privacy ?? (isTextPublic || isCaptionPublic ? 'everyone' : 'contacts');
  return {
    ...raw,
    privacy,
    text_content: isTextPublic
      ? raw.text_content.slice(STATUS_EVERYONE_TAG.length)
      : raw.text_content,
    caption: isCaptionPublic
      ? raw.caption.slice(STATUS_EVERYONE_TAG.length)
      : raw.caption,
  };
}

const META_PREFIX = '\u200B__PCMETA__';
const META_SUFFIX = '__PCEND__\n';

interface EncodedRichMeta {
  k?: MessageKind;
  mu?: string;
  fn?: string;
  fs?: number;
  ad?: number;
  cn?: string;
  cp?: string;
  cu?: string;
  ri?: string;
  rs?: string;
  rp?: string;
}

const FALLBACK_TEXT_KINDS: MessageKind[] = ['document', 'audio', 'contact'];

export function encodeRichMessageFallback(input: {
  kind: MessageKind;
  body?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  audioDuration?: number;
  contactName?: string;
  contactPhone?: string;
  contactUsername?: string;
  replyToId?: string | null;
  replySender?: string;
  replyPreview?: string;
}): { kind: 'text' | 'image' | 'video'; body: string; mediaUrl: string } {
  const usesTextFallback = FALLBACK_TEXT_KINDS.includes(input.kind);
  const safeKind: 'text' | 'image' | 'video' = usesTextFallback
    ? 'text'
    : (input.kind as 'text' | 'image' | 'video');

  const meta: EncodedRichMeta = {};
  if (usesTextFallback) {
    meta.k = input.kind;
    if (input.mediaUrl) meta.mu = input.mediaUrl;
  }
  if (input.fileName) meta.fn = input.fileName;
  if (input.fileSize) meta.fs = input.fileSize;
  if (input.audioDuration !== undefined) meta.ad = input.audioDuration;
  if (input.contactName) meta.cn = input.contactName;
  if (input.contactPhone) meta.cp = input.contactPhone;
  if (input.contactUsername) meta.cu = input.contactUsername;
  if (input.replyToId) meta.ri = input.replyToId;
  if (input.replySender) meta.rs = input.replySender;
  if (input.replyPreview) meta.rp = input.replyPreview;

  const hasMeta = Object.keys(meta).length > 0;
  const visibleBody = input.body ?? '';
  return {
    kind: safeKind,
    body: hasMeta
      ? `${META_PREFIX}${JSON.stringify(meta)}${META_SUFFIX}${visibleBody}`
      : visibleBody,
    mediaUrl: usesTextFallback ? '' : input.mediaUrl ?? '',
  };
}

export function decodeChatMessage(raw: ChatMessage): ChatMessage {
  if (raw.body && raw.body.startsWith(META_PREFIX)) {
    const endIdx = raw.body.indexOf(META_SUFFIX);
    if (endIdx !== -1) {
      try {
        const jsonPart = raw.body.slice(META_PREFIX.length, endIdx);
        const meta = JSON.parse(jsonPart) as EncodedRichMeta;
        const cleanBody = raw.body.slice(endIdx + META_SUFFIX.length);
        return {
          ...raw,
          kind: meta.k ?? raw.kind,
          media_url: meta.mu ?? raw.media_url,
          file_name: meta.fn ?? raw.file_name,
          file_size: meta.fs ?? raw.file_size,
          audio_duration: meta.ad ?? raw.audio_duration,
          contact_name: meta.cn ?? raw.contact_name,
          contact_phone: meta.cp ?? raw.contact_phone,
          contact_username: meta.cu ?? raw.contact_username,
          reply_to_id: meta.ri ?? raw.reply_to_id,
          reply_sender: meta.rs ?? raw.reply_sender,
          reply_preview: meta.rp ?? raw.reply_preview,
          body: cleanBody,
        };
      } catch {
        // Fall through if malformed
      }
    }
  }
  return raw;
}

export function formatAudioDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0:00';
  const s = Math.round(seconds);
  const mins = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, '0');
  return `${mins}:${rem}`;
}

export function summarizeMessagePreview(msg: ChatMessage): string {
  if (
    msg.deleted_for_everyone ||
    msg.body === '🚫 This message was deleted'
  ) {
    return 'This message was deleted';
  }
  if (msg.kind === 'image') {
    return msg.body ? `Photo: ${msg.body}` : 'Photo';
  }
  if (msg.kind === 'video') {
    return msg.body ? `Video: ${msg.body}` : 'Video';
  }
  if (msg.kind === 'audio') {
    return msg.audio_duration
      ? `Voice message (${formatAudioDuration(msg.audio_duration)})`
      : 'Voice message';
  }
  if (msg.kind === 'contact') {
    return msg.contact_name ? `Contact: ${msg.contact_name}` : 'Shared contact';
  }
  if (msg.kind === 'document') {
    return msg.file_name
      ? `Document: ${msg.file_name}`
      : msg.body || 'Document';
  }
  return msg.body || 'Message';
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function loadDeletedForMeIds(username: string): string[] {
  try {
    const raw = localStorage.getItem(`pulsechat_deleted_me_${username}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

export function addDeletedForMeId(
  username: string,
  messageId: string,
): string[] {
  const existing = loadDeletedForMeIds(username);
  if (existing.includes(messageId)) return existing;
  const next = [...existing.slice(-499), messageId];
  try {
    localStorage.setItem(
      `pulsechat_deleted_me_${username}`,
      JSON.stringify(next),
    );
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
