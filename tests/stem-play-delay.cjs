// 악기별 소리(일꾼)는 출력 지연만큼 앞자리를 받아야 악기 소리와 같이 들린다 (2026-12-25 13:38 수호: 「드럼 악기와 음원 서로 안맞는게 또있네」)
const fs=require('fs'),assert=require('node:assert/strict');
const s=fs.readFileSync(require('path').join(__dirname,'../viewer.html'),'utf8'),a=s.indexOf('  function stpTick() {'),b=s.indexOf('  STP.timer = setInterval(stpTick');
assert(a>0&&b>a);
function run(ctx,rate,ratio){
  const sent=[],E={isPlainMix:()=>false,SOURCES:['drums'],effGains:()=>({drums:1})},ae={src:'x',currentTime:10,playbackRate:rate,volume:1,__stpMuted:true};
  const STP={key:'k',ready:true,node:{},ctx,loaded:['drums'],sticky:'k',loading:'',failed:''};
  new Function('STEM','AUX','stpAe','ENS','CLK','STP','S','stpPost','stpMap','stpMixAudioOff','stpUnmute','helpCfg','allPartsOn','npOff','stpNote','stpLoad','helpLevels','performance',s.slice(a,b)+';stpTick();')
   (()=>E,{stem:{key:'k'},mix:{}},()=>ae,{on:false},{},STP,{sound:'mix',hasAudio:true,playing:true,vol:{audio:1}},m=>sent.push(m),t=>[t,ratio],()=>true,()=>{},()=>null,()=>false,()=>{},()=>{},()=>{},()=>({}),performance);
  return sent.find(m=>m.src!=null);
}
const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' '+y);
near(run({state:'running',currentTime:5,outputLatency:.032},1,1).src,10.032);
near(run({state:'running',currentTime:5,outputLatency:.04},.8,1.02).src,10+.04*.8*1.02);
near(run({state:'running',currentTime:5,outputLatency:0,baseLatency:.01},1,1).src,10.01);
near(run({state:'running',currentTime:5,outputLatency:3},1,1).src,10.2);   // 말이 안 되는 값은 0.2초까지만
console.log('PASS 악기별 소리 출력 지연');
