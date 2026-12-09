import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { CallType } from '../types';

const CALL_CHANNEL_ID = 'pulsechat_calls_v1';

export async function ensureCallNotificationPermission(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        await LocalNotifications.requestPermissions();
      }
      await LocalNotifications.createChannel({
        id: CALL_CHANNEL_ID,
        name: 'Incoming Calls & Messages',
        description: 'Alerts for incoming PulseChat calls when app is minimized',
        importance: 5,
        visibility: 1,
        vibration: true,
      });
    } catch {
      // ignore
    }
    return;
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // ignore
    }
  }
}

export async function notifyIncomingCallInBackground(
  callerDisplayName: string,
  callerUsername: string,
  callType: CallType,
): Promise<void> {
  const title = `Incoming ${callType === 'video' ? 'Video' : 'Audio'} Call`;
  const body = `${callerDisplayName} (@${callerUsername}) is calling you on PulseChat`;

  if (Capacitor.isNativePlatform()) {
    try {
      await ensureCallNotificationPermission();
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(10000 + Math.random() * 80000),
            title,
            body,
            channelId: CALL_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 200) },
          },
        ],
      });
    } catch {
      // ignore
    }
    return;
  }

  if (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    document.hidden
  ) {
    try {
      new Notification(title, { body, icon: './logo.jpg' });
    } catch {
      // ignore
    }
  }
}
