package kr.sooho.app;

import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.*;
import java.io.*;
import java.util.*;
import java.util.regex.*;
import kotlin.Unit;

final class Download11 implements Runnable {
    private final Context ctx;
    private final String url, kind, id=UUID.randomUUID().toString();
    private final int height;
    boolean sendToSeven,review;
    Uri saved;
    String savedName,transfer;
    long size;
    private volatile boolean stopped;
    private volatile long lastProgress;
    private static volatile long retryAt;
    private static final Pattern LINK=Pattern.compile("https?://[^\\s<>\"']+",Pattern.CASE_INSENSITIVE);
    private static final Pattern ID=Pattern.compile("[a-zA-Z0-9_-]{11}");

    Download11(Context ctx,String url,String kind,int height){
        this.ctx=ctx;this.url=url;this.kind=kind;this.height=height;
    }
    static String normalize(String input){
        Matcher matcher=LINK.matcher(input);
        while(matcher.find()){
            Uri u=Uri.parse(matcher.group());
            String host=u.getHost();
            if(host==null)continue;
            host=host.toLowerCase(Locale.ROOT);
            List<String> parts=u.getPathSegments();
            String key=null;
            if(host.equals("youtu.be")&&parts.size()==1)key=parts.get(0);
            else if(Arrays.asList("youtube.com","www.youtube.com","music.youtube.com","m.youtube.com").contains(host)){
                if("/watch".equals(u.getPath()))key=u.getQueryParameter("v");
                else if(parts.size()==2&&Arrays.asList("shorts","live","embed").contains(parts.get(0)))key=parts.get(1);
            }
            if(key!=null&&ID.matcher(key).matches())return "https://www.youtube.com/watch?v="+key;
        }
        return null;
    }
    void cancel(){
        stopped=true;
        new Thread(()->{try{YoutubeDL.getInstance().destroyProcessById(id);}catch(Exception ignored){}}).start();
    }
    void check() throws InterruptedException {if(stopped)throw new InterruptedException();}
    void show(String text,int progress){Download11Activity.update(this,text,progress,false);}
    @Override public void run(){
        File work=new File(ctx.getCacheDir(),"download11-"+id);
        String result="저장하지 못했습니다.";
        try{
            if(SystemClock.elapsedRealtime()<retryAt)throw new IOException("429");
            if(!work.mkdir())throw new IOException("disk");
            YoutubeDL engine=YoutubeDL.getInstance();
            engine.init(ctx);FFmpeg.getInstance().init(ctx);check();
            YoutubeDLRequest r=new YoutubeDLRequest(url);
            r.addOption("--ignore-config").addOption("--no-playlist").addOption("--newline")
             .addOption("--socket-timeout",15).addOption("--retries",1).addOption("--fragment-retries",1)
             .addOption("--extractor-retries",0).addOption("--match-filter","!is_live")
             .addOption("--windows-filenames").addOption("--no-mtime")
             .addOption("-o",new File(work,"%(title).110B [%(id)s].%(ext)s").getAbsolutePath());
            if(kind.equals("mp4")){
                String limit="[height<="+height+"]";
                r.addOption("-f","bv[ext=mp4]"+limit+"+ba[ext=m4a]/b[ext=mp4][height<=?"+height+"]")
                 .addOption("-S","res,vcodec:h264,acodec:m4a").addOption("--merge-output-format","mp4");
            }else{
                r.addOption("-f","ba[ext=m4a]/ba/b").addOption("-x").addOption("--audio-format",kind)
                 .addOption("--audio-quality","0");
            }
            show("유튜브 영상 정보 확인 중",-1);
            engine.execute(r,id,false,(progress,eta,line)->{
                long now=SystemClock.elapsedRealtime();
                if(now-lastProgress>350){
                    lastProgress=now;
                    if(line!=null&&(line.contains("[Merger]")||line.contains("[ExtractAudio]")))show("휴대폰에서 변환 중",-1);
                    else if(progress>=0)show("받는 중 · "+progress.intValue()+"%",progress.intValue());
                }
                return Unit.INSTANCE;
            });
            check();
            File[] files=work.listFiles((dir,name)->name.endsWith("."+kind));
            if(files==null||files.length!=1||files[0].length()==0)throw new IOException("no-media");
            show("영상과 음성 트랙 확인 중",-1);
            verify(files[0]);check();
            show(folder()+"에 저장 중",-1);
            size=files[0].length();
            savedName=save(files[0]);
            result="저장 완료 · "+folder()+"/"+savedName;
            if(transfer!=null){
                if(size>300L*1024*1024)result+=" · 300MB 초과로 PC 전송 생략";
                else try{
                    PcTransfer11.send(this,files[0]);transfer=null;
                    result+=" · PC 11번에서 기기에 저장을 눌러 주세요.";
                }catch(Exception ex){result+=" · PC 전송 중단. 휴대폰에 파일이 남아 있습니다.";}
            }
        }catch(Exception|LinkageError e){
            String msg=String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT);
            if(stopped)result="취소했습니다.";
            else if(msg.contains("429")||msg.contains("too many requests")){
                if(SystemClock.elapsedRealtime()>=retryAt)retryAt=SystemClock.elapsedRealtime()+600000;
                result="유튜브 요청 제한(429) · 잠시 후 다시 시도하세요.";
            }else if(msg.contains("sign in")||msg.contains("private video"))result="로그인 또는 추가 확인이 필요한 영상입니다.";
            else if(msg.contains("403"))result="유튜브에서 요청을 거절했습니다(403).";
            else if(msg.contains("space")||msg.contains("disk"))result="휴대폰의 저장 공간을 확인하세요.";
            else if(msg.contains("no-media")||msg.contains("format is not available"))result="이 화질 또는 형식으로 받을 수 없습니다. 다른 화질을 선택해 보세요.";
            else if(msg.contains("invalid-tracks"))result="필요한 영상 또는 음성 트랙을 확인하지 못했습니다.";
            else if(msg.contains("network")||msg.contains("timed out"))result="인터넷 연결을 확인해 주세요.";
            else result="저장 실패 · "+e.getClass().getSimpleName()+" · 주소와 저장 공간을 확인하세요.";
        }finally{
            PcTransfer11.abort(transfer);
            File[] files=work.listFiles();if(files!=null)for(File f:files)f.delete();
            work.delete();
            Download11Activity.update(this,result,-1,true);
        }
    }
    void verify(File file)throws IOException{
        MediaExtractor ex=new MediaExtractor();
        boolean audio=false,video=false;
        try{
            ex.setDataSource(file.getAbsolutePath());
            for(int i=0;i<ex.getTrackCount();i++){
                String mime=ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
                if(mime==null)continue;
                if(mime.startsWith("video/")&&ex.getTrackFormat(i).containsKey(MediaFormat.KEY_HEIGHT)
                        &&ex.getTrackFormat(i).getInteger(MediaFormat.KEY_HEIGHT)>height)
                    throw new IOException("no-media");
                audio|=mime.startsWith("audio/");video|=mime.startsWith("video/");
            }
        }finally{ex.release();}
        if(!audio||video!=kind.equals("mp4"))throw new IOException("invalid-tracks");
    }
    void copy(File file,OutputStream out)throws Exception{
        try(InputStream in=new FileInputStream(file);OutputStream sink=out){
            byte[] b=new byte[131072];
            for(int n;(n=in.read(b))!=-1;){check();sink.write(b,0,n);}
        }
        check();
    }
    static String folder(){
        return Environment.DIRECTORY_DOWNLOADS+"/sooho-program/youtube";
    }
    String save(File file)throws Exception{
        String mime=kind.equals("mp4")?"video/mp4":kind.equals("mp3")?"audio/mpeg":"audio/mp4";
        if(Build.VERSION.SDK_INT>=29){
            ContentResolver cr=ctx.getContentResolver();
            ContentValues values=new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME,file.getName());
            values.put(MediaStore.MediaColumns.MIME_TYPE,mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH,folder());
            values.put(MediaStore.MediaColumns.IS_PENDING,1);
            Uri uri=cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
            if(uri==null)throw new IOException("disk");
            boolean ok=false;
            try{
                copy(file,cr.openOutputStream(uri,"w"));
                values.clear();values.put(MediaStore.MediaColumns.IS_PENDING,0);
                if(cr.update(uri,values,null,null)!=1)throw new IOException("disk");
                ok=true;saved=uri;
                try(android.database.Cursor c=cr.query(uri,new String[]{MediaStore.MediaColumns.DISPLAY_NAME},null,null,null)){
                    if(c!=null&&c.moveToFirst())return c.getString(0);
                }catch(Exception ignored){}
                return file.getName();
            }finally{if(!ok)cr.delete(uri,null,null);}
        }
        File dir=new File(MicService.fsRoot(),"youtube");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("disk");
        String base=file.getName().substring(0,file.getName().lastIndexOf('.'));
        File target=new File(dir,file.getName());
        for(int i=2;!target.createNewFile();i++)target=new File(dir,base+" ("+i+")."+kind);
        try{copy(file,new FileOutputStream(target));}
        catch(Exception e){target.delete();throw e;}
        MediaScannerConnection.scanFile(ctx,new String[]{target.getAbsolutePath()},new String[]{mime},null);
        saved=Uri.fromFile(target);
        return target.getName();
    }
}
