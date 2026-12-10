import type { ChatMessage, MessageKind } from '../types';

const META_PREFIX = '\u200B__PCMETA__';
const META_SUFFIX = '__PCEND__\n';

interface EncodedRichMeta {
  k?: MessageKind;
  mu?: string;
  fn?: string;
  fs?: number;
  ri?: string;
  rs?: string;
  rp?: string;
}

export function encodeRichMessageFallback(input: {
  kind: MessageKind;
  body?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: number;
  replyToId?: string | null;
  replySender?: string;
  replyPreview?: string;
}): { kind: 'text' | 'image' | 'video'; body: string; mediaUrl: string } {
  const safeKind: 'text' | 'image' | 'video' =
    input.kind === 'document' ? 'text' : input.kind;

  const meta: EncodedRichMeta = {};
  if (input.kind === 'document') {
    meta.k = 'document';
    if (input.mediaUrl) meta.mu = input.mediaUrl;
  }
  if (input.fileName) meta.fn = input.fileName;
  if (input.fileSize) meta.fs = input.fileSize;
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
    mediaUrl: input.kind === 'document' ? '' : input.mediaUrl ?? '',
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
