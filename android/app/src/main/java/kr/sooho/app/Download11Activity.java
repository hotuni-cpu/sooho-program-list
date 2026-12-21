package kr.sooho.app;

import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.lang.ref.WeakReference;
import java.util.regex.*;
import java.util.Locale;

/** Native screen, shared by both app variants. Incoming links never start a job. */
public class Download11Activity extends Activity {
    private EditText address;
    private RadioGroup formats;
    private Spinner quality;
    private Button start, cancel;
    private TextView message;
    private ProgressBar bar;
    private static final int GREEN=0xff203e24;
    private static final int[] HEIGHTS={360,480,720,1080,1440,2160};
    private static final String[] TYPES={"mp4","mp3","m4a"};
    private static final Handler UI=new Handler(Looper.getMainLooper());
    private static WeakReference<Download11Activity> current=new WeakReference<>(null);
    private static volatile Download11 task;
    private static String status="저장이 허용된 영상만 받으세요. 완료될 때까지 화면을 열어 두세요.";
    private static int percent=-1;
    private static String lastUrl="";
    private static int lastKind=0,lastHeight=3;

    int px(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    void box(View v,int color,int radius){
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(color);bg.setCornerRadius(px(radius));v.setBackground(bg);
        v.setPadding(px(14),px(12),px(14),px(12));
    }
    <T extends View> T add(LinearLayout parent,T view){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        lp.topMargin=px(11);parent.addView(view,lp);return view;
    }
    TextView label(LinearLayout parent,String text,int size){
        TextView v=add(parent,new TextView(this));v.setText(text);v.setTextSize(size);
        v.setTextColor(GREEN);if(size>=18)v.setTypeface(null,Typeface.BOLD);return v;
    }
    Button button(LinearLayout parent,String text,View.OnClickListener action){
        Button v=add(parent,new Button(this));v.setText(text);v.setAllCaps(false);
        v.setTextColor(GREEN);v.setTextSize(16);box(v,0xffffffff,14);v.setOnClickListener(action);return v;
    }
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(GREEN);
        ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(0xfff4f7ef);
        LinearLayout page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(px(18),px(15),px(18),px(35));scroll.addView(page);setContentView(scroll);
        label(page,"11   수호의 다운로더",24);
        LinearLayout card=add(page,new LinearLayout(this));card.setOrientation(LinearLayout.VERTICAL);box(card,0xffd6f899,22);
        label(card,"휴대폰에 직접 저장",20);
        address=add(card,new EditText(this));address.setSingleLine(true);address.setHint("유튜브 주소");
        address.setTextColor(GREEN);address.setHintTextColor(0xff567053);box(address,0xffffffff,12);
        address.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        address.setText(lastUrl);
        button(card,"주소 붙여넣기",v->{
            ClipboardManager c=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            ClipData clip=c.getPrimaryClip();
            if(clip!=null&&clip.getItemCount()>0)fill(clip.getItemAt(0).getText());
        });
        formats=add(card,new RadioGroup(this));formats.setOrientation(LinearLayout.HORIZONTAL);
        for(int i=0;i<TYPES.length;i++){
            RadioButton r=new RadioButton(this);r.setId(1100+i);r.setText(TYPES[i].toUpperCase(Locale.ROOT));
            r.setTextColor(GREEN);r.setTextSize(14);formats.addView(r,new RadioGroup.LayoutParams(0,px(48),1));
        }
        quality=add(card,new Spinner(this));quality.setMinimumHeight(px(46));
        quality.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,
                new String[]{"최대 360p","최대 480p","최대 720p","최대 1080p","최대 1440p","최대 2160p"}));
        formats.setOnCheckedChangeListener((g,id)->quality.setVisibility(id==1100?View.VISIBLE:View.GONE));
        formats.check(1100+lastKind);quality.setSelection(lastHeight);
        start=button(card,"다운로드",v->begin());box(start,GREEN,14);start.setTextColor(0xffffffff);
        cancel=button(card,"취소",v->{Download11 t=task;if(t!=null)t.cancel();});
        bar=add(page,new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal));
        message=label(page,"",15);message.setTextIsSelectable(true);
        label(page,"내장 저장공간 / Download / sooho-program",14);
        button(page,"저장 폴더 열기",v->startActivity(new Intent(this,MainActivity.class)
                .setAction(Intent.ACTION_VIEW).setData(Uri.parse("sooho://files"))));
        label(page,"유튜브 → 공유 → 11 · 수호의 다운로더로 주소를 보낼 수 있어요.",14);
        if(state==null)incoming(getIntent());
        else {address.setText(state.getString("url"));formats.check(state.getInt("kind"));quality.setSelection(state.getInt("height"));}
        paint();
    }
    @Override protected void onSaveInstanceState(Bundle b){
        super.onSaveInstanceState(b);b.putString("url",address.getText().toString());
        b.putInt("kind",formats.getCheckedRadioButtonId());b.putInt("height",quality.getSelectedItemPosition());
    }
    @Override protected void onResume(){super.onResume();current=new WeakReference<>(this);paint();}
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);incoming(i);}
    void incoming(Intent i){
        if(Intent.ACTION_SEND.equals(i.getAction()))fill(i.getCharSequenceExtra(Intent.EXTRA_TEXT));
        else if(i.getData()!=null&&i.getData().isHierarchical())fill(i.getData().getQueryParameter("url"));
    }
    void fill(CharSequence raw){
        if(raw==null)return;
        String url=Download11.normalize(raw.toString());
        address.setText(url==null?raw:url);
    }
    void begin(){
        if(task!=null)return;
        String url=Download11.normalize(address.getText().toString());
        if(url==null){address.setError("유튜브 영상 주소 한 개를 넣어 주세요.");return;}
        if(Build.VERSION.SDK_INT<29 && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE},11);return;
        }
        lastUrl=url;lastKind=formats.getCheckedRadioButtonId()-1100;lastHeight=quality.getSelectedItemPosition();
        task=new Download11(getApplicationContext(),url,TYPES[lastKind],HEIGHTS[lastHeight]);
        status="다운로드 도구 준비 중";percent=-1;paint();
        new Thread(task,"sooho-download11").start();
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        super.onRequestPermissionsResult(code,names,grants);
        if(code==11&&grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED)begin();
        else message.setText("파일 저장 권한이 필요합니다.");
    }
    static void update(Download11 from,String text,int pct,boolean finished){
        UI.post(()->{
            if(task!=from)return;
            status=text;percent=pct;
            if(finished)task=null;
            Download11Activity a=current.get();if(a!=null&&!a.isDestroyed())a.paint();
        });
    }
    void paint(){
        boolean busy=task!=null;
        start.setEnabled(!busy);start.setText(busy?"진행 중":"다운로드");
        bar.setVisibility(busy?View.VISIBLE:View.GONE);
        bar.setIndeterminate(percent<0);if(percent>=0)bar.setProgress(percent);
        cancel.setVisibility(busy?View.VISIBLE:View.GONE);
        message.setText(status);
        if(busy)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
