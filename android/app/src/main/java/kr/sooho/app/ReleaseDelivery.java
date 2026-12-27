package kr.sooho.app;

import android.app.job.*;
import android.content.*;
import java.net.HttpURLConnection;
import java.util.regex.*;

// Network-constrained catch-up for releases missed while the WebView is closed.
public final class ReleaseDelivery extends JobService {
    private static final int JOB=7273;
    private static final Pattern STAMP=Pattern.compile("(?:upgraded: '|name=\"sooho-list\" content=\")(20[0-9]{2}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2})");
    static volatile boolean playing;
    static void stop(Context c){ c.getSystemService(JobScheduler.class).cancel(JOB); }
    static void start(Context c){
        if(!ReleaseAlert.active(c))return;
        JobScheduler scheduler=c.getSystemService(JobScheduler.class);
        if(scheduler.getPendingJob(JOB)==null){
            scheduler.schedule(new JobInfo.Builder(JOB,new ComponentName(c,ReleaseDelivery.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L)
                .setPersisted(true).build());
        }
        ReleaseAlert.IO.execute(()->check(c));
    }
    static String newest(String text){
        Matcher m=STAMP.matcher(text);
        String latest="";
        while(m.find())if(m.group(1).compareTo(latest)>0)latest=m.group(1);
        return latest;
    }
    static void check(Context c){
        if(!ReleaseAlert.active(c) || playing)return;
        try{
            HttpURLConnection h=ReleaseAlert.open(BuildConfig.START_URL+"index.html?release="+System.currentTimeMillis());
            String version;
            try{ version=newest(ReleaseAlert.read(h)); } finally {h.disconnect();}
            if(version.isEmpty() || !ReleaseAlert.active(c) || playing)return;
            SharedPreferences p=ReleaseAlert.prefs(c);
            if(!p.contains("last"))p.edit().putString("last",version).apply();
            else ReleaseAlert.notifyVersion(c,version);
        }catch(Exception ignored){}
    }
    private volatile JobParameters current;
    @Override public boolean onStartJob(JobParameters params){
        current=params;
        ReleaseAlert.IO.execute(()->{
            if(current==params)check(this);
            if(current==params)jobFinished(params,false);
        });
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){ current=null;return false; }
}
