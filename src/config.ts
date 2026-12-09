/**
 * Central PulseChat configuration file.
 * Set your Supabase Project URL, Anon/Publishable Key, and Verifier Phone Number here
 * so users never see a server setup screen and go straight to @username sign-in.
 */
export const APP_CONFIG = {
  supabaseUrl: 'https://kecuyxhxivfaktsclgik.supabase.co',
  supabaseAnonKey: 'sb_publishable_ROPTUtMHSIJanZuSKNXWdA_KPJO17GW',
  /** Owner WhatsApp/SMS number with country code (digits only, e.g. 919876543210) */
  verifierPhoneNumber: '919876543210',
  /** Admin @username who can approve incoming WhatsApp/SMS reverse verifications */
  adminUsername: 'mr_pritam',
  /** Require reverse WhatsApp/SMS phone verification before chatting */
  requirePhoneVerification: true,
} as const;

export function hasConfiguredAppConfig(): boolean {
  return (
    APP_CONFIG.supabaseUrl.startsWith('https://') &&
    Boolean(APP_CONFIG.supabaseAnonKey) &&
    !APP_CONFIG.supabaseAnonKey.startsWith('PASTE_')
  );
}
