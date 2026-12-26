package kr.sooho.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.os.Handler;
import android.os.Looper;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTimestamp;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.MessageDigest;

/* 화면은 브라우저 그대로, 마이크만 앱이 (2026-12-15 03:23 수호: 「2」 = ㄱ-2 — 「화면은 브라우저 그대로, 앱은 뒤에서 마이크만 받아 화면에 넘기기」).
   12-12 부터 앱은 브라우저(맞춤 탭)만 열어서 앱 자체 녹음기(통화 모드 없음·핸드폰 마이크)를 쓸 수 없었다. 앱 안 웹 화면으로 되돌리면 그날의 싱크 어긋남이 돌아온다.
   → 앱은 켤 때 이 앞쪽 일(포그라운드 서비스, 마이크 종류)을 띄워 두고 브라우저를 연다. 이 일은 이 기기 안에서만(127.0.0.1) 듣는 작은 웹소켓 문을 연다.
     브라우저의 프로그램(tuner.js soohoPhoneMic)이 그 문에 붙으면 그때 마이크를 열어 0.02초 조각(16비트 모노, 앞 8바이트 = 녹음된 시각 ms)을 보낸다. 끊으면 마이크를 닫는다.
   깃허브 버전 화면(https://hotuni-cpu.github.io)에서 온 연결만 받는다. 4시간 동안 아무도 안 붙으면 스스로 끝난다. 처음 해 보는 방식이라 브라우저가 이 연결을 허락하는지는 기기에서 봐야 안다 */
public class MicService extends Service {
    static final String CH = "mic1";
    static final int PORT = 47615;
    static final String ORIGIN = "https://hotuni-cpu.github.io";
    volatile ServerSocket server;
    volatile Socket client;
    volatile long lastUse = System.currentTimeMillis();

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent it, int flags, int startId) {
        if (it != null && "stop".equals(it.getAction())) { stopNow(); return START_NOT_STICKY; }
        if (it != null && "installed".equals(it.getAction())) { installed(it); return START_NOT_STICKY; }   // 새 판 설치 결과 (이미 떠 있을 때만 옴)
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CH) == null) {
            NotificationChannel c = new NotificationChannel(CH, "마이크 대기", NotificationManager.IMPORTANCE_MIN); c.setShowBadge(false); nm.createNotificationChannel(c);
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("🎙 수호의 프로그램 마이크").setContentText("녹음·튜너를 쓸 때만 마이크를 열어요").setOngoing(true);
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(2, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE); else startForeground(2, n);
        } catch (Exception e) { AppLog.add(this, "일 못 띄움 " + e.getClass().getSimpleName() + " " + e.getMessage()); stopSelf(); return START_NOT_STICKY; }
        AppLog.add(this, "일 띄움 마이크허락=" + (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) + " 파일허락=" + fsOk() + " 문=" + (server != null));
        lastUse = System.currentTimeMillis();
        if (server == null) { Thread t = new Thread(this::serve, "sooho-mic-server"); t.setDaemon(true); t.start(); }
        if (!wantLoop) { wantLoop = true; Thread w = new Thread(this::wantRun, "sooho-want"); w.setDaemon(true); w.start(); }
        if (!updLoop) { updLoop = true; Thread u = new Thread(() -> { while (server != null || updLoop) { try { Thread.sleep(10 * 60 * 1000L); } catch (Exception e) { break; } if (server == null) break; checkNow(); } }, "sooho-upd"); u.setDaemon(true); u.start(); }
        return START_NOT_STICKY;
    }

    void stopNow() {
        AppLog.add(this, "일 끝냄"); wantLoop = false;
        try { ServerSocket s = server; server = null; if (s != null) s.close(); } catch (Exception e) { /* 무시 */ }
        try { Socket c = client; client = null; if (c != null) c.close(); } catch (Exception e) { /* 무시 */ }
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() {
        try { ServerSocket s = server; server = null; if (s != null) s.close(); } catch (Exception e) { /* 무시 */ }
        try { Socket c = client; client = null; if (c != null) c.close(); } catch (Exception e) { /* 무시 */ }
        super.onDestroy();
    }

    void serve() {
        ServerSocket ss;
        try { ss = new ServerSocket(PORT, 4, InetAddress.getByName("127.0.0.1")); ss.setSoTimeout(60000); } catch (Exception e) { AppLog.add(this, "문 못 엶 " + e.getClass().getSimpleName() + " " + e.getMessage()); return; }
        server = ss; AppLog.add(this, "문 엶");
        while (server == ss) {
            Socket s = null;
            try { s = ss.accept(); }
            catch (java.net.SocketTimeoutException e) { if (client == null && System.currentTimeMillis() - lastUse > 4 * 60 * 60 * 1000L) { stopNow(); return; } continue; }
            catch (Exception e) { break; }
            final Socket fs = s;
            Thread t = new Thread(() -> handle(fs), "sooho-mic-client"); t.setDaemon(true); t.start();
        }
    }

    static String header(String req, String name) {
        for (String line : req.split("\r\n")) { int i = line.indexOf(':'); if (i > 0 && line.substring(0, i).trim().equalsIgnoreCase(name)) return line.substring(i + 1).trim(); }
        return "";
    }

    static void frame(OutputStream os, int opcode, byte[] data, int len) throws Exception {
        byte[] h;
        if (len < 126) h = new byte[] { (byte) (0x80 | opcode), (byte) len };
        else if (len < 65536) h = new byte[] { (byte) (0x80 | opcode), 126, (byte) (len >> 8), (byte) len };
        else h = new byte[] { (byte) (0x80 | opcode), 127, 0, 0, 0, 0, (byte) (len >> 24), (byte) (len >> 16), (byte) (len >> 8), (byte) len };
        synchronized (os) { os.write(h); os.write(data, 0, len); os.flush(); }
    }

    /* ===== 합주 플래시 밝기 (2026-12-16 수호: 「약한 플래시 가능한가?」 → 첫 박 가장 밝게, 2·3·4박 중간) =====
       브라우저(크롬)는 플래시를 켜고 끄기만 해서, 같은 문(127.0.0.1:47615)의 /torch 로 붙으면 앱이 플래시를 직접 켠다(카메라는 열지 않음 — setTorchMode 는 권한이 필요 없다).
       받는 글: "i" → "ok <가장 밝은 단계>" 또는 "none" (1 이면 밝기 조절이 안 되는 플래시) / "t <밝기 0~1> <켜 둘 ms>" → 켰다 끔 */
    final Handler torchMain = new Handler(Looper.getMainLooper());
    String torchId = null; int torchMax = 1; boolean torchLooked = false; volatile int torchGen = 0;
    synchronized String torchInfo() {
        if (!torchLooked) { torchLooked = true;
            try { CameraManager cm = (CameraManager) getSystemService(CAMERA_SERVICE);
                for (String id : cm.getCameraIdList()) { CameraCharacteristics c = cm.getCameraCharacteristics(id);
                    Boolean f = c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE); Integer face = c.get(CameraCharacteristics.LENS_FACING);
                    if (Boolean.TRUE.equals(f) && face != null && face == CameraCharacteristics.LENS_FACING_BACK) { torchId = id;
                        if (Build.VERSION.SDK_INT >= 33) { Integer m = c.get(CameraCharacteristics.FLASH_INFO_STRENGTH_MAXIMUM_LEVEL); torchMax = m == null ? 1 : Math.max(1, m); }
                        break; } }
            } catch (Exception e) { torchId = null; } }
        return torchId == null ? "none" : "ok " + torchMax;
    }
    /* 박 시각에 맞춰 켜기 (12-16 13:07 수호 「위의 것 모두」): 화면이 「s 시각 밝기 길이」로 미리 보내면 그 시각 − 앞당김에 직접 켠다.
       앞당김 = 켜라고 한 때부터 「켜졌다」 알림(TorchCallback)까지 걸린 시간의 최근 가운데값(0~150ms). 켤 때마다 「r 박시각 밝기 켜라고한때 켜졌다는때 앞당김」을 돌려준다 */
    volatile long torchCallAt = 0, torchOnAt = 0; final long[] torchLags = new long[9]; int torchLagN = 0; volatile int torchLead = 30; boolean torchCbOn = false;
    final java.util.ArrayList<Runnable> torchPend = new java.util.ArrayList<>();
    synchronized void torchCb() {
        if (torchCbOn || torchId == null) return; torchCbOn = true;
        try { ((CameraManager) getSystemService(CAMERA_SERVICE)).registerTorchCallback(new CameraManager.TorchCallback() {
            @Override public void onTorchModeChanged(String id, boolean on) { if (!on || !id.equals(torchId) || torchCallAt == 0) return; torchOnAt = System.currentTimeMillis(); long lag = torchOnAt - torchCallAt;
                if (lag >= 0 && lag < 400) { synchronized (torchLags) { torchLags[torchLagN++ % torchLags.length] = lag; int n = Math.min(torchLagN, torchLags.length); long[] c = java.util.Arrays.copyOf(torchLags, n); java.util.Arrays.sort(c); torchLead = (int) Math.max(0, Math.min(150, c[n / 2])); } } }
        }, torchMain); } catch (Exception e) { /* 무시 */ }
    }
    void torchSched(final OutputStream os, final long at, final double level, final int ms) {
        torchCb();
        long wait = at - System.currentTimeMillis() - torchLead;
        if (wait > 3000 || wait < -60) return;
        final Runnable[] me = new Runnable[1];
        me[0] = () -> { synchronized (torchPend) { torchPend.remove(me[0]); }
            torchCallAt = System.currentTimeMillis(); torchOnAt = 0; final long call = torchCallAt; final int lead = torchLead;
            final String how = torchPulse(level, ms);
            torchMain.postDelayed(() -> { try { byte[] r = ("r " + at + " " + (level >= 1 ? 1 : 0) + " " + call + " " + torchOnAt + " " + lead + " " + how).getBytes("UTF-8"); frame(os, 1, r, r.length); } catch (Exception e) { /* 끊김 */ } }, Math.max(60, ms + 40)); };
        synchronized (torchPend) { torchPend.add(me[0]); }
        torchMain.postDelayed(me[0], Math.max(0, wait));
    }
    void torchCancel() { synchronized (torchPend) { for (Runnable r : torchPend) torchMain.removeCallbacks(r); torchPend.clear(); } }
    /** 켜고 어떻게 켰는지 돌려줌 (12-16 14:57 수호 「핸드폰 약한 빛이 안 돼 원인 파악」): lv<n> = 밝기 단계 n 으로, full = 밝기 조절 없이, none = 플래시 없음, err:… = 실패 */
    String torchPulse(double level, int ms) {
        if (torchInfo().equals("none")) return "none";
        String how;
        try { final CameraManager cm = (CameraManager) getSystemService(CAMERA_SERVICE); final String id = torchId;
            int lv = (int) Math.round(Math.max(0, Math.min(1, level)) * torchMax);
            if (Build.VERSION.SDK_INT >= 33 && torchMax > 1 && lv < torchMax) { cm.turnOnTorchWithStrengthLevel(id, Math.max(1, lv)); how = "lv" + Math.max(1, lv); }
            else { cm.setTorchMode(id, true); how = "full"; }
            final int g = ++torchGen;
            torchMain.postDelayed(() -> { if (g != torchGen) return; try { cm.setTorchMode(id, false); } catch (Exception e) { /* 무시 */ } }, Math.max(1, Math.min(500, ms)));
        } catch (Exception e) { how = "err:" + String.valueOf(e.getClass().getSimpleName() + " " + e.getMessage()).replace(' ', '_'); }   // 카메라를 다른 곳이 쓰는 중 등
        return how;
    }
    // 화면이 보낸 글 한 조각 읽기(웹소켓, 화면 → 앱은 가림 막이 씌워져 옴). 끝이면 null
    static String readText(InputStream in) throws Exception {
        int b0 = in.read(), b1 = in.read(); if (b0 < 0 || b1 < 0) return null;
        int op = b0 & 0x0f; long len = b1 & 0x7f;
        if (len == 126) len = ((in.read() & 0xff) << 8) | (in.read() & 0xff);
        else if (len == 127) { len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | (in.read() & 0xff); }
        if (len > 4096) return null;
        byte[] mask = new byte[4]; if ((b1 & 0x80) != 0) { for (int i = 0; i < 4; i++) { int v = in.read(); if (v < 0) return null; mask[i] = (byte) v; } }
        byte[] d = new byte[(int) len]; int got = 0; while (got < len) { int k = in.read(d, got, (int) len - got); if (k < 0) return null; got += k; }
        for (int i = 0; i < d.length; i++) d[i] ^= mask[i & 3];
        if (op == 8) return null; if (op != 1) return "";
        return new String(d, "UTF-8");
    }
    void torchConn(Socket s, InputStream in, OutputStream os) {
        torchConns++; torchLast = System.currentTimeMillis();
        try {
            while (!s.isClosed()) {
                String m = readText(in); if (m == null) break; lastUse = torchLast = System.currentTimeMillis();
                if (m.equals("i")) { String inf = torchInfo(); byte[] r = (inf.equals("none") ? inf : inf + " " + BuildConfig.VERSION_CODE + " " + Build.VERSION.SDK_INT).getBytes("UTF-8"); frame(os, 1, r, r.length); }   // ok 단계수 앱판 안드로이드판
                else if (m.startsWith("s ")) { String[] p = m.split(" "); try { torchSched(os, Long.parseLong(p[1]), Double.parseDouble(p[2]), p.length > 3 ? Integer.parseInt(p[3]) : 20); } catch (Exception e) { /* 무시 */ } }
                else if (m.equals("c")) torchCancel();
                else if (m.startsWith("t ")) { String[] p = m.split(" "); try { torchPulse(Double.parseDouble(p[1]), p.length > 2 ? Integer.parseInt(p[2]) : 20); } catch (Exception e) { /* 무시 */ } }
            }
        } catch (Exception e) { /* 끊김 */ }
        torchConns = Math.max(0, torchConns - 1); torchLast = System.currentTimeMillis(); torchCancel();
        try { s.close(); } catch (Exception e) { /* 무시 */ }
    }

    /* ===== 곡 폴더: 내장 저장공간/sooho-program (2026-12-19 22:09 수호: 「사람들이 그걸 하겠어? 지금부터라도 거기로 받게 고치라고」) =====
       크롬은 사람이 고르지 않은 폴더에 쓰지 못한다 → 같은 문(127.0.0.1:47615)의 /fs 로 붙으면 앱이 대신 읽고 쓴다. 이 폴더 밖은 건드리지 않고, 지우는 것은 빈 폴더뿐.
       받는 글(칸은 탭으로 나눔): i → "ok <허락 1|0> <앱판> <안드로이드판>" · stat 경로 → "ok <크기>"|"no" · read 경로 → 파일 내용(바이너리)|"no"
       · write 경로 (바로 다음 바이너리 한 덩이가 내용) → "ok" · mkdir 경로 · rename 옛 새 · rmdir 경로(비었을 때만) → "ok". 실패는 "err 이유" */
    /* ===== 아무것도 누르지 않아도 Download/sooho-program 에 (2026-12-19 23:56 수호: 「자동으로 되야 한다고」) =====
       크롬이 화면 → 앱 연결(/fs)을 허락 전에는 끊어서, 화면은 「받아 둘 파일 목록」만 공유 서버의 이 앱 칸에 올린다(viewer.html PCF.want).
       앱은 15초마다 그 목록을 보고, 아직 없는 파일을 서버에서 직접 받아 폴더에 넣고 목록.json 에 적는다. 앱 번호(aid)는 화면을 열 때 주소 끝에 붙여 준다 */
    static final String HOST = "https://sooho-sound.hotuni.workers.dev";
    volatile boolean wantLoop = false;
    final java.util.HashSet<String> wantBad = new java.util.HashSet<>();
    static String aid(android.content.Context c) {
        android.content.SharedPreferences sp = c.getSharedPreferences("sooho", MODE_PRIVATE);
        String a = sp.getString("aid", "");
        if (a.length() != 16) { byte[] b = new byte[8]; new java.security.SecureRandom().nextBytes(b); StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); a = s.toString(); sp.edit().putString("aid", a).apply(); }
        return a;
    }
    static byte[] httpGet(String url, int max) throws Exception {
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(true);
        try { if (c.getResponseCode() != 200) return null;
            try (InputStream in = c.getInputStream()) { java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) { bo.write(b, 0, n); if (bo.size() > max) return null; } return bo.toByteArray(); }
        } finally { c.disconnect(); }
    }
    static boolean httpToFile(String url, java.io.File f) throws Exception {
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
        java.io.File dir = f.getParentFile(); if (dir != null) dir.mkdirs();
        java.io.File tmp = new java.io.File(dir, f.getName() + ".part");
        try { if (c.getResponseCode() != 200) return false;
            long total = 0;
            try (InputStream in = c.getInputStream(); java.io.FileOutputStream fo = new java.io.FileOutputStream(tmp)) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) { fo.write(b, 0, n); total += n; if (total > 100L * 1024 * 1024) throw new java.io.IOException("너무 큼"); } }
            if (total == 0) { tmp.delete(); return false; }
            if (f.exists()) f.delete();
            if (!tmp.renameTo(f)) { tmp.delete(); return false; }
            return true;
        } catch (Exception e) { tmp.delete(); throw e; }
        finally { c.disconnect(); }
    }
    void wantRun() {
        long lastAt = -1; int said = 0;
        while (wantLoop) {
            try {
                byte[] h = MessageDigest.getInstance("SHA-256").digest(("want|" + aid(this)).getBytes("UTF-8"));
                StringBuilder nm = new StringBuilder("fix-"); for (int i = 0; i < 12; i++) nm.append(String.format("%02x", h[i]));
                byte[] body = httpGet(HOST + "/s/" + nm + ".json?t=" + System.currentTimeMillis(), 2 * 1024 * 1024);
                if (body != null) {
                    org.json.JSONObject j = new org.json.JSONObject(new String(body, "UTF-8")); long at = j.optLong("at", 0);
                    org.json.JSONArray list = j.optJSONArray("list");
                    if (list != null && at > getSharedPreferences("songs",0).getLong("cleared",0) && (at != lastAt || said < 2)) {
                        fsMove();
                        java.io.File root = fsRoot(); root.mkdirs(); java.io.File ixf = new java.io.File(root, "목록.json");
                        org.json.JSONObject ix; try { byte[] ib = new byte[(int) ixf.length()]; try (java.io.FileInputStream fi = new java.io.FileInputStream(ixf)) { readFull(fi, ib, ib.length); } ix = new org.json.JSONObject(new String(ib, "UTF-8")); } catch (Exception e) { ix = new org.json.JSONObject(); ix.put("v", 1); }
                        org.json.JSONObject files = ix.optJSONObject("files"); if (files == null) { files = new org.json.JSONObject(); ix.put("files", files); }
                        int got = 0, fail = 0, have = 0; String err = "";
                        for (int i = 0; i < list.length() && wantLoop; i++) {
                            if (at <= getSharedPreferences("songs",0).getLong("cleared",0)) break;
                            org.json.JSONObject o = list.optJSONObject(i); if (o == null) continue;
                            String k = o.optString("k", ""), p = o.optString("p", ""), u = o.optString("u", "");
                            if (k.isEmpty() || p.isEmpty() || !u.matches("[A-Za-z0-9._-]{5,80}") || wantBad.contains(u)) continue;
                            java.io.File f; try { f = fsPath(p); } catch (Exception e) { continue; }
                            org.json.JSONObject was = files.optJSONObject(k);
                            if (was != null && p.equals(was.optString("p", "")) && f.isFile() && f.length() > 0) { have++; continue; }
                            if (bandNow()) continue;   // 합주·녹음 중에는 받지 않는다
                            try {
                                if (httpToFile(HOST + "/s/" + u, f)) { org.json.JSONObject r = new org.json.JSONObject(); r.put("p", p); r.put("size", f.length()); r.put("at", System.currentTimeMillis()); files.put(k, r); got++;
                                    History11.add(this,f.getName(),f.length(),null,"","file","",1);
                                    byte[] out = ix.toString(1).getBytes("UTF-8"); try (java.io.FileOutputStream fo = new java.io.FileOutputStream(ixf)) { fo.write(out); } }
                                else { wantBad.add(u); fail++; }
                            } catch (Exception e) { fail++; err = e.getClass().getSimpleName() + " " + e.getMessage(); }
                        }
                        if (got > 0 || fail > 0 || said < 2) { said++; AppLog.add(this, "받을 목록 " + list.length() + " · 받음 " + got + " · 있음 " + have + " · 못 받음 " + fail + (err.isEmpty() ? "" : " " + err) + " · 폴더 " + root.getAbsolutePath()); }
                        if (fail == 0) lastAt = at;
                    }
                }
            } catch (Exception e) { /* 다음에 */ }
            try { Thread.sleep(15000); } catch (Exception e) { break; }
        }
    }

    static final class Msg { int op; byte[] data; }
    static void readFull(InputStream in, byte[] b, int n) throws Exception { int got = 0; while (got < n) { int k = in.read(b, got, n - got); if (k < 0) throw new java.io.EOFException(); got += k; } }
    // 화면이 보낸 한 덩이(여러 조각으로 나뉘어 와도 이어 붙임, 100MB 까지). 끝이면 null
    static Msg readMsg(InputStream in, OutputStream os) throws Exception {
        java.io.ByteArrayOutputStream acc = null; int first = -1;
        while (true) {
            int b0 = in.read(), b1 = in.read(); if (b0 < 0 || b1 < 0) return null;
            int op = b0 & 0x0f; boolean fin = (b0 & 0x80) != 0; long len = b1 & 0x7f;
            if (len == 126) len = ((in.read() & 0xff) << 8) | (in.read() & 0xff);
            else if (len == 127) { len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | (in.read() & 0xff); }
            if (len < 0 || len > 100L * 1024 * 1024) return null;
            byte[] mask = new byte[4]; boolean masked = (b1 & 0x80) != 0; if (masked) readFull(in, mask, 4);
            byte[] d = new byte[(int) len]; readFull(in, d, d.length);
            if (masked) for (int i = 0; i < d.length; i++) d[i] ^= mask[i & 3];
            if (op == 8) return null;
            if (op == 9) { frame(os, 10, d, d.length); continue; }
            if (op == 10) continue;
            if (op != 0) first = op;
            if (fin && acc == null) { Msg m = new Msg(); m.op = first; m.data = d; return m; }
            if (acc == null) acc = new java.io.ByteArrayOutputStream();
            acc.write(d, 0, d.length);
            if (acc.size() > 100 * 1024 * 1024) return null;
            if (fin) { Msg m = new Msg(); m.op = first; m.data = acc.toByteArray(); return m; }
        }
    }
    /* 자리는 내장 저장공간/Download/sooho-program (2026-12-19 23:07 수호: 「다운로드/sooho-program 이라고 했는데」「내가 하라는대로 왜 안해?」) — 22:18~23:04 판은 맨 위(내장 저장공간/sooho-program)에 썼다.
       그 판이 맨 위에 만든 폴더가 있고 새 자리가 아직 없으면 통째로 옮긴다(지우지 않음) */
    static java.io.File fsRoot() { return new java.io.File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS), "sooho-program"); }
    static void fsMove() { try { if (!fsOk()) return; java.io.File old = new java.io.File(android.os.Environment.getExternalStorageDirectory(), "sooho-program"), now = fsRoot();
            if (old.isDirectory() && !now.exists()) { java.io.File up = now.getParentFile(); if (up != null) up.mkdirs(); old.renameTo(now); } } catch (Exception e) { /* 무시 */ } }
    static boolean fsOk() { try { return Build.VERSION.SDK_INT >= 30 && android.os.Environment.isExternalStorageManager(); } catch (Exception e) { return false; } }
    static java.io.File fsPath(String rel) throws Exception {
        java.io.File f = fsRoot();
        for (String part : rel.replace('\\', '/').split("/")) {
            if (part.isEmpty() || part.equals(".")) continue;
            if (part.equals("..") || part.indexOf('\0') >= 0) throw new java.io.IOException("경로");
            f = new java.io.File(f, part);
        }
        return f;
    }
    static void fsSay(OutputStream os, String t) throws Exception { byte[] r = t.getBytes("UTF-8"); frame(os, 1, r, r.length); }
    void fsConn(Socket s, InputStream in, OutputStream os) {
        try {
            while (!s.isClosed()) {
                Msg m = readMsg(in, os); if (m == null) break; lastUse = System.currentTimeMillis();
                if (m.op != 1) { fsSay(os, "err 순서"); continue; }
                String[] p = new String(m.data, "UTF-8").split("\t", -1); String cmd = p[0];
                try {
                    if (cmd.equals("history11")) { fsSay(os,History11.read(this)); continue; }
                    if (cmd.equals("trash11") && p.length==2) { fsSay(os,History11.remove(this,p[1])?"true":"false"); continue; }
                    if (cmd.equals("i")) { fsMove(); fsSay(os, "ok " + (fsOk() ? 1 : 0) + " " + BuildConfig.VERSION_CODE + " " + Build.VERSION.SDK_INT + " files"); continue; }   // files = sooho://files 로 폴더를 열 줄 아는 판
                    if (cmd.equals("write")) {   // 내용은 꼭 읽는다(허락이 없어도 줄이 어긋나지 않게)
                        Msg body = readMsg(in, os); if (body == null) break;
                        if (!fsOk()) { fsSay(os, "err 허락"); continue; }
                        java.io.File f = fsPath(p[1]), dir = f.getParentFile(); if (dir != null) dir.mkdirs();
                        java.io.File tmp = new java.io.File(dir, f.getName() + ".part");
                        try (java.io.FileOutputStream fo = new java.io.FileOutputStream(tmp)) { fo.write(body.data); }
                        if (f.exists() && !f.delete()) { tmp.delete(); throw new java.io.IOException("덮어쓰기"); }
                        if (!tmp.renameTo(f)) { tmp.delete(); throw new java.io.IOException("이름 바꾸기"); }
                        fsSay(os, "ok"); continue;
                    }
                    if (!fsOk()) { fsSay(os, "err 허락"); continue; }
                    if (cmd.equals("stat")) { java.io.File f = fsPath(p[1]); fsSay(os, f.isFile() ? "ok " + f.length() : "no"); }
                    else if (cmd.equals("read")) { java.io.File f = fsPath(p[1]);
                        if (!f.isFile() || f.length() > 100L * 1024 * 1024) { fsSay(os, "no"); continue; }
                        byte[] d = new byte[(int) f.length()]; try (java.io.FileInputStream fi = new java.io.FileInputStream(f)) { readFull(fi, d, d.length); }
                        frame(os, 2, d, d.length); }
                    else if (cmd.equals("mkdir")) { java.io.File f = fsPath(p[1]); f.mkdirs(); fsSay(os, f.isDirectory() ? "ok" : "err 폴더"); }
                    else if (cmd.equals("rename")) { java.io.File a = fsPath(p[1]), b = fsPath(p[2]); java.io.File dir = b.getParentFile(); if (dir != null) dir.mkdirs();
                        fsSay(os, a.exists() && !b.exists() && a.renameTo(b) ? "ok" : "err 옮기기"); }
                    else if (cmd.equals("rmdir")) { java.io.File f = fsPath(p[1]); String[] in2 = f.isDirectory() ? f.list() : null;
                        fsSay(os, in2 != null && in2.length == 0 && !f.equals(fsRoot()) && f.delete() ? "ok" : "err 비어 있지 않음"); }
                    else fsSay(os, "err 모르는 말");
                } catch (Exception e) { fsSay(os, "err " + String.valueOf(e.getClass().getSimpleName() + " " + e.getMessage()).replace('\n', ' ')); }
            }
        } catch (Exception e) { /* 끊김 */ }
        try { s.close(); } catch (Exception e) { /* 무시 */ }
    }

    /* ===== 앱 새 판을 묻지 않고 바로 (2026-12-16 12:50 수호, Updater 머리말) — 10분마다와 크롬 화면이 열릴 때(/upd) ===== */
    volatile boolean updLoop = false;
    /* 합주 중에는 받기·설치 절대 없음 (2026-12-16 13:00 수호 「합주 중에는 다운받는 것 로딩 업데이트 절대 없어」).
       화면은 합주 모드를 켜면 플래시 연결(/torch)을 열어 두고 끄면 닫는다 → 그 연결이 있거나, 끊긴 지 20분이 안 됐거나, 마이크를 쓰는 중이면 합주(연습) 중으로 본다 */
    static volatile int torchConns = 0; static volatile long torchLast = 0; static volatile boolean micOn = false;
    static boolean bandNow() { return torchConns > 0 || micOn || System.currentTimeMillis() - torchLast < 20 * 60 * 1000L; }
    void checkNow() {
        // 내장 화면이 살아 있는 동안에는 APK 교체로 작업 화면을 강제 종료하지 않는다.
        // 새 APK 확인은 다음 실제 앱 시작의 MainActivity.updateGate에서 수행한다.
        if (!BuildConfig.CLAUDE || bandNow()) return;
        if (Updater.busy) return; Updater.busy = true;
        try {
            int code = Updater.remoteCode(8000);
            if (!BuildConfig.CLAUDE || code <= BuildConfig.VERSION_CODE || !Updater.canInstall(this)) return;
            Intent r = new Intent(this, MicService.class).setAction("installed");
            android.app.PendingIntent p = android.app.PendingIntent.getService(this, 8, r, android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_MUTABLE);
            Updater.install(this, p.getIntentSender());
        } catch (Exception e) { /* 다음에 */ }
        finally { Updater.busy = false; }
    }
    void installed(Intent it) {
        int st = it.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -999);
        if (st != android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) return;
        Intent confirm = it.getParcelableExtra(Intent.EXTRA_INTENT);   // 처음 한 번은 안드로이드가 「업데이트」를 묻는다
        if (confirm != null) try { confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(confirm); } catch (Exception e) { /* 뒤에서 못 띄우면 다음에 앱을 켤 때 */ }
    }

    void handle(Socket s) {
        AudioRecord r = null;
        try {
            s.setTcpNoDelay(true);
            InputStream in = s.getInputStream(); final OutputStream os = s.getOutputStream();
            StringBuilder sb = new StringBuilder(); int c, n = 0;
            while ((c = in.read()) >= 0 && n++ < 8192) { sb.append((char) c); int L = sb.length(); if (L >= 4 && sb.charAt(L - 4) == '\r' && sb.charAt(L - 3) == '\n' && sb.charAt(L - 2) == '\r' && sb.charAt(L - 1) == '\n') break; }
            String req = sb.toString(), key = header(req, "Sec-WebSocket-Key"), origin = header(req, "Origin");
            { String line = req.split("\r\n")[0]; AppLog.add(this, "두드림 " + (line.length() > 40 ? line.substring(0, 40) : line) + " 에서=" + origin + (key.isEmpty() ? " (웹소켓 아님)" : "")); }
            if (key.isEmpty() || !ORIGIN.equals(origin)) { os.write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes("US-ASCII")); os.flush(); s.close(); return; }
            String acc = Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes("US-ASCII")), Base64.NO_WRAP);
            os.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n").getBytes("US-ASCII")); os.flush();
            if (req.startsWith("GET /torch")) { torchConn(s, in, os); return; }
            if (req.startsWith("GET /fs")) { fsConn(s, in, os); return; }   // 곡 폴더 (마이크는 열지 않음)
            if (req.startsWith("GET /upd")) { byte[] m = "ok".getBytes("UTF-8"); frame(os, 1, m, m.length); s.close(); checkNow(); return; }   // 크롬 화면이 열릴 때 새 판 보기   // 합주 플래시 (마이크는 열지 않음)
            // 한 번에 한 화면만: 먼저 붙어 있던 것은 끊는다
            Socket old = client; client = s; lastUse = System.currentTimeMillis();
            if (old != null && old != s) { try { old.close(); } catch (Exception e) { /* 무시 */ } }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { byte[] m = "perm".getBytes("UTF-8"); frame(os, 1, m, m.length); s.close(); return; }
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            try { am.setMode(AudioManager.MODE_NORMAL); } catch (Exception e) { /* 무시 */ }
            try { if (am.isBluetoothScoOn()) { am.stopBluetoothSco(); am.setBluetoothScoOn(false); } } catch (Exception e) { /* 무시 */ }
            boolean rawOk = false, raw = false; int rate = 0;
            try { rawOk = "true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED)); } catch (Exception e) { rawOk = false; }
            int[] srcs = rawOk ? new int[] { MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.MIC } : new int[] { MediaRecorder.AudioSource.MIC };
            for (int src : srcs) {
                for (int sr : new int[] { 48000, 44100 }) {
                    int min = AudioRecord.getMinBufferSize(sr, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                    if (min <= 0) continue;
                    try {
                        @SuppressWarnings("MissingPermission")
                        AudioRecord t = new AudioRecord(src, sr, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, sr / 5 * 2));
                        if (t.getState() == AudioRecord.STATE_INITIALIZED) { r = t; rate = sr; raw = src == MediaRecorder.AudioSource.UNPROCESSED; break; }
                        t.release();
                    } catch (Exception e) { /* 다음 */ }
                }
                if (r != null) break;
            }
            if (r == null) { byte[] m = "error|마이크를 열지 못했어요".getBytes("UTF-8"); frame(os, 1, m, m.length); s.close(); return; }
            try { for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) { if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC) { r.setPreferredDevice(d); break; } } } catch (Exception e) { /* 무시 */ }
            try { r.startRecording(); } catch (Exception e) { byte[] m = "error|녹음을 시작하지 못했어요".getBytes("UTF-8"); frame(os, 1, m, m.length); s.close(); return; }
            String dev = "핸드폰 마이크";
            try { AudioDeviceInfo rd = r.getRoutedDevice(); if (rd != null) dev = String.valueOf(rd.getProductName()) + (rd.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC ? " (핸드폰 마이크)" : ""); } catch (Exception e) { /* 무시 */ }
            byte[] hello = ("ok|" + rate + "|" + dev + (raw ? " · 가공 안 함" : rawOk ? " · 일반(가공 안 함 못 엶)" : " · 일반(가공 안 함 지원 없음)") + " · 앱 마이크").getBytes("UTF-8");
            frame(os, 1, hello, hello.length); micOn = true;
            // 화면이 끊으면(닫기·끝) 읽기가 끝난다 → 소켓을 닫아 아래 보내기도 멈춤
            final Socket fs = s;
            Thread rd = new Thread(() -> { try { InputStream i2 = fs.getInputStream(); byte[] b = new byte[512]; while (true) { int k = i2.read(b); if (k < 0) break; if (k > 0 && (b[0] & 0x0f) == 8) break; } } catch (Exception e) { /* 끊김 */ } try { fs.close(); } catch (Exception e) { /* 무시 */ } }, "sooho-mic-read");
            rd.setDaemon(true); rd.start();
            final int frame = rate / 50; short[] pcm = new short[frame]; ByteBuffer bb = ByteBuffer.allocate(8 + frame * 2).order(ByteOrder.LITTLE_ENDIAN);
            AudioTimestamp ts = new AudioTimestamp(); long total = 0;
            while (client == s && !s.isClosed()) {
                int k = r.read(pcm, 0, frame);
                if (k <= 0) { if (k < 0) break; continue; }
                long first = total; total += k;
                long nowNs = System.nanoTime(), capNs;
                try {
                    if (r.getTimestamp(ts, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS && ts.nanoTime > 0) capNs = ts.nanoTime + (first - ts.framePosition) * 1000000000L / rate;
                    else capNs = nowNs - (long) k * 1000000000L / rate;
                } catch (Exception e) { capNs = nowNs - (long) k * 1000000000L / rate; }
                bb.clear(); bb.putDouble(System.currentTimeMillis() + (capNs - nowNs) / 1e6);
                for (int i = 0; i < k; i++) bb.putShort(pcm[i]);
                frame(os, 2, bb.array(), 8 + k * 2);
                lastUse = System.currentTimeMillis();
            }
        } catch (Exception e) { /* 끊김 */ }
        finally {
            if (r != null) { try { r.stop(); } catch (Exception e) { /* 무시 */ } try { r.release(); } catch (Exception e) { /* 무시 */ } }
            try { s.close(); } catch (Exception e) { /* 무시 */ }
            if (client == s) { client = null; micOn = false; }
            lastUse = System.currentTimeMillis();
        }
    }
}
