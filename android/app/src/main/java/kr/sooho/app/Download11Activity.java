package kr.sooho.app;

import android.app.Activity;
import android.app.AlertDialog;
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
    private Button start, cancel, again, pair;
    private String permissionTransfer;
    private CheckBox seven,review;
    private static Download11 latest;
    private static boolean pendingOpen;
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
        page.setPadding(px(18),px(15),px(18),px(35));scroll.addView(page);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xfff4f7ef);
        LinearLayout nav=new LinearLayout(this);nav.setPadding(px(14),0,px(14),px(5));
        root.addView(nav,new LinearLayout.LayoutParams(-1,-2));
        Button home=button(nav,"홈으로",v->startActivity(new Intent(this,MainActivity.class)));
        Button refresh=button(nav,"새로고침",v->recreate());
        for(Button b:new Button[]{home,refresh}){
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1f);
            lp.setMargins(px(4),px(10),px(4),0);b.setLayoutParams(lp);
        }
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1f));setContentView(root);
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
        seven=add(card,new CheckBox(this));seven.setText("저장 후 7번에서 영상 열기");seven.setTextColor(GREEN);
        review=add(card,new CheckBox(this));review.setText("7번 자동 검토 · 구독 한도 사용 (제목·악보 이미지 등 전송)");
        review.setTextColor(GREEN);review.setVisibility(View.GONE);
        seven.setOnCheckedChangeListener((v,on)->review.setVisibility(on?View.VISIBLE:View.GONE));
        formats.setOnCheckedChangeListener((g,id)->{

            quality.setVisibility(id==1100?View.VISIBLE:View.GONE);
            seven.setVisibility(id==1100?View.VISIBLE:View.GONE);
            review.setVisibility(id==1100&&seven.isChecked()?View.VISIBLE:View.GONE);
        });
        formats.check(1100+lastKind);quality.setSelection(lastHeight);
        start=button(card,"다운로드",v->begin());box(start,GREEN,14);start.setTextColor(0xffffffff);
        pair=button(card,"PC 연결 번호 입력",v->connectPc());
        cancel=button(card,"취소",v->{Download11 t=task;if(t!=null)t.cancel();});
        bar=add(page,new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal));
        message=label(page,"",15);message.setTextIsSelectable(true);
        again=button(page,"최근 저장 영상 7번으로 보내기",v->{if(latest!=null)openSeven(latest,false);});
        label(page,"내장 저장공간 / "+Download11.folder(),14);
        button(page,"저장 폴더 열기",v->openFolder());
        label(page,"유튜브 → 공유 → 11 · 수호의 다운로더로 주소를 보낼 수 있어요.",14);
        if(state==null)incoming(getIntent());
        else {address.setText(state.getString("url"));formats.check(state.getInt("kind"));quality.setSelection(state.getInt("height"));seven.setChecked(state.getBoolean("seven"));review.setChecked(state.getBoolean("review"));}
        paint();
    }
    @Override protected void onSaveInstanceState(Bundle b){
        super.onSaveInstanceState(b);b.putBoolean("seven",seven.isChecked());b.putBoolean("review",review.isChecked());b.putString("url",address.getText().toString());
        b.putInt("kind",formats.getCheckedRadioButtonId());b.putInt("height",quality.getSelectedItemPosition());
    }
    @Override protected void onResume(){super.onResume();current=new WeakReference<>(this);paint();openPending();}
    @Override protected void onPause(){if(current.get()==this)current.clear();super.onPause();}
    void openPending(){
        if(pendingOpen&&latest!=null){pendingOpen=false;openSeven(latest,latest.review);}
    }
    void openSeven(Download11 item,boolean auto){
        VideoToSeven.open(this,item.saved,item.savedName,item.size,auto);
    }
    void messageError(){message.setText("영상은 저장됐습니다. 7번에서 저장한 MP4를 직접 열어 주세요.");}
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);incoming(i);}
    void incoming(Intent i){
        if(Intent.ACTION_SEND.equals(i.getAction()))fill(i.getCharSequenceExtra(Intent.EXTRA_TEXT));
        else if(i.getData()!=null&&i.getData().isHierarchical()){
            Uri u=i.getData();fill(u.getQueryParameter("url"));
            if(task==null&&u.getQueryParameter("kind")!=null){
                int k=java.util.Arrays.asList(TYPES).indexOf(u.getQueryParameter("kind"));
                if(k>=0)formats.check(1100+k);
                for(int n=0;n<HEIGHTS.length;n++)if(String.valueOf(HEIGHTS[n]).equals(u.getQueryParameter("height")))quality.setSelection(n);
            }
            if("7".equals(u.getQueryParameter("from"))){formats.check(1100);seven.setChecked(true);review.setChecked(false);}
        }
    }
    void fill(CharSequence raw){
        if(raw==null)return;
        String url=Download11.normalize(raw.toString());
        address.setText(url==null?raw:url);
    }
    void openFolder(){
        String folder=Download11.folder();
        try{
            Intent samsung=new Intent("samsung.myfiles.intent.action.LAUNCH_MY_FILES");
            samsung.setPackage("com.sec.android.app.myfiles");
            samsung.putExtra("samsung.myfiles.intent.extra.START_PATH",new java.io.File(
                    android.os.Environment.getExternalStorageDirectory(),folder).getAbsolutePath());
            startActivity(samsung);return;
        }catch(ActivityNotFoundException|SecurityException ignored){}
        try{
            Uri path=android.provider.DocumentsContract.buildDocumentUri("com.android.externalstorage.documents","primary:"+folder);
            startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(path,"vnd.android.document/directory"));
        }catch(ActivityNotFoundException|SecurityException e){
            Toast.makeText(this,"내 파일에서 "+folder+" 폴더를 열어 주세요.",Toast.LENGTH_LONG).show();
        }
    }
    void connectPc(){
        if(task!=null)return;
        EditText code=new EditText(this);
        code.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
        code.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(10)});
        code.setHint("10자리 숫자");
        new AlertDialog.Builder(this).setTitle("내 PC의 11번 연결 번호").setView(code)
            .setNegativeButton("취소",null).setPositiveButton("확인",(d,w)->{
                String digits=code.getText().toString();
                if(!digits.matches("[0-9]{10}")){message.setText("PC에서 발급한 숫자 10자리를 입력하세요.");return;}
                pair.setEnabled(false);message.setText("연결 번호 확인 중");
                new Thread(()->{
                    try{
                        org.json.JSONObject req=PcTransfer11.claim(digits);
                        String url=Download11.normalize(req.getString("url")),kind=req.getString("kind"),key=req.getString("upload");
                        int height=req.getInt("height");
                        if(url==null||!java.util.Arrays.asList(TYPES).contains(kind))throw new IllegalArgumentException();
                        UI.post(()->{
                            if(isDestroyed()||isFinishing()||task!=null){PcTransfer11.abort(key);return;}
                            pair.setEnabled(true);paint();
                            new AlertDialog.Builder(this).setTitle("휴대폰에 저장하고 PC에 전송")
                                .setMessage(url+"\n"+kind.toUpperCase(Locale.ROOT)+(kind.equals("mp4")?" · 최대 "+height+"p":"")+
                                "\n\n내 PC에서 요청한 영상인지 확인하세요. 이번 파일만 수호 서버에 최대 30분 보관됩니다. 300MB 초과 시 휴대폰에만 저장합니다.")
                                .setOnCancelListener(x->PcTransfer11.abort(key))
                                .setNegativeButton("취소",(x,y)->PcTransfer11.abort(key))
                                .setPositiveButton("다운로드 및 전송",(x,y)->{
                                    if(task!=null){PcTransfer11.abort(key);return;}
                                    address.setText(url);formats.check(1100+java.util.Arrays.asList(TYPES).indexOf(kind));
                                    for(int i=0;i<HEIGHTS.length;i++)if(HEIGHTS[i]==height)quality.setSelection(i);
                                    seven.setChecked(false);begin(key);
                                }).show();
                        });
                    }catch(Exception e){
                        UI.post(()->{if(!isDestroyed()){pair.setEnabled(task==null);message.setText("번호가 만료됐거나 연결할 수 없습니다. PC에서 번호를 확인하세요.");}});
                    }
                },"claim-pc11").start();
            }).show();
    }
    void begin(){begin(null);}
    void begin(String transfer){
        if(task!=null)return;
        String url=Download11.normalize(address.getText().toString());
        if(url==null){address.setError("유튜브 영상 주소 한 개를 넣어 주세요.");return;}
        if(Build.VERSION.SDK_INT<29 && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)!=PackageManager.PERMISSION_GRANTED){
            permissionTransfer=transfer;
            requestPermissions(new String[]{android.Manifest.permission.WRITE_EXTERNAL_STORAGE},11);return;
        }
        lastUrl=url;lastKind=formats.getCheckedRadioButtonId()-1100;lastHeight=quality.getSelectedItemPosition();
        task=new Download11(getApplicationContext(),url,TYPES[lastKind],HEIGHTS[lastHeight]);
        task.transfer=transfer;
        task.sendToSeven=lastKind==0&&seven.isChecked();
        task.review=task.sendToSeven&&review.isChecked();
        status="다운로드 도구 준비 중";percent=-1;paint();
        new Thread(task,"sooho-download11").start();
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        super.onRequestPermissionsResult(code,names,grants);
        String key=permissionTransfer;permissionTransfer=null;
        if(code==11&&grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED)begin(key);
        else {PcTransfer11.abort(key);message.setText("파일 저장 권한이 필요합니다.");}
    }
    static void update(Download11 from,String text,int pct,boolean finished){
        UI.post(()->{
            if(task!=from)return;
            status=text;percent=pct;
            if(finished){
                task=null;
                if(from.saved!=null&&from.savedName!=null&&from.savedName.endsWith(".mp4")){
                    latest=from;pendingOpen=from.sendToSeven;
                }
            }
            Download11Activity a=current.get();if(a!=null&&!a.isDestroyed()){a.paint();a.openPending();}
        });
    }
    void paint(){
        boolean busy=task!=null;
        again.setVisibility(!busy&&latest!=null?View.VISIBLE:View.GONE);
        seven.setEnabled(!busy);review.setEnabled(!busy);quality.setEnabled(!busy);
        for(int i=0;i<formats.getChildCount();i++)formats.getChildAt(i).setEnabled(!busy);
        pair.setEnabled(!busy);start.setEnabled(!busy);start.setText(busy?"진행 중":"다운로드");
        bar.setVisibility(busy?View.VISIBLE:View.GONE);
        bar.setIndeterminate(percent<0);if(percent>=0)bar.setProgress(percent);
        cancel.setVisibility(busy?View.VISIBLE:View.GONE);
        message.setText(status);
        if(busy)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
