// Synthetic backing clock, no files or network. Exercise the viewer's position handler and visual clock.
const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync(require('node:path').join(__dirname,'../viewer.html'),'utf8').replace(/\r/g,'');
function cut(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i);return src.slice(i,j)}
const code=cut('  const BK = {','  function bkFrame(')+cut('  function hzAudioTick(','  function hzFrame(')+
  cut('    api.playerPositionChanged.on(e => {','    api.error.on(');
for(const synced of [false,true])for(const bpm of [72,135,186])for(const speed of [.75,1,1.25])for(const start of [0,7680]){
 const k=bpm*960/60000,at=start/k,ae={currentTime:at/1000,playbackRate:speed,paused:true,readyState:2,seeking:true};
 let now=1000,position;
 const S={playing:true,hasAudio:true,sound:'mix',lastTick:start,hzSmooth:true},noop=()=>{};
 const env={S,api:{playerPositionChanged:{on:f=>position=f}},performance:{now:()=>now},stpAe:()=>ae,
  NAP:{},ENS:{},BT:{timers:new Set()},CLK:{},WORK:{},MET:{},requestAnimationFrame:()=>1,cancelAnimationFrame:noop,
  transportPosition:noop,metPos:noop,neAudioSilent:noop,btFollow:noop,btDelayMs:()=>0,bkFrame:noop,hzFinish:noop,
  clockMap:()=>[{}],clockMsToTick:(_,ms)=>k*ms,clockTickToMs:(_,t)=>t/k,metModel:()=>synced?{tickToAudio:t=>t/k,audioToScoreMs:m=>m}:null};
 const p=Function(...Object.keys(env),code+';return {BK,hzAudioTick,reset:typeof resetBackingCursor==="function"?resetBackingCursor:null} ')(...Object.values(env));
 const event=t=>position({currentTick:t,currentTime:t/k,endTick:50000});
 p.reset?.(start);
 event(start+1920);
 assert.equal(S.lastTick,start,'pending seek leaked a stale position');
 Object.assign(ae,{paused:false,seeking:false,readyState:4});
 now+=20;event(start);
 now+=22;event(start+640);
 assert.equal(S.lastTick,start,'stationary media advanced cursor');
 ae.currentTime+=.01;event(start+12000);
 assert.equal(S.lastTick,start,'late position from previous playback after audio started');
 for(const ms of [40,90,140,200,260,320,390,450]){
   now=1100+ms;ae.currentTime=(at+ms*speed)/1000;
   const t=start+k*ms*speed;
   event(t);const shown=p.hzAudioTick(now);
   assert(Math.abs(shown-t)<4,'cursor drift '+(shown-t));
   assert(Math.abs(S.hzDirect.rate-k*speed)<.01,'animation used notification timing');
 }
 ae.seeking=true;now+=20;event(start+12000);
 assert(Math.abs(S.lastTick-(start+k*450*speed))<1);
}
console.log('PASS delayed seek, stationary audio, burst events, start/restart, tempo and speed with and without sync points x36');
