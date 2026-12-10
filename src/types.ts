export interface ServerConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  turnUrl?: string;
  turnUsername?: string;
  turnCredential?: string;
}

export interface UserProfile {
  username: string;
  display_name: string;
  phone: string;
  phone_verified: boolean;
  verification_code: string;
  bio: string;
  avatar_url?: string;
  last_seen_at: string;
  created_at: string;
}

export type MessageKind =
  | 'text'
  | 'image'
  | 'video'
  | 'document'
  | 'audio'
  | 'contact';

export interface ChatMessage {
  id: string;
  sender_username: string;
  receiver_username: string;
  kind: MessageKind;
  body: string;
  media_url: string;
  file_name?: string;
  file_size?: number;
  audio_duration?: number;
  contact_name?: string;
  contact_phone?: string;
  contact_username?: string;
  reply_to_id?: string | null;
  reply_sender?: string;
  reply_preview?: string;
  deleted_for?: string[];
  deleted_for_everyone?: boolean;
  read_at: string | null;
  created_at: string;
}

export type StatusPrivacy = 'contacts' | 'everyone';

export interface StatusPost {
  id: string;
  username: string;
  display_name: string;
  kind: MessageKind;
  text_content: string;
  bg_color: string;
  media_url: string;
  caption: string;
  privacy?: StatusPrivacy;
  viewers: string[];
  created_at: string;
  expires_at: string;
}

export type CallType = 'audio' | 'video';

export interface CallLogEntry {
  id: string;
  caller_username: string;
  callee_username: string;
  call_type: CallType;
  status: 'ringing' | 'answered' | 'missed' | 'rejected' | 'ended';
  duration_seconds: number;
  created_at: string;
}

export type CallPhase =
  | 'idle'
  | 'outgoing'
  | 'incoming'
  | 'connecting'
  | 'connected';

export interface ActiveCallSession {
  callId: string;
  peerUsername: string;
  peerDisplayName: string;
  peerAvatarUrl?: string;
  callType: CallType;
  phase: CallPhase;
  startedAt: number | null;
  iceStage?: string;
}
