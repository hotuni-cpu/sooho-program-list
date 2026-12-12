package kr.sooho.app;

/* 음원을 앱이 저지연으로 튼다 (2026-12-10 04:43 수호: 「2단계 하자」 「그냥 바로 시작해」 — 늦음 줄이기 3번 2단계).
 *
 * 왜: 화면(웹)의 <audio> 는 안드로이드가 전기를 아끼는 「딥 버퍼」 길로 보내 귀에 들리기까지 오래 걸리고(약 0.2초 이상),
 *     재생 위치(currentTime)도 실제 소리보다 앞서간다. 앱의 AudioTrack 은 저지연(PERFORMANCE_MODE_LOW_LATENCY)으로 열 수 있고,
 *     getTimestamp 로 「지금 귀에 들리는 표본」을 정확히 안다.
 * 어떻게: 화면 재생기(alphaTab)는 그대로 두고 소리만 끈다(시계로만 씀). 같은 음원(PCM)을 받아 두었다가,
 *     화면이 0.25초마다 알려 주는 「화면 재생 위치」에 귀에 들리는 위치를 맞춘다(어긋나면 다시 시작해 맞춤 — 시작 늦음은 배워서 앞당김).
 * 화면과 주고받는 것 (window.SoohoNative):
 *   npBegin(표본 수/초, 채널 수, 전체 프레임 수) · npChunk(base64 16비트 PCM, 섞인 채널) · npEnd() → "ok"
 *   npSync(화면 위치 초, 볼륨 0~1, 재생 중 1/0) → JSON {on, pos(지금 들리는 위치), d(어긋남 초), lead}
 *   npStop() */

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTimestamp;
import android.media.AudioTrack;
import android.media.PlaybackParams;
import android.util.Base64;

class NativePlayer {
    short[] pcm = null; int rate = 48000, ch = 2, frames = 0, filled = 0; boolean ready = false;
    AudioTrack tr = null; Thread th = null; volatile boolean run = false;
    volatile int srcStart = 0;          // 이 AudioTrack 이 시작한 원본 프레임
    volatile int wpos = 0;              // 다음에 쓸 원본 프레임
    double lead = 0.0;                  // 다시 시작할 때 앞당기는 시간(초) — 시작 늦음을 배운 값
    long startedAt = 0; float vol = 1f; boolean wantPlay = false;
    final AudioTimestamp ts = new AudioTimestamp();
    /* 빠르기(1배가 아닐 때) (2026-12-12 수호: 「클로드 apk 버전만 싱크가 안 맞네」 — 화면이 음원을 1.02배로 틀자 이 저지연 재생이 꺼지고 웹 소리(늦게 나옴)로 나갔다).
       음높이는 그대로 두고 빠르기만 바꾼다(PlaybackParams). 1배가 아니면 저지연 길(빠르기를 못 바꿈) 대신 보통 길로 연다 — 늦음은 getTimestamp 로 재서 맞추므로 괜찮다 */
    volatile float speed = 1f;

    synchronized String begin(int r, int c, int n) {
        stop(); ready = false;
        if (r <= 0 || c < 1 || c > 2 || n <= 0 || (long) n * c > 60L * 1000 * 1000) return "error|크기";
        try { pcm = new short[n * c]; } catch (OutOfMemoryError e) { pcm = null; return "error|메모리"; }
        rate = r; ch = c; frames = n; filled = 0; return "ok";
    }
    synchronized String chunk(String b64) {
        if (pcm == null) return "error|시작 안 함";
        byte[] b = Base64.decode(b64, Base64.DEFAULT); int m = b.length / 2;
        for (int i = 0; i < m && filled < pcm.length; i++) pcm[filled++] = (short) ((b[2 * i] & 0xff) | (b[2 * i + 1] << 8));
        return "ok|" + filled;
    }
    synchronized String end() { ready = pcm != null && filled > 0; return ready ? "ok" : "error"; }

    /* 지금 귀에 들리는 원본 위치(초). 모르면 -1 */
    double heard() {
        AudioTrack t = tr; if (t == null) return -1;
        try {
            if (t.getTimestamp(ts) && ts.nanoTime > 0) return (srcStart + ts.framePosition + (System.nanoTime() - ts.nanoTime) / 1e9 * rate * speed) / rate;
        } catch (Exception e) { /* 아래로 */ }
        return -1;
    }

    synchronized void startAt(double sec) {
        stopTrack();
        int from = (int) Math.max(0, Math.min(frames - 1, Math.round(sec * rate)));
        int cm = ch == 2 ? AudioFormat.CHANNEL_OUT_STEREO : AudioFormat.CHANNEL_OUT_MONO;
        int min = AudioTrack.getMinBufferSize(rate, cm, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack t;
        try {
            t = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate).setChannelMask(cm).build())
                .setPerformanceMode(Math.abs(speed - 1f) < 0.001f ? AudioTrack.PERFORMANCE_MODE_LOW_LATENCY : AudioTrack.PERFORMANCE_MODE_NONE)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(Math.max(min, 2048 * ch * 2))
                .build();
        } catch (Exception e) { return; }
        try { t.setVolume(vol); } catch (Exception e) { /* 무시 */ }
        if (Math.abs(speed - 1f) >= 0.001f) { try { t.setPlaybackParams(new PlaybackParams().setSpeed(speed).setPitch(1f)); } catch (Exception e) { /* 못 바꾸면 1배로 — 맞추기가 다시 시작해 따라감 */ } }
        tr = t; srcStart = from; wpos = from; run = true; startedAt = System.nanoTime();
        try { t.play(); } catch (Exception e) { stopTrack(); return; }
        final AudioTrack ft = t;
        th = new Thread(() -> {
            final int blk = 256;
            while (run && tr == ft) {
                int p = wpos; if (p >= frames) { try { Thread.sleep(20); } catch (InterruptedException e) { break; } continue; }
                int n = Math.min(blk, frames - p);
                int w = ft.write(pcm, p * ch, n * ch, AudioTrack.WRITE_BLOCKING);
                if (w < 0) break;
                if (tr == ft) wpos = p + w / ch;
            }
        }, "sooho-np");
        th.start();
    }
    synchronized void stopTrack() {
        run = false; AudioTrack t = tr; tr = null;
        if (t != null) { try { t.pause(); t.flush(); } catch (Exception e) { /* 무시 */ } try { t.release(); } catch (Exception e) { /* 무시 */ } }
        th = null;
    }
    synchronized void stop() { stopTrack(); wantPlay = false; }

    /* 빠르기 바꾸기: 바뀌면 지금 자리에서 다시 연다(빠르기에 맞는 길로) */
    synchronized String setSpeed(double sp) {
        float v = (float) Math.max(0.5, Math.min(2.0, sp));
        if (Math.abs(v - speed) < 0.0005f) return "ok";
        double h = heard(); boolean modeSame = (Math.abs(speed - 1f) < 0.001f) == (Math.abs(v - 1f) < 0.001f); speed = v;
        AudioTrack t = tr;
        if (t != null && modeSame && Math.abs(v - 1f) >= 0.001f) { try { t.setPlaybackParams(new PlaybackParams().setSpeed(v).setPitch(1f)); return "ok"; } catch (Exception e) { /* 아래: 다시 열기 */ } }   // 보통 길끼리는 끊지 않고 바로
        if (t != null && h >= 0) startAt(h);
        return "ok";
    }
    /* 화면 위치(pos)에 맞추기. playing=false 면 멈춤 */
    synchronized String sync(double pos, double volume, boolean playing) {
        vol = (float) Math.max(0, Math.min(1, volume));
        if (!ready) return "{\"on\":false}";
        if (!playing) { if (tr != null) stopTrack(); wantPlay = false; return "{\"on\":true,\"play\":false}"; }
        try { if (tr != null) tr.setVolume(vol); } catch (Exception e) { /* 무시 */ }
        double h = heard(), d = h < 0 ? 0 : pos - h;   // + 면 앱 소리가 늦음
        boolean settling = tr != null && (System.nanoTime() - startedAt) < 400_000_000L;
        if (tr == null) { startAt(pos + lead); wantPlay = true; }
        else if (!settling && h >= 0 && Math.abs(d) > 0.025) {
            if (Math.abs(d) < 0.6) lead = Math.max(0, Math.min(0.5, lead + d));   // 다시 시작할 때 이만큼 더(덜) 앞당김
            startAt(pos + lead);
        }
        return String.format(java.util.Locale.ROOT, "{\"on\":true,\"play\":true,\"pos\":%.3f,\"d\":%.3f,\"lead\":%.3f}", h, d, lead);
    }
}
