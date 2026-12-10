import { Capacitor, registerPlugin } from '@capacitor/core';

interface PulseContactsPlugin {
  pickContact(): Promise<{
    cancelled?: boolean;
    name?: string;
    phone?: string;
  }>;
}

const PulseContacts = registerPlugin<PulseContactsPlugin>('PulseContacts');

interface WebContactResult {
  name?: string[];
  tel?: string[];
}

export function canPickDeviceContact(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & {
      contacts?: {
        select?: (
          props: string[],
          opts?: { multiple?: boolean },
        ) => Promise<WebContactResult[]>;
      };
    };
    return Boolean(nav.contacts && typeof nav.contacts.select === 'function');
  }
  return false;
}

export async function pickDeviceContact(): Promise<{
  name: string;
  phone: string;
} | null> {
  if (Capacitor.isNativePlatform()) {
    const res = await PulseContacts.pickContact();
    if (res.cancelled) return null;
    const name = (res.name ?? '').trim();
    const phone = (res.phone ?? '').trim();
    if (!name && !phone) return null;
    return { name: name || phone, phone };
  }

  const nav = navigator as Navigator & {
    contacts?: {
      select?: (
        props: string[],
        opts?: { multiple?: boolean },
      ) => Promise<WebContactResult[]>;
    };
  };
  if (nav.contacts && typeof nav.contacts.select === 'function') {
    const list = await nav.contacts.select(['name', 'tel'], {
      multiple: false,
    });
    const first = list?.[0];
    if (!first) return null;
    const name = first.name?.[0]?.trim() ?? '';
    const phone = first.tel?.[0]?.trim() ?? '';
    if (!name && !phone) return null;
    return { name: name || phone, phone };
  }

  throw new Error(
    'Direct phone contact picker is supported on Android APK and Chrome mobile. Enter details below on desktop.',
  );
}
