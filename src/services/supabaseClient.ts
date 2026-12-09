import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_CONFIG, hasConfiguredAppConfig } from '../config';
import type { ServerConfig } from '../types';
import { decodeServerInviteCode } from '../utils/username';

const CONFIG_STORAGE_KEY = 'pulsechat_server_config_v1';
const USER_STORAGE_KEY = 'pulsechat_user_session_v1';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function loadServerConfig(): ServerConfig | null {
  // 1. Build-time GitHub Variables / .env
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (envUrl && envKey) {
    return {
      supabaseUrl: envUrl,
      supabaseAnonKey: envKey,
    };
  }

  // 2. Hardcoded coding file config (src/config.ts)
  if (hasConfiguredAppConfig()) {
    return {
      supabaseUrl: APP_CONFIG.supabaseUrl,
      supabaseAnonKey: APP_CONFIG.supabaseAnonKey,
    };
  }

  // 3. Invite config in URL (?cfg=...)
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const cfgParam = params.get('cfg');
    if (cfgParam) {
      const decoded = decodeServerInviteCode(cfgParam);
      if (decoded) {
        saveServerConfig(decoded);
        params.delete('cfg');
        const nextUrl =
          window.location.pathname +
          (params.toString() ? `?${params.toString()}` : '') +
          window.location.hash;
        window.history.replaceState({}, '', nextUrl);
        return decoded;
      }
    }
  }

  // 4. Saved localStorage config
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ServerConfig>;
      if (parsed.supabaseUrl && parsed.supabaseAnonKey) {
        return {
          supabaseUrl: parsed.supabaseUrl,
          supabaseAnonKey: parsed.supabaseAnonKey,
          turnUrl: parsed.turnUrl,
          turnUsername: parsed.turnUsername,
          turnCredential: parsed.turnCredential,
        };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export function saveServerConfig(config: ServerConfig): void {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  cachedClient = null;
  cachedKey = '';
}

export function clearServerConfig(): void {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
  cachedClient = null;
  cachedKey = '';
}

export function getSupabaseClient(
  override?: ServerConfig | null,
): SupabaseClient | null {
  const cfg = override ?? loadServerConfig();
  if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;

  const key = `${cfg.supabaseUrl}::${cfg.supabaseAnonKey}`;
  if (cachedClient && cachedKey === key) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.supabaseUrl.trim(), cfg.supabaseAnonKey.trim(), {
    realtime: {
      params: {
        eventsPerSecond: 15,
      },
    },
  });
  cachedKey = key;
  return cachedClient;
}

export function loadSavedUsername(): string | null {
  try {
    return localStorage.getItem(USER_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveCurrentUsername(username: string): void {
  localStorage.setItem(USER_STORAGE_KEY, username);
}

export function clearCurrentUsername(): void {
  localStorage.removeItem(USER_STORAGE_KEY);
}
