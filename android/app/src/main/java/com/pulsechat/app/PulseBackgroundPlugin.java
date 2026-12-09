package com.pulsechat.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PulseBackground")
public class PulseBackgroundPlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        String username = call.getString("username", "");
        String supabaseUrl = call.getString("supabaseUrl", "");
        String supabaseAnonKey = call.getString("supabaseAnonKey", "");

        if (username == null || username.isEmpty()
                || supabaseUrl == null || supabaseUrl.isEmpty()
                || supabaseAnonKey == null || supabaseAnonKey.isEmpty()) {
            call.reject("Missing background sync parameters.");
            return;
        }

        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
            PulseSyncService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        prefs.edit()
            .putString(PulseSyncService.KEY_USERNAME, username.trim())
            .putString(PulseSyncService.KEY_URL, supabaseUrl.trim())
            .putString(PulseSyncService.KEY_KEY, supabaseAnonKey.trim())
            .apply();

        Intent svc = new Intent(ctx, PulseSyncService.class);
        svc.putExtra(PulseSyncService.KEY_USERNAME, username.trim());
        svc.putExtra(PulseSyncService.KEY_URL, supabaseUrl.trim());
        svc.putExtra(PulseSyncService.KEY_KEY, supabaseAnonKey.trim());
        try {
            ContextCompat.startForegroundService(ctx, svc);
        } catch (Exception ignored) {
            // Ignore transient start restriction
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
            PulseSyncService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        String oldUser = prefs.getString(PulseSyncService.KEY_USERNAME, "");
        SharedPreferences.Editor editor = prefs.edit()
            .remove(PulseSyncService.KEY_USERNAME)
            .remove(PulseSyncService.KEY_URL)
            .remove(PulseSyncService.KEY_KEY);
        if (oldUser != null && !oldUser.isEmpty()) {
            editor.remove("baseline_" + oldUser);
        }
        editor.apply();
        ctx.stopService(new Intent(ctx, PulseSyncService.class));
        call.resolve();
    }
}
