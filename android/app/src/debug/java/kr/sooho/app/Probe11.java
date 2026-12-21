package kr.sooho.app;
import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import java.io.File;
import java.lang.reflect.Field;

public class Probe11 extends Activity {
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        new Thread(()->{
            try {
                String expected="https://www.youtube.com/watch?v=YE7VzlLtp-4";
                if(!expected.equals(Download11.normalize("video https://youtu.be/YE7VzlLtp-4?si=x"))||
                    !expected.equals(Download11.normalize("https://www.youtube.com/shorts/YE7VzlLtp-4"))||
                    Download11.normalize("https://bad.example/watch?v=YE7VzlLtp-4")!=null)throw new AssertionError();
                Field f=Download11Activity.class.getDeclaredField("task");f.setAccessible(true);
                Field status=Download11Activity.class.getDeclaredField("status");status.setAccessible(true);
                for(String format:new String[]{"mp4","mp3","m4a"}){
                    Download11 job=new Download11(getApplicationContext(),"http://127.0.0.1:18111/sample.mp4",format,480);
                    f.set(null,job);job.run();
                    while(f.get(null)!=null)Thread.sleep(50);
                    Log.i("Probe11",format+" "+status.get(null));
                }
                Download11 live=new Download11(getApplicationContext(),expected,"mp4",360);
                f.set(null,live);live.run();
                while(f.get(null)!=null)Thread.sleep(50);
                Log.i("Probe11","Public video: "+status.get(null));
                Log.i("Probe11","FINISHED");
            }catch(Throwable e){Log.e("Probe11","TEST_FAILED",e);}
        }).start();
    }
}