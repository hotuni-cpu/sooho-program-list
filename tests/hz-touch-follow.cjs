// node tests/hz-touch-follow.cjs — 실제 뷰어 제스처·스크롤 함수, 모의 화면과 재생 시계
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'..','viewer.html'),'utf8');
function take(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j);}
const code=take('  function setupPaperInput()', '  /* ---------- keyboard')+
  take('  const pendingTaps = new Set()', '  /* ---------- 악보 보기: 위아래로')+
  take('  function hzFinish(', '  function hzGlide(')+take('  function hzMove(', '  function hzAudioTick(')+
  take('  function hzFlow(', '  function hzPath(')+take('  function hzHoldPosition()', '  function hzFollow(');
function surface(){
  const handlers={};
  return {style:{},contains:()=>true,closest:()=>null,setPointerCapture(){},
    addEventListener(n,fn){(handlers[n]??=[]).push(fn);},
    fire(n,e){for(const fn of handlers[n]||[])fn(e);}};
}
for(const zoom of [1,.6]){
  const document=surface(),paper=Object.assign(surface(),{clientWidth:1000,scrollWidth:12000,scrollLeft:0});
  const clip=Object.assign(surface(),{offsetLeft:0}),stage=surface();
  const S={playing:true,hz:true,hzSmooth:true,hzManual:false,mode:'gp',score:{}};
  let t=1000,toggles=0,seeks=0,fsCount=0;
  S.fsEnter=()=>fsCount++;
  const timers=new Set(),flush=()=>{t+=600;for(const f of timers){timers.delete(f);f();}};
  const ctx={S,document,window:Object.assign(surface(),{GPV_ZOOMFIX:zoom}),performance:{now:()=>t},
    el:{paper,clip,stage,btnPlay:{click(){toggles++;}}},$:surface,NE:{},ENS:{},MET:{},FL:{},PIN:{},
    setTimeout:f=>{timers.add(f);return f;},clearTimeout:f=>timers.delete(f),seekCheckTimer:0,
    clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),hzGlide:()=>false,hzTapPoint:()=>({bar:2,offset:0}),
    hitTestBar:()=>2,pcMode:()=>false,onStaffLines:()=>true,neLyricAt:()=>null,tapBar:()=>seeks++,
    togglePlay:()=>toggles++,clearLoop(){},cancelReturnToStart(){}};
  vm.runInNewContext(code+'\nsetupDoubleTap();setupPaperInput();',ctx);
  function send(type,dx=0,pointerType='touch',target=clip){
    const e={target,clientX:100+dx/zoom,clientY:200,pointerType,pointerId:1,button:0,buttons:1,isPrimary:true};
    document.fire(type,e);paper.fire(type,e);
  }
  function touch(dx){send('pointerdown');if(dx)send('pointermove',dx);send('pointerup',dx);}
  let x=1500;
  const advance=()=>{x+=1100;const cx=ctx.hzFlow(x,x*4,Math.floor(x/300));
    assert.equal(cx-S.hzView.goal,300,'재생 위치 30%');};
  advance();
  for(const dx of [14,-20,0,3,35,-35]){
    const view=S.hzView;touch(dx);flush();
    assert(!S.hzManual && S.hzView===view,'작은 터치로 자동 따라가기 중단 '+dx);
    assert.equal(seeks+toggles,0);advance();
  }
  send('pointerdown');send('pointercancel');send('pointerup');flush();advance();
  touch(0);touch(0);flush();assert.equal(toggles,1);
  touch(0);touch(0);touch(0);flush();assert.equal(fsCount,1);assert.equal(toggles,1);
  const goal=S.hzView.goal;touch(80);assert(S.hzManual);assert.equal(paper.scrollLeft,goal-80/zoom);
  S.playing=false;const before=paper.scrollLeft;touch(-16);flush();
  assert(Math.abs(paper.scrollLeft-before-16/zoom)<.01);assert.equal(seeks,0);
  touch(0);flush();assert.equal(seeks,1);
  S.playing=true;S.hzManual=false;send('pointerdown',0,'mouse');send('pointerup',0,'mouse');flush();assert.equal(seeks,2);
  console.log('PASS',zoom,'follow, tap, cancel, double/triple tap, drag, paused seek, mouse');
}
