import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { APP_CONFIG } from '../config';
import type { CallType, ServerConfig } from '../types';

export interface CallSignalPayload {
  type:
    | 'invite'
    | 'accept'
    | 'reject'
    | 'end'
    | 'offer'
    | 'answer'
    | 'ice'
    | 'typing';
  callId: string;
  callLogId?: string | null;
  from: string;
  fromDisplayName: string;
  to: string;
  callType: CallType;
  typingState?: 'typing' | 'recording' | 'idle';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

const outboundChannels = new Map<string, RealtimeChannel>();
const outboundQueues = new Map<string, Promise<void>>();

export function getIceServers(config?: ServerConfig | null): RTCIceServer[] {
  const servers: RTCIceServer[] = APP_CONFIG.defaultIceServers.map((entry) => ({
    ...entry,
  }));
  const rawTurn = config?.turnUrl?.trim();
  if (rawTurn) {
    const turnUrls = rawTurn
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (turnUrls.length > 0) {
      servers.push({
        urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
        username: config?.turnUsername?.trim() || undefined,
        credential: config?.turnCredential?.trim() || undefined,
      });
    }
  }
  return servers;
}

export function subscribeIncomingSignals(
  sb: SupabaseClient,
  myUsername: string,
  onSignal: (signal: CallSignalPayload) => void,
): RealtimeChannel {
  const channel = sb.channel(`pulse_call_${myUsername}`, {
    config: { broadcast: { self: false } },
  });
  channel
    .on('broadcast', { event: 'signal' }, ({ payload }) => {
      onSignal(payload as CallSignalPayload);
    })
    .subscribe();
  return channel;
}

function getOutboundChannel(
  sb: SupabaseClient,
  targetUsername: string,
): RealtimeChannel {
  const existing = outboundChannels.get(targetUsername);
  if (existing) return existing;

  const ch = sb.channel(`pulse_call_${targetUsername}`, {
    config: { broadcast: { self: false } },
  });
  outboundChannels.set(targetUsername, ch);
  return ch;
}

export function sendCallSignal(
  sb: SupabaseClient,
  targetUsername: string,
  signal: CallSignalPayload,
): Promise<void> {
  const prev = outboundQueues.get(targetUsername) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const ch = getOutboundChannel(sb, targetUsername);
      if (typeof ch.httpSend === 'function') {
        const res = await ch.httpSend('signal', signal);
        if (!res.success && signal.type !== 'ice') {
          throw new Error(res.error || 'Failed to deliver call signal.');
        }
        return;
      }
      await ch.send({
        type: 'broadcast',
        event: 'signal',
        payload: signal,
      });
    });

  outboundQueues.set(targetUsername, next);
  return next;
}

export function releaseOutboundChannel(
  sb: SupabaseClient,
  targetUsername: string,
): void {
  const ch = outboundChannels.get(targetUsername);
  if (ch) {
    void sb.removeChannel(ch);
    outboundChannels.delete(targetUsername);
  }
  outboundQueues.delete(targetUsername);
}

export function describeMediaError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone/camera permission was denied. Please allow access and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No working microphone was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone or camera is currently busy in another app or tab.';
  }
  return err instanceof Error
    ? err.message
    : 'Could not access microphone or camera.';
}

export async function requestCallMediaStream(
  callType: CallType,
  facingMode: 'user' | 'environment' = 'user',
): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      'Camera/microphone access requires HTTPS or the Android APK.',
    );
  }
  const audioConstraints: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
  if (callType !== 'video') {
    return navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: {
        facingMode,
        width: { ideal: 720 },
        height: { ideal: 1280 },
      },
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (
      name === 'NotFoundError' ||
      name === 'DevicesNotFoundError' ||
      name === 'NotReadableError' ||
      name === 'OverconstrainedError'
    ) {
      return navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
    }
    throw err;
  }
}
