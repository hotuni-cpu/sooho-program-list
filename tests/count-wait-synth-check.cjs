/* 악기 소리가 준비된 뒤에 카운트를 센다 (2026-12-25 23:38 수호) */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../viewer.html'),'utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>0&&j>i,a);return src.slice(i,j);};
function make(o={}){let now=0,id=0;const T=new Map(),clicks=[],plays=[];
 const media=()=>({paused:true,seeking:false,readyState:4,_t:0,get currentTime(){return this._t},set currentTime(v){this._t=v;if(o.seekMs){this.seeking=true;c.setTimeout(()=>{this.seeking=false;c.notify()},o.seekMs);}else c.setTimeout(c.notify,0);},pause(){}});
 const ae=media(),el=media();ae._t=8;el._t=2;if(o.noAlign)el._t=8;
 const S={score:{masterBars:[{}]},sound:o.sound||'mix',lastTick:0,vol:{synth:1,audio:1}},MET={ciVol:1};
 const bus=new EventTarget();
 const c={S,MET,recBackingScale:()=>1,window:new EventTarget(),Event,AbortController,VParts:{active:()=>false},firstHitReady:()=>true,sixReady:()=>true,hasSix:()=>true,
 listenForSound(fn,signal){bus.addEventListener('ready',fn,{signal});},notify(){bus.dispatchEvent(new Event('ready'))},AUX:o.stems?{stem:{key:'k'},mix:{}}:{},STP:{key:'k',get ready(){return now>=o.stems},mode:'link'},STEM:()=>({isPlainMix:()=>false,effGains:()=>({drums:1}),SOURCES:['drums']}),toast(){},ENS:{on:!!o.ens},CI_K:1,Core:{findEntry:()=>0,TICKS_PER_QUARTER:960},performance:{now:()=>now},setTimeout:(f,ms=0)=>{T.set(++id,{at:now+ms,f});return id;},clearTimeout:i=>T.delete(i),setInterval:()=>0,clearInterval(){},
  metCtx:()=>({state:"running",get currentTime(){return now/1000}}),entries:()=>[{start:0,end:3840,index:0}],spd:()=>1,metMs:t=>t/2,isMuted:()=>false,metClick:t=>clicks.push(Math.round(t*1000)),ciStartPlayback:()=>plays.push(now),prepBusy:()=>!!o.busy&&now<o.busy,
  el:{btnPlay:{classList:{add(){},remove(){}}},posBar:{}},updateTransportText(){},stpAe:()=>ae,GPV_BOOST:{level:'',outGain:()=>1},JANK:{mark(){}},Math,Number,isFinite,console,URL:{},Blob:function(){}};
 vm.createContext(c);vm.runInContext(cut('  const SYN = { el: null','  window.__gpvSynMute')+cut('  function metCancelCount()','  // 「처음 줄만」')+cut('  function metCountIn()','  /* ---------- 절대 시간 재생')+';globalThis.X={SYN,metCountIn,metCancelCount}',c);
 const {SYN}=c.X;if(!o.busy){SYN.el=el;SYN.url='u';}SYN.off=false;SYN.ae=ae;SYN.bind=()=>{};if(o.nx){SYN.nx={el:media()};c.setTimeout(()=>{SYN.nx=null;c.notify()},o.nx);}
 if(o.busy)c.setTimeout(()=>{SYN.el=el;SYN.url='u';c.notify()},o.busy);if(o.stems)c.setTimeout(c.notify,o.stems);
 return{c,clicks,plays,el,ae,MET,adv(ms){const end=now+ms;for(;;){const n=[...T].sort((a,b)=>a[1].at-b[1].at)[0];if(!n||n[1].at>end)break;now=n[1].at;T.delete(n[0]);n[1].f();}now=end;}};}
const go=o=>{const m=make(o);assert(m.c.X.metCountIn());m.adv(15000);return m;};
let m=go({noAlign:true});assert(m.clicks[0]<=110,'준비됐으면 바로');
m=go({seekMs:400});assert(m.clicks[0]>=500&&m.clicks[0]<700,'옮기는 동안 기다림 '+m.clicks[0]);assert.equal(m.el._t,8);assert.equal(m.clicks.length,4);assert.equal(m.plays.length,1);
assert.deepEqual(m.clicks.map(x=>x-m.clicks[0]),[0,480,960,1440],'박 간격 그대로');
m=go({nx:2000,noAlign:true});assert(m.clicks[0]>=2100&&m.clicks[0]<2250,'악기 소리 바꾸는 중 기다림 '+m.clicks[0]);
m=go({busy:3000,noAlign:true});assert(m.clicks[0]>=3100&&m.clicks[0]<3300,'악기 소리 만드는 중 기다림 '+m.clicks[0]);
m=go({nx:60000});assert.equal(m.clicks.length,0,'10초 뒤에도 준비 전에는 세지 않음');m.adv(50000);assert.equal(m.plays.length,1);
m=go({stems:12500,noAlign:true});assert.equal(m.clicks[0],12600);assert.equal(m.plays.length,1);
m=go({nx:100000});m.adv(75000);assert.equal(m.clicks.length,0);assert(m.MET.counting);m.adv(15000);assert.equal(m.plays.length,1);
m=go({ens:true,nx:5000});assert(m.clicks[0]<=110,'합주는 기다리지 않음');m=go({sound:'audio',nx:5000});assert(m.clicks[0]<=110,'음원만 듣기는 기다리지 않음');
m=make({nx:3000});m.c.X.metCountIn();m.adv(500);assert(m.c.X.metCancelCount());m.adv(9000);assert.equal(m.clicks.length+m.plays.length,0,'기다리다 취소');
console.log('악기 기다렸다 카운트 통과');
