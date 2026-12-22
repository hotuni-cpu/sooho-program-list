package kr.sooho.app;

import android.content.Context;
import android.content.IntentSender;
import android.content.pm.PackageInstaller;
import android.os.Build;

import java.io.InputStream;
import java.io.OutputStream;

/* 앱 새 판을 묻지 않고 바로 설치 (2026-12-16 12:50 수호: 「묻지 않고 바로 설치 가능하게, 크롬 화면에서도 확인하면 좋지」).
   - 앱을 켤 때(MainActivity.updateGate)와, 앱이 뒤에 띄워 둔 마이크 대기(MicService)가 10분마다·크롬 화면이 열릴 때 릴리스의 version.json 을 본다.
   - 새 판이면 받아서 안드로이드 설치기에 「사람에게 묻지 않아도 됨」(안드로이드 12 이상)으로 넘긴다.
     안드로이드가 묻지 않고 깔아 주는 것은 「이 앱을 마지막으로 깐 것이 이 앱 자신」일 때만이라, 크롬·파일 앱으로 깐 첫 판에서는 한 번 「업데이트」를 눌러야 한다. 그 뒤부터는 묻지 않는다.
   - 같은 서명 열쇠(Secrets 의 SOOHO_KEYSTORE)로 만든 판끼리만 덮어 설치된다. */
final class Updater {
    static volatile boolean busy = false;

    static String apk() { return BuildConfig.CLAUDE ? "sooho-claude.apk" : "sooho-github.apk"; }

    static String versionAsset() { return BuildConfig.CLAUDE ? "claude-version.json" : "yellow-version.json"; }

    static boolean canInstall(Context c) { return Build.VERSION.SDK_INT < 26 || c.getPackageManager().canRequestPackageInstalls(); }

    /** 릴리스의 새 판 번호 (못 읽으면 0) */
    static int remoteCode(int timeoutMs) {
        try {
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(MainActivity.REL + versionAsset() + "?t=" + System.currentTimeMillis()).openConnection();
            c.setConnectTimeout(timeoutMs); c.setReadTimeout(timeoutMs); c.setInstanceFollowRedirects(true);
            if (c.getResponseCode() != 200) return 0;
            InputStream in = c.getInputStream(); byte[] b = new byte[4096]; int n, t = 0; java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            while ((n = in.read(b)) > 0 && (t += n) < 65536) bo.write(b, 0, n); in.close();
            return new org.json.JSONObject(bo.toString("UTF-8")).optInt("code", 0);
        } catch (Exception e) { return 0; }
    }

    /** 받아서 설치기에 넘긴다 (스레드 안에서 부를 것). 결과는 sender 로 온다 */
    static void install(Context ctx, IntentSender sender) throws Exception {
        if (!BuildConfig.CLAUDE) throw new IllegalStateException("Yellow app uses explicit external APK installation");
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(MainActivity.REL + apk() + "?t=" + System.currentTimeMillis()).openConnection();
        c.setConnectTimeout(10000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
        PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(sp);
        PackageInstaller.Session ss = pi.openSession(id);
        try {
            try (InputStream in = c.getInputStream(); OutputStream out = ss.openWrite("app", 0, -1)) {
                byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n); ss.fsync(out);
            }   // 쓰기 통로를 닫은 뒤에 넘긴다 — 열린 채 넘기면 「Files still open」 으로 실패 (12-16 14:44 수호 화면)
            ss.commit(sender);
        } catch (Exception e) { try { ss.abandon(); } catch (Exception x) { /* 무시 */ } throw e; }
        finally { ss.close(); }
    }
}
