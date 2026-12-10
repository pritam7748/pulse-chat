import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../types';
import {
  decodeChatMessage,
  encodeRichMessageFallback,
  formatFileSize,
  summarizeMessagePreview,
} from './messageCodec';

describe('messageCodec', () => {
  it('encodes and decodes document + reply metadata cleanly in fallback mode', () => {
    const encoded = encodeRichMessageFallback({
      kind: 'document',
      body: 'Monthly fee sheet',
      mediaUrl: 'https://example.com/fees.pdf',
      fileName: 'fees.pdf',
      fileSize: 204800,
      replyToId: 'msg-123',
      replySender: 'its_pritam',
      replyPreview: 'Send the PDF',
    });

    expect(encoded.kind).toBe('text');
    expect(encoded.mediaUrl).toBe('');

    const decoded = decodeChatMessage({
      id: 'msg-456',
      sender_username: 'rahul',
      receiver_username: 'its_pritam',
      kind: encoded.kind,
      body: encoded.body,
      media_url: encoded.mediaUrl,
      read_at: null,
      created_at: '2026-12-10T10:00:00Z',
    });

    expect(decoded.kind).toBe('document');
    expect(decoded.media_url).toBe('https://example.com/fees.pdf');
    expect(decoded.file_name).toBe('fees.pdf');
    expect(decoded.file_size).toBe(204800);
    expect(decoded.reply_to_id).toBe('msg-123');
    expect(decoded.reply_sender).toBe('its_pritam');
    expect(decoded.reply_preview).toBe('Send the PDF');
    expect(decoded.body).toBe('Monthly fee sheet');
  });

  it('summarizes previews and formats file sizes', () => {
    const docMsg: ChatMessage = {
      id: '1',
      sender_username: 'a',
      receiver_username: 'b',
      kind: 'document',
      body: '',
      media_url: 'https://example.com/doc.pdf',
      file_name: 'invoice.pdf',
      read_at: null,
      created_at: '2026-12-10T10:00:00Z',
    };
    expect(summarizeMessagePreview(docMsg)).toBe('Document: invoice.pdf');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('encodes and decodes voice audio and contact cards cleanly', () => {
    const audioEnc = encodeRichMessageFallback({
      kind: 'audio',
      mediaUrl: 'https://example.com/voice.webm',
      audioDuration: 14,
    });
    const audioDec = decodeChatMessage({
      id: 'a1',
      sender_username: 'bob',
      receiver_username: 'alice',
      kind: audioEnc.kind,
      body: audioEnc.body,
      media_url: audioEnc.mediaUrl,
      read_at: null,
      created_at: '2026-12-10T10:00:00Z',
    });
    expect(audioDec.kind).toBe('audio');
    expect(audioDec.audio_duration).toBe(14);
    expect(summarizeMessagePreview(audioDec)).toBe('Voice message (0:14)');

    const contactEnc = encodeRichMessageFallback({
      kind: 'contact',
      contactName: 'Rahul Sen',
      contactPhone: '+919876543210',
      contactUsername: 'rahul_s',
    });
    const contactDec = decodeChatMessage({
      id: 'c1',
      sender_username: 'bob',
      receiver_username: 'alice',
      kind: contactEnc.kind,
      body: contactEnc.body,
      media_url: contactEnc.mediaUrl,
      read_at: null,
      created_at: '2026-12-10T10:00:00Z',
    });
    expect(contactDec.kind).toBe('contact');
    expect(contactDec.contact_name).toBe('Rahul Sen');
    expect(contactDec.contact_phone).toBe('+919876543210');
    expect(contactDec.contact_username).toBe('rahul_s');
    expect(summarizeMessagePreview(contactDec)).toBe('Contact: Rahul Sen');
  });
});
