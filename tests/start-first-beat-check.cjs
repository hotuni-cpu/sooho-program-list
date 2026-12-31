/* 시작은 무조건 마디 첫 박 (2026-12-25 23:06 수호). node tests/start-first-beat-check.cjs [viewer.html] */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../viewer.html'),'utf8').replace(/\r\n/g,'\n');
const take=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j);};
const code=take('  function startAtPreparedPosition(go)','  function seekTick(tick, play)')+take('  function firstPlaybackEntry(es)','  // ⏱ 카운트: 첫 마디로 가서')+take('  function togglePlay() {','  function selectBarStart(')+
  take('  function playFromBar(barIndex','\n  }\n')+'\n  }\n'+take('  function countGo(barIndex','  // 세는 사이 음원이 다시');
const es=[0,1,2,3].map(i=>({index:i,start:i*3840,end:(i+1)*3840}));
function make(o={}){
  let now=100000;const started=[];
  const S={score:{},mode:'gp',playing:false,lastTick:o.last||0,pauseAt:0,seekT:0,layoutReady:true,countIn:false,sound:'midi',...o.S};
  S.api={isReadyForPlayback:true,playerState:0,tickPosition:o.pos??S.lastTick,play(){started.push(this.tickPosition);S.playing=true;},pause(){S.playing=false;},playPause(){if(S.playing){S.playing=false;S.pauseAt=now;}else this.play();}};
  const no=()=>{},c={OPENING:{on:false},afterFill:()=>null,drumViewTick:t=>t,S,VParts:{active:()=>false},armCountStems:no,window:{event:{isTrusted:o.hand!==false}},performance:{now:()=>now},MET:{},ENS:{},NE:{},PICK:{},CLK:{},FL:{},BAND:{},BK:{},D:{},el:{btnPlay:{classList:{remove:no,add:no}}},
    ciJob:null,ciTap:null,endTimer:0,seekCheckTimer:0,clearTimeout:no,setTimeout:no,Math,
    editHold:()=>false,openHold:()=>false,cancelPlayWait:no,waitForStart:()=>false,prepGate:()=>false,entries:()=>es,isMuted:()=>!!o.mute,ready:()=>true,mediaBlocked:()=>false,prepBusy:()=>false,
    startLoopIfArmed:no,metOwn:()=>true,ciWanted:()=>true,metCountIn:()=>{started.push(S.api.tickPosition);return true;},metCtx:no,cancelReturnToStart:no,showPage:no,toast:no,clearLoop:no,applyLoop:no,loopChipText:no,drawCursor:no,updatePlayhead:no,updateTransportText:no,tryPendingSeek:no,
    silentStart:t=>started.push(t),silentStop:no,ciCancel:no,ciSet:no,ciMuteAll:async()=>{},prepS:()=>({}),busy:no,ciStartPlayback:no,ensLead:no,metCancelCount:no,countLog:no,recArm:no,drumViewTick:t=>t,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),
    soundChanged:no,ciJobFor:()=>c.ciJob={},ciWatch:(job,fn)=>setImmediate(fn),
    Core:{findEntry:(e,t)=>{let k=0;e.forEach((x,i)=>{if(x.start<=t)k=i;});return k;},pickOccurrence:(e,b)=>e.findIndex(x=>x.index===b)},
    seekTick(t,play){S.seekT=now;S.lastTick=t;S.api.tickPosition=t;if(play&&!S.playing)S.api.play();}};
  vm.createContext(c);vm.runInContext(code+'\nObject.assign(globalThis,{togglePlay,playFromBar,countGo});',c);
  return{S,c,started,tick:ms=>{now+=ms;}};
}
const rows=[];const check=(name,fn)=>{let got;try{got=fn();}catch(e){got='오류 '+e.message;}rows.push([name,got]);};
check('처음 재생, 커서가 3마디 중간',()=>{const m=make({last:9000});m.c.togglePlay();return m.started[0];});
check('멈춘 뒤 다시',()=>{const m=make({last:9000});m.S.pauseAt=90000;m.c.togglePlay();return m.started[0];});
check('멈춘 뒤 마디 중간으로 옮기고 재생',()=>{const m=make({last:5000});m.S.pauseAt=90000;m.S.seekT=95000;m.c.togglePlay();return m.started[0]+3840;});
check('재생기 자리만 어긋남',()=>{const m=make({last:7680,pos:8500});m.c.togglePlay();return m.started[0];});
check('다시 그린 뒤 기다리던 자리가 마디 중간',()=>{const m=make({last:9000,S:{pendingSeek:{tick:9000,play:false}}});m.c.togglePlay();return m.started[0];});
check('마디 중간의 음을 눌러 시작',()=>{const m=make();m.c.playFromBar(2,1920);return m.started[0];});
check('음소거로 재생',()=>{const m=make({last:9000,mute:true});m.c.togglePlay();return m.started[0];});
check('카운트 켜고 재생',()=>{const m=make({last:9000,S:{countIn:true}});m.c.togglePlay();return m.started[0];});
(async()=>{
const m0=make();m0.c.countGo(2,1920);for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));
check('카운트 재생 중 마디 중간의 음을 누름',()=>m0.started[0]);
for(const [n,g] of rows)console.log(g===7680?'첫 박  ':'첫 박 아님 ('+g+')',n);
const bad=rows.filter(r=>r[1]!==7680).length;console.log(bad?bad+'건 첫 박 아님':'모두 마디 첫 박에서 시작');
{const m=make({last:9000,hand:false});m.S.pauseAt=99900;m.c.window.event=null;m.c.togglePlay();assert.equal(m.started[0],9000,'프로그램이 잠깐 멈췄다 잇는 것은 그대로');}
if(bad)process.exit(1);
})();
