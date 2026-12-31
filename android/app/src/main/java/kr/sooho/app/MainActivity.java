package kr.sooho.app;

/* 수호의 프로그램 리스트 — 안드로이드 앱 (2026-12-09 수호: 「이어폰 마이크를 쓰면 안 돼, 핸드폰 마이크로 녹음해야 돼」)
 *
 * 왜 앱인가: 크롬·삼성 인터넷(그리고 WebView 의 getUserMedia)은 마이크를 「인터넷 전화」용으로 열어 핸드폰을 통화 모드로 바꾼다.
 * 블루투스 이어폰이 연결돼 있으면 음악까지 통화 품질(먹먹·작게)이 된다. 일반 앱은 AudioRecord(MIC)로 핸드폰 마이크를
 * 통화 모드 없이 열 수 있다 → 이 앱은 화면은 깃허브 버전을 그대로 띄우고, 마이크만 직접 열어 소리를 화면(자바스크립트)에 넘긴다.
 *
 * 화면 쪽과 주고받는 것 (window.SoohoNative):
 *   micStart(원하는 표본 수) -> "ok|실제 표본 수|장치 이름" · "perm"(권한을 묻는 중 — 답이 오면 window.__soohoMicPerm(true/false))
 *   micStop()
 *   소리: 0.02초마다 window.__soohoMicData('16비트 리틀엔디언 모노 PCM 의 base64', 녹음된 시각(벽시계 ms, 조각 첫 표본))
 *     — 녹음된 시각은 AudioRecord.getTimestamp(소리가 실제로 마이크에 들어온 때) 로 구한다 (2026-12-10 04:37 수호: 「그래」 — 늦음 줄이기 3번 1단계)
 *   saveFile(파일 이름, 종류, base64) -> 저장한 곳(글) 또는 "" — 내려받기(blob:·data:)를 핸드폰의 다운로드·음악 폴더에
 *   version() -> 앱 판 번호
 *   npBegin·npChunk·npEnd·npSync·npStop — 음원 저지연 재생(NativePlayer.java)
 * 웹 페이지가 getUserMedia 로 마이크를 달라고 하면 거절한다(그 길은 통화 모드가 되므로) — tuner.js 의 soohoPhoneMic 이 앱이면 위 길을 쓴다. */

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTimestamp;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.content.res.Configuration;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    static final String START_URL = BuildConfig.START_URL;   // 깃허브 앱 = 깃허브 버전, 클로드 앱 = Claude 아티팩트 (app/build.gradle 의 두 종류)
    static final int REQ_MIC = 11, REQ_FILE = 12, REQ_LIB = 13;
    static final int REQ_MIC2 = 15;   // 노란 앱: 켤 때 마이크 허락(마이크 대기 일용)

    WebView web;
    static volatile boolean yellowWindowAlive;
    // Never restore a stopped WebView's POST/cache history: only reopen a successful HTTPS GET.
    private boolean yellowForeground, yellowPageFailed, yellowRecoveryTried, yellowFallbackStarted, yellowRendererRetried;
    private volatile boolean yellowLocalMode;
    private String yellowLoadingUrl, yellowFailureReason = "";
    private View yellowErrorView, yellowNativeMenu;
    private android.widget.TextView yellowNativeVersion;
    private android.widget.Button yellowUpdateButton;
    private boolean yellowUpdateChecking;
    private int yellowAvailableVersion;
    private long yellowLastCheck;
    private boolean yellowNativeVisible, yellowPageShown, yellowClearHistory;
    private String yellowInitialTarget;
    private long yellowVisualRequest;
    private static final String NATIVE_MENU_TAG = "sooho-native-menu";
    private static final String LOCAL_PAGE = "sooho-local";
    private static final String YELLOW_BOOT_SCHEMA = "sooho.yellow.bootSchema";
    private static final String LAUNCH_TAG = "SoohoLaunch";
    private final Handler yellowHandler = new Handler(Looper.getMainLooper());
    private final Runnable yellowTimeout = () -> {
        if (web != null) failYellowPage(web, "page load timeout");
    };
    private static final String YELLOW_LAST_PAGE = "sooho.yellow.lastPage";
    private String yellowDownloadToken;
    ValueCallback<Uri[]> fileCb;
    FrameLayout root;
    /* 클로드 앱: 가로로 눕히면 Claude 머리줄(「채팅하기·공유」)을 화면 밖으로 (2026-12-12 수호: 「가로화면 윗부분 없애는 방법 강구해봐」).
       전에는 Claude 화면 안에서 틀(아티팩트)을 CSS 로 화면 전체로 띄웠는데, 실제 Claude 화면에서는 머리줄이 그대로 남았다.
       → 웹 화면 안은 건드리지 않고, 앱이 웹 화면 자체를 머리줄 높이만큼 위로 올리고 그만큼 길게 만든다(머리줄은 화면 위 밖으로 나감).
       화면 쪽 스크립트는 가장 큰 틀(아티팩트)의 위쪽 자리(머리줄 높이)만 앱에 알려 준다. 세로면 원래대로 */
    static final String FULL_JS = "(function(){if(window.__soohoFull2)return;window.__soohoFull2=1;var last=-1;"
        + "setInterval(function(){var b=null,ba=0;document.querySelectorAll('iframe').forEach(function(f){var r=f.getBoundingClientRect(),a=r.width*r.height;if(a>ba&&r.width>200&&r.height>150){ba=a;b=f;}});"
        + "var land=innerWidth>innerHeight,t=land&&b?Math.round(b.getBoundingClientRect().top):0;if(t<0||t>240)t=0;"
        + "if(t!==last){last=t;try{SoohoNative.fullTop(t);}catch(e){}}},700);})()";
    int webShift = 0;
    void shiftWeb(float cssTop) {
        boolean land = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        @SuppressWarnings("deprecation") float k = web.getScale();
        int px = land && cssTop > 1 ? Math.round(cssTop * (k > 0 ? k : getResources().getDisplayMetrics().density)) : 0;
        if (px == webShift) return;
        webShift = px;
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) web.getLayoutParams();
        lp.topMargin = -px; lp.height = px > 0 ? root.getHeight() + px : FrameLayout.LayoutParams.MATCH_PARENT;
        web.setLayoutParams(lp);
    }
    View fsView; WebChromeClient.CustomViewCallback fsCb;
    volatile Thread micThread;
    volatile AudioRecord rec;

    // 두 앱의 맞춤 탭은 브라우저가 소유하므로 뷰어가 시간을 잰다.
    // 앱이 자체 WebView를 표시하는 경우에만 여기서 같은 제한을 적용한다.
    private static final long SCREEN_IDLE_MS = 20L * 60 * 1000;
    private static final String SCREEN_DEADLINE = "sooho.screenDeadline";
    private final Handler screenHandler = new Handler(Looper.getMainLooper());
    private final Runnable screenTimeout = this::updateScreen;
    private long keepUntil;
    private boolean screenHeld;

    private void releaseScreen() {
        screenHandler.removeCallbacks(screenTimeout);
        if (!screenHeld) return;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        screenHeld = false;
    }

    private void updateScreen() {
        long left = keepUntil - SystemClock.elapsedRealtime();
        if (web == null || left <= 0) { releaseScreen(); return; }
        if (!screenHeld) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            screenHeld = true;
        }
        screenHandler.removeCallbacks(screenTimeout);
        screenHandler.postDelayed(screenTimeout, left);
    }

    @Override
    public void onUserInteraction() {
        super.onUserInteraction();
        if (web == null) return;
        keepUntil = SystemClock.elapsedRealtime() + SCREEN_IDLE_MS;
        // 연속 입력 동안 타이머를 새로 만들지 않고 만료 시 남은 시간만 다시 잰다.
        if (!screenHeld) updateScreen();
    }

    // Only explicit launches restore a list. Resuming a live activity keeps its current page.
    private void restoreList(Intent request) {
        if (BuildConfig.CLAUDE || request == null || !Intent.ACTION_MAIN.equals(request.getAction())
                || !getSharedPreferences("sooho", MODE_PRIVATE).getBoolean("lastListGames", false)) return;
        try {
            startActivity(new Intent(this, GamesActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } catch (RuntimeException failure) {
            getSharedPreferences("sooho", MODE_PRIVATE).edit().putBoolean("lastListGames", false).apply();
        }
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        long initial = SystemClock.elapsedRealtime() + SCREEN_IDLE_MS;
        keepUntil = saved == null ? initial : Math.min(initial, saved.getLong(SCREEN_DEADLINE, initial));
        /* 클로드 앱 = 핸드폰 브라우저로 여는 단추 (2026-12-12 15:46 수호: 「apk 버전 싹 다 지우고 새로 웹 버전을 기반으로 다시 만들어」 → 15:48 「브라우저로 열면 맞아, 핸드폰도」).
           앱 안 웹 화면(WebView)은 소리 내는 길이 브라우저와 달라 싱크가 어긋났다 → 앱은 화면을 직접 그리지 않고, 기본 브라우저(크롬·삼성 인터넷)의 맞춤 탭으로 Claude 버전을 연다.
           엔진·소리·로그인이 브라우저와 똑같다(브라우저에 로그인돼 있으면 다시 로그인 안 함). 예전 앱 화면(setupClaude)은 쓰지 않는다 */
        /* 노란 앱(깃허브 버전): 화면은 브라우저 그대로, 마이크만 앱이 뒤에서 받아 넘긴다 (2026-12-15 03:23 수호 「2」 = ㄱ-2). MicService 머리말 참고.
           마이크 허락을 먼저 받고(허락이 있어야 마이크 종류의 앞쪽 일을 띄울 수 있다) → 마이크 대기 일을 띄우고 → 브라우저를 연다. 허락을 안 하면 예전처럼 브라우저만 */
        /* 앱 새 판 확인을 다시 (2026-12-15 04:55 수호: 「업그레이드 되게 버전 만들 수 없나?」): 12-12 에 브라우저만 여는 앱으로 바꾸면서 새 판 확인(checkUpdate)이 돌지 않게 됐었다.
           브라우저를 열기 전에 릴리스의 version.json 을 잠깐(길어도 2초) 보고, 새 판이 있으면 묻고 → 받아 설치. 없거나 「나중에」면 바로 연다 */
        /* 새 판 설치 결과로 다시 켜진 경우: 처음 한 번 「업데이트」를 물으면 그 창을 띄우고 기다림, 끝났으면(성공·실패) 평소처럼 */
        Intent gi = getIntent();
        if (openFiles(gi)) { finish(); return; }
        if (!BuildConfig.CLAUDE) {
            // Never open an installer, WebView or microphone on the launcher path.
            getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xfff5f7fb));
            installExitDetail();
            ensureYellowHome();
            gateDone = true;
            gateHold = false;
            if (gi != null && ACT_INSTALLED.equals(gi.getAction())) handleInstalled(gi);
            // Only the user's update button can initiate a download.
            checkYellowUpdate(false);
            if (saved == null) restoreList(gi);
            return;
        }
        if (gi != null && ACT_INSTALLED.equals(gi.getAction()) && gi.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -999) == android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) {
            gateDone = true; gateHold = true; handleInstalled(gi); return;
        }
        // 노란 앱은 자신의 브라우저를 소유한다. cold start에서만 새 판을 확인한다.
        // singleTask인 기존 Activity를 다시 열면 onNewIntent/onResume만 실행된다.
        updateGate();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putLong(SCREEN_DEADLINE, keepUntil);
        // The last successfully loaded page is already stored. Do not persist error/cache history.
    }

    @Override
    public void onBackPressed() {
        if (!BuildConfig.CLAUDE && (yellowNativeVisible || web == null || yellowErrorView != null)) {
            if (yellowErrorView != null) { returnToYellowHome(); return; }
            moveTaskToBack(true); return;
        }
        if (web == null) { super.onBackPressed(); return; }
        if (fsView != null) { web.evaluateJavascript("try{document.exitFullscreen()}catch(e){}", null); return; }
        if (web.canGoBack()) web.goBack();
        else if (!BuildConfig.CLAUDE) returnToYellowHome();
        else super.onBackPressed();
    }

    /* 가로로 눕히거나 전체화면이면 맨 위 상태 줄·아래 단추 줄을 숨김(밀면 잠깐 나옴), 세로면 보임 */
    @Override
    public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (web == null) return; bars(); if (c.orientation != Configuration.ORIENTATION_LANDSCAPE) shiftWeb(0); }
    @Override
    public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) { if (!BuildConfig.CLAUDE) ensureYellowHome(); bars(); } }
    @SuppressWarnings("deprecation")
    void bars() {
        boolean hide = fsView != null || getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        View d = getWindow().getDecorView();
        if (hide) d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        else d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    final NativePlayer np = new NativePlayer();   // 음원 저지연 재생 (2026-12-10 2단계)
    @Override
    protected void onDestroy() {
        yellowHandler.removeCallbacks(yellowTimeout);
        if (pendingAudio != null) { pendingAudio.finish(); pendingAudio = null; }
        releaseScreen(); stopMic(); np.stop();
        try { playState(false); } catch (Exception e) { /* 무시 */ }
        if (webPerm != null) { webPerm.deny(); webPerm = null; }
        if (web != null) {
            if (fileCb != null) { fileCb.onReceiveValue(null); fileCb = null; }
            if (root != null) root.removeAllViews();
            web.destroy(); web = null;
        }
        if (!BuildConfig.CLAUDE) yellowWindowAlive = false;
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_LIB) { libPicked(res == RESULT_OK && data != null ? data.getData() : null); return; }
        if (req != REQ_FILE || fileCb == null) return;
        Uri[] out = null;
        if (res == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount(); out = new Uri[n];
                for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) out = new Uri[] { data.getData() };
        }
        fileCb.onReceiveValue(out); fileCb = null;
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if(req==ReleaseAlert.REQUEST){
            if(res.length>0 && res[0]==PackageManager.PERMISSION_GRANTED) ReleaseDelivery.start(getApplicationContext());
            return;
        }
        if (req == REQ_MIC2) {
            if (!BuildConfig.CLAUDE) {
                LocalRequest request = pendingAudio;
                pendingAudio = null;
                if (request != null) {
                    if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) request.connect();
                    else request.finish();
                }
                return;
            }
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) startMicService();
            openProgram(); return;
        }
        if (req == REQ_WEBMIC) { PermissionRequest pr = webPerm; webPerm = null; if (pr != null) { if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) pr.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE }); else pr.deny(); } return; }
        if (req != REQ_MIC) return;
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        js("window.__soohoMicPerm && window.__soohoMicPerm(" + ok + ")");
    }

    String appVersion() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "1"; }
    }

    void js(final String code) { runOnUiThread(() -> { try { web.evaluateJavascript(code, null); } catch (Exception e) { /* 무시 */ } }); }

    /* ---------- 마이크: 핸드폰 마이크, 통화 모드 없이 ---------- */
    synchronized String startMic(int want) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            runOnUiThread(() -> requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_MIC));
            return "perm";
        }
        stopMic();
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        try { am.setMode(AudioManager.MODE_NORMAL); } catch (Exception e) { /* 무시 */ }   // 통화 모드로 두지 않는다
        try { if (am.isBluetoothScoOn()) { am.stopBluetoothSco(); am.setBluetoothScoOn(false); } } catch (Exception e) { /* 무시 */ }
        int[] rates = want > 0 ? new int[] { want, 48000, 44100 } : new int[] { 48000, 44100 };
        AudioRecord r = null; int rate = 0, buf = 0; boolean raw = false;
        /* 가공 안 함 길 먼저 (2026-12-15 02:15 수호: 「핸드폰 녹음이 통화음질로 녹음되는데」→「그래 만들자'」):
           일반 마이크 길(MIC)은 기기 제조사의 잡음 줄이기·자동 음량을 거칠 수 있다 → 기기가 지원하면 UNPROCESSED(가공 안 함)로 받고, 안 되면 예전 MIC 로 */
        boolean rawOk = false;
        try { rawOk = Build.VERSION.SDK_INT >= 24 && "true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED)); } catch (Exception e) { rawOk = false; }
        int[] srcs = rawOk ? new int[] { MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.MIC } : new int[] { MediaRecorder.AudioSource.MIC };
        for (int src : srcs) {
            for (int sr : rates) {
                int min = AudioRecord.getMinBufferSize(sr, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                if (min <= 0) continue;
                buf = Math.max(min, sr / 5 * 2);   // 0.2초
                try {
                    @SuppressWarnings("MissingPermission")
                    AudioRecord t = new AudioRecord(src, sr, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buf);
                    if (t.getState() == AudioRecord.STATE_INITIALIZED) { r = t; rate = sr; raw = src == MediaRecorder.AudioSource.UNPROCESSED; break; }
                    t.release();
                } catch (Exception e) { /* 다음 표본 수 */ }
            }
            if (r != null) break;
        }
        if (r == null) return "error|마이크를 열지 못했어요";
        String dev = "핸드폰 마이크";
        try {   // 핸드폰에 붙은 마이크를 고른다(블루투스 이어폰 마이크 말고)
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC) { r.setPreferredDevice(d); break; }
            }
        } catch (Exception e) { /* 무시 */ }
        try { r.startRecording(); } catch (Exception e) { r.release(); return "error|녹음을 시작하지 못했어요"; }
        rec = r;
        final AudioRecord fr = r; final int frame = rate / 50;   // 0.02초씩
        Thread t = new Thread(() -> {
            short[] sb = new short[frame]; byte[] bb = new byte[frame * 2];
            AudioTimestamp ts = new AudioTimestamp(); long total = 0; final int sr = fr.getSampleRate();
            while (micThread == Thread.currentThread()) {
                int n = fr.read(sb, 0, frame);
                if (n <= 0) { if (n < 0) break; continue; }
                long first = total; total += n;
                // 이 조각 첫 표본이 마이크에 들어온 때: 기기가 알려 주는 (표본 번호, 시각) 짝에서 거꾸로 계산. 못 받으면 「지금 − 조각 길이」
                long nowNs = System.nanoTime(), capNs;
                try {
                    if (fr.getTimestamp(ts, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS && ts.nanoTime > 0) capNs = ts.nanoTime + (first - ts.framePosition) * 1000000000L / sr;
                    else capNs = nowNs - (long) n * 1000000000L / sr;
                } catch (Exception e) { capNs = nowNs - (long) n * 1000000000L / sr; }
                double capWall = System.currentTimeMillis() + (capNs - nowNs) / 1e6;
                for (int i = 0; i < n; i++) { bb[2 * i] = (byte) (sb[i] & 0xff); bb[2 * i + 1] = (byte) ((sb[i] >> 8) & 0xff); }
                final String b64 = Base64.encodeToString(bb, 0, n * 2, Base64.NO_WRAP);
                js("window.__soohoMicData && window.__soohoMicData('" + b64 + "'," + String.format(java.util.Locale.ROOT, "%.1f", capWall) + ")");
            }
        }, "sooho-mic");
        micThread = t; t.start();
        try { AudioDeviceInfo rd = r.getRoutedDevice(); if (rd != null) dev = String.valueOf(rd.getProductName()) + (rd.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC ? " (핸드폰 마이크)" : ""); } catch (Exception e) { /* 무시 */ }
        return "ok|" + rate + "|" + dev + (raw ? " · 가공 안 함" : rawOk ? " · 일반(가공 안 함 못 엶)" : " · 일반(가공 안 함 지원 없음)");
    }

    synchronized void stopMic() {
        micThread = null;
        AudioRecord r = rec; rec = null;
        if (r != null) { try { r.stop(); } catch (Exception e) { /* 무시 */ } try { r.release(); } catch (Exception e) { /* 무시 */ } }
    }

    /* ---------- 파일 저장: 다운로드 폴더(소리는 음악/수호 녹음) ---------- */
    String save(String name, String mime, String b64) {
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            String safe = name == null || name.isEmpty() ? "수호 파일" : name.replaceAll("[\\\\/:*?\"<>|]", " ");
            boolean audio = mime != null && mime.startsWith("audio/");
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                if (mime != null && !mime.isEmpty()) v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, audio ? Environment.DIRECTORY_MUSIC + "/수호 녹음" : Environment.DIRECTORY_DOWNLOADS + "/수호");
                Uri base = audio ? MediaStore.Audio.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                Uri u = getContentResolver().insert(base, v);
                if (u == null) return "";
                try (OutputStream os = getContentResolver().openOutputStream(u)) { os.write(data); }
                return (audio ? "음악/수호 녹음/" : "다운로드/수호/") + safe;
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(audio ? Environment.DIRECTORY_MUSIC : Environment.DIRECTORY_DOWNLOADS), audio ? "수호 녹음" : "수호");
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, safe);
                try (FileOutputStream os = new FileOutputStream(f)) { os.write(data); }
                return f.getAbsolutePath();
            }
        } catch (Exception e) { return ""; }
    }

    /* ===== 내 악보함을 앱 밖 폴더에 (2026-12-10 수호: 「앱 삭제할 때 지워지지 않도록」 「다음 버전 설치하면 사용할 수 있게」) =====
       앱 안 저장(IndexedDB)은 앱을 지우면 같이 지워진다 → 핸드폰의 「문서/수호 악보함」 폴더에 악보 파일 + 목록(_악보함.json)을 둔다.
       안드로이드는 앱을 새로 깔면 폴더 허락이 사라지므로, 그때 한 번 폴더 고르기 창이 그 폴더를 열어 둔 채 뜨고 「이 폴더 사용」만 누르면 된다. */
    static final String LIB_DIR = "수호 악보함";
    Uri libTree() {
        String u = getSharedPreferences("sooho", MODE_PRIVATE).getString("libTree", null);
        if (u == null) return null;
        Uri t = Uri.parse(u);
        for (android.content.UriPermission p : getContentResolver().getPersistedUriPermissions()) if (p.getUri().equals(t) && p.isWritePermission()) return t;
        return null;
    }
    void libPick() {
        runOnUiThread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 29) {   // 폴더가 없으면 먼저 만든다(안내 글 하나) — 고르기 창이 바로 그 폴더를 열게
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, "수호 악보함 안내.txt");
                    v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOCUMENTS + "/" + LIB_DIR);
                    if (!getSharedPreferences("sooho", MODE_PRIVATE).getBoolean("libNote", false)) {
                        try { Uri n = getContentResolver().insert(MediaStore.Files.getContentUri("external"), v); if (n != null) try (OutputStream os = getContentResolver().openOutputStream(n)) { os.write("수호의 프로그램 「내 악보함」 폴더예요. 이 폴더를 지우면 악보함이 비어요.\n".getBytes("UTF-8")); } } catch (Exception e) { /* 이미 있음 */ }
                        getSharedPreferences("sooho", MODE_PRIVATE).edit().putBoolean("libNote", true).apply();
                    }
                }
                Intent it = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                it.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                if (Build.VERSION.SDK_INT >= 26) it.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,
                    android.provider.DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:" + Environment.DIRECTORY_DOCUMENTS + "/" + LIB_DIR));
                Toast.makeText(this, "「" + LIB_DIR + "」 폴더에서 「이 폴더 사용」을 눌러 주세요", Toast.LENGTH_LONG).show();
                startActivityForResult(it, REQ_LIB);
            } catch (Exception e) { js("window.__soohoLibPicked && window.__soohoLibPicked(false)"); }
        });
    }
    void libPicked(Uri t) {
        boolean ok = false;
        if (t != null) try {
            getContentResolver().takePersistableUriPermission(t, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            getSharedPreferences("sooho", MODE_PRIVATE).edit().putString("libTree", t.toString()).apply(); ok = true;
        } catch (Exception e) { ok = false; }
        js("window.__soohoLibPicked && window.__soohoLibPicked(" + ok + ")");
    }
    /* 폴더 안 파일: 이름 → 문서 id */
    java.util.Map<String, String> libKids(Uri t) {
        java.util.Map<String, String> m = new java.util.HashMap<>();
        Uri kids = android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(t, android.provider.DocumentsContract.getTreeDocumentId(t));
        try (android.database.Cursor c = getContentResolver().query(kids, new String[] { android.provider.DocumentsContract.Document.COLUMN_DOCUMENT_ID, android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            while (c != null && c.moveToNext()) m.put(c.getString(1), c.getString(0));
        } catch (Exception e) { /* 무시 */ }
        return m;
    }
    synchronized String libRead(String name) {
        Uri t = libTree(); if (t == null) return null;
        String id = libKids(t).get(name); if (id == null) return "";
        try (java.io.InputStream in = getContentResolver().openInputStream(android.provider.DocumentsContract.buildDocumentUriUsingTree(t, id))) {
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream(); byte[] b = new byte[65536]; int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            return Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) { return null; }
    }
    synchronized String libWrite(String name, String mime, String b64) {
        Uri t = libTree(); if (t == null) return "none";
        try {
            String id = libKids(t).get(name); Uri u;
            if (id != null) u = android.provider.DocumentsContract.buildDocumentUriUsingTree(t, id);
            else u = android.provider.DocumentsContract.createDocument(getContentResolver(), android.provider.DocumentsContract.buildDocumentUriUsingTree(t, android.provider.DocumentsContract.getTreeDocumentId(t)), mime == null || mime.isEmpty() ? "application/octet-stream" : mime, name);
            if (u == null) return "error";
            try (OutputStream os = getContentResolver().openOutputStream(u, "wt")) { os.write(Base64.decode(b64, Base64.DEFAULT)); }
            return "ok";
        } catch (Exception e) { return "error|" + e.getMessage(); }
    }
    synchronized String libDelete(String name) {
        Uri t = libTree(); if (t == null) return "none";
        String id = libKids(t).get(name); if (id == null) return "ok";
        try { android.provider.DocumentsContract.deleteDocument(getContentResolver(), android.provider.DocumentsContract.buildDocumentUriUsingTree(t, id)); return "ok"; } catch (Exception e) { return "error"; }
    }

    class Bridge {
        @JavascriptInterface public String libState() { return libTree() != null ? "ok" : "none"; }
        @JavascriptInterface public void libPick() { MainActivity.this.libPick(); }
        @JavascriptInterface public String libRead(String name) { String r = MainActivity.this.libRead(name); return r == null ? "!" : r; }
        @JavascriptInterface public String libWrite(String name, String mime, String b64) { return MainActivity.this.libWrite(name, mime, b64); }
        @JavascriptInterface public String libDelete(String name) { return MainActivity.this.libDelete(name); }
        @JavascriptInterface public String micStart(int want) { return startMic(want); }
        @JavascriptInterface public void micStop() { stopMic(); }
        @JavascriptInterface public String version() { return appVersion(); }
        @JavascriptInterface public void fullTop(final float top) { runOnUiThread(() -> shiftWeb(top)); }
        @JavascriptInterface public String npBegin(int rate, int ch, int frames) { return np.begin(rate, ch, frames); }
        @JavascriptInterface public String npChunk(String b64) { return np.chunk(b64); }
        @JavascriptInterface public String npEnd() { return np.end(); }
        @JavascriptInterface public String npSync(double pos, double vol, boolean playing) { return np.sync(pos, vol, playing); }
        @JavascriptInterface public void npStop() { np.stop(); }
        @JavascriptInterface public String npSpeed(double sp) { return np.setSpeed(sp); }   // 1배가 아닌 빠르기 (2026-12-12)
        /* 재생 중이면 앱을 살려 둠(PlayService) — 다른 앱·화면 끄기에도 계속 (2026-12-10 수호) */
        @JavascriptInterface public void playState(boolean on) { MainActivity.this.playState(on); }
        @JavascriptInterface public String saveFile(String name, String mime, String b64) {
            final String where = save(name, mime, b64);
            runOnUiThread(() -> Toast.makeText(MainActivity.this, where.isEmpty() ? "저장하지 못했어요: " + name : "저장했어요: " + where, Toast.LENGTH_LONG).show());
            return where;
        }
    }

    /* ===== 앱 저절로 새 판 (2026-12-09 수호: 「업데이트가 잘되는 앱이어야 해, 자동으로」) =====
       화면(프로그램)은 열 때마다 깃허브의 새 판이라 따로 할 일이 없다. 앱 자체가 바뀌었을 때만:
       켤 때 릴리스의 version.json(깃허브가 앱을 만들 때 같이 올림)을 보고, 지금 앱보다 새것이면 묻고 → 받아서 → 안드로이드 설치 창(「업데이트」 한 번 누름).
       같은 서명 열쇠(Secrets 의 SOOHO_KEYSTORE)로 만든 판끼리만 덮어 설치된다. */
    static final String REL = "https://github.com/hotuni-cpu/sooho-program-list/releases/download/android-app/";
    static final String ACT_INSTALLED = "kr.sooho.app.INSTALLED";
    boolean updAsked = false;

    void checkUpdate() {
        if (!BuildConfig.CLAUDE) { checkYellowUpdate(true); return; }
        new Thread(() -> {
            try {
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(REL + Updater.versionAsset() + "?t=" + System.currentTimeMillis()).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(8000); c.setInstanceFollowRedirects(true);
                if (c.getResponseCode() != 200) return;
                java.io.InputStream in = c.getInputStream(); byte[] b = new byte[4096]; int n, t = 0; java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                while ((n = in.read(b)) > 0 && (t += n) < 65536) bo.write(b, 0, n); in.close();
                org.json.JSONObject j = new org.json.JSONObject(bo.toString("UTF-8"));
                final int code = j.optInt("code", 0);
                if (code <= BuildConfig.VERSION_CODE) return;
                final String apk = BuildConfig.CLAUDE ? "sooho-claude.apk" : "sooho-github.apk";
                runOnUiThread(() -> {
                    if (updAsked || isFinishing()) return; updAsked = true;
                    new android.app.AlertDialog.Builder(this)
                        .setTitle("앱 새 판이 있어요")
                        .setMessage("새 판(" + code + ")을 받아 설치할까요? 악보·설정은 그대로 남아요.")
                        .setPositiveButton("설치", (d, w) -> downloadInstall(apk))
                        .setNegativeButton("나중에", null).show();
                });
            } catch (Exception e) { /* 인터넷이 없으면 다음에 */ }
        }).start();
    }

    void downloadInstall(String apk) {
        if (!BuildConfig.CLAUDE) { ensureYellowHome(); checkYellowUpdate(true); return; }
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(this, "「이 출처 허용」을 켜고 뒤로 돌아오면 설치가 이어져요", Toast.LENGTH_LONG).show();
            pendingApk = apk;
            try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); }
            catch (Exception e) { pendingApk = null; gateFail(); }
            return;
        }
        new Thread(() -> {
            try {
                Intent it = new Intent(this, MainActivity.class).setAction(ACT_INSTALLED);
                android.app.PendingIntent p = android.app.PendingIntent.getActivity(this, 7, it, android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_MUTABLE);
                Updater.install(this, p.getIntentSender());
            } catch (Exception e) {
                runOnUiThread(() -> { Toast.makeText(this, "새 판을 받지 못했어요: " + e.getMessage(), Toast.LENGTH_LONG).show(); gateFail(); });
            }
        }).start();
    }
    String pendingApk = null;
    boolean playOn = false;
    void playState(boolean on) {
        if (on == playOn) return; playOn = on;
        try {
            Intent it = new Intent(this, PlayService.class);
            if (on) {
                /* 알림 허용은 묻지 않음 (2026-12-10 07:57 수호: 「알림은 필요 없어」) — 안드로이드 13 이상은 허용이 없으면 알림이 안 보여도 앱은 살아 있음 */
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(it); else startService(it);
            } else { it.setAction("stop"); startService(it); }
        } catch (Exception e) { /* 무시 — 알림 없이도 화면을 켜 두면 재생은 됨 */ }
    }


    /* 로그인(Claude·구글)을 한 번 하면 다음에 앱을 켜도 그대로 — 쿠키를 바로 기기에 적어 둔다 */
    @Override
    protected void onPause() {
        releaseScreen();
        yellowForeground = false;
        // 다른 앱으로 잠깐 갈 때 WebView를 중지/파괴하거나 페이지를 다시 읽지 않는다.
        super.onPause();
        // Avoid initializing a broken WebView provider just to flush cookies when the native menu is open.
        if (web != null || BuildConfig.CLAUDE) new Thread(() -> { try { android.webkit.CookieManager.getInstance().flush(); } catch (Exception e) { /* 무시 */ } }, "sooho-cookie-flush").start();
    }

    @Override
    protected void onResume() {
        super.onResume();
        yellowForeground = true;
        if (!BuildConfig.CLAUDE) {
            if (yellowPageShown) inspectRelease(web);
            ensureYellowHome();
            // The menu has already been attached. Re-entering through the launcher must never wait on permission or install.
            if (!yellowPageShown && yellowNativeMenu != null && yellowErrorView == null) revealYellowHome();
        }
        if (filesAsking && SystemClock.elapsedRealtime() - filesAskAt > 800) { filesAsking = false; proceedOpen(); return; }
        if (web != null) { updateScreen(); bars(); }
        if (yellowPageFailed) recoverYellow();
        if (BuildConfig.CLAUDE && pendingApk != null) {
            String a = pendingApk; pendingApk = null;
            if (Updater.canInstall(this)) downloadInstall(a);
            else gateFail(); // declining the installer permission must not leave a blank Activity
        }
    }

    @Override
    protected void onNewIntent(Intent it) {
        super.onNewIntent(it);
        setIntent(it);
        if (openFiles(it)) return;
        if (!BuildConfig.CLAUDE) ensureYellowHome();
        if (handleInstalled(it)) return;
        restoreList(it);
        // 홈 아이콘/최근 앱에서 돌아올 때 같은 Activity의 WebView를 그대로 보여 준다.
        // loadUrl, reload, updateGate, finish를 호출하지 않는다.
        if (web != null) bars();
    }
    /** 설치 결과 (처음 한 번은 안드로이드가 「업데이트」를 물음, 실패하면 지금 판으로 그냥 연다) */
    boolean handleInstalled(Intent it) {
        if (it == null || !ACT_INSTALLED.equals(it.getAction())) return false;
        int st = it.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -999);
        if (!BuildConfig.CLAUDE) {
            gateHold = false; gateDone = true; pendingApk = null;
            // Old self-install callbacks must not obscure or relaunch the yellow app.
            ensureYellowHome();
            android.util.Log.i(LAUNCH_TAG, "legacy installer result=" + st + " native home preserved");
            return true;
        }
        if (st == android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = it.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) try { startActivity(confirm); } catch (Exception e) { gateFail(); }
            else gateFail();
        } else if (st == android.content.pm.PackageInstaller.STATUS_SUCCESS) {
            gateHold = false;
            gateDone = true;
            // The installer can deliver success via a new intent to a previously empty Activity.
            if (!BuildConfig.CLAUDE) { ensureYellowHome(); }
        } else {
            String m = it.getStringExtra(android.content.pm.PackageInstaller.EXTRA_STATUS_MESSAGE);
            Toast.makeText(this, "설치가 안 됐어요" + (st == android.content.pm.PackageInstaller.STATUS_FAILURE_CONFLICT || st == android.content.pm.PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ? " — 서명이 달라요. 기존 앱을 지우지 말고 관리자에게 문의하세요" : (m != null ? ": " + m : "")), Toast.LENGTH_LONG).show();
            gateFail();
        }
        if (!BuildConfig.CLAUDE) ensureYellowHome();
        return true;
    }
    /* ===== 클로드 앱을 처음부터 웹 버전 기반으로 다시 (2026-12-12 15:23 수호: 「apk 버전은 쓰레기야, 처음부터 웹버전 기반으로 다시 만들어」) =====
       핸드폰 삼성 인터넷으로 claude.ai 를 여는 것과 똑같이 동작하게: 화면(프로그램)에 아무것도 덧붙이지 않는다.
       뺀 것: 앱 다리(window.SoohoNative — 앱 재생기·앱 마이크·악보함 폴더·화면 꺼져도 재생), 「SoohoApp」 이름표, 머리줄 가리기 스크립트·웹 화면 옮기기, 웹 마이크 거절.
       남긴 것(브라우저가 원래 하는 일): 로그인 유지(쿠키), 파일 고르기, 전체화면, 마이크 허락 묻기, 내려받기, 뒤로 가기, 화면 켜 두기, 앱 새 판 확인.
       노란 앱(깃허브 버전)은 그대로 둔다. */
    boolean gateDone = false, gateHold = false;
    /* 여는 차례: 노란 앱은 마이크 허락 → 마이크 대기 일 → 브라우저, 주황 앱은 바로 브라우저 */
    void proceedOpen() {
        if (!BuildConfig.CLAUDE) { ensureYellowHome(); return; }
        if (true) {   // 주황 앱도 같은 길 (12-19 23:18)
            AppLog.add(this, "앱 켬 마이크허락=" + (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) + " 파일허락=" + MicService.fsOk());
            if (filesAsk()) { AppLog.add(this, "모든 파일 접근 화면 띄움"); return; }   // 돌아오면 onResume 이 이어서 연다
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { startMicService(); openProgram(); }
            else requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_MIC2);
            return;
        }
        openProgram();
    }
    /* 곡 폴더(내장 저장공간/sooho-program)에 쓰려면 안드로이드 11 부터 「모든 파일 접근」을 한 번 켜야 한다 (2026-12-19 22:09 수호).
       그 설정 화면을 앱이 바로 띄운다 — 켜고 뒤로 오면 이어서 열린다. 안 켜도 앱은 그대로 열리고, 두 번 물은 뒤에는 다시 묻지 않는다 */
    /* 내 악보함의 「📁 sooho-program 폴더」 (2026-12-19 22:13 수호: 「내악보함에 sooho-program 을 여는 버튼을 만들어줘」 → 22:40 「1」 = 파일 앱으로 폴더 열기).
       화면(크롬)은 파일 앱을 직접 못 띄워서 sooho://files 로 이 앱을 부르고, 앱이 파일 앱을 띄운다. 차례: 삼성 내 파일(그 폴더에서 시작) → 안드로이드 기본 파일 앱(그 폴더) → 내 파일만 열기 */
    boolean openFiles(Intent it) {
        try {
            Uri d = it == null ? null : it.getData();
            if (d == null || !"sooho".equals(d.getScheme()) || !"files".equals(d.getHost())) return false;
            if ("1".equals(d.getQueryParameter("cleanup"))) {
                startActivity(new Intent(this, StorageCleanup.class));
                return true;
            }
            MicService.fsMove(); java.io.File dir = MicService.fsRoot(); try { if (MicService.fsOk()) dir.mkdirs(); } catch (Exception e) { /* 무시 */ }
            try { Intent s = new Intent("samsung.myfiles.intent.action.LAUNCH_MY_FILES"); s.setPackage("com.sec.android.app.myfiles"); s.putExtra("samsung.myfiles.intent.extra.START_PATH", dir.getAbsolutePath()); s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(s); return true; } catch (Exception e) { /* 다음 */ }
            try { Intent v = new Intent(Intent.ACTION_VIEW); v.setDataAndType(Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload%2Fsooho-program"), "vnd.android.document/directory"); v.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(v); return true; } catch (Exception e) { /* 다음 */ }
            try { Intent l = getPackageManager().getLaunchIntentForPackage("com.sec.android.app.myfiles"); if (l != null) { startActivity(l); Toast.makeText(this, "내장 저장공간 → Download → sooho-program 폴더를 열어 주세요", Toast.LENGTH_LONG).show(); return true; } } catch (Exception e) { /* 다음 */ }
            Toast.makeText(this, "파일 앱을 열지 못했어요", Toast.LENGTH_LONG).show();
            return true;
        } catch (Exception e) { return false; }
    }
    boolean filesAsking = false; long filesAskAt = 0;
    boolean filesAsk() {
        if (true) return false;   // 설정 화면을 자동으로 띄우지 않는다.
        try {
            if (Build.VERSION.SDK_INT < 30 || android.os.Environment.isExternalStorageManager()) return false;
            android.content.SharedPreferences sp = getSharedPreferences("sooho", MODE_PRIVATE);
            int n = sp.getInt("filesAsked", 0); if (n >= 2) return false;
            sp.edit().putInt("filesAsked", n + 1).apply();
            Intent it = new Intent(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, android.net.Uri.parse("package:" + getPackageName()));
            filesAsking = true; filesAskAt = SystemClock.elapsedRealtime(); startActivity(it);
            android.widget.Toast.makeText(this, "곡을 Download/sooho-program 에 저장하려면 여기서 허용을 켜고 뒤로 돌아오세요", android.widget.Toast.LENGTH_LONG).show();
            return true;
        } catch (Exception e) { filesAsking = false; return false; }
    }
    void updateGate() {
        if (!BuildConfig.CLAUDE) { ensureYellowHome(); checkYellowUpdate(false); return; }
        final android.os.Handler h = new android.os.Handler(android.os.Looper.getMainLooper());
        final Runnable go = () -> { if (gateDone) return; gateDone = true; proceedOpen(); };
        h.postDelayed(go, 2000);   // 답이 늦으면(인터넷 느림·없음) 기다리지 않고 연다
        new Thread(() -> {
            int code = 0;
            try {
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(REL + Updater.versionAsset() + "?t=" + System.currentTimeMillis()).openConnection();
                c.setConnectTimeout(1800); c.setReadTimeout(1800); c.setInstanceFollowRedirects(true);
                if (c.getResponseCode() == 200) {
                    java.io.InputStream in = c.getInputStream(); byte[] b = new byte[4096]; int n, t = 0; java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                    while ((n = in.read(b)) > 0 && (t += n) < 65536) bo.write(b, 0, n); in.close();
                    code = new org.json.JSONObject(bo.toString("UTF-8")).optInt("code", 0);
                }
            } catch (Exception e) { code = 0; }
            final int fc = code;
            runOnUiThread(() -> {
                if (gateDone) return;
                if (fc <= BuildConfig.VERSION_CODE || isFinishing() || isDestroyed() || MicService.bandNow()
                    || (!BuildConfig.CLAUDE && web != null)) { go.run(); return; }   // 합주 중에는 설치 없음 (12-16 13:00 수호)
                gateDone = true; gateHold = true;
                downloadInstall(Updater.apk());   // 묻지 않고 바로 (12-16 12:50 수호 「묻지 않고 바로 설치 가능하게」)
            });
        }, "sooho-update").start();
    }
    void gateFail() {
        if (!BuildConfig.CLAUDE) { gateHold = false; ensureYellowHome(); return; }
        if (gateHold) { gateHold = false; proceedOpen(); }
    }   // 새 판 설치가 안 되면 지금 판으로 그냥 연다
    void startMicService() {
        try { Intent it = new Intent(this, MicService.class); if (Build.VERSION.SDK_INT >= 26) startForegroundService(it); else startService(it); } catch (Exception e) { AppLog.add(this, "일 띄우기 실패 " + e.getClass().getSimpleName() + " " + e.getMessage()); /* 못 띄우면 브라우저 마이크로(예전대로) */ }
    }
    void openProgram() {
        if (isFinishing() || isDestroyed()) return;
        if (BuildConfig.CLAUDE) { openInBrowser(); return; }
        ensureYellowHome();
    }

    int yellowDp(float dp) { return (int)(dp * getResources().getDisplayMetrics().density + .5f); }
    private LocalRequest pendingAudio;
    // One binding per requested operation. No listener at launch or on resume.
    private final class LocalRequest implements android.content.ServiceConnection {
        final WebView view;
        final String kind;
        android.webkit.JsPromptResult reply;
        boolean bound, done;
        LocalRequest(WebView v, String k, android.webkit.JsPromptResult r) {
            view = v; kind = k; reply = r;
        }
        final Runnable failed = this::finish;
        void connect() {
            if (view != web || isDestroyed() || isFinishing()) { finish(); return; }
            try {
                bound = getApplicationContext().bindService(new Intent(MainActivity.this, MicService.class),
                    this, android.content.Context.BIND_AUTO_CREATE);
                if (bound) { yellowHandler.postDelayed(failed, 5000); return; }
            } catch (RuntimeException ignored) {}
            finish();
        }
        public void onServiceConnected(android.content.ComponentName name, android.os.IBinder binder) {
            if (done || !(binder instanceof MicService.LocalBinder)) { finish(); return; }
            ((MicService.LocalBinder)binder).open(kind, address -> yellowHandler.post(() -> {
                if (done || view != web || isDestroyed() || isFinishing()) { finish(); return; }
                yellowHandler.removeCallbacks(failed);
                reply.confirm(address); reply = null;
            }), () -> yellowHandler.post(this::finish));
        }
        public void onServiceDisconnected(android.content.ComponentName name) { finish(); }
        void finish() {
            if (done) return;
            done = true;
            yellowHandler.removeCallbacks(failed);
            if (bound) getApplicationContext().unbindService(this);
            if (reply != null) { reply.confirm(""); reply = null; }
        }
    }
    static String menuField(String row, String key) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\b" + key + "\\s*:\\s*'([^']*)'").matcher(row);
        return m.find() ? m.group(1) : "";
    }
    int menuNumber(String row, int fallback) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\bnum\\s*:\\s*(\\d+)").matcher(row);
        try { return m.find() ? Integer.parseInt(m.group(1)) : fallback; } catch (Exception ignored) { return fallback; }
    }
    boolean menuHasNumber(String row) { return java.util.regex.Pattern.compile("\\bnum\\s*:\\s*\\d+").matcher(row).find(); }
    android.widget.TextView yellowText(String text, int size, int color, boolean bold) {
        android.widget.TextView t = new android.widget.TextView(this);
        t.setText(text); t.setTextSize(size); t.setTextColor(color);
        if (bold) t.setTypeface(null, android.graphics.Typeface.BOLD);
        return t;
    }
    android.graphics.drawable.GradientDrawable yellowCard(int color, int radius) {
        android.graphics.drawable.GradientDrawable d = new android.graphics.drawable.GradientDrawable();
        d.setColor(color); d.setCornerRadius(yellowDp(radius)); return d;
    }
    void yellowMenuCard(android.widget.LinearLayout list, String number, String emoji, String title, String desc, String color, Runnable action) {
        android.widget.LinearLayout card = new android.widget.LinearLayout(this);
        card.setOrientation(android.widget.LinearLayout.HORIZONTAL); card.setGravity(android.view.Gravity.CENTER_VERTICAL);
        card.setPadding(yellowDp(12), yellowDp(12), yellowDp(12), yellowDp(12));
        android.graphics.drawable.GradientDrawable bg = yellowCard(0xffffffff, 17);
        bg.setStroke(yellowDp(1), 0xffe3e9f2); card.setBackground(bg);
        android.widget.LinearLayout.LayoutParams row = new android.widget.LinearLayout.LayoutParams(-1, -2);
        row.bottomMargin = yellowDp(9); list.addView(card, row);
        int accent = 0xff4a7bd0;
        try { if (!color.isEmpty()) accent = android.graphics.Color.parseColor(color); } catch (IllegalArgumentException ignored) {}
        android.widget.TextView n = yellowText(number, 17, 0xffffffff, true); n.setGravity(android.view.Gravity.CENTER);
        n.setBackground(yellowCard(accent, 22));
        android.widget.LinearLayout.LayoutParams np = new android.widget.LinearLayout.LayoutParams(yellowDp(42), yellowDp(42));
        np.rightMargin = yellowDp(10); card.addView(n, np);
        android.widget.TextView icon = yellowText(emoji, 24, 0xff17233a, false);
        android.widget.LinearLayout.LayoutParams ip = new android.widget.LinearLayout.LayoutParams(-2,-2); ip.rightMargin = yellowDp(10); card.addView(icon, ip);
        android.widget.LinearLayout words = new android.widget.LinearLayout(this); words.setOrientation(android.widget.LinearLayout.VERTICAL);
        words.addView(yellowText(title, 17, 0xff152033, true));
        if (!desc.isEmpty()) words.addView(yellowText(desc, 12, 0xff5d6b7d, false));
        card.addView(words, new android.widget.LinearLayout.LayoutParams(0,-2,1f));
        card.addView(yellowText("›", 22, 0xff6b7b92, true));
        card.setContentDescription(number + " " + title); card.setFocusable(true);
        card.setOnClickListener(v -> action.run());
    }
    void ensureYellowRoot() {
        if (root != null) {
            if (root.getParent() == null) setContentView(root);
            return;
        }
        root = new FrameLayout(this); root.setBackgroundColor(0xfff5f7fb);
        android.widget.TextView boot = yellowText("수호의 프로그램 · 앱 " + appVersion(), 20, 0xff152033, true);
        boot.setGravity(android.view.Gravity.CENTER);
        root.addView(boot, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
    }

    void checkYellowUpdate(boolean manual) {
        if (BuildConfig.CLAUDE || isFinishing() || isDestroyed() || yellowUpdateChecking) return;
        if (!manual && yellowLastCheck != 0 && SystemClock.elapsedRealtime() - yellowLastCheck < 60000) return;
        yellowUpdateChecking = true; yellowLastCheck = SystemClock.elapsedRealtime();
        if (yellowUpdateButton != null) yellowUpdateButton.setText("새 버전 확인 중…");
        new Thread(() -> {
            final int code = Updater.remoteCode(6000);
            runOnUiThread(() -> {
                yellowUpdateChecking = false;
                if (isFinishing() || isDestroyed()) return;
                yellowAvailableVersion = code > BuildConfig.VERSION_CODE ? code : 0;
                if (yellowUpdateButton != null) yellowUpdateButton.setText(yellowAvailableVersion > 0 ? "새 버전 " + yellowAvailableVersion + " 받기" : "새 버전 확인");
                if (manual && yellowAvailableVersion == 0) Toast.makeText(this, code == 0 ? "업데이트 서버에 연결하지 못했어요. 프로그램은 그대로 사용할 수 있어요." : "최신 버전입니다", Toast.LENGTH_SHORT).show();
            });
        }, "sooho-version-check-only").start();
    }

    void yellowUpdateClick() {
        if (yellowAvailableVersion <= BuildConfig.VERSION_CODE) { checkYellowUpdate(true); return; }
        if (MicService.bandNow()) { Toast.makeText(this,"연주가 끝난 뒤 업데이트해 주세요.",Toast.LENGTH_SHORT).show(); return; }
        // Explicit download only: the OS installer is separate from this Activity.
        try {
            Intent download = new Intent(Intent.ACTION_VIEW, Uri.parse(REL + "sooho-github.apk?v=" + yellowAvailableVersion));
            startActivity(download);
        } catch (RuntimeException e) {
            Toast.makeText(this, "다운로드를 열지 못했어요. 기존 프로그램은 그대로 사용할 수 있어요.", Toast.LENGTH_LONG).show();
        }
    }
    // 사용자가 요청할 때만 이 앱의 직전 종료 원인을 읽는다. 기기 밖으로 보내지 않는다.
    // Keep one local diagnostic. Never store exception messages, song data or URLs.
    private static boolean detailInstalled;
    private void installExitDetail() {
        if (detailInstalled) return;
        Thread.UncaughtExceptionHandler previous=Thread.getDefaultUncaughtExceptionHandler();
        if (previous==null) return;
        android.content.SharedPreferences log=getSharedPreferences("yellowLastCrash",MODE_PRIVATE);
        Thread.setDefaultUncaughtExceptionHandler((thread,error)->{
            try {
                Throwable cause=error;
                for(int i=0;i<5 && cause.getCause()!=null;i++) cause=cause.getCause();
                String detail=cause.getClass().getSimpleName();
                for(StackTraceElement frame:cause.getStackTrace()){
                    if(frame.getClassName().startsWith("kr.sooho.app.")){
                        detail+=" · "+frame.getClassName().substring("kr.sooho.app.".length())+"."+frame.getMethodName()+":"+frame.getLineNumber();
                        break;
                    }
                }
                log.edit().putLong("time",System.currentTimeMillis()).putString("detail",detail).commit();
            } catch(Throwable ignored) {} finally { previous.uncaughtException(thread,error); }
        });
        detailInstalled=true;
    }
    void yellowExitInfo() {
        if (Build.VERSION.SDK_INT < 30) return;
        new Thread(() -> {
            String reason = "확인 가능한 기록이 없습니다.";
            try {
                android.app.ActivityManager am = getSystemService(android.app.ActivityManager.class);
                for (android.app.ApplicationExitInfo e : am.getHistoricalProcessExitReasons(getPackageName(), 0, 8)) {
                    if (!getPackageName().equals(e.getProcessName())) continue;
                    String label;
                    switch (e.getReason()) {
                    case android.app.ApplicationExitInfo.REASON_LOW_MEMORY: label = "기기 메모리 부족"; break;
                    case android.app.ApplicationExitInfo.REASON_CRASH: label = "앱 오류"; break;
                    case android.app.ApplicationExitInfo.REASON_CRASH_NATIVE: label = "기본 라이브러리 오류"; break;
                    case android.app.ApplicationExitInfo.REASON_ANR: label = "앱 응답 없음"; break;
                    case android.app.ApplicationExitInfo.REASON_USER_REQUESTED: label = "사용자 요청으로 종료"; break;
                    default: label = "안드로이드 종료 코드 " + e.getReason();
                    }
                    reason = android.text.format.DateFormat.format("MM-dd HH:mm:ss", e.getTimestamp()) + " · " + label;
                    android.content.SharedPreferences log=getSharedPreferences("yellowLastCrash",MODE_PRIVATE);
                    if (e.getReason()==android.app.ApplicationExitInfo.REASON_CRASH &&
                        Math.abs(e.getTimestamp()-log.getLong("time",0))<15000)
                        reason+="\n"+log.getString("detail","");
                    break;
                }
            } catch (RuntimeException ignored) {}
            final String message = reason;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed() || !yellowForeground) return;
                new android.app.AlertDialog.Builder(this).setTitle("노란 앱 직전 종료 기록")
                    .setMessage(message).setPositiveButton("닫기", null).show();
            });
        }, "yellow-exit-info").start();
    }
    void ensureYellowHome() {
        if (BuildConfig.CLAUDE || isFinishing() || isDestroyed()) return;
        ensureYellowRoot();
        yellowWindowAlive = true;
        if (yellowNativeMenu == null) {
            android.widget.ScrollView scroll = new android.widget.ScrollView(this);
            scroll.setTag(NATIVE_MENU_TAG); scroll.setFillViewport(true); scroll.setBackgroundColor(0xfff5f7fb);
            // The native menu does not depend on the WebView GPU pipeline.
            scroll.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
            android.widget.LinearLayout list = new android.widget.LinearLayout(this);
            list.setOrientation(android.widget.LinearLayout.VERTICAL);
            list.setPadding(yellowDp(16), yellowDp(20), yellowDp(16), yellowDp(24)); scroll.addView(list);
            android.widget.TextView title = yellowText("수호의 프로그램 리스트", 25, 0xff152033, true);
            title.setGravity(android.view.Gravity.CENTER); list.addView(title);
            yellowNativeVersion = yellowText("앱 " + appVersion(), 12, 0xff65748a, false);
            yellowNativeVersion.setGravity(android.view.Gravity.CENTER); yellowNativeVersion.setPadding(0, yellowDp(3), 0, yellowDp(6)); list.addView(yellowNativeVersion);
            if (Build.VERSION.SDK_INT >= 30) {
                android.widget.Button history = new android.widget.Button(this);
                history.setText("직전 종료 기록"); history.setOnClickListener(v -> yellowExitInfo());
                list.addView(history);
            }
            yellowUpdateButton = new android.widget.Button(this);
            yellowUpdateButton.setText("새 버전 확인"); yellowUpdateButton.setAllCaps(false);
            yellowUpdateButton.setOnClickListener(v -> yellowUpdateClick()); list.addView(yellowUpdateButton);
            int count = 0, seq = 0;
            try (java.io.InputStream in = getAssets().open("sooho-web/index.html")) {
                java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) != -1) bytes.write(buf, 0, n);
                String html = bytes.toString("UTF-8");
                int start = html.indexOf("var PROGRAMS = ["), end = html.indexOf("];", start);
                if (start < 0 || end < 0) throw new java.io.IOException("program list missing");
                java.util.regex.Matcher rows = java.util.regex.Pattern.compile("\\{\\s*name\\s*:\\s*'[^']+'[^}]*\\}").matcher(html.substring(start, end));
                while (rows.find()) {
                    String row = rows.group(), name = menuField(row,"name"), file = menuField(row,"url");
                    boolean games = file.isEmpty() && row.contains("url: JAEY_URL");
                    if (name.isEmpty() || (!games && !file.matches("[A-Za-z0-9][A-Za-z0-9._-]*\\.html")) || "judge.html".equals(file) || "claude.html".equals(file)) continue;
                    int no = menuHasNumber(row) ? menuNumber(row, 0) : ++seq;
                    String upgraded = menuField(row,"upgraded");
                    final Uri destination = Uri.parse(games ? "https://hotuni-cpu.github.io/jay-game-list/" : START_URL + file + ("capture7.html".equals(file) && !upgraded.isEmpty() ? "?v=" + Uri.encode(upgraded) : ""));
                    String desc = menuField(row,"desc") + (upgraded.isEmpty() ? "" : "\n최종 업그레이드 " + upgraded);
                    final boolean outside = games;
                    yellowMenuCard(list, Integer.toString(no), menuField(row,"emoji"), name, desc, menuField(row,"color"), () -> {
                        if (outside) { try { startActivity(new Intent(this, GamesActivity.class)); } catch (RuntimeException ignored) {} }   // 앱 안에서 열어 Download/Jay games 에 저장 (2026-12-23)
                        else openYellowPage(destination, false);
                    });
                    count++;
                }
            } catch (Exception e) { android.util.Log.w(LAUNCH_TAG, "native list source " + e.getClass().getSimpleName()); }
            if (count == 0) yellowMenuCard(list,"1","📖","기타프로 페이지 뷰어","악보 열기 및 재생","", () -> openYellowPage(Uri.parse(START_URL + "viewer.html"), true));
            yellowMenuCard(list,"↗","🌐","기존 웹 목록","앱 안에서 기존 화면 열기","", () -> openYellowPage(Uri.parse(START_URL), true));
            yellowNativeMenu = scroll;
            root.addView(scroll, new FrameLayout.LayoutParams(-1,-1));
            if (root.getChildCount() > 1 && root.getChildAt(0) instanceof android.widget.TextView) root.removeViewAt(0);
            yellowNativeVisible = true;
            android.util.Log.i(LAUNCH_TAG, "native menu ready items=" + count + " activity=" + System.identityHashCode(this));
        }
        if (!yellowPageShown && yellowErrorView == null) revealYellowHome();
    }
    void revealYellowHome() {
        if (yellowNativeMenu == null) return;
        yellowNativeVisible = true; yellowNativeMenu.setVisibility(View.VISIBLE); yellowNativeMenu.bringToFront();
    }
    void returnToYellowHome() {
        yellowHandler.removeCallbacks(yellowTimeout);
        yellowVisualRequest++;
        yellowLoadingUrl = null; yellowInitialTarget = null; yellowPageShown = false;
        yellowPageFailed = false; yellowRecoveryTried = false; yellowFallbackStarted = false;
        if (yellowErrorView != null && root != null) { root.removeView(yellowErrorView); yellowErrorView = null; }
        if (web != null) { try { web.stopLoading(); web.loadUrl("about:blank"); } catch (RuntimeException ignored) {} }
        ensureYellowHome(); revealYellowHome();
        if (yellowNativeVersion != null) yellowNativeVersion.setText("앱 " + appVersion());
    }
    void openYellowPage(Uri target, boolean local) {
        if (!isProgramUrl(target) || isFinishing() || isDestroyed()) return;
        ensureYellowHome(); revealYellowHome();
        if (yellowErrorView != null) { root.removeView(yellowErrorView); yellowErrorView = null; }
        yellowPageShown = false; yellowFallbackStarted = false; yellowPageFailed = false;
        yellowRecoveryTried = false; yellowRendererRetried = false; yellowClearHistory = true;
        yellowInitialTarget = local ? localYellowUrl(target) : freshYellowUrl(target);
        if (yellowNativeVersion != null) yellowNativeVersion.setText("앱 " + appVersion() + " · 내부 화면 연결");
        try {
            if (web == null) setupYellow();
            else loadYellow(yellowInitialTarget);
        } catch (RuntimeException e) {
            discardYellowWeb(); showYellowError("내장 브라우저 초기화: " + e.getClass().getSimpleName());
        }
    }

    void openInBrowser() {
        Intent it = new Intent(Intent.ACTION_VIEW, Uri.parse(START_URL + "#soohoapp&pkg=" + getPackageName() + "&aid=" + MicService.aid(this))   /* pkg: 폴더 단추가 이 앱으로 바로 오게(어느 앱으로 열지 묻지 않게, 12-19 23:30) */);   // 노란 앱에서 열었다는 표시 — 화면이 앱 마이크 문을 두드려 봄
        Bundle ex = new Bundle(); ex.putBinder("android.support.customtabs.extra.SESSION", null); it.putExtras(ex);
        it.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", 0xFF1F1F1F);
        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        /* 노란 앱은 크롬으로 연다 (2026-12-15 04:50 수호: 「사람들에게 어려운 걸 시킬 순 없어」): 삼성 인터넷은 앱 마이크 문(127.0.0.1) 연결을 곧바로 막고(기록 appmic error),
           같은 갤럭시의 크롬은 허락 창 한 번 뒤 연결됐다. 기본 브라우저를 바꾸라고 시키지 않게 앱이 크롬을 직접 연다. 크롬이 없으면 예전처럼 기본 브라우저 */
        boolean opened = false;
        /* 주황 앱도 크롬으로 (2026-12-19 23:01 수호 사진: Claude 앱 안의 작은 카드로 열림 — 「항상 크게 열리게 해줘」): 꾸러미를 정하지 않으면 claude.ai 주소를 Claude 앱이 가져가 작은 카드로 연다 */
        { try { Intent ch = new Intent(it); ch.setPackage("com.android.chrome"); startActivity(ch); opened = true; } catch (Exception e) { opened = false; } }
        if (!opened) { try { startActivity(it); opened = true; } catch (ActivityNotFoundException e) { Toast.makeText(this, "브라우저를 찾지 못했어요", Toast.LENGTH_LONG).show(); } }
        if (opened || BuildConfig.CLAUDE) finish();
        else {
            new android.app.AlertDialog.Builder(this).setTitle("수호의 프로그램을 열 수 없어요")
                .setMessage("인터넷 연결과 Android System WebView를 확인한 뒤 다시 시도하세요. 악보와 저장 데이터는 지우지 않았습니다.")
                .setPositiveButton("다시 시도", (d,w) -> recreate()).setNegativeButton("닫기", (d,w) -> finish()).show();
        }
    }
    static final int REQ_WEBMIC = 14;
    PermissionRequest webPerm;
    // 같은 저장소의 HTTPS 페이지에만 이 앱의 파일/마이크 권한을 허용한다.
    static boolean isProgramUrl(Uri u) {
        if (u == null || !"https".equals(u.getScheme())
                || !"hotuni-cpu.github.io".equalsIgnoreCase(u.getHost())
                || (u.getPort() != -1 && u.getPort() != 443) || u.getUserInfo() != null) return false;
        String p = u.getPath();
        return p != null && (p.equals("/sooho-program-list") || p.startsWith("/sooho-program-list/"));
    }
    static boolean isProgramOrigin(Uri u) {
        return u != null && "https".equals(u.getScheme())
                && "hotuni-cpu.github.io".equalsIgnoreCase(u.getHost())
                && (u.getPort() == -1 || u.getPort() == 443) && u.getUserInfo() == null;
    }
    void rememberYellowPage(String url) {
        if (url == null || !isProgramUrl(Uri.parse(url))) return;
        // 쿼리/해시(공유 링크·로그인 등)는 디스크의 마지막 화면 기록에 복사하지 않는다.
        Uri u = Uri.parse(url);
        String page = u.buildUpon().clearQuery().fragment(null).build().toString();
        android.content.SharedPreferences p = getSharedPreferences("sooho", MODE_PRIVATE);
        if (!page.equals(p.getString(YELLOW_LAST_PAGE, ""))) p.edit().putString(YELLOW_LAST_PAGE, page).apply();
    }
    String yellowStartUrl() {
        android.content.SharedPreferences prefs = getSharedPreferences("sooho", MODE_PRIVATE);
        // The first start after migration always shows the bundled official menu.
        if (prefs.getInt(YELLOW_BOOT_SCHEMA, 0) != 2) {
            prefs.edit().putInt(YELLOW_BOOT_SCHEMA, 2).remove(YELLOW_LAST_PAGE).apply();
            return localYellowUrl(Uri.parse(START_URL));
        }
        Uri u = Uri.parse(prefs.getString(YELLOW_LAST_PAGE, START_URL));
        if (!isProgramUrl(u) || yellowIsHome(u)) return localYellowUrl(Uri.parse(START_URL));
        return freshYellowUrl(u);
    }
    String freshYellowUrl(Uri u) {
        return u.buildUpon().clearQuery().appendQueryParameter("appstart", Long.toString(System.currentTimeMillis()))
            .encodedFragment("soohoapp&pkg=" + getPackageName() + "&aid=" + MicService.aid(this)).build().toString();
    }
    static boolean yellowIsHome(Uri u) {
        String p = u.getPath();
        return "/sooho-program-list".equals(p) || "/sooho-program-list/".equals(p) || "/sooho-program-list/index.html".equals(p);
    }
    String localYellowUrl(Uri u) {
        if (yellowIsHome(u)) u = Uri.parse(START_URL + "index.html");
        return Uri.parse(freshYellowUrl(u)).buildUpon().appendQueryParameter(LOCAL_PAGE, "1").build().toString();
    }
    static boolean sameYellowDocument(String a, String b) {
        if (a == null || b == null) return false;
        Uri x = Uri.parse(a), y = Uri.parse(b);
        // WebView callbacks may omit or normalize the anchor. Never treat that as a page failure.
        return x.buildUpon().fragment(null).build().equals(y.buildUpon().fragment(null).build());
    }
    static String bundledYellowPath(Uri u) {
        if (!isProgramUrl(u)) return null;
        if (yellowIsHome(u)) return "index.html";
        String path = u.getPath().substring("/sooho-program-list/".length());
        if (!path.matches("[A-Za-z0-9][A-Za-z0-9._-]*") || path.contains("..")) return null;
        if (!(path.endsWith(".html") || path.endsWith(".js") || path.endsWith(".css") || path.equals("app-icon-192.png"))) return null;
        return path;
    }
    android.webkit.WebResourceResponse bundledYellowResponse(WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!"GET".equals(r.getMethod()) || !isProgramUrl(u)) return null;
        String file = bundledYellowPath(u);
        if (file == null) return null;
        boolean marked = "1".equals(u.getQueryParameter(LOCAL_PAGE));
        if (r.isForMainFrame()) {
            yellowLocalMode = marked;
            if (!marked) return null;
        } else {
            // The bundle is used for static dependencies, not for API calls, remote version checks or HTML fetches.
            // Only the viewer's embedded score panel may use bundled HTML here.
            boolean scorePanel = file.equals("score4.html") && "1".equals(u.getQueryParameter("viewer"));
            if (!yellowLocalMode || (file.endsWith(".html") && !scorePanel)) return null;
        }
        String mime = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "application/javascript"
            : file.endsWith(".css") ? "text/css" : "image/png";
        try {
            java.io.InputStream in = getAssets().open("sooho-web/" + file);
            java.util.Map<String,String> headers = new java.util.HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new android.webkit.WebResourceResponse(mime, file.endsWith(".png") ? null : "UTF-8", 200, "OK", headers, in);
        } catch (java.io.IOException e) { return null; }
    }
    private final ReleaseAlert releaseAlert=new ReleaseAlert();
    private void inspectRelease(WebView view) {
        if (view == null || view != web || !yellowForeground || !yellowPageShown) return;
        try { releaseAlert.inspect(this,view); }
        catch (RuntimeException e) { android.util.Log.w(LAUNCH_TAG,"release check unavailable",e); }
    }
    void yellowReady(WebView v, String url) {
        if (v != web || yellowPageFailed || yellowFallbackStarted || !sameYellowDocument(url, yellowLoadingUrl)) return;
        // A DOM callback alone does not guarantee a rendered frame. Keep the Android list visible
        // until WebView reports the visual state is ready to draw.
        final long request = ++yellowVisualRequest;
        v.postVisualStateCallback(request, new WebView.VisualStateCallback() {
            @Override public void onComplete(long id) {
                if (id != yellowVisualRequest || v != web || yellowPageFailed || yellowFallbackStarted || !sameYellowDocument(url, yellowLoadingUrl)) return;
                yellowHandler.removeCallbacks(yellowTimeout);
                v.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
                if (yellowRecoveryTried || yellowClearHistory) { v.clearHistory(); yellowRecoveryTried = false; yellowClearHistory = false; }
                rememberYellowPage(url);
                yellowPageShown = true; yellowNativeVisible = false;
                if (yellowNativeMenu != null) yellowNativeMenu.setVisibility(View.GONE);
                v.post(() -> inspectRelease(v));
                android.util.Log.i(LAUNCH_TAG, "ready local=" + yellowLocalMode + " instance=" + System.identityHashCode(v));
            }
        });
    }
    void failYellowPage(WebView v, String reason) {
        if (v != web || yellowFallbackStarted || yellowPageFailed) return;
        yellowPageFailed = true;
        yellowFailureReason = reason;
        yellowHandler.removeCallbacks(yellowTimeout);
        android.util.Log.w(LAUNCH_TAG, "page failure " + reason);
        AppLog.add(this, "노란 앱 화면 오류: " + reason);
        if (yellowForeground) recoverYellow();
    }
    void recoverYellow() {
        if (!yellowPageFailed || yellowFallbackStarted || !yellowForeground || isFinishing()) return;
        if (web == null) {
            if (!yellowRendererRetried) {
                yellowRendererRetried = true;
                yellowInitialTarget = localYellowUrl(Uri.parse(START_URL));
                try { setupYellow(); } catch (RuntimeException e) { discardYellowWeb(); showYellowError("내장 화면 재생성: " + e.getClass().getSimpleName()); }
            } else showYellowError(yellowFailureReason);
            return;
        }
        if (yellowRecoveryTried) { showYellowError(yellowFailureReason); return; }
        yellowRecoveryTried = true;
        final WebView v = web;
        final Uri previous = Uri.parse(yellowLoadingUrl == null ? START_URL : yellowLoadingUrl);
        // A network failure retries the same bundled program. If that is already local, retry the bundled menu.
        Uri target = isProgramUrl(previous) && bundledYellowPath(previous) != null
            && !"1".equals(previous.getQueryParameter(LOCAL_PAGE)) ? previous : Uri.parse(START_URL);
        final String next = localYellowUrl(target);
        yellowHandler.post(() -> {
            if (v != web || yellowFallbackStarted || isFinishing()) return;
            if (!yellowForeground) { yellowRecoveryTried = false; return; }
            try { loadYellow(next); }
            catch (RuntimeException e) { showYellowError("다시 열기: " + e.getClass().getSimpleName()); }
        });
    }
    void loadYellow(String url) {
        yellowHandler.removeCallbacks(yellowTimeout);
        yellowVisualRequest++;
        web.stopLoading();
        yellowLoadingUrl = url;
        yellowLocalMode = "1".equals(Uri.parse(url).getQueryParameter(LOCAL_PAGE));
        yellowPageFailed = false;
        web.getSettings().setCacheMode(yellowLocalMode ? WebSettings.LOAD_NO_CACHE : WebSettings.LOAD_DEFAULT);
        web.loadUrl(url);
        yellowHandler.postDelayed(yellowTimeout, 20000);
    }
    void discardYellowWeb() {
        if (web == null) return;
        WebView broken = web; web = null;
        try { if (root != null) root.removeView(broken); broken.destroy(); } catch (RuntimeException ignored) {}
    }
    void showYellowError(String reason) {
        if (isFinishing() || isDestroyed()) return;
        yellowFallbackStarted = true;
        yellowVisualRequest++;
        yellowPageShown = false;
        yellowHandler.removeCallbacks(yellowTimeout);
        android.util.Log.w(LAUNCH_TAG, "embedded recovery panel: " + reason);
        AppLog.add(this, "노란 앱 내장 복구 화면: " + reason);
        // Keep the app itself on screen. Chrome is only an explicit user choice.
        ensureYellowHome();
        if (web != null) try { web.stopLoading(); } catch (RuntimeException ignored) {}
        if (yellowErrorView != null) root.removeView(yellowErrorView);
        android.widget.LinearLayout panel = new android.widget.LinearLayout(this);
        panel.setOrientation(android.widget.LinearLayout.VERTICAL);
        panel.setGravity(android.view.Gravity.CENTER);
        panel.setPadding(28, 28, 28, 28);
        panel.setBackgroundColor(0xfff5f7fb);
        android.widget.TextView title = new android.widget.TextView(this);
        title.setText("수호의 프로그램"); title.setTextSize(25); title.setTextColor(0xff152033);
        panel.addView(title);
        android.widget.TextView message = new android.widget.TextView(this);
        message.setText("내장 브라우저를 다시 열어 주세요.\n" + reason + " · 앱 " + appVersion());
        message.setTextSize(16); message.setPadding(0, 16, 0, 20); panel.addView(message);
        android.widget.Button retry = new android.widget.Button(this); retry.setText("앱 안에서 프로그램 목록 열기");
        retry.setOnClickListener(v -> returnToYellowHome());
        panel.addView(retry);
        android.widget.Button external = new android.widget.Button(this); external.setText("크롬으로 직접 열기");
        external.setOnClickListener(v -> openInBrowser()); panel.addView(external);
        yellowErrorView = panel;
        root.addView(panel, new FrameLayout.LayoutParams(-1, -1));
    }
    static boolean downloadPage11(String url) {
        if(url==null)return false;
        Uri page=Uri.parse(url);
        return isProgramUrl(page) && "/sooho-program-list/download11.html".equals(page.getPath());
    }
    boolean yellowNavigation(WebView v, Uri u, boolean mainFrame, boolean gesture) {
        if (u == null) return true;
        if (isProgramUrl(u)) {
            if (mainFrame && yellowIsHome(u) && !sameYellowDocument(u.toString(), yellowLoadingUrl)
                && !"1".equals(u.getQueryParameter(LOCAL_PAGE))) { returnToYellowHome(); return true; }
            return false;
        }
        String scheme = u.getScheme() == null ? "" : u.getScheme();
        if ("intent".equals(scheme)) {
            // 프로그램의 기존 intent://files 및 intent://download11 링크만 받는다.
            // 웹이 전달한 임의 Intent의 컴포넌트·플래그·extras는 실행하지 않는다.
            try { u = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME).getData(); }
            catch (Exception e) { return true; }
            if (u == null) return true;
            scheme = u.getScheme() == null ? "" : u.getScheme();
        }
        if ("sooho".equals(scheme)) {
            if (!isProgramUrl(v.getUrl() == null ? null : Uri.parse(v.getUrl()))) return true;
            if ("files".equals(u.getHost())) openFiles(new Intent(Intent.ACTION_VIEW, u));
            else if ("download11".equals(u.getHost())) {
                try {
                    Intent next=new Intent(Intent.ACTION_VIEW,u,this,Download11Activity.class);
                    if(mainFrame && gesture && downloadPage11(v.getUrl())) Download11Activity.authorizeOnce(next);
                    startActivity(next);
                }
                catch (ActivityNotFoundException e) { /* 다음 화면에서 다시 시도 */ }
            }
            return true;
        }
        if ("https".equals(scheme) || "http".equals(scheme)) {
            // 영상 등 외부 iframe은 원래대로 허용하되, 외부 최상위 페이지는 앱 권한 없는 브라우저로.
            if (!mainFrame) return false;
            if (!gesture) return true; // automatic redirects must not launch an external browser
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); }
            catch (ActivityNotFoundException e) { /* 무시 */ }
        }
        return true;
    }
    void setupYellow() {
        if (web != null || isFinishing()) return;
        yellowWindowAlive = true;
        ensureYellowHome();
        web = new WebView(this);
        android.util.Log.i(LAUNCH_TAG, "created instance=" + System.identityHashCode(web));
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        revealYellowHome();
        bars();
        updateScreen();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setDomStorageEnabled(true);
        try { s.setDatabaseEnabled(true); } catch (RuntimeException ignored) {}
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // 기존 웹 악보/재생 엔진을 그대로 사용하고, 목록만 내장 화면임을 알 수 있게 한다.
        s.setUserAgentString(s.getUserAgentString() + " SoohoRelease/1 SoohoHistory11/1 SoohoLocal/1 SoohoEmbedded/" + appVersion());
        android.webkit.CookieManager.getInstance().setAcceptCookie(true);
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        try { web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); } catch (RuntimeException ignored) {}
        web.setWebViewClient(new WebViewClient() {
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                android.webkit.WebResourceResponse local = bundledYellowResponse(r);
                return local != null ? local : super.shouldInterceptRequest(v, r);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return yellowNavigation(v, r.getUrl(), r.isForMainFrame(), r.hasGesture());
            }
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
                if (v != web || yellowFallbackStarted || !isProgramUrl(Uri.parse(url))) return;
                yellowVisualRequest++;
                yellowLoadingUrl = url;
                yellowLocalMode = "1".equals(Uri.parse(url).getQueryParameter(LOCAL_PAGE));
                yellowPageFailed = false;
                yellowHandler.removeCallbacks(yellowTimeout);
                yellowHandler.postDelayed(yellowTimeout, 20000);
            }
            @Override public void onPageCommitVisible(WebView v, String url) {
                if (v != web || yellowPageFailed || yellowFallbackStarted || !isProgramUrl(Uri.parse(url))
                    || !sameYellowDocument(url, yellowLoadingUrl)) return;
                // A visible frame without document content (a white error page) is not readiness.
                // onPageFinished validates document content and requests a rendered frame instead.
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, android.webkit.WebResourceError error) {
                if (r.isForMainFrame() && sameYellowDocument(r.getUrl().toString(), yellowLoadingUrl)) failYellowPage(v, "network " + error.getErrorCode());
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, android.webkit.WebResourceResponse response) {
                if (r.isForMainFrame() && sameYellowDocument(r.getUrl().toString(), yellowLoadingUrl)) failYellowPage(v, "HTTP " + response.getStatusCode());
            }
            @Override public void onReceivedSslError(WebView v, android.webkit.SslErrorHandler handler, android.net.http.SslError error) {
                handler.cancel(); // Never bypass a certificate error.
                if (error != null && sameYellowDocument(error.getUrl(), yellowLoadingUrl)) failYellowPage(v, "TLS");
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (v != web || yellowPageFailed || yellowFallbackStarted || !isProgramUrl(Uri.parse(url))
                    || !sameYellowDocument(url, yellowLoadingUrl)) return;
                if (yellowIsHome(Uri.parse(url))) {
                    v.evaluateJavascript("Boolean(document.querySelector('#list a.item'))", result -> {
                        if (v != web || !sameYellowDocument(url, yellowLoadingUrl) || yellowPageFailed) return;
                        if ("true".equals(result)) yellowReady(v, url);
                        else failYellowPage(v, "프로그램 목록이 표시되지 않음");
                    });
                } else {
                    v.evaluateJavascript("Boolean(document.body && (document.body.innerText.trim().length || document.querySelector('canvas,svg,iframe'))) ", result -> {
                        if (v != web || !sameYellowDocument(url, yellowLoadingUrl) || yellowPageFailed) return;
                        if ("true".equals(result)) yellowReady(v, url);
                        else failYellowPage(v, "프로그램 내용이 표시되지 않음");
                    });
                }
                // 복원된 내장 탭도 기존 앱 마이크·플래시·곡 폴더 연결 표시를 유지한다.
                v.evaluateJavascript("try{sessionStorage.setItem('sooho.appMic','1');sessionStorage.setItem('sooho.appPkg',"
                    + org.json.JSONObject.quote(getPackageName()) + ");sessionStorage.setItem('sooho.appId',"
                    + org.json.JSONObject.quote(MicService.aid(MainActivity.this)) + ")}catch(e){}", null);
            }
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail detail) {
                // OS가 렌더러를 종료한 예외 상황만 새 WebView로 복구한다.
                if (v != web) return true;
                if (root != null) { root.removeView(v); if (fsView != null) root.removeView(fsView); }
                if (fileCb != null) { fileCb.onReceiveValue(null); fileCb = null; }
                fsView = null; fsCb = null; yellowDownloadToken = null;
                web = null; v.destroy();
                yellowPageFailed = true; yellowFailureReason = "내장 브라우저 렌더러 종료";
                yellowHandler.removeCallbacks(yellowTimeout);
                if (yellowForeground) { revealYellowHome(); recoverYellow(); }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback cb) {
                if (fsView != null) { cb.onCustomViewHidden(); return; }
                fsView = view; fsCb = cb; root.addView(view, new FrameLayout.LayoutParams(-1, -1)); bars();
            }
            @Override public void onHideCustomView() {
                if (fsView == null) return;
                root.removeView(fsView); fsView = null;
                if (fsCb != null) fsCb.onCustomViewHidden(); fsCb = null; bars();
            }
            @Override public void onPermissionRequest(PermissionRequest req) {
                // 원래 앱의 로컬 마이크 연결이 우선. 웹 마이크는 앱 사이트에만 허용한다.
                runOnUiThread(() -> {
                    if (!isProgramOrigin(req.getOrigin())) { req.deny(); return; }
                    boolean mic = false;
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) mic = true;
                    if (!mic) { req.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE }); return;
                    }
                    if (webPerm != null) webPerm.deny();
                    webPerm = req; requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_WEBMIC);
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req) {
                if (webPerm == req) webPerm = null;
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    Intent it = p.createIntent(); it.addCategory(Intent.CATEGORY_OPENABLE);
                    if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) it.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    if (it.getType() == null || it.getType().isEmpty()) it.setType("*/*");
                    startActivityForResult(it, REQ_FILE);
                } catch (Exception e) { fileCb = null; cb.onReceiveValue(null); }
                return true;
            }
            @Override public boolean onJsPrompt(WebView v, String url, String message, String def, android.webkit.JsPromptResult result) {
                if ("sooho-local".equals(message)) {
                    if (v != web || url == null || v.getUrl() == null || !isProgramUrl(Uri.parse(url))
                            || !isProgramUrl(Uri.parse(v.getUrl())) || def == null || !def.matches("fs|torch|mic")) {
                        result.confirm(""); return true;
                    }
                    LocalRequest request = new LocalRequest(v, def, result);
                    if ("mic".equals(def) && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        if (pendingAudio != null || !yellowForeground) { request.finish(); return true; }
                        pendingAudio = request;
                        try { requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC2); }
                        catch (RuntimeException e) { pendingAudio = null; request.finish(); }
                    } else request.connect();
                    return true;
                }
                if("sooho-history11".equals(message) && downloadPage11(url) && downloadPage11(v.getUrl())) {
                    try {
                        if("history11".equals(def)){result.confirm(History11.read(MainActivity.this));return true;}
                        if(def!=null && def.matches("trash11\\t[a-f0-9-]{36}")){
                            result.confirm(String.valueOf(History11.remove(MainActivity.this,def.substring(8))));return true;
                        }
                    } catch(Exception ignored){}
                    result.confirm("false");return true;
                }
                // addJavascriptInterface는 외부 iframe에도 권한을 노출하므로 쓰지 않는다.
                // DownloadListener가 생성한 1회용 토큰과 프로그램 URL을 확인한 저장만 처리한다.
                if (yellowDownloadToken == null || !yellowDownloadToken.equals(message)
                        || !isProgramUrl(url == null ? null : Uri.parse(url))) return super.onJsPrompt(v, url, message, def, result);
                yellowDownloadToken = null;
                try {
                    org.json.JSONObject d = new org.json.JSONObject(def);
                    String name = d.getString("name"), mime = d.optString("mime"), b64 = d.getString("b64");
                    result.confirm("ok");
                    new Thread(() -> dlDone(name, save(name, mime, b64)), "sooho-file-save").start();
                } catch (Exception e) { result.cancel(); }
                return true;
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> {
            String name = android.webkit.URLUtil.guessFileName(url, cd, mime);
            if (url.startsWith("blob:")) {
                if (!isProgramUrl(web.getUrl() == null ? null : Uri.parse(web.getUrl()))) return;
                String token = java.util.UUID.randomUUID().toString();
                yellowDownloadToken = token;
                String q = org.json.JSONObject.quote(url), n = org.json.JSONObject.quote(name), m = org.json.JSONObject.quote(mime == null ? "" : mime);
                String t = org.json.JSONObject.quote(token);
                web.evaluateJavascript("(function(){var u=" + q + ",nm=" + n + ";try{var a=document.querySelector('a[href=\\\"'+u+'\\\"]');if(a&&a.download)nm=a.download;}catch(e){}"
                    + "fetch(u).then(function(r){return r.blob();}).then(function(b){var f=new FileReader();f.onload=function(){var s=String(f.result);prompt(" + t
                    + ",JSON.stringify({name:nm,mime:b.type||" + m + ",b64:s.slice(s.indexOf(',')+1)}));};f.readAsDataURL(b);}).catch(function(){});})()", null);
                return;
            }
            if (url.startsWith("data:")) {
                if (!isProgramUrl(web.getUrl() == null ? null : Uri.parse(web.getUrl()))) return;
                int c = url.indexOf(',');
                if (c > 0 && url.substring(0, c).contains(";base64")) {
                    new Thread(() -> dlDone(name, save(name, mime, url.substring(c + 1))), "sooho-file-save").start();
                }
                return;
            }
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme())) return;
            try {
                android.app.DownloadManager.Request r = new android.app.DownloadManager.Request(uri);
                String ck = android.webkit.CookieManager.getInstance().getCookie(url);
                if (ck != null) r.addRequestHeader("Cookie", ck);
                if (ua != null) r.addRequestHeader("User-Agent", ua);
                if (mime != null && !mime.isEmpty()) r.setMimeType(mime);
                r.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                ((android.app.DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            } catch (Exception e) { Toast.makeText(this, "받지 못했어요: " + name, Toast.LENGTH_LONG).show(); }
        });
        String start = yellowInitialTarget == null ? localYellowUrl(Uri.parse(START_URL)) : yellowInitialTarget;
        loadYellow(start);
    }

    void dlDone(String name, String where) { runOnUiThread(() -> Toast.makeText(this, where.isEmpty() ? "저장하지 못했어요: " + name : "저장했어요: " + where, Toast.LENGTH_LONG).show()); }

}

