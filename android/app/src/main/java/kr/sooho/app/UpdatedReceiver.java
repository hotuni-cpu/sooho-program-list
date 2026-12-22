package kr.sooho.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/* 새 판이 깔리면 앱이 꺼지므로, 깔린 직후 마이크 대기(MicService — 크롬 화면의 앱 마이크·플래시 연결)를 다시 띄워 본다 (2026-12-16).
   안드로이드가 뒤에서 마이크 종류 일을 못 띄우게 하면 조용히 넘어가고, 다음에 앱을 켤 때 다시 뜬다. 노란 앱만. */
public class UpdatedReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent it) {
        // Yellow launcher starts the microphone only when a program is opened.
        if (!BuildConfig.CLAUDE) return;
        if (it == null || !Intent.ACTION_MY_PACKAGE_REPLACED.equals(it.getAction())) return;
        try {
            Intent s = new Intent(c, MicService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(s); else c.startService(s);
        } catch (Exception e) { /* 무시 */ }
    }
}
