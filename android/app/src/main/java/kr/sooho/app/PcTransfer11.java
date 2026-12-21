package kr.sooho.app;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** One transfer per user-confirmed PC request. No device files are browsed. */
final class PcTransfer11 {
    static JSONObject request(String action,String token,byte[] bytes,int count,long offset,long total)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL("https://sooho-web11.onrender.com/phone").openConnection();
        try{
            c.setConnectTimeout(15000);c.setReadTimeout(45000);c.setInstanceFollowRedirects(false);
            c.setRequestMethod("POST");c.setDoOutput(true);c.setFixedLengthStreamingMode(count);
            c.setRequestProperty("Content-Type","application/octet-stream");
            c.setRequestProperty("X-Sooho-11","phone-v1");c.setRequestProperty("X-Action",action);
            if(token!=null)c.setRequestProperty("X-Transfer",token);
            c.setRequestProperty("X-Total",String.valueOf(total));c.setRequestProperty("X-Offset",String.valueOf(offset));
            try(OutputStream out=c.getOutputStream()){out.write(bytes,0,count);}
            if(c.getResponseCode()!=200)throw new IOException("PC connection failed");
            try(BufferedReader reader=new BufferedReader(new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8))){
                StringBuilder text=new StringBuilder();
                for(String line;(line=reader.readLine())!=null;)text.append(line);
                return new JSONObject(text.toString());
            }
        }finally{c.disconnect();}
    }
    static JSONObject claim(String code)throws Exception{
        return request("claim",null,code.getBytes(StandardCharsets.US_ASCII),10,0,0);
    }
    static void abort(String token){
        if(token!=null)new Thread(()->{
            try{request("stop",token,new byte[0],0,0,0);}catch(Exception ignored){}
        },"cancel-pc11").start();
    }
    static void send(Download11 job,File file)throws Exception{
        long total=file.length(),offset=0;
        byte[] buffer=new byte[2*1024*1024];
        try(DataInputStream in=new DataInputStream(new FileInputStream(file))){
            while(offset<total){
                job.check();
                int n=(int)Math.min(buffer.length,total-offset);
                in.readFully(buffer,0,n);
                int progress=(int)(100*offset/total);
                job.show("PC로 전송 중 · "+progress+"%",progress);
                if(request("chunk",job.transfer,buffer,n,offset,total).getLong("offset")!=offset+n)
                    throw new IOException("incomplete");
                offset+=n;
            }
        }
    }
}
