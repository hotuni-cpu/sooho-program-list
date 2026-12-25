// Offline checks of real controls and font math with a mock player. No network or device calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const src=read('viewer.html'),idx=read('index.html');
const take=(a,b,s=src)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j);};
const line=a=>take(a,'\n')+'\n';
function target(){
  const handlers={};
  return {style:{setProperty(){}},classList:{toggle(){},contains(){return false}},setAttribute(){},
    addEventListener(n,f){(handlers[n]??=new Set()).add(f)},removeEventListener(n,f){handlers[n]?.delete(f)},
    fire(n,e={}){for(const f of [...handlers[n]||[]]) f({target:this,isTrusted:true,stopPropagation(){},...e})},
    click(){this.fire('click')}};
}
const nodes={},$=k=>nodes[k]??=target(),prefs=new Map(),fonts=new Map(),AUX={},audio=[],LYFIT={at:14},mq=target();
const settings={display:{resources:{elementFonts:fonts,engravingSettings:{fillFromSmufl(_,n){this.musicFontSize=n;this.tabLineSpacing=10}}}}};
let renders=0;
const S={playing:true,scale:1,userScale:1,score:{},api:{settings,updateSettings(){},render(){if(!S.playing||S.forceRender)renders++}}};
const ctx=vm.createContext({S,el:{clip:target()},$,console,LYFIT,VIEW_SYNC:[],WF:{},AUX,auxPanel:()=>audio.push('panel'),
  localStorage:{getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,String(v))},
  document:{documentElement:target()},window:{GPV_PHONE:{type:'mobile'}},matchMedia:()=>mq,
  AT:{NotationElement:{EffectLyrics:'ly'},model:{Font:{fromJson:x=>x}},EngravingSettings:{}},
  pref:(_,__,d)=>d,wBold:()=>false,lyW:()=>5,lyFam:()=>'',lyricFont:()=>'',stemApply(){},tieFindProto(){},chordFontApply(){},
  clearTimeout(){},setTimeout:f=>f()});
vm.runInContext(['viewNow','solfaScaleRaw','solfaScale','headScale','solfaK','lyEff','lySlot','lyZoomK','lyDrawK','lyScale'].map(n=>line('  function '+n+'(')).join('')+
 ['LY_BASE','LY_AUTO_MIN','lenPref','numPref','chordSize','chordWidth','tabGap','tabSize','tabW','beatKeep','stemGap','stemNone'].map(n=>line('  const '+n+' =')).join('')+
 take('  function noteSizeRaw()', '  function setScale(scale)')+
 take("    $('rngSolfa').value = String","    el.rngZoom.addEventListener('input'")+
 take('    /* 좌우 여백 0~10%','    // 코드와 가사는')+
 take("    { const R = $('rngBeatKeep')","    /* 악보 보기(표기)")+
 take('    const openAudio =','    /* 「소리 파일 바꾸기」'),ctx);
const check=(key,num,event='input')=>{
 const before=renders,r=$('rng'+key);r.value=String(num);r.fire('input');if(event==='change')r.fire(event);
 assert.equal(renders,before+1,key);assert.equal(S.forceRender,false);assert.equal(S.playing,true);
};
const pixels=fn=>+(parseFloat(fonts.get('ly'))*ctx[fn]()).toFixed(2);
check('Lyric',80,'change');assert.equal(pixels('lyDrawK'),19.2);assert.equal(LYFIT.at,0);
check('Lyric',140,'change');assert.equal(pixels('lyDrawK'),33.6);assert.equal(pixels('solfaK'),19.2);
check('Solfa',150,'change');assert.equal(pixels('solfaK'),28.8);assert.equal(pixels('lyDrawK'),33.6);
mq.matches=true;check('Note',120,'change');assert.equal(settings.display.resources.engravingSettings.musicFontSize.toFixed(1),"43.2");
check('Head',130,'change');assert.equal(ctx.headScale(),1.3);
for(const [k,v] of Object.entries({PadX:4,ChSize:120,ChWidth:95,TabW:7,TabSize:130,TabGap:85,BeatKeep:80,Gap:3,None:2,Stem:110,Flag:90}))check(k,v);
assert.match(settings.display.resources.tablatureFont,/21.84px/);
S.api.render();assert.equal(renders,16);
$('auxInput').addEventListener('click',()=>audio.push('file'));
$('btnFsAux').click();AUX.name='demo';$('btnFsAux').click();assert.deepEqual(audio,['file','panel']);
console.log('PASS 15 size and spacing controls, lyric/solfa independence, landscape notes, file and panel');

// Portrait restoration and a browser that initially refuses fullscreen.
{
 const doc=target(),root=target(),orientation=target(),land=target(),win=target(),state={},el={app:target()};
 Object.assign(win,{GPV_PHONE:{on:true},screen:{orientation},matchMedia:q=>q.includes('landscape')?land:{matches:false}});
 Object.assign(doc,{body:{appendChild(){}},createElement:target,documentElement:root});
 let exits=0;
 doc.exitFullscreen=()=>{exits++;doc.fullscreenElement=null};
 root.requestFullscreen=()=>{doc.fullscreenElement=root;doc.fire('fullscreenchange')};
 vm.runInNewContext(take('  function fsElement()','    // 오른쪽 위 재생·일시정지: 아래쪽 재생')+'  }\nsetupFullscreen();',
   {S:state,el,document:doc,window:win,screen:win.screen,matchMedia:win.matchMedia,pcMode:()=>false,navigator:{},
    requestAnimationFrame(){},closePanels(){},setTimeout:f=>f(),$,performance,sysPadApply:()=>false});
 land.matches=true;orientation.fire('change');land.fire('change');assert.equal(state.immersive,true);
 land.matches=false;orientation.fire('change');land.fire('change');
 assert.equal(state.immersive,false);assert.equal(exits,0);assert.equal(doc.fullscreenElement,root);
 doc.fullscreenElement=null;doc.fire('fullscreenchange');doc.fire('click');assert.equal(doc.fullscreenElement,root);
}
{
 const list=target(),doc=target(),root=target(),frame=target(),inner=target(),win=target();
 win.self=win.top=win;win.screen={orientation:target()};frame.contentDocument=inner;
 doc.documentElement=root;doc.body={appendChild(){}};doc.createElement=n=>n==='iframe'?frame:{style:{},appendChild(){}};
 let requests=0;
 root.requestFullscreen=()=>{if(++requests===1)throw Error('blocked');doc.fullscreenElement=root;doc.fire('fullscreenchange')};
 vm.runInNewContext(take('(function () {\n  var topOk;', '// 10초마다 새 판 확인',idx),
   {window:win,document:doc,screen:win.screen,location:{hash:'#soohoapp'},list,matchMedia:()=>({matches:false}),setTimeout:f=>f()});
 list.fire('click',{target:{closest:()=>({getAttribute:()=>'viewer.html'})},preventDefault(){}});
 assert.equal(frame.src,'viewer.html');frame.fire('load');inner.fire('click');assert.equal(requests,2);
 doc.fullscreenElement=null;doc.fire('fullscreenchange');inner.fire('click');assert.equal(requests,2,'respect manual exit');
 win.screen.orientation.fire('change');assert.equal(requests,3);assert.equal(doc.fullscreenElement,root);
}
console.log('PASS portrait return, application shell, blocked request retry, manual exit');
