package kr.sooho.app;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.WebView;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.*;

// Only a server-confirmed administrator can enable the yellow app's release channel.
final class ReleaseAlert {
    static final String CHANNEL="sooho.releases.v1";
    static final int REQUEST=7271, ID=7272;
    static final ExecutorService IO=Executors.newSingleThreadExecutor();
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("yellowRelease",Context.MODE_PRIVATE);}
    static boolean allowed(Context c){
        return Build.VERSION.SDK_INT<33 || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED;
    }
    static boolean active(Context c){
        return !BuildConfig.CLAUDE && prefs(c).getLong("validUntil",0)>System.currentTimeMillis() && prefs(c).getBoolean("verified",false) && allowed(c)
            && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    static void clear(Context c){
        prefs(c).edit().remove("verified").remove("last").apply();
        c.getSystemService(NotificationManager.class).cancel(ID);
    }
    static String read(HttpURLConnection h) throws Exception {
        if(h.getResponseCode()!=200)throw new IOException();
        try(InputStream in=h.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[4096];
            for(int n;(n=in.read(b))!=-1;){
                if(out.size()+n>256000)throw new IOException();
                out.write(b,0,n);
            }
            return out.toString("UTF-8");
        }
    }
    static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection h=(HttpURLConnection)new URL(url).openConnection();
        h.setConnectTimeout(5000); h.setReadTimeout(5000); h.setInstanceFollowRedirects(false); h.setUseCaches(false);
        return h;
    }
    static boolean verify(String key) throws Exception {
        HttpURLConnection h=open("https://sooho-sound.hotuni.workers.dev/check");
        try{
            h.setRequestMethod("POST"); h.setDoOutput(true); h.setRequestProperty("Content-Type","application/json");
            byte[] bytes=new JSONObject().put("key",key).toString().getBytes(StandardCharsets.UTF_8);
            try(OutputStream out=h.getOutputStream()){out.write(bytes);}
            return "admin".equals(new JSONObject(read(h)).optString("role"));
        } finally {h.disconnect();}
    }
    private long nextCheck;
    private String current="";
    private long checkedAt;
    private boolean checking;
    private int generation;
    void inspect(MainActivity a,WebView v){
        if(BuildConfig.CLAUDE || v==null || v.getUrl()==null || !MainActivity.isProgramUrl(Uri.parse(v.getUrl())))return;
        v.evaluateJavascript("!!document.querySelector('body.gpv-playing,#btnPlay.is-playing')",s->ReleaseDelivery.playing="true".equals(s));
        v.evaluateJavascript("(()=>{try{return location.origin==='https://hotuni-cpu.github.io' && localStorage.getItem('gpv.role')==='admin' ? localStorage.getItem('sooho.shKey')||'' : ''}catch{return null}})()", value->{
            if(a.isDestroyed()||a.isFinishing()||v.getUrl()==null||!MainActivity.isProgramUrl(Uri.parse(v.getUrl())))return;
            try{
                Object raw=new JSONTokener(value).nextValue();
                if(!(raw instanceof String))return;
                String key=(String)raw;
                if(!key.equals(current)){
                    generation++; checking=false; checkedAt=0;
                    if(!current.isEmpty())clear(a);
                    current=key;
                }
                if(key.isEmpty()){
                    if(prefs(a).getBoolean("verified",false))clear(a);
                    return;
                }
                if(checking)return;
                if(System.currentTimeMillis()-checkedAt<300000){
                    if(System.currentTimeMillis()>=nextCheck && active(a)){
                        nextCheck=System.currentTimeMillis()+30000;
                        ReleaseDelivery.start(a.getApplicationContext());
                    }
                    return;
                }
                int seq=generation;
                checking=true;
                IO.execute(()->{
                    Boolean ok;
                    try{ok=verify(key);}catch(Exception ex){ok=null;}
                    final Boolean verified=ok;
                    a.runOnUiThread(()->{
                        if(seq!=generation||a.isDestroyed()||a.isFinishing())return;
                        checking=false;
                        if(verified==null)return;
                        try{
                        checkedAt=System.currentTimeMillis();nextCheck=checkedAt+30000;
                        if(!verified){clear(a);return;}
                        SharedPreferences p=prefs(a);
                        p.edit().putBoolean("verified",true).putLong("validUntil",System.currentTimeMillis()+7*86400000L).apply();
                        if(!allowed(a)&&!p.getBoolean("asked",false)&&a.hasWindowFocus()){
                            p.edit().putBoolean("asked",true).apply();
                            a.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},REQUEST);
                        }else if(active(a))ReleaseDelivery.start(a.getApplicationContext());
                        else if(!allowed(a)&&!p.getBoolean("asked",false))checkedAt=0;
                        }catch(RuntimeException failure){android.util.Log.w("SoohoLaunch","notification unavailable",failure);}
                    });
                });
            }catch(Exception ignored){}
        });
    }
    static synchronized void notifyVersion(Context c,String version){
        if(!active(c)||version.compareTo(prefs(c).getString("last",""))<=0)return;
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"관리자 배포 알림",NotificationManager.IMPORTANCE_HIGH));
        Intent intent=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap=PendingIntent.getActivity(c,ID,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notice=new Notification.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("수호의 프로그램 배포 완료").setContentText("GitHub판 v"+version)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap).setAutoCancel(true).build();
        if(!active(c))return;
        nm.notify(ID,notice);
        prefs(c).edit().putString("last",version).apply();
    }
}
