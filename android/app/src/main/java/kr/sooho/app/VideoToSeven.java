package kr.sooho.app;

import android.content.*;
import android.net.Uri;
import android.os.SystemClock;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Grants one short-lived read of one completed MP4 to the official capture page. */
final class VideoToSeven {
    private static final String ORIGIN="https://hotuni-cpu.github.io";
    private static final String HEADERS="Access-Control-Allow-Origin: "+ORIGIN+"\r\n"+
        "Access-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Private-Network: true\r\n"+
        "Access-Control-Expose-Headers: X-Video-Name, X-Video-Review\r\nCache-Control: no-store\r\nConnection: close\r\n";
    static void open(Download11Activity a,Uri file,String name,long bytes,boolean review){
        Context context=a.getApplicationContext();
        new Thread(()->{
            String ticket=UUID.randomUUID().toString();
            try(ServerSocket server=new ServerSocket(0,2,InetAddress.getByName("127.0.0.1"))){
                int port=server.getLocalPort();
                Uri url=Uri.parse(BuildConfig.START_URL+"capture7.html?from11=1#video11="+port+"."+ticket);
                a.runOnUiThread(()->{
                    if(a.isFinishing()||a.isDestroyed())return;
                    Intent open=new Intent(Intent.ACTION_VIEW,url);
                    try{a.startActivity(new Intent(open).setPackage("com.android.chrome"));}
                    catch(ActivityNotFoundException e){
                        try{a.startActivity(open);}catch(ActivityNotFoundException ignored){a.messageError();}
                    }
                });
                long end=SystemClock.elapsedRealtime()+120000;
                while(SystemClock.elapsedRealtime()<end){
                    server.setSoTimeout(3000);
                    try(Socket client=server.accept()){
                        client.setSoTimeout(4000);
                        InputStream in=client.getInputStream();
                        StringBuilder head=new StringBuilder();
                        while(head.length()<8192){
                            int b=in.read();if(b<0)break;
                            head.append((char)b);
                            if(b==10&&head.length()>=4&&head.substring(head.length()-4).equals("\r\n\r\n"))break;
                        }
                        String[] lines=head.toString().split("\r\n");
                        if(lines.length<2)continue;
                        boolean trusted=false,local=false;
                        for(String line:lines){
                            int pos=line.indexOf(':');if(pos<0)continue;
                            String k=line.substring(0,pos),v=line.substring(pos+1).trim();
                            if(k.equalsIgnoreCase("Origin"))trusted=ORIGIN.equals(v);
                            if(k.equalsIgnoreCase("Host"))local=v.equals("127.0.0.1:"+port);
                        }
                        if(!trusted||!local)continue;
                        OutputStream out=client.getOutputStream();
                        String path=" /"+ticket+" HTTP/1.1";
                        if(lines[0].equals("OPTIONS"+path)){
                            out.write(("HTTP/1.1 204 No Content\r\n"+HEADERS+"\r\n").getBytes(StandardCharsets.US_ASCII));
                            continue;
                        }
                        if(!lines[0].equals("GET"+path))continue;
                        try(InputStream stream=context.getContentResolver().openInputStream(file)){
                            if(stream==null)throw new IOException();
                            String header="HTTP/1.1 200 OK\r\n"+HEADERS+"Content-Type: video/mp4\r\nContent-Length: "+bytes+
                                    "\r\nX-Video-Name: "+Uri.encode(name)+"\r\nX-Video-Review: "+(review?"yes":"no")+"\r\n\r\n";
                            out.write(header.getBytes(StandardCharsets.US_ASCII));
                            byte[] buffer=new byte[131072];
                            for(int n;(n=stream.read(buffer))!=-1;)out.write(buffer,0,n);
                            out.flush();
                            return;
                        }
                    }catch(SocketTimeoutException ignored){}
                }
            }catch(IOException e){a.runOnUiThread(a::messageError);}
        },"sooho-video-to-seven").start();
    }
}
