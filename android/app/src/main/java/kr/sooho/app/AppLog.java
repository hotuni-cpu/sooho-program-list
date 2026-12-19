package kr.sooho.app;

import android.content.Context;
import android.os.Build;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;

/* 앱이 무엇을 했는지 공유 서버에 남기는 짧은 기록 (2026-12-19 23:36 수호: 「왜 원래 자리에 저장해」 — 화면 기록에는 「앱과 이어지지 않음」만 있고 까닭이 없었다).
   앱 판·허락(마이크, 모든 파일 접근)·문(47615)을 열었는지·누가 두드렸는지를 fix-<기기>.json (app 'sooho-applog') 에 올린다. 곡 이름·파일 이름은 적지 않는다. 최근 40줄 */
final class AppLog {
    static final ArrayList<String> rows = new ArrayList<>();
    static volatile boolean busy = false;
    static volatile long last = 0;

    static void add(Context c, String s) {
        synchronized (rows) { rows.add(System.currentTimeMillis() + " " + s); while (rows.size() > 40) rows.remove(0); }
        send(c == null ? null : c.getApplicationContext());
    }

    static void send(final Context c) {
        if (c == null || busy) return; busy = true;
        Thread t = new Thread(() -> {
            try {
                Thread.sleep(1500);
                String id = String.valueOf(android.provider.Settings.Secure.getString(c.getContentResolver(), android.provider.Settings.Secure.ANDROID_ID));
                byte[] h = MessageDigest.getInstance("SHA-256").digest(("applog|" + c.getPackageName() + "|" + id).getBytes("UTF-8"));
                StringBuilder name = new StringBuilder("fix-"); for (int i = 0; i < 12; i++) name.append(String.format("%02x", h[i]));
                StringBuilder j = new StringBuilder("{\"app\":\"sooho-applog\",\"v\":1,\"pkg\":\"").append(c.getPackageName()).append("\",\"code\":").append(BuildConfig.VERSION_CODE)
                    .append(",\"sdk\":").append(Build.VERSION.SDK_INT).append(",\"model\":\"").append(esc(Build.MODEL)).append("\",\"saved\":").append(System.currentTimeMillis()).append(",\"rows\":[");
                synchronized (rows) { for (int i = 0; i < rows.size(); i++) { if (i > 0) j.append(','); j.append('"').append(esc(rows.get(i))).append('"'); } }
                j.append("]}");
                HttpURLConnection con = (HttpURLConnection) new URL("https://sooho-sound.hotuni.workers.dev/s/" + name + ".json").openConnection();
                con.setRequestMethod("PUT"); con.setDoOutput(true); con.setConnectTimeout(8000); con.setReadTimeout(8000); con.setRequestProperty("Content-Type", "application/json");
                try (OutputStream o = con.getOutputStream()) { o.write(j.toString().getBytes("UTF-8")); }
                con.getResponseCode(); con.disconnect(); last = System.currentTimeMillis();
            } catch (Exception e) { /* 다음에 */ }
            finally { busy = false; }
        }, "sooho-applog"); t.setDaemon(true); t.start();
    }

    static String esc(String s) { return String.valueOf(s).replace("\\", "/").replace("\"", "'").replace("\n", " ").replace("\r", " ").replace("\t", " "); }
}
