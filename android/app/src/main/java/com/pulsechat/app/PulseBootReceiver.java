package com.pulsechat.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.ContextCompat;

public class PulseBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences(
            PulseSyncService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        String username = prefs.getString(PulseSyncService.KEY_USERNAME, "");
        String url = prefs.getString(PulseSyncService.KEY_URL, "");
        String key = prefs.getString(PulseSyncService.KEY_KEY, "");

        if (username != null && !username.isEmpty()
                && url != null && !url.isEmpty()
                && key != null && !key.isEmpty()) {
            Intent svc = new Intent(context, PulseSyncService.class);
            try {
                ContextCompat.startForegroundService(context, svc);
            } catch (Exception ignored) {
                // Restricted background FGS start on newer OS builds; resumes on app launch
            }
        }
    }
}
