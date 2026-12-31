// Local fixtures only. Run node tests/viewer-practice-check.cjs [--ui].
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8'),html=read('viewer.html');
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);assert(i>=0&&j>i,a);return html.slice(i,j)}
assert(!html.includes('btnQuickPlay'));assert(html.includes('id="btnPlay"'));
assert(html.includes('hidden>◀ 뒤로</button>'));
const gp=cut('  const ZCRC =','  window.__gpvGpSrc =');
const plans=cut('  const SYNC_ALGOS = [','  // 기본 10개는 코드에');
const tap=cut('  function ciSet(on)','  // 다시 시작: tick 이');
const vol=cut('  S.metVol = MET.vol; S.ciVol = MET.ciVol;','  // 이제 악기·오디오 트랙');
const portrait=cut('  function ensPortraitStop()', '  function ensStop()');
const count=cut('  function metCountIn()', '  /* ---------- 절대 시간 재생');
const lamp=cut('  const pulse={epoch:', '  function beatOf(tick)');
const original=Function('window','partChanges','viewerRecognition',gp+';return {gpAddSrc,gpExtractSrc,gpOriginal,zipMake,zipList,zcrc}')({},new EventTarget(),{version:()=>1});
async function pdf(){
  const {gpAddSrc,gpExtractSrc,gpOriginal,zipMake,zipList,zcrc}=original;
  const data=Buffer.from('<GPIF/>'), raw=zipMake([{nameB:Buffer.from('Content/score.gpif'),data,cs:data.length,us:data.length,crc:zcrc(data),method:0}]);
  const record=gpOriginal([new File(['%PDF-sample'],'원본.pdf',{type:'application/pdf'}),new File(['abc'],'두번째.png',{type:'image/png'})]);
  const saved=await gpAddSrc(raw,record.files),renamed=new File([saved],'다른 곡.gp');
  const found=await gpExtractSrc(await renamed.arrayBuffer());
  assert.equal(found.length,2);assert.equal(await found[0].blob.text(),'%PDF-sample');
  assert.equal(found[1].type,'image/png');
  assert.equal(zipList(await gpAddSrc(saved,found)).length,3);
  const bad=zipList(saved);bad[1].data[0]^=1;
  await assert.rejects(()=>gpExtractSrc(saved),/손상/);
  assert.match(html,/for\(const o of out\)o.bytes=await gpAddSrc/);
  assert.match(html,/gpBytes=await gpAddSrc\(gpBytes,originals\)/);
  console.log('PASS GP original, two files, renamed GP, replace, corruption');
}
async function sync(){
  const {SYNC_ALGOS:list,astraPick:pick}=Function('AUX','S','barGapCount',plans+';return {SYNC_ALGOS,astraPick}')({name:'Live.mp3'},{score:{masterBars:[1]}},()=>0);
  assert.equal(pick(list),'p2');assert.equal(new Set(list.map(a=>a.k)).size,10);
  require('../syncengines.js');
  const sr=11025,bs=Array.from({length:13},(_,i)=>i),mono=new Float32Array(12*sr),notes=[];
  for(let i=0;i<48;i++){
    const p=52+((i*7+Math.floor(i/4))%19),t=i/4;notes.push({p,t,d:.21});
    for(let j=0;j<.21*sr;j++)mono[Math.floor(t*sr)+j]=.55*Math.sin(2*Math.PI*440*2**((p-69)/12)*j/sr)*Math.exp(-j/sr*5);
  }
  let matched=0;
  for(const a of list){
    if(a.p!==10)assert.equal([...a.order].sort((a,b)=>a-b).join(), '1,2,3,4,5,6,7,8,9,10');
    const r=await globalThis.SyncEngines.sync10(mono,sr,bs.slice(0,-1),notes,bs,{plan:a.p,order:a.order,curPts:bs,anchors:bs.map(s=>({s,a:s})),lines:[[0,1,2,3],[4,5,6,7],[8,9,10,11]]});
    assert(r && !r.fail && r.pts?.length===bs.length,a.n+' '+r?.fail);
    assert(r.pts.every((v,i)=>Number.isFinite(v)&&(!i||v>=r.pts[i-1])));
    if(r.pts.every((v,i)=>Math.abs(v-i)<.05))matched++;
  }
  console.log('PASS 10 plans; synthetic 12-bar grid within 50ms:',matched,'/10');
}
async function controls(){
  let now=0,seq=0,clicks=0,dialogs=0,plays=0,exits=0,portraitOn=true;
  const timers=new Map(),schedule=(fn,ms=0)=>{const id=++seq;timers.set(id,{at:now+ms,fn});return id};
  async function advance(ms){
    const end=now+ms;
    for(;;){
      await new Promise(r=>setImmediate(r));
      const [id,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0]||[];
      if(!t||t.at>end)break;now=t.at;timers.delete(id);t.fn();
    }
    now=end;
  }
  const els={},$=k=>els[k]??={classList:{toggle(){},add(){},remove(){}},setAttribute(){}};
  const es=[{start:0,end:3840,index:0},{start:3840,end:7680,index:1}];
  const S={score:{masterBars:[{},{}]},api:{isReadyForPlayback:true,play(){plays++;return true}},lastTick:0,leaveFullscreen(){exits++}};
  const MET={ciVol:1,ciNodes:[]},ENS={},CLK={},TORCH={native:true,ok:true,lead:60,ws:{readyState:1,send:s=>sent.push(s)}},sent=[];
  const c={OPENING:{on:false},startAtPreparedPosition:go=>go(),firstPlaybackEntry:es=>es[0],afterFill:()=>null,drumViewTick:t=>t,S,MET,ENS,CLK,TORCH,NE:{},BAND:{},el:{btnPlay:$('play'),posBar:{}},$,window:new EventTarget(),AbortController,Event,queueMicrotask,
    editHold:()=>false,openHold:()=>false,cancelPlayWait(){},STP:{},firstHitReady:()=>true,sixReady:()=>true,
    soundChanged:()=>queueMicrotask(()=>c.window.dispatchEvent(new Event('sooho-audio-ready'))),
    listenForSound:(fn,signal)=>c.window.addEventListener('sooho-audio-ready',fn,{signal}),localStorage:{getItem:()=>null,setItem(){}},
    startLoopIfArmed(){},metCtx:()=>({state:'running',currentTime:0}),metClick(){clicks++},spd:()=>1,CI_K:.3,metMs:t=>t/2,
    ready:()=>S.api.isReadyForPlayback,isMuted:()=>false,entries:()=>es,cancelReturnToStart(){},showPage(){},seekTick(t){S.lastTick=t},
    tryPendingSeek(){schedule(()=>{S.pendingSeek=null;c.soundChanged()},80)},ciMuteAll:()=>new Promise(done=>schedule(done,130)),prepS:()=>({}),prepBusy:()=>false,ciDialog:()=>dialogs++,
    performance:{now:()=>now},setTimeout:schedule,clearTimeout:id=>timers.delete(id),matchMedia:()=>({matches:portraitOn}),
    Core:{findEntry:(_,t)=>t>=3840?1:0,TICKS_PER_QUARTER:960},TLOG:{sent:{strong:0,weak:0}},torchAdj:()=>0,ensFlash(){},
    ensSpeed:()=>1,clockMsToTick:(_,ms)=>ms*5,clockTickToMs:(_,t)=>t/5,silentClockMap:()=>({})};
  vm.runInNewContext(tap+portrait+count+lamp,c);
  c.countClick();await advance(110);c.countClick();await advance(410);
  assert.equal(dialogs,1);assert.equal(clicks,0);
  S.pendingSeek={tick:22};c.countClick();await advance(600);assert.equal(clicks,4);
  S.api.isReadyForPlayback=false;await advance(2200);assert.equal(plays,0);
  S.api.isReadyForPlayback=true;c.soundChanged();await advance(150);assert.equal(plays,1);
  c.countClick();await advance(340);assert.equal(clicks,4);await advance(100);assert.equal(clicks,8);await advance(2300);assert.equal(plays,2);
  S.recArming=()=>true;c.countGo(null);c.ciCancel();assert(!S.recAfterArm);
  S.immersive=ENS.on=true;c.ensPortraitStop();await advance(1);assert.equal(exits,1);
  portraitOn=false;c.ensPortraitStop();await advance(1);assert.equal(exits,1);
  S.playing=CLK.silent=true;CLK.ms0=0;CLK.wall0=now;
  c.torchClock();assert.equal(sent.length,4);await advance(350);assert.equal(sent.length,6);
  assert.equal(sent.filter(x=>x.endsWith('1 65')).length,1);
  c.torchClear();await advance(1000);assert.equal(sent.at(-1),'c');assert.equal(sent.length,7);
  const web=[];TORCH.native=false;TORCH.track={readyState:'live',applyConstraints:async o=>web.push(o.advanced[0].torch)};
  c.torchAt(false,now+250,true);c.torchClear();await advance(400);assert(!web.includes(true));
  c.torchAt(true,now+250,true);await advance(370);assert.deepEqual(web.slice(-2),[true,false]);
  console.log('PASS count once, double, pending seek, lost readiness, record cancellation, portrait, landscape, native and web torch');
}
async function ui(){
  const browser=await require('playwright').chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    await p.route('**/*',r=>r.abort());
    await p.route('https://local.invalid/',r=>r.fulfill({contentType:'text/html',body:'<button id="btnCountGo">카운트</button><div id="rngCiVol"></div><div id="outCiVol"></div>'}));
    await p.goto('https://local.invalid/');
    await p.addScriptTag({content:"const $=id=>document.getElementById(id),S={score:{}},ENS={},MET={ciVol:1},CI_K=.3,metCtx=()=>null;"+vol+tap+";$('btnCountGo').onclick=countClick;"});
    for(let i=0;i<2;i++)await p.tap('#btnCountGo');
    await p.waitForSelector('dialog[open]',{timeout:1500});
    assert.equal(await p.inputValue('#ciLevel'),'50');
    await p.locator('#ciLevel').fill('73');await p.tap('#ciDialog button');
    assert.equal(await p.textContent('#outCiVol'),'73%');
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('gpv.clickVol')).ci),1.46);
    console.log('PASS touch volume dialog 50 → 73%, settings persisted');
  }finally{await browser.close()}
}
(async()=>{await pdf();await controls();await sync();if(process.argv.includes('--ui'))await ui()})().catch(e=>{console.error(e);process.exitCode=1});
