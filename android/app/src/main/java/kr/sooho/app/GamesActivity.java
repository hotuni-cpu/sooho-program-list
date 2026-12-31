package kr.sooho.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JsPromptResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/* 재이의 게임 리스트를 앱 안에서 연다 (2026-12-23 07:58 수호 「2」: 깃허브 버전 게임이 앱을 통해 내장 저장공간/Download/Jay games 에 바로 저장).
   크롬 화면은 사람이 고르지 않은 폴더에 쓰지 못하고, 기기 안 연결(127.0.0.1)은 크롬이 허락을 묻는다 → 앱 안 화면이 prompt("jay-games", {...}) 로 부르면 앱이 대신 읽고 쓴다.
   - 받는 곳은 https://hotuni-cpu.github.io/jay-game-list/ 의 맨 위 화면뿐. 만질 수 있는 것은 Jay games 폴더 바로 밑의 .json 뿐이고 지우는 말은 없다.
   - 앱이 Download 안에 스스로 만든 파일은 따로 허락이 필요 없다(안드로이드 11 이상). 10 이하는 저장소 허락이 있을 때만.
   - 앱 안 화면에는 브라우저의 글 읽기(speechSynthesis)가 없어서 기기의 글 읽기 엔진을 이어 준다.
   짝이 되는 화면 쪽 파일: jay-game-list 저장소의 jay-app.js */
public class GamesActivity extends Activity {
    static final String HOST = "hotuni-cpu.github.io", DIR = "/jay-game-list/", HOME = "https://" + HOST + DIR, DOOR = "jay-games";
    static final int MAX = 2 * 1024 * 1024;
    FrameLayout root; WebView web; View full; WebChromeClient.CustomViewCallback fullCb; TextToSpeech tts; volatile boolean ttsOk = false;

    static boolean isGame(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPort() == -1 && u.getUserInfo() == null && u.getPath() != null && u.getPath().startsWith(DIR) && !u.getPath().contains("..");
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getSharedPreferences("sooho", MODE_PRIVATE).edit().putBoolean("lastListGames", true).apply();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);
        root = new FrameLayout(this); root.setBackgroundColor(0xff10312f); setContentView(root);
        makeTts();
        makeWeb(HOME + "?jayOpen=" + System.currentTimeMillis());
    }

    void makeTts() {
        try {
            tts = new TextToSpeech(getApplicationContext(), st -> { ttsOk = st == TextToSpeech.SUCCESS; });
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { told(id, true); }
                @Override public void onError(String id) { told(id, false); }
                @Override public void onStop(String id, boolean cut) { told(id, false); }
            });
        } catch (RuntimeException e) { tts = null; }
    }
    void told(String id, boolean ok) {
        if (id == null || !id.matches("[0-9]{1,9}")) return;
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.JayApp&&JayApp.said(" + id + "," + ok + ")", null); });
    }

    void makeWeb(String url) {
        web = new WebView(this);
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setLoadWithOverviewMode(true); s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " JayGames/1");
        // Revalidate the game list and HTML in this WebView without clearing saved game data.
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (isGame(u.toString())) return false;
                if (!r.isForMainFrame()) return false;
                if (!r.hasGesture()) return true;
                if (HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/sooho-program-list")) { showProgramList(); return true; }   // 0번 = 수호의 프로그램 리스트로 돌아가기
                if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* 무시 */ }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) offline(r.getUrl().toString()); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                String back = v.getUrl(); root.removeView(v); v.destroy(); if (v == web) web = null;
                if (!isFinishing()) makeWeb(isGame(back) ? back : HOME); return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsPrompt(WebView v, String url, String msg, String def, JsPromptResult out) {
                if (!DOOR.equals(msg)) return super.onJsPrompt(v, url, msg, def, out);
                String a = "err 자리"; if (isGame(url) && isGame(v.getUrl())) a = door(def);
                out.confirm(a); return true;
            }
            @Override public void onShowCustomView(View view, CustomViewCallback cb) {
                if (full != null) { cb.onCustomViewHidden(); return; }
                full = view; fullCb = cb; root.addView(view, new FrameLayout.LayoutParams(-1, -1)); bars();
            }
            @Override public void onHideCustomView() {
                if (full == null) return; root.removeView(full); full = null; if (fullCb != null) fullCb.onCustomViewHidden(); fullCb = null; bars();
            }
        });
        bars();
        web.loadUrl(url);
    }
    void offline(String url) {
        if (web == null) return;
        String back = isGame(url) ? url : HOME;
        web.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='background:#10312f;color:#fff;font:22px sans-serif;text-align:center;padding-top:30vh'>인터넷에 이어지지 않았어요.<br><br><a style='color:#ffd166' href='" + back.replace("'", "%27") + "'>다시 열기</a>", "text/html", "utf-8", null);
    }

    /* ----- 화면이 부르는 말 ----- */
    String door(String def) {
        try {
            JSONObject o = new JSONObject(def == null ? "{}" : def); String c = o.optString("c");
            if (c.equals("hi")) return "ok 1";
            if (c.equals("list")) { JSONArray a = new JSONArray(); String[] l = folder().list(); if (l != null) for (String n : l) if (okName(n)) a.put(n); return a.toString(); }
            if (c.equals("read")) return read(o.getString("n"));
            if (c.equals("write")) return write(o.getString("n"), o.getString("t"));
            if (c.equals("voice")) return ttsOk && tts != null ? (can("ko") ? "ko " : "") + (can("en") ? "en" : "") : "";
            if (c.equals("say")) {
                if (!ttsOk || tts == null) return "no"; Locale l = o.optString("l").startsWith("en") ? Locale.US : Locale.KOREA;
                if (tts.setLanguage(l) < TextToSpeech.LANG_AVAILABLE) return "no"; tts.setSpeechRate((float) Math.max(.5, Math.min(1.5, o.optDouble("r", 1))));
                String t = o.optString("t"); if (t.length() > 1500) t = t.substring(0, 1500);
                return tts.speak(t, TextToSpeech.QUEUE_ADD, null, String.valueOf(o.getInt("i"))) == TextToSpeech.SUCCESS ? "ok" : "no";
            }
            if (c.equals("hush")) { if (tts != null) tts.stop(); return "ok"; }
            return "err 모르는 말";
        } catch (Exception e) { return "err " + e.getClass().getSimpleName(); }
    }
    boolean can(String l) { try { return tts.isLanguageAvailable(l.equals("en") ? Locale.US : Locale.KOREA) >= TextToSpeech.LANG_AVAILABLE; } catch (RuntimeException e) { return false; } }
    static File folder() { return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Jay games"); }
    static boolean okName(String n) { return n != null && n.matches("[가-힣A-Za-z0-9][가-힣A-Za-z0-9 _-]{0,60}\\.json"); }
    static String read(String n) throws Exception {
        if (!okName(n)) return "err 이름"; File f = new File(folder(), n); if (!f.isFile() || f.length() > MAX) return "";
        byte[] b = new byte[(int) f.length()]; int k = 0, r; try (FileInputStream in = new FileInputStream(f)) { while (k < b.length && (r = in.read(b, k, b.length - k)) > 0) k += r; }
        return new String(b, 0, k, "UTF-8");
    }
    /* 옆에 새로 쓰고 이름을 바꾼다: 쓰다가 꺼져도 앞의 기록이 깨지지 않는다 */
    static synchronized String write(String n, String t) throws Exception {
        if (!okName(n)) return "err 이름"; byte[] b = t.getBytes("UTF-8"); if (b.length > MAX) return "err 크기"; new JSONObject("{\"v\":" + t + "}");
        File d = folder(); if (!d.isDirectory() && !d.mkdirs()) return "err 폴더"; String stem = n.substring(0, n.length() - 5);
        // 앱을 지웠다 다시 깔면 예전 파일은 안드로이드가 남의 파일로 보아 못 고친다 → 지우지 않고 옆 이름(… 2.json)에 쓴다
        for (int k = 1; k <= 6; k++) {
            String x = k == 1 ? stem : stem + " " + k; File f = new File(d, x + ".json"), p = new File(d, x + " new.json");
            try (FileOutputStream o = new FileOutputStream(p)) { o.write(b); o.getFD().sync(); } catch (java.io.IOException e) { continue; }
            if (p.renameTo(f)) return "ok"; p.delete();
        }
        return "err 바꾸기";
    }

    @SuppressWarnings("deprecation") void bars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) bars(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onPause() {
        final WebView v = web;
        if (v != null) { v.evaluateJavascript("window.JayApp&&JayApp.flush()", null); v.postDelayed(() -> { if (v == web && !hasWindowFocus()) v.onPause(); }, 400); }
        if (tts != null) tts.stop();
        super.onPause();
    }
    private void showProgramList() {
        getSharedPreferences("sooho", MODE_PRIVATE).edit().putBoolean("lastListGames", false).apply();
        finish();
    }
    @SuppressWarnings("deprecation") @Override public void onBackPressed() {
        if (full != null) { if (web != null) web.evaluateJavascript("try{document.exitFullscreen()}catch(e){}", null); return; }
        if (web != null && web.canGoBack()) web.goBack(); else showProgramList();
    }
    @Override protected void onDestroy() {
        if (tts != null) { tts.stop(); tts.shutdown(); tts = null; }
        if (web != null) { root.removeAllViews(); web.destroy(); web = null; }
        super.onDestroy();
    }
}
