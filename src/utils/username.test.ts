import { describe, expect, it } from 'vitest';
import {
  decodeServerInviteCode,
  encodeServerInviteCode,
  hashSecret,
  validateUsername,
} from './username';

describe('username validation & invite codes', () => {
  it('validates and normalizes @usernames', () => {
    expect(validateUsername(' @Pritam_77 ')).toEqual({
      valid: true,
      normalized: 'pritam_77',
    });
    expect(validateUsername('ab').valid).toBe(false);
    expect(validateUsername('bad name!').valid).toBe(false);
  });

  it('encodes and decodes server invite codes and full URLs', () => {
    const code = encodeServerInviteCode({
      supabaseUrl: 'https://demo.supabase.co',
      supabaseAnonKey: 'anon-key-123+abc/def==',
    });
    expect(code).not.toMatch(/[+/=]/);
    expect(decodeServerInviteCode(code)).toEqual({
      supabaseUrl: 'https://demo.supabase.co',
      supabaseAnonKey: 'anon-key-123+abc/def==',
      turnUrl: undefined,
      turnUsername: undefined,
      turnCredential: undefined,
    });
    const fullUrl = `https://pritam7748.github.io/pulse-chat/?cfg=${encodeURIComponent(code)}&utm=whatsapp`;
    expect(decodeServerInviteCode(fullUrl)?.supabaseUrl).toBe(
      'https://demo.supabase.co',
    );
  });

  it('hashes passwords deterministically with salt', async () => {
    const h1 = await hashSecret('pass1234', 'salt1');
    const h2 = await hashSecret('pass1234', 'salt1');
    const h3 = await hashSecret('pass1234', 'salt2');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
