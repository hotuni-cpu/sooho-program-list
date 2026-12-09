package kr.sooho.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/* 재생하는 동안 다른 앱을 켜거나 화면을 꺼도 멈추지 않게 (2026-12-10 07:52 수호: 「핸드폰에서 다른 앱을 켜면 재생이 멈추네, 안 멈추게 하고 싶은데」 — 다른 앱·전원 키로 화면 끄기).
   안드로이드는 화면 밖으로 나간 앱을 잠재우거나 얼려서 소리가 끊긴다 → 재생 중에만 「재생 중」 알림을 띄운 앞쪽 일(포그라운드 서비스, 음악 재생 종류)과 CPU 깨움(부분 깨움 잠금)으로 앱을 살려 둔다.
   화면의 뷰어가 재생을 시작·멈출 때 SoohoNative.playState(true/false) 로 켜고 끈다. 알림을 누르면 앱으로 돌아옴 */
public class PlayService extends Service {
    static final String CH = "play2";   // 낮춘 알림 칸(예전 play 칸은 바꿀 수 없어 새 이름)
    PowerManager.WakeLock wl;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent it, int flags, int startId) {
        if (it != null && "stop".equals(it.getAction())) { stopNow(); return START_NOT_STICKY; }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CH) == null) {
            NotificationChannel c = new NotificationChannel(CH, "재생 중", NotificationManager.IMPORTANCE_MIN);   // 알림은 필요 없음(2026-12-10 수호) — 가장 낮게(소리·상태 줄 그림 없음) c.setShowBadge(false); nm.createNotificationChannel(c);
        }
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        PendingIntent pi = PendingIntent.getActivity(this, 11, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("🎸 재생 중").setContentText("화면을 꺼도 계속 재생해요 — 누르면 돌아가요").setContentIntent(pi).setOngoing(true);
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(1, n);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (wl == null) { PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE); if (pm != null) { wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sooho:play"); wl.setReferenceCounted(false); } }
        if (wl != null && !wl.isHeld()) wl.acquire(6 * 60 * 60 * 1000L);   // 길어도 6시간
        return START_NOT_STICKY;
    }

    void stopNow() {
        try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) { /* 무시 */ }
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() { try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) { /* 무시 */ } super.onDestroy(); }
}
