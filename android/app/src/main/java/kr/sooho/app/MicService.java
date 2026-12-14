package kr.sooho.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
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
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null && nm.getNotificationChannel(CH) == null) {
            NotificationChannel c = new NotificationChannel(CH, "마이크 대기", NotificationManager.IMPORTANCE_MIN); c.setShowBadge(false); nm.createNotificationChannel(c);
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("🎙 수호의 프로그램 마이크").setContentText("녹음·튜너를 쓸 때만 마이크를 열어요").setOngoing(true);
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(2, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE); else startForeground(2, n);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        lastUse = System.currentTimeMillis();
        if (server == null) { Thread t = new Thread(this::serve, "sooho-mic-server"); t.setDaemon(true); t.start(); }
        return START_NOT_STICKY;
    }

    void stopNow() {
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
        try { ss = new ServerSocket(PORT, 4, InetAddress.getByName("127.0.0.1")); ss.setSoTimeout(60000); } catch (Exception e) { return; }
        server = ss;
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

    void handle(Socket s) {
        AudioRecord r = null;
        try {
            s.setTcpNoDelay(true);
            InputStream in = s.getInputStream(); final OutputStream os = s.getOutputStream();
            StringBuilder sb = new StringBuilder(); int c, n = 0;
            while ((c = in.read()) >= 0 && n++ < 8192) { sb.append((char) c); int L = sb.length(); if (L >= 4 && sb.charAt(L - 4) == '\r' && sb.charAt(L - 3) == '\n' && sb.charAt(L - 2) == '\r' && sb.charAt(L - 1) == '\n') break; }
            String req = sb.toString(), key = header(req, "Sec-WebSocket-Key"), origin = header(req, "Origin");
            if (key.isEmpty() || !ORIGIN.equals(origin)) { os.write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes("US-ASCII")); os.flush(); s.close(); return; }
            String acc = Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes("US-ASCII")), Base64.NO_WRAP);
            os.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n").getBytes("US-ASCII")); os.flush();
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
            frame(os, 1, hello, hello.length);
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
            if (client == s) client = null;
            lastUse = System.currentTimeMillis();
        }
    }
}
