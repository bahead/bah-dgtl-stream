package ru.bah.stream;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class TorrServerService extends Service {
    private static final String TAG = "TorrServerService";
    public static final int PORT = 8090;
    public static final String BASE_URL = "http://127.0.0.1:" + PORT;
    private static final String CHANNEL_ID = "torrserver_channel";
    private static final int NOTIF_ID = 4109;

    private static volatile Process engineProcess;
    private static volatile boolean starting = false;

    public static boolean isReady() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(BASE_URL + "/echo");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(800);
            conn.setReadTimeout(800);
            conn.setRequestMethod("GET");
            int code = conn.getResponseCode();
            return code >= 200 && code < 400;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    public static void ensureRunning(Context ctx) {
        if (isReady()) return;
        Intent intent = new Intent(ctx, TorrServerService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent);
            } else {
                ctx.startService(intent);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to start TorrServerService: " + e.getMessage());
        }
    }

    public static void stopEngine(Context ctx) {
        ctx.stopService(new Intent(ctx, TorrServerService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(NOTIF_ID, notification);
            }
        } catch (Exception e) {
            Log.w(TAG, "startForeground fallback: " + e.getMessage());
            startForeground(NOTIF_ID, notification);
        }

        new Thread(this::spawnEngine, "torrserver-launcher").start();
        return START_STICKY;
    }

    private synchronized void spawnEngine() {
        if (isReady() || starting) return;
        starting = true;
        try {
            File bin = new File(getApplicationInfo().nativeLibraryDir, "libtorrserver.so");
            if (!bin.exists()) {
                Log.e(TAG, "libtorrserver.so missing at " + bin.getAbsolutePath());
                return;
            }
            if (!bin.canExecute()) {
                //noinspection ResultOfMethodCallIgnored
                bin.setExecutable(true, false);
            }

            File torrDir = new File(getFilesDir(), "torrserver");
            if (!torrDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                torrDir.mkdirs();
            }

            destroyProcess();

            ProcessBuilder pb = new ProcessBuilder(
                bin.getAbsolutePath(),
                "-p", String.valueOf(PORT),
                "-d", torrDir.getAbsolutePath(),
                "--rdb"
            );
            pb.directory(torrDir);
            pb.redirectErrorStream(true);
            Process p = pb.start();
            engineProcess = p;

            new Thread(() -> {
                try (BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        Log.d(TAG, line);
                    }
                } catch (Exception ignored) {
                }
            }, "torrserver-log").start();

            for (int i = 0; i < 40; i++) {
                if (isReady()) {
                    Log.i(TAG, "TorrServer ready on " + BASE_URL);
                    break;
                }
                Thread.sleep(250);
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed to launch TorrServer", e);
        } finally {
            starting = false;
        }
    }

    private void destroyProcess() {
        Process p = engineProcess;
        engineProcess = null;
        if (p != null) {
            try {
                p.destroy();
            } catch (Exception ignored) {
            }
        }
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                getString(R.string.torr_channel_name),
                NotificationManager.IMPORTANCE_LOW
            );
            ch.setShowBadge(false);
            ch.setSound(null, null);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, piFlags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        b.setContentTitle(getString(R.string.app_name))
            .setContentText(getString(R.string.torr_running_text))
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentIntent(pi)
            .setOngoing(true);
        return b.build();
    }

    @Override
    public void onDestroy() {
        destroyProcess();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
