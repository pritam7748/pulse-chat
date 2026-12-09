import type { ServerConfig } from '../types';

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeUsername(raw);
  if (normalized.length < 3 || normalized.length > 20) {
    return {
      valid: false,
      normalized,
      error: 'Username must be 3 to 20 characters long.',
    };
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Username can only contain lowercase letters, numbers, and _',
    };
  }
  return { valid: true, normalized };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashSecret(
  secret: string,
  salt: string,
): Promise<string> {
  const encoded = new TextEncoder().encode(`${salt}:${secret}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export function encodeServerInviteCode(config: ServerConfig): string {
  const json = JSON.stringify({
    u: config.supabaseUrl.trim(),
    k: config.supabaseAnonKey.trim(),
    tu: config.turnUrl?.trim() || undefined,
    tn: config.turnUsername?.trim() || undefined,
    tc: config.turnCredential?.trim() || undefined,
  });
  return btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function decodeServerInviteCode(rawInput: string): ServerConfig | null {
  try {
    let clean = rawInput.trim();
    if (clean.includes('cfg=')) {
      try {
        const parsedUrl = new URL(clean);
        const param = parsedUrl.searchParams.get('cfg');
        if (param) clean = param;
      } catch {
        const match = clean.match(/[?#&]?cfg=([^&#\s]+)/);
        if (match?.[1]) clean = decodeURIComponent(match[1]);
      }
    }
    clean = clean.replace(/^#?cfg=/, '').replace(/^\?cfg=/, '');
    if (clean.includes('%')) {
      try {
        clean = decodeURIComponent(clean);
      } catch {
        // keep as-is if not valid URI component
      }
    }
    // Convert URL-safe base64 back to standard base64
    let b64 = clean.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';

    const json = decodeURIComponent(escape(atob(b64)));
    const parsed = JSON.parse(json) as {
      u?: string;
      k?: string;
      tu?: string;
      tn?: string;
      tc?: string;
    };
    if (!parsed.u || !parsed.k) return null;
    return {
      supabaseUrl: parsed.u,
      supabaseAnonKey: parsed.k,
      turnUrl: parsed.tu,
      turnUsername: parsed.tn,
      turnCredential: parsed.tc,
    };
  } catch {
    return null;
  }
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function isUserOnline(lastSeenIso: string): boolean {
  const t = new Date(lastSeenIso).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < 90_000;
}
