import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  describeMediaError,
  getIceServers,
  releaseOutboundChannel,
  sendCallSignal,
} from './webrtc';

describe('webrtc helpers', () => {
  it('returns default Google STUN and configured Metered TURN servers', () => {
    const servers = getIceServers(null);
    expect(servers.length).toBe(6);
    expect(JSON.stringify(servers)).not.toContain('openrelayproject');
    expect(servers[0]).toEqual({ urls: 'stun:stun.l.google.com:19302' });
    expect(servers.some((s) => String(s.urls).includes('global.relay.metered.ca'))).toBe(
      true,
    );
  });

  it('appends optional custom TURN servers including comma-separated URLs', () => {
    const servers = getIceServers({
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'key',
      turnUrl: 'turn:global.relay.metered.ca:80, turns:global.relay.metered.ca:443',
      turnUsername: ' user1 ',
      turnCredential: ' pass1 ',
    });
    expect(servers).toHaveLength(7);
    expect(servers[6]).toEqual({
      urls: [
        'turn:global.relay.metered.ca:80',
        'turns:global.relay.metered.ca:443',
      ],
      username: 'user1',
      credential: 'pass1',
    });
  });

  it('sends call signals strictly in FIFO order over httpSend without subscribing', async () => {
    const sent: string[] = [];
    const subscribe = vi.fn();
    const fakeChannel = {
      subscribe,
      httpSend: vi.fn(async (_event: string, payload: { type: string }) => {
        sent.push(payload.type);
        return { success: true as const };
      }),
    };
    const sb = {
      channel: vi.fn(() => fakeChannel),
      removeChannel: vi.fn(),
    } as unknown as SupabaseClient;

    await Promise.all([
      sendCallSignal(sb, 'alice', {
        type: 'offer',
        callId: 'c1',
        from: 'bob',
        fromDisplayName: 'Bob',
        to: 'alice',
        callType: 'audio',
      }),
      sendCallSignal(sb, 'alice', {
        type: 'ice',
        callId: 'c1',
        from: 'bob',
        fromDisplayName: 'Bob',
        to: 'alice',
        callType: 'audio',
      }),
    ]);

    expect(subscribe).not.toHaveBeenCalled();
    expect(sent).toEqual(['offer', 'ice']);
    releaseOutboundChannel(sb, 'alice');
  });

  it('maps media DOMException names to clear user messages', () => {
    expect(
      describeMediaError(new DOMException('denied', 'NotAllowedError')),
    ).toContain('permission was denied');
    expect(
      describeMediaError(new DOMException('none', 'NotFoundError')),
    ).toContain('No working microphone');
  });
});
