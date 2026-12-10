import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { CallType, MessageKind } from '../types';

export async function ensureCallNotificationPermission(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        await LocalNotifications.requestPermissions();
      }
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
    // Handled natively by PulseSyncService with custom pulse_call.wav when minimized/closed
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

export async function notifyNewMessageInBackground(
  senderUsername: string,
  kind: MessageKind,
  body: string,
  fileName?: string,
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    // Handled natively by PulseSyncService with custom pulse_msg.wav when minimized/closed
    return;
  }

  const preview =
    kind === 'image'
      ? body
        ? `Photo: ${body}`
        : 'Sent you a photo'
      : kind === 'video'
        ? body
          ? `Video: ${body}`
          : 'Sent you a video'
        : kind === 'audio'
          ? 'Sent a voice message'
          : kind === 'contact'
            ? body || 'Shared a contact'
            : kind === 'document'
              ? fileName
                ? `Document: ${fileName}`
                : body || 'Sent you a document'
              : body || 'New message';

  if (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    document.hidden
  ) {
    try {
      new Notification(`@${senderUsername}`, {
        body: preview,
        icon: './logo.jpg',
        tag: `pulsechat_msg_${senderUsername}`,
      });
    } catch {
      // ignore
    }
  }
}
