import type { SupabaseClient } from '@supabase/supabase-js';
import { isAdminUsername } from '../config';
import type {
  CallLogEntry,
  CallType,
  ChatMessage,
  MessageKind,
  StatusPost,
  StatusPrivacy,
  UserProfile,
} from '../types';
import { compressImageFile } from '../utils/imageCompress';
import {
  addDeletedForMeId,
  decodeChatMessage,
  decodeStatusPost,
  encodeRichMessageFallback,
  encodeStatusPrivacyText,
  loadDeletedForMeIds,
} from '../utils/messageCodec';
import {
  generateSalt,
  hashSecret,
  normalizeUsername,
  validateUsername,
} from '../utils/username';

const MEDIA_BUCKET = 'pulse-media';
const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

const avatarCache = new Map<string, string>();

const PROFILE_PUBLIC_COLS =
  'username, display_name, phone, phone_verified, verification_code, bio, last_seen_at, created_at';

async function resolveAvatarUrl(
  sb: SupabaseClient,
  username: string,
  existingUrl?: string,
): Promise<string> {
  if (existingUrl) {
    avatarCache.set(username, existingUrl);
    return existingUrl;
  }
  const cached = avatarCache.get(username);
  if (cached !== undefined) return cached;

  try {
    const { data, error } = await sb.storage
      .from(MEDIA_BUCKET)
      .list(`avatars/${username}`, {
        limit: 1,
        sortBy: { column: 'created_at', order: 'desc' },
      });
    if (!error && data && data.length > 0 && data[0].name) {
      const { data: urlData } = sb.storage
        .from(MEDIA_BUCKET)
        .getPublicUrl(`avatars/${username}/${data[0].name}`);
      avatarCache.set(username, urlData.publicUrl);
      return urlData.publicUrl;
    }
  } catch {
    // Ignore storage list error
  }
  avatarCache.set(username, '');
  return '';
}

export async function hydrateProfileAvatar(
  sb: SupabaseClient,
  profile: UserProfile,
): Promise<UserProfile> {
  const avatar_url = await resolveAvatarUrl(
    sb,
    profile.username,
    profile.avatar_url,
  );
  return { ...profile, avatar_url };
}

export async function hydrateProfilesAvatars(
  sb: SupabaseClient,
  profiles: UserProfile[],
): Promise<UserProfile[]> {
  return Promise.all(profiles.map((p) => hydrateProfileAvatar(sb, p)));
}

function generateVerificationCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `PULSE-${num}`;
}

export async function registerAccount(
  sb: SupabaseClient,
  input: {
    username: string;
    password: string;
    displayName: string;
    phone: string;
  },
): Promise<UserProfile> {
  const check = validateUsername(input.username);
  if (!check.valid) throw new Error(check.error);
  if (input.password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  const cleanPhone = input.phone.trim();
  if (cleanPhone.replace(/\D/g, '').length < 8) {
    throw new Error('Please enter a valid phone number.');
  }

  const { data: existing } = await sb
    .from('profiles')
    .select('username')
    .eq('username', check.normalized)
    .maybeSingle();

  if (existing) {
    throw new Error(
      `@${check.normalized} is already taken. Try signing in or choose another username.`,
    );
  }

  const salt = generateSalt();
  const passwordHash = await hashSecret(input.password, salt);
  const isAdmin = isAdminUsername(check.normalized);

  const { data, error } = await sb
    .from('profiles')
    .insert({
      username: check.normalized,
      display_name: input.displayName.trim() || check.normalized,
      phone: cleanPhone,
      phone_verified: isAdmin,
      verification_code: generateVerificationCode(),
      password_salt: salt,
      password_hash: passwordHash,
      last_seen_at: new Date().toISOString(),
    })
    .select(PROFILE_PUBLIC_COLS)
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not create account.');
  }
  return data as UserProfile;
}

export async function signInAccount(
  sb: SupabaseClient,
  input: { username: string; password: string },
): Promise<UserProfile> {
  const check = validateUsername(input.username);
  if (!check.valid) throw new Error(check.error);

  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('username', check.normalized)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) {
    throw new Error(`Account @${check.normalized} was not found.`);
  }

  const candidateHash = await hashSecret(
    input.password,
    data.password_salt as string,
  );
  if (candidateHash !== data.password_hash) {
    throw new Error('Incorrect password for this username.');
  }

  await sb
    .from('profiles')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('username', check.normalized);

  const base: UserProfile = {
    username: data.username as string,
    display_name: data.display_name as string,
    phone: (data.phone as string) || '',
    phone_verified: Boolean(data.phone_verified),
    verification_code: (data.verification_code as string) || '',
    bio: (data.bio as string) || '',
    avatar_url: (data.avatar_url as string) || undefined,
    last_seen_at: new Date().toISOString(),
    created_at: data.created_at as string,
  };
  return hydrateProfileAvatar(sb, base);
}

export async function approvePhoneVerification(
  sb: SupabaseClient,
  targetUsername: string,
): Promise<void> {
  const { error } = await sb
    .from('profiles')
    .update({ phone_verified: true })
    .eq('username', targetUsername);
  if (error) throw new Error(error.message);
}

export async function rejectUserRegistration(
  sb: SupabaseClient,
  targetUsername: string,
): Promise<void> {
  const { error } = await sb
    .from('profiles')
    .delete()
    .eq('username', targetUsername);
  if (error) throw new Error(error.message);
}

export async function fetchProfile(
  sb: SupabaseClient,
  username: string,
): Promise<UserProfile | null> {
  const { data } = await sb
    .from('profiles')
    .select(PROFILE_PUBLIC_COLS)
    .eq('username', username)
    .maybeSingle();
  if (!data) return null;
  return hydrateProfileAvatar(sb, data as UserProfile);
}

export async function findExactUserForChat(
  sb: SupabaseClient,
  rawUsername: string,
  myUsername: string,
): Promise<UserProfile | null> {
  const clean = normalizeUsername(rawUsername);
  if (!clean || clean === myUsername) return null;
  const { data } = await sb
    .from('profiles')
    .select(PROFILE_PUBLIC_COLS)
    .eq('username', clean)
    .eq('phone_verified', true)
    .maybeSingle();
  if (!data) return null;
  return hydrateProfileAvatar(sb, data as UserProfile);
}

export async function uploadProfileAvatar(
  sb: SupabaseClient,
  username: string,
  file: File,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file for your profile picture.');
  }
  const processed = await compressImageFile(file, {
    maxDimension: 512,
    quality: 0.8,
  });
  if (processed.size > MAX_AVATAR_BYTES) {
    throw new Error('Profile picture must be smaller than 5 MB.');
  }

  const ext = processed.name.split('.').pop()?.toLowerCase() || 'jpg';
  const filePath = `avatars/${username}/avatar_${Date.now()}.${ext}`;
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(filePath, processed, {
    contentType: processed.type || 'image/jpeg',
    upsert: true,
  });
  if (error) {
    throw new Error(`Profile picture upload failed: ${error.message}`);
  }

  const { data } = sb.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
  const publicUrl = data.publicUrl;
  avatarCache.set(username, publicUrl);

  // Save to DB column if migrated (ignore error cleanly if column isn't added yet)
  await sb
    .from('profiles')
    .update({ avatar_url: publicUrl, last_seen_at: new Date().toISOString() })
    .eq('username', username);

  return publicUrl;
}

export async function updateMyProfile(
  sb: SupabaseClient,
  username: string,
  patch: { display_name?: string; bio?: string; phone?: string },
): Promise<void> {
  const { error } = await sb
    .from('profiles')
    .update({ ...patch, last_seen_at: new Date().toISOString() })
    .eq('username', username);
  if (error) throw new Error(error.message);
}

export async function touchPresence(
  sb: SupabaseClient,
  username: string,
): Promise<void> {
  await sb
    .from('profiles')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('username', username);
}

export async function fetchAllProfiles(
  sb: SupabaseClient,
  myUsername: string,
): Promise<UserProfile[]> {
  const { data, error } = await sb
    .from('profiles')
    .select(PROFILE_PUBLIC_COLS)
    .neq('username', myUsername)
    .order('last_seen_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return hydrateProfilesAvatars(sb, (data as UserProfile[]) ?? []);
}

export async function fetchChatContactsProfiles(
  sb: SupabaseClient,
  myUsername: string,
  messages: ChatMessage[],
  callLogs: CallLogEntry[],
): Promise<UserProfile[]> {
  const names = new Set<string>();
  for (const m of messages) {
    const peer =
      m.sender_username === myUsername
        ? m.receiver_username
        : m.sender_username;
    if (peer && peer !== myUsername) names.add(peer);
  }
  for (const c of callLogs) {
    const peer =
      c.caller_username === myUsername
        ? c.callee_username
        : c.caller_username;
    if (peer && peer !== myUsername) names.add(peer);
  }
  if (names.size === 0) return [];
  const { data, error } = await sb
    .from('profiles')
    .select(PROFILE_PUBLIC_COLS)
    .in('username', Array.from(names));
  if (error) throw new Error(error.message);
  return hydrateProfilesAvatars(sb, (data as UserProfile[]) ?? []);
}

export async function fetchMessagesForUser(
  sb: SupabaseClient,
  myUsername: string,
): Promise<ChatMessage[]> {
  const { data, error } = await sb
    .from('messages')
    .select('*')
    .or(`sender_username.eq.${myUsername},receiver_username.eq.${myUsername}`)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  const deletedLocal = new Set(loadDeletedForMeIds(myUsername));
  return ((data as ChatMessage[]) ?? [])
    .map(decodeChatMessage)
    .filter(
      (m) =>
        !deletedLocal.has(m.id) && !(m.deleted_for ?? []).includes(myUsername),
    );
}

export async function sendMessage(
  sb: SupabaseClient,
  input: {
    sender: string;
    receiver: string;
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
  },
): Promise<ChatMessage> {
  const usesRichCodec =
    input.kind === 'document' ||
    input.kind === 'audio' ||
    input.kind === 'contact' ||
    Boolean(input.fileName) ||
    Boolean(input.replyToId);

  if (usesRichCodec) {
    const encoded = encodeRichMessageFallback(input);
    const { data, error } = await sb
      .from('messages')
      .insert({
        sender_username: input.sender,
        receiver_username: input.receiver,
        kind: encoded.kind,
        body: encoded.body,
        media_url: encoded.mediaUrl,
      })
      .select('*')
      .single();
    if (error || !data) {
      throw new Error(error?.message || 'Failed to send message.');
    }
    return decodeChatMessage(data as ChatMessage);
  }

  const { data, error } = await sb
    .from('messages')
    .insert({
      sender_username: input.sender,
      receiver_username: input.receiver,
      kind: input.kind,
      body: input.body ?? '',
      media_url: input.mediaUrl ?? '',
    })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Failed to send message.');
  }
  return decodeChatMessage(data as ChatMessage);
}

export async function deleteMessageForMe(
  sb: SupabaseClient,
  myUsername: string,
  messageId: string,
): Promise<void> {
  addDeletedForMeId(myUsername, messageId);
  try {
    const { data } = await sb
      .from('messages')
      .select('deleted_for')
      .eq('id', messageId)
      .maybeSingle();
    if (data && Array.isArray((data as { deleted_for?: string[] }).deleted_for)) {
      const current = (data as { deleted_for: string[] }).deleted_for;
      if (!current.includes(myUsername)) {
        await sb
          .from('messages')
          .update({ deleted_for: [...current, myUsername] })
          .eq('id', messageId);
      }
    }
  } catch {
    // Ignore when DB column isn't migrated; local persistence still hides it
  }
}

export async function deleteMessageForEveryone(
  sb: SupabaseClient,
  messageId: string,
): Promise<void> {
  const { error } = await sb
    .from('messages')
    .update({
      deleted_for_everyone: true,
      kind: 'text',
      body: '',
      media_url: '',
    })
    .eq('id', messageId);

  if (error) {
    // Fallback if schema column wasn't migrated yet
    const { error: fallbackErr } = await sb
      .from('messages')
      .update({
        kind: 'text',
        body: '🚫 This message was deleted',
        media_url: '',
      })
      .eq('id', messageId);
    if (fallbackErr) throw new Error(fallbackErr.message);
  }
}

export async function markConversationRead(
  sb: SupabaseClient,
  myUsername: string,
  peerUsername: string,
): Promise<void> {
  await sb
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('sender_username', peerUsername)
    .eq('receiver_username', myUsername)
    .is('read_at', null);
}

export async function uploadMediaFile(
  sb: SupabaseClient,
  folder: 'chat' | 'status',
  username: string,
  file: File,
  allowDocuments = false,
): Promise<{
  url: string;
  kind: 'image' | 'video' | 'document' | 'audio';
  fileName: string;
  fileSize: number;
}> {
  const isVideo = file.type.startsWith('video/');
  const isImage = file.type.startsWith('image/');
  const isAudio = file.type.startsWith('audio/');

  if (!isVideo && !isImage && !allowDocuments) {
    throw new Error('Only image or video files are supported.');
  }

  const processed = isImage
    ? await compressImageFile(file, { maxDimension: 1280, quality: 0.78 })
    : file;

  if (processed.size > MAX_MEDIA_BYTES) {
    throw new Error('File must be smaller than 25 MB.');
  }

  const kind: 'image' | 'video' | 'document' | 'audio' = isVideo
    ? 'video'
    : isImage
      ? 'image'
      : isAudio && processed.name.startsWith('voice_')
        ? 'audio'
        : 'document';

  const ext =
    processed.name.split('.').pop()?.toLowerCase() ||
    (isVideo ? 'mp4' : isImage ? 'jpg' : isAudio ? 'webm' : 'bin');
  const filePath = `${folder}/${username}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;

  const { error } = await sb.storage
    .from(MEDIA_BUCKET)
    .upload(filePath, processed, {
      contentType: processed.type || 'application/octet-stream',
      upsert: false,
    });

  if (error) {
    throw new Error(`Media upload failed: ${error.message}`);
  }

  const { data } = sb.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
  return {
    url: data.publicUrl,
    kind,
    fileName: processed.name,
    fileSize: processed.size,
  };
}

export async function fetchActiveStatuses(
  sb: SupabaseClient,
): Promise<StatusPost[]> {
  const nowIso = new Date().toISOString();
  const { data, error } = await sb
    .from('statuses')
    .select('*')
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return ((data as StatusPost[]) ?? []).map((s) =>
    decodeStatusPost({
      ...s,
      viewers: Array.isArray(s.viewers) ? s.viewers : [],
    }),
  );
}

export async function postStatus(
  sb: SupabaseClient,
  input: {
    username: string;
    displayName: string;
    kind: MessageKind;
    textContent?: string;
    bgColor?: string;
    mediaUrl?: string;
    caption?: string;
    privacy?: StatusPrivacy;
  },
): Promise<StatusPost> {
  const privacy: StatusPrivacy = input.privacy ?? 'contacts';
  const encodedText =
    input.kind === 'text'
      ? encodeStatusPrivacyText(input.textContent ?? '', privacy)
      : input.textContent ?? '';
  const encodedCaption =
    input.kind !== 'text'
      ? encodeStatusPrivacyText(input.caption ?? '', privacy)
      : input.caption ?? '';

  const { data, error } = await sb
    .from('statuses')
    .insert({
      username: input.username,
      display_name: input.displayName,
      kind: input.kind,
      text_content: encodedText,
      bg_color: input.bgColor ?? '#065f46',
      media_url: input.mediaUrl ?? '',
      caption: encodedCaption,
      viewers: [],
    })
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(error?.message || 'Could not post status.');
  }
  return decodeStatusPost(data as StatusPost);
}

export async function markStatusViewed(
  sb: SupabaseClient,
  status: StatusPost,
  viewerUsername: string,
): Promise<void> {
  if (status.username === viewerUsername) return;
  if (status.viewers.includes(viewerUsername)) return;
  const updated = [...status.viewers, viewerUsername];
  await sb.from('statuses').update({ viewers: updated }).eq('id', status.id);
}

export async function deleteStatus(
  sb: SupabaseClient,
  id: string,
): Promise<void> {
  await sb.from('statuses').delete().eq('id', id);
}

export async function fetchCallLogs(
  sb: SupabaseClient,
  myUsername: string,
): Promise<CallLogEntry[]> {
  const { data, error } = await sb
    .from('call_logs')
    .select('*')
    .or(`caller_username.eq.${myUsername},callee_username.eq.${myUsername}`)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data as CallLogEntry[]) ?? [];
}

export async function createRingingCallLog(
  sb: SupabaseClient,
  input: { caller: string; callee: string; callType: CallType },
): Promise<string | null> {
  const { data } = await sb
    .from('call_logs')
    .insert({
      caller_username: input.caller,
      callee_username: input.callee,
      call_type: input.callType,
      status: 'ringing',
      duration_seconds: 0,
    })
    .select('id')
    .single();
  return (data?.id as string) ?? null;
}

export async function updateCallLogStatus(
  sb: SupabaseClient,
  logId: string | null,
  status: CallLogEntry['status'],
  durationSeconds = 0,
): Promise<void> {
  if (!logId) return;
  await sb
    .from('call_logs')
    .update({
      status,
      duration_seconds: Math.max(0, Math.round(durationSeconds)),
    })
    .eq('id', logId);
}

export async function saveCallLog(
  sb: SupabaseClient,
  input: {
    caller: string;
    callee: string;
    callType: CallType;
    status: CallLogEntry['status'];
    durationSeconds: number;
  },
): Promise<void> {
  await sb.from('call_logs').insert({
    caller_username: input.caller,
    callee_username: input.callee,
    call_type: input.callType,
    status: input.status,
    duration_seconds: Math.max(0, Math.round(input.durationSeconds)),
  });
}
