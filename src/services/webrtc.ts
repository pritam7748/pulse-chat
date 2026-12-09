import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { CallType, ServerConfig } from '../types';

export interface CallSignalPayload {
  type:
    | 'invite'
    | 'accept'
    | 'reject'
    | 'end'
    | 'offer'
    | 'answer'
    | 'ice';
  callId: string;
  from: string;
  fromDisplayName: string;
  to: string;
  callType: CallType;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export function getIceServers(config?: ServerConfig | null): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];
  if (config?.turnUrl) {
    servers.push({
      urls: config.turnUrl,
      username: config.turnUsername || undefined,
      credential: config.turnCredential || undefined,
    });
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

export async function sendCallSignal(
  sb: SupabaseClient,
  targetUsername: string,
  signal: CallSignalPayload,
): Promise<void> {
  const ch = sb.channel(`pulse_call_${targetUsername}`, {
    config: { broadcast: { self: false } },
  });

  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 1500);
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        window.clearTimeout(timer);
        resolve();
      }
    });
  });

  await ch.send({
    type: 'broadcast',
    event: 'signal',
    payload: signal,
  });

  window.setTimeout(() => {
    void sb.removeChannel(ch);
  }, 500);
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
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video:
      callType === 'video'
        ? {
            facingMode,
            width: { ideal: 720 },
            height: { ideal: 1280 },
          }
        : false,
  });
}
