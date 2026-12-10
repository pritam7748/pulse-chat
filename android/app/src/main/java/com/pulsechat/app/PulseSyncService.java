package com.pulsechat.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public class PulseSyncService extends Service {

    public static final String PREFS_NAME = "pulsechat_bg";
    public static final String KEY_USERNAME = "username";
    public static final String KEY_URL = "supabaseUrl";
    public static final String KEY_KEY = "supabaseAnonKey";

    private static final String CHANNEL_BG = "pulsechat_bg_status_v1";
    private static final String CHANNEL_MSG = "pulsechat_messages_v2";
    private static final String CHANNEL_CALL = "pulsechat_calls_v2";
    private static final int BG_NOTIFICATION_ID = 1001;
    private static final long POLL_INTERVAL_MS = 4000L;

    private static volatile boolean appInForeground = false;

    private volatile boolean running = false;
    private Thread workerThread;
    private String username = "";
    private String supabaseUrl = "";
    private String supabaseAnonKey = "";

    public static void setAppInForeground(boolean inForeground) {
        appInForeground = inForeground;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (intent != null && intent.hasExtra(KEY_USERNAME)) {
            username = safeStr(intent.getStringExtra(KEY_USERNAME));
            supabaseUrl = trimTrailingSlash(safeStr(intent.getStringExtra(KEY_URL)));
            supabaseAnonKey = safeStr(intent.getStringExtra(KEY_KEY));
            prefs.edit()
                .putString(KEY_USERNAME, username)
                .putString(KEY_URL, supabaseUrl)
                .putString(KEY_KEY, supabaseAnonKey)
                .apply();
        } else {
            username = safeStr(prefs.getString(KEY_USERNAME, ""));
            supabaseUrl = trimTrailingSlash(safeStr(prefs.getString(KEY_URL, "")));
            supabaseAnonKey = safeStr(prefs.getString(KEY_KEY, ""));
        }

        if (username.isEmpty() || supabaseUrl.isEmpty() || supabaseAnonKey.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        promoteToForeground();
        startPollingLoop();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (workerThread != null) {
            workerThread.interrupt();
            workerThread = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void promoteToForeground() {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_BG)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("PulseChat Active")
            .setContentText("Ready for messages & calls when data is on")
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setContentIntent(contentIntent)
            .build();

        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                BG_NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
            );
        } else {
            startForeground(BG_NOTIFICATION_ID, notification);
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        NotificationChannel bgChannel = new NotificationChannel(
            CHANNEL_BG,
            "PulseChat Background Sync",
            NotificationManager.IMPORTANCE_MIN
        );
        bgChannel.setDescription("Keeps message & call alerts ready while data is on");
        bgChannel.setShowBadge(false);
        bgChannel.setSound(null, null);
        bgChannel.enableVibration(false);
        nm.createNotificationChannel(bgChannel);

        Uri msgSound = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.pulse_msg);
        AudioAttributes msgAttr = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        NotificationChannel msgChannel = new NotificationChannel(
            CHANNEL_MSG,
            "Chat Messages (PulseChat Sound)",
            NotificationManager.IMPORTANCE_HIGH
        );
        msgChannel.setDescription("Instant chat message alerts with unique PulseChat tone");
        msgChannel.setSound(msgSound, msgAttr);
        msgChannel.enableVibration(true);
        msgChannel.setVibrationPattern(new long[] { 0, 180, 90, 180 });
        msgChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(msgChannel);

        Uri callSound = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.pulse_call);
        AudioAttributes callAttr = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        NotificationChannel callChannel = new NotificationChannel(
            CHANNEL_CALL,
            "Incoming Calls (PulseChat Ring)",
            NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("Incoming voice & video call notifications");
        callChannel.setSound(callSound, callAttr);
        callChannel.enableVibration(true);
        callChannel.setVibrationPattern(new long[] { 0, 450, 250, 450 });
        callChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(callChannel);
    }

    private synchronized void startPollingLoop() {
        if (running && workerThread != null && workerThread.isAlive()) {
            return;
        }
        running = true;
        workerThread = new Thread(
            () -> {
                while (running) {
                    try {
                        if (isNetworkConnected()) {
                            pollSupabase();
                        }
                        Thread.sleep(POLL_INTERVAL_MS);
                    } catch (InterruptedException ignored) {
                        break;
                    } catch (Exception ignored) {
                        try {
                            Thread.sleep(POLL_INTERVAL_MS);
                        } catch (InterruptedException ie) {
                            break;
                        }
                    }
                }
            },
            "PulseSyncWorker"
        );
        workerThread.start();
    }

    private boolean isNetworkConnected() {
        ConnectivityManager cm =
            (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network active = cm.getActiveNetwork();
        if (active == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void pollSupabase() {
        String user = username;
        String baseUrl = supabaseUrl;
        String key = supabaseAnonKey;
        if (user.isEmpty() || baseUrl.isEmpty() || key.isEmpty()) return;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String baselineKey = "baseline_" + user;
        boolean baselineReady = prefs.getBoolean(baselineKey, false);

        Set<String> seenMsgIds = loadSeenSet(prefs, "seen_msgs_" + user);
        Set<String> seenCallIds = loadSeenSet(prefs, "seen_calls_" + user);

        try {
            String encodedUser = URLEncoder.encode(user, StandardCharsets.UTF_8.name());
            String msgUrl =
                baseUrl +
                "/rest/v1/messages?select=id,sender_username,kind,body,created_at" +
                "&receiver_username=eq." + encodedUser +
                "&read_at=is.null&order=created_at.desc&limit=15";

            String msgJson = fetchJson(msgUrl, key);
            if (msgJson != null) {
                JSONArray arr = new JSONArray(msgJson);
                for (int i = arr.length() - 1; i >= 0; i--) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) continue;
                    String id = obj.optString("id", "");
                    if (id.isEmpty() || seenMsgIds.contains(id)) continue;
                    seenMsgIds.add(id);

                    boolean deleted = obj.optBoolean("deleted_for_everyone", false);
                    if (baselineReady && !appInForeground && !deleted) {
                        String sender = obj.optString("sender_username", "Someone");
                        String kind = obj.optString("kind", "text");
                        String body = obj.optString("body", "");
                        String preview = formatMessagePreview(kind, body);
                        postMessageNotification(sender, preview, id.hashCode());
                    }
                }
                saveSeenSet(prefs, "seen_msgs_" + user, seenMsgIds);
            }

            String callUrl =
                baseUrl +
                "/rest/v1/call_logs?select=id,caller_username,call_type,created_at" +
                "&callee_username=eq." + encodedUser +
                "&status=eq.ringing&order=created_at.desc&limit=5";
            String callJson = fetchJson(callUrl, key);
            if (callJson != null) {
                JSONArray arr = new JSONArray(callJson);
                for (int i = arr.length() - 1; i >= 0; i--) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) continue;
                    String id = obj.optString("id", "");
                    if (id.isEmpty() || seenCallIds.contains(id)) continue;
                    seenCallIds.add(id);

                    if (baselineReady && !appInForeground) {
                        String caller = obj.optString("caller_username", "Someone");
                        String callType = obj.optString("call_type", "audio");
                        postCallNotification(caller, callType, id.hashCode());
                    }
                }
                saveSeenSet(prefs, "seen_calls_" + user, seenCallIds);
            }

            if (!baselineReady) {
                prefs.edit().putBoolean(baselineKey, true).apply();
            }
        } catch (Exception ignored) {
            // Transient network / parse error; retry on next poll
        }
    }

    private String formatMessagePreview(String kind, String body) {
        String cleanBody = body == null ? "" : body;
        String resolvedKind = kind == null ? "text" : kind;
        String fileName = "";
        String contactName = "";
        final String prefix = "\u200B__PCMETA__";
        final String suffix = "__PCEND__\n";
        if (cleanBody.startsWith(prefix)) {
            int endIdx = cleanBody.indexOf(suffix);
            if (endIdx != -1) {
                try {
                    JSONObject meta = new JSONObject(cleanBody.substring(prefix.length(), endIdx));
                    resolvedKind = meta.optString("k", resolvedKind);
                    fileName = meta.optString("fn", "");
                    contactName = meta.optString("cn", "");
                    cleanBody = cleanBody.substring(endIdx + suffix.length());
                } catch (Exception ignored) {
                }
            }
        }
        if ("image".equals(resolvedKind)) {
            return cleanBody.isEmpty() ? "Sent you a photo" : "Photo: " + cleanBody;
        }
        if ("video".equals(resolvedKind)) {
            return cleanBody.isEmpty() ? "Sent you a video" : "Video: " + cleanBody;
        }
        if ("audio".equals(resolvedKind)) {
            return "Sent a voice message";
        }
        if ("contact".equals(resolvedKind)) {
            return contactName.isEmpty() ? "Shared a contact" : "Contact: " + contactName;
        }
        if ("document".equals(resolvedKind)) {
            return fileName.isEmpty() ? "Sent you a document" : "Document: " + fileName;
        }
        return cleanBody.isEmpty() ? "New message" : cleanBody;
    }

    private void postMessageNotification(String sender, String preview, int notifId) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            notifId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notif = new NotificationCompat.Builder(this, CHANNEL_MSG)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("@" + sender)
            .setContentText(preview)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(preview))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(contentIntent)
            .build();

        nm.notify(Math.abs(notifId) + 2000, notif);
    }

    private void postCallNotification(String caller, String callType, int notifId) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            notifId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String label = "video".equals(callType) ? "Incoming Video Call" : "Incoming Voice Call";
        Notification notif = new NotificationCompat.Builder(this, CHANNEL_CALL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(label)
            .setContentText("@" + caller + " is calling you on PulseChat")
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setContentIntent(contentIntent)
            .build();

        nm.notify(Math.abs(notifId) + 5000, notif);
    }

    private String fetchJson(String endpoint, String apiKey) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setRequestProperty("apikey", apiKey);
            conn.setRequestProperty("Authorization", "Bearer " + apiKey);
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;

            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(
                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            )) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
            }
            return sb.toString();
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private Set<String> loadSeenSet(SharedPreferences prefs, String key) {
        String raw = prefs.getString(key, "");
        Set<String> set = new LinkedHashSet<>();
        if (raw != null && !raw.isEmpty()) {
            set.addAll(Arrays.asList(raw.split(",")));
        }
        return set;
    }

    private void saveSeenSet(SharedPreferences prefs, String key, Set<String> set) {
        List<String> list = new ArrayList<>(set);
        int start = Math.max(0, list.size() - 150);
        List<String> trimmed = list.subList(start, list.size());
        prefs.edit().putString(key, String.join(",", trimmed)).apply();
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }

    private static String trimTrailingSlash(String s) {
        while (s.endsWith("/")) {
            s = s.substring(0, s.length() - 1);
        }
        return s;
    }
}
