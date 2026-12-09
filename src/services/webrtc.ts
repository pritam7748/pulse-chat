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
  callLogId?: string | null;
  from: string;
  fromDisplayName: string;
  to: string;
  callType: CallType;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

const outboundChannels = new Map<string, RealtimeChannel>();
const outboundReady = new Map<string, Promise<void>>();

export function getIceServers(config?: ServerConfig | null): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    {
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turns:openrelay.metered.ca:443',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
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

function getOrCreateOutboundChannel(
  sb: SupabaseClient,
  targetUsername: string,
): Promise<RealtimeChannel> {
  const existing = outboundChannels.get(targetUsername);
  const existingReady = outboundReady.get(targetUsername);
  if (existing && existingReady) {
    return existingReady.then(() => existing);
  }

  const topic = `pulse_call_tx_${targetUsername}`;
  const ch = sb.channel(topic, {
    config: { broadcast: { self: false } },
  });
  // Listen on same peer room name (`pulse_call_<target>`) via HTTP/WS send
  void ch;
  outboundChannels.delete(targetUsername);

  const realCh = sb.channel(`pulse_call_${targetUsername}`, {
    config: { broadcast: { self: false } },
  });
  outboundChannels.set(targetUsername, realCh);

  const readyPromise = new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 1800);
    realCh.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        window.clearTimeout(timer);
        resolve();
      }
    });
  });
  outboundReady.set(targetUsername, readyPromise);
  return readyPromise.then(() => realCh);
}

export async function sendCallSignal(
  sb: SupabaseClient,
  targetUsername: string,
  signal: CallSignalPayload,
): Promise<void> {
  const ch = await getOrCreateOutboundChannel(sb, targetUsername);
  await ch.send({
    type: 'broadcast',
    event: 'signal',
    payload: signal,
  });
}

export function releaseOutboundChannel(
  sb: SupabaseClient,
  targetUsername: string,
): void {
  const ch = outboundChannels.get(targetUsername);
  if (ch) {
    void sb.removeChannel(ch);
    outboundChannels.delete(targetUsername);
    outboundReady.delete(targetUsername);
  }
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
