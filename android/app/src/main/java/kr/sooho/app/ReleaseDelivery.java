package kr.sooho.app;

import android.content.*;
import java.net.HttpURLConnection;
import java.util.regex.*;

// One check on a foreground event. No scheduled network jobs.
public final class ReleaseDelivery  {
    private static final Pattern STAMP=Pattern.compile("(?:upgraded: '|name=\"sooho-list\" content=\")(20[0-9]{2}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2})");
    static volatile boolean playing;
    static void start(Context c){
        if(playing)return;
        ReleaseAlert.IO.execute(()->check(c));
    }
    static String newest(String text){
        Matcher m=STAMP.matcher(text);
        String latest="";
        while(m.find())if(m.group(1).compareTo(latest)>0)latest=m.group(1);
        return latest;
    }
    static void check(Context c){
        try{
            if(!ReleaseAlert.active(c) || playing)return;
            HttpURLConnection h=ReleaseAlert.open(BuildConfig.START_URL+"index.html?release="+System.currentTimeMillis());
            String version;
            try{ version=newest(ReleaseAlert.read(h)); } finally {h.disconnect();}
            if(version.isEmpty() || !ReleaseAlert.active(c) || playing)return;
            SharedPreferences p=ReleaseAlert.prefs(c);
            if(!p.contains("last"))p.edit().putString("last",version).apply();
            else ReleaseAlert.notifyVersion(c,version);
        }catch(Exception ignored){}
    }
}
