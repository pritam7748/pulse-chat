import { Capacitor, registerPlugin } from '@capacitor/core';

interface PulseBackgroundPlugin {
  start(options: {
    username: string;
    supabaseUrl: string;
    supabaseAnonKey: string;
  }): Promise<void>;
  stop(): Promise<void>;
}

const PulseBackground =
  registerPlugin<PulseBackgroundPlugin>('PulseBackground');

export async function startAndroidBackgroundSync(
  username: string,
  supabaseUrl: string,
  supabaseAnonKey: string,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await PulseBackground.start({
      username,
      supabaseUrl,
      supabaseAnonKey,
    });
  } catch {
    // Ignore on unsupported runtime
  }
}

export async function stopAndroidBackgroundSync(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await PulseBackground.stop();
  } catch {
    // Ignore
  }
}
