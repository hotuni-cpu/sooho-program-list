package kr.sooho.app;

import android.content.*;
import android.net.Uri;
import android.provider.MediaStore;
import org.json.*;
import java.io.File;
import java.util.UUID;

/** Local file handles never leave this app. Only files this downloader saved may be removed. */
final class History11 {
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("downloads11",Context.MODE_PRIVATE);}
    private static JSONArray list(Context c)throws JSONException{return new JSONArray(prefs(c).getString("items","[]"));}
    static synchronized void add(Context c,String name,long size,Uri uri,String id,String kind,String quality,int source){
        try{
            JSONArray a=list(c);
            JSONObject item=new JSONObject().put("file",name).put("time",System.currentTimeMillis())
                .put("size",size).put("id",id).put("kind",kind).put("q",quality).put("source",source);
            if(uri!=null){
                item.put("local",uri.toString()).put("token",UUID.randomUUID().toString());
                if("file".equals(uri.getScheme()))item.put("modified",new File(uri.getPath()).lastModified());
            }
            a.put(item);
            while(a.length()>200)a.remove(0);
            prefs(c).edit().putString("items",a.toString()).apply();
        }catch(Exception ignored){}
    }
    static synchronized String read(Context c)throws Exception{
        JSONArray a=list(c);
        for(int i=0;i<a.length();i++)a.getJSONObject(i).remove("local");
        return a.toString();
    }
    static synchronized boolean remove(Context c,String token)throws Exception{
        if(token.length()!=36)return false;
        JSONArray a=list(c);
        for(int i=0;i<a.length();i++){
            JSONObject o=a.getJSONObject(i);
            if(!token.equals(o.optString("token")))continue;
            Uri u=Uri.parse(o.getString("local"));
            if("content".equals(u.getScheme()) && "media".equals(u.getAuthority()) && android.os.Build.VERSION.SDK_INT>=29){
                ContentResolver r=c.getContentResolver();
                String[] fields={MediaStore.MediaColumns.DISPLAY_NAME,MediaStore.MediaColumns.SIZE,MediaStore.MediaColumns.RELATIVE_PATH,MediaStore.MediaColumns.OWNER_PACKAGE_NAME};
                try(android.database.Cursor cur=r.query(u,fields,null,null,null)){
                    if(cur==null||!cur.moveToFirst()||!o.getString("file").equals(cur.getString(0))||
                        o.getLong("size")!=cur.getLong(1)||!(Download11.folder()+"/").equals(cur.getString(2))||
                        !c.getPackageName().equals(cur.getString(3)))return false;
                }
                if(r.delete(u,null,null)!=1)return false;
            }else if("file".equals(u.getScheme())){
                File f=new File(u.getPath());
                if(!f.isFile()||!f.getCanonicalFile().equals(f)||!f.getParentFile().equals(new File(MicService.fsRoot(),"youtube").getCanonicalFile())||
                    !o.getString("file").equals(f.getName())||o.getLong("size")!=f.length()||o.getLong("modified")!=f.lastModified()||!f.delete())return false;
            }else return false;
            a.remove(i);prefs(c).edit().putString("items",a.toString()).apply();return true;
        }
        return false;
    }
}
