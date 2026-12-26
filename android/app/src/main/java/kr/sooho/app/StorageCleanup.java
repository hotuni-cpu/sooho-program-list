package kr.sooho.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.widget.Toast;
import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Iterator;
import org.json.JSONObject;

// Only the local, indexed copies. The incoming intent never provides a path.
public final class StorageCleanup extends Activity {
    private File root, index;
    private byte[] snapshot;
    private JSONObject entries, document;
    private final ArrayList<String> keys = new ArrayList<>();

    private File checked(JSONObject item) throws Exception {
        String path = item.getString("p");
        if (path.startsWith("/") || path.contains("\\") || !path.contains("/")) return null;
        File f = root;
        for (String part : path.split("/", -1)) {
            if (part.isEmpty() || part.equals(".") || part.equals("..")) return null;
            f = new File(f,part);
            if (Files.isSymbolicLink(f.toPath())) return null;
        }
        if (!f.getCanonicalPath().startsWith(root.getCanonicalPath()+File.separator)) return null;
        return f.isFile() && f.length()==item.getLong("size") ? f : null;
    }
    private void end(String text) {
        runOnUiThread(()->{Toast.makeText(this,text,Toast.LENGTH_LONG).show(); finish();});
    }
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        new Thread(()->{
            try {
                root=MicService.fsRoot();
                index=new File(root,"목록.json");
                if (!MicService.fsOk()) {end("수호 앱의 모든 파일 접근 권한을 확인해 주세요.");return;}
                if (!index.isFile()) {end("저장 목록이 없습니다.");return;}
                if (Files.isSymbolicLink(root.toPath()) || Files.isSymbolicLink(index.toPath()) || index.length()>16777216) throw new Exception();
                snapshot=Files.readAllBytes(index.toPath());
                document=new JSONObject(new String(snapshot,"UTF-8"));
                entries=document.getJSONObject("files");
                for (Iterator<String> i=entries.keys();i.hasNext();) {
                    String k=i.next();
                    if (checked(entries.getJSONObject(k))!=null) keys.add(k);
                }
                if(keys.isEmpty()){end("지울 수 있는 저장본이 없습니다.");return;}
                runOnUiThread(()->{
                    if(isFinishing() || isDestroyed())return;
                    new AlertDialog.Builder(this).setTitle("모든 데이터 지우기")
                        .setMessage("Download/sooho-program 안의 악보와 음원 등 저장본 "+keys.size()+"개를 영구 삭제합니다.\n공유 서버와 다른 기기, 목록 밖의 파일은 유지됩니다.")
                        .setNegativeButton("취소",(dialog,id)->finish()).setOnCancelListener(dialog->finish())
                        .setPositiveButton("영구 삭제",(dialog,id)->new Thread(this::clear).start()).show();
                });
            }catch(Exception e){end("목록을 확인할 수 없어 삭제하지 않았습니다.");}
        }).start();
    }
    private void clear() {
        int count=0;
        try {
            if (!java.util.Arrays.equals(snapshot,Files.readAllBytes(index.toPath()))) throw new Exception();
            getSharedPreferences("songs",0).edit().putLong("cleared",System.currentTimeMillis()).commit();
            for (String k:keys) {
                File f=checked(entries.getJSONObject(k));
                if(f==null || !f.delete())continue;
                entries.remove(k); count++;
                for(File d=f.getParentFile();d!=null && !d.equals(root) && d.isDirectory() && d.delete();d=d.getParentFile()){}
            }
            if(!java.util.Arrays.equals(snapshot,Files.readAllBytes(index.toPath())))throw new Exception();
            if(entries.length()==0)Files.delete(index.toPath());
            else {
                File tmp=File.createTempFile("songs",".tmp",root);
                Files.write(tmp.toPath(),document.toString().getBytes("UTF-8"));
                Files.move(tmp.toPath(),index.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            end("기기 저장본 "+keys.size()+"개 중 "+count+"개 삭제했습니다.");
        }catch(Exception e){end(count+"개 삭제 후 중단했습니다. 저장 목록을 확인해 주세요.");}
    }
}
