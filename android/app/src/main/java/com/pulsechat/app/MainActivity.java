package com.pulsechat.app;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {

    private static final int MEDIA_PERMISSION_REQ = 2001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PulseBackgroundPlugin.class);
        registerPlugin(PulseContactsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        ensureWebRtcPermissions();
    }

    @Override
    public void onResume() {
        super.onResume();
        PulseSyncService.setAppInForeground(true);
        SharedPreferences prefs = getSharedPreferences(
            PulseSyncService.PREFS_NAME,
            MODE_PRIVATE
        );
        String u = prefs.getString(PulseSyncService.KEY_USERNAME, "");
        String url = prefs.getString(PulseSyncService.KEY_URL, "");
        String k = prefs.getString(PulseSyncService.KEY_KEY, "");
        if (u != null && !u.isEmpty() && url != null && !url.isEmpty() && k != null && !k.isEmpty()) {
            try {
                ContextCompat.startForegroundService(
                    this,
                    new Intent(this, PulseSyncService.class)
                );
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onPause() {
        PulseSyncService.setAppInForeground(false);
        super.onPause();
    }

    private void ensureWebRtcPermissions() {
        List<String> missing = new ArrayList<>();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.CAMERA);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                missing.toArray(new String[0]),
                MEDIA_PERMISSION_REQ
            );
        }
    }
}
