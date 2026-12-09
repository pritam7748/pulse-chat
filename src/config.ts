/**
 * Central PulseChat configuration file.
 * Set your Supabase Project URL, Anon/Publishable Key, and Verifier Phone Number here
 * so users never see a server setup screen and go straight to @username sign-in.
 */
export const APP_CONFIG = {
  supabaseUrl: 'https://kecuyxhxivfaktsclgik.supabase.co',
  supabaseAnonKey: 'sb_publishable_ROPTUtMHSIJanZuSKNXWdA_KPJO17GW',
  /** Owner WhatsApp/SMS number with country code (digits only) */
  verifierPhoneNumber: '919123090822',
  /** Admin @usernames allowed to approve reverse phone verifications */
  adminUsernames: ['its_pritam', 'mr_pritam'] as readonly string[],
  /** Require reverse WhatsApp/SMS phone verification before chatting */
  requirePhoneVerification: true,
  /** Direct download URL for the latest signed Android APK release */
  apkDownloadUrl:
    'https://github.com/pritam7748/pulse-chat/releases/latest/download/app-release.apk',
  /** Default STUN + Metered TURN servers so 4G CGNAT calls connect automatically */
  defaultIceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.relay.metered.ca:80' },
    {
      urls: 'turn:global.relay.metered.ca:80',
      username: '250fb0c16020a90a5697c96f',
      credential: 'GECBW2XyjToeP6w4',
    },
    {
      urls: 'turn:global.relay.metered.ca:80?transport=tcp',
      username: '250fb0c16020a90a5697c96f',
      credential: 'GECBW2XyjToeP6w4',
    },
    {
      urls: 'turn:global.relay.metered.ca:443',
      username: '250fb0c16020a90a5697c96f',
      credential: 'GECBW2XyjToeP6w4',
    },
    {
      urls: 'turns:global.relay.metered.ca:443?transport=tcp',
      username: '250fb0c16020a90a5697c96f',
      credential: 'GECBW2XyjToeP6w4',
    },
  ] as RTCIceServer[],
} as const;

export function isAdminUsername(username: string): boolean {
  const clean = username.trim().replace(/^@+/, '').toLowerCase();
  return APP_CONFIG.adminUsernames.includes(clean);
}

export function hasConfiguredAppConfig(): boolean {
  return (
    APP_CONFIG.supabaseUrl.startsWith('https://') &&
    Boolean(APP_CONFIG.supabaseAnonKey) &&
    !APP_CONFIG.supabaseAnonKey.startsWith('PASTE_')
  );
}
