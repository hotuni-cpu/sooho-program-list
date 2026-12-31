// 두 파트 중 한 파트만 네 마디 삭제. 합성 음원의 실제 표본과 되돌리기 확인.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);page.on('pageerror',e=>console.error('page:',e.message));page.setDefaultTimeout(15000);
  page.on('console',msg=>{if(msg.type()==='warning'&&msg.text().includes('음원'))console.log(msg.text().slice(0,150))});
  await page.setViewportSize({width:1850,height:1150});
  const N=10,SR=8000,BAR=2.5;
  await page.evaluate(({N})=>{
   const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.hzAll',new URLSearchParams(location.search).get('hz')||'1');localStorage.setItem('gpv.staves','tab');localStorage.setItem('gpv.myInst','모든 파트');
   const line=k=>Array.from({length:N},(_,i)=>(i%12+1)+'.2.1').join(' | ');
   const tex=['\\title "Skip"','\\tempo 96 .','\\track "일렉기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',line(0),'\\track "베이스"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',line(1)].join('\n');
   openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),S.api.settings)],'Skip.gp')]);
  },{N});
  const ready=n=>page.waitForFunction(n=>{const {S,NEB}=viewerTest;return !NEB.busy&&!S.isSample&&S.layoutReady&&S.score?.masterBars.length===n},n);
  await ready(N);
  await page.evaluate(({N,SR,BAR})=>{
   const n=N*BAR*SR,bytes=new Uint8Array(44+2*n),v=new DataView(bytes.buffer);
   for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])bytes.set(new TextEncoder().encode(x),k);
   for(const [k,x] of [[4,bytes.length-8],[16,16],[24,SR],[28,SR*2],[40,2*n]])v.setUint32(k,x,true);
   for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,x,true);
   for(let i=0;i<n;i++){const b=Math.floor(i/SR/BAR);v.setInt16(44+2*i,9000*Math.sin(2*Math.PI*(200+40*b)*i/SR),true);}   // 마디마다 다른 음
   window.src0=bytes;Object.assign(viewerTest.AUX,{name:'skip.wav',type:'audio/wav',bytes,sync:{off:0,bpm:96,scoreBpm:96,ok:1,pts:Array.from({length:N+1},(_,i)=>BAR*i),shifts:[],nudge:0}});
   const {AT,S}=viewerTest;
   S.score.backingTrack=new AT.model.BackingTrack();
   S.score.backingTrack.rawAudioFile=bytes;
   window.baseKey=viewerTest.auxKey(S.fileName,S.score);
  },{N,SR,BAR});
  await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(400);
  const pick=(lo,hi)=>page.evaluate(([lo,hi])=>{const {NE,neSelectAt,S}=viewerTest;neSelectAt(S.score.tracks[0].staves[0].bars[lo].voices[0].beats[0],1,'tab');NE.barRange={lo,hi,tracks:[1]};},[lo,hi]);
  const del=()=>page.evaluate(()=>{window.action=viewerTest.neBarStruct('del')});
  const ask=page.locator("#viewAsk");
  // 들리는 소리의 마디마다 음 높이
  const heard=()=>page.evaluate(async()=>{
   const {S,AUX}=viewerTest,raw=S.score.backingTrack.rawAudioFile,c=new AudioContext(),b=await c.decodeAudioData(raw.slice().buffer);c.close();const d=b.getChannelData(0),sr=b.sampleRate;
   const pts=S.score.exportFlatSyncPoints().filter(p=>p.barPosition===0||p.barPosition===1).map(p=>p.millisecondOffset/1000);
   const f=(a,z)=>{let n=0,p=0;a/=1.02;z/=1.02;const A=Math.round((a+.2*(z-a))*sr),Z=Math.round((a+.8*(z-a))*sr);for(let i=A;i<Z;i++){if(p<=0&&d[i]>0)n++;p=d[i];}return Math.round((n/((Z-A)/sr)-200)/40);};
   return {bars:pts.slice(0,-1).map((t,i)=>f(t,pts[i+1])),len:+pts.at(-1).toFixed(2),dur:+(b.duration*1.02).toFixed(1),same:AUX.bytes.length===src0.length&&AUX.bytes.every((x,i)=>x===src0[i]),skips:AUX.sync.skips||null,n:AUX.sync.pts.length-1,first:pts[0]};
  });
  console.log('select');await pick(5,8);await del();
  await ask.getByRole('button',{name:/^예/}).click();
  await page.evaluate(()=>window.action);
  await ready(N);console.log('edited');
  await page.waitForFunction(()=>!viewerTest.S.restoringSound && viewerTest.S.score.backingTrack?.rawAudioFile?.length && viewerTest.S.origAudio===viewerTest.S.score.backingTrack.rawAudioFile && viewerTest.S.origAudio.length!==src0.length);
  assert(await page.evaluate(()=>viewerTest.auxKey(viewerTest.S.fileName,viewerTest.S.score)!==window.baseKey));
  const packed=await page.evaluate(async()=>{
    const {S,AT}=viewerTest;
    const gp=new Uint8Array(await S.curFiles[0].arrayBuffer());
    const track=AT.importer.ScoreLoader.loadScoreFromBytes(gp,S.api.settings).backingTrack;
    if(track.rawAudioFile.length!==src0.length||track.rawAudioFile.some((b,i)=>src0[i]!==b))throw Error('source changed');
    const ctx=new AudioContext();try{return (await ctx.decodeAudioData(track.rawAudioFile.slice().buffer)).duration;}finally{await ctx.close()}
  });
  console.log('embedded duration',packed);
  assert.equal(packed,25,'원본 음원 길이 보존');
  await page.evaluate(()=>document.getElementById('btnEditOk').click());
  async function playTwice(){
    await page.waitForFunction(()=>viewerTest.S.api.isReadyForPlayback&&!viewerTest.S.restoringSound);
    for(const start of [4,5]){
      const state=await page.evaluate(async start=>{
        const {S,seekTick}=viewerTest;
        const a=S.api.player.output.audioElement;
        if(!a)throw Error('missing backing player '+S.sound);
        const played=new Promise(resolve=>a.addEventListener('playing',()=>resolve(a.duration),{once:true}));
        const original=S.api.play;let atPlay;
        S.api.play=function(...args){atPlay={seeking:a.seeking,ready:a.readyState,mix:S.sound!=="mix"||!S.vol.synth||S.mixReady};return original.apply(this,args)};
        seekTick(S.score.masterBars[start].start,true);
        const dur=await played;
        S.api.play=original;
        if(!atPlay||atPlay.seeking||atPlay.ready<3||!atPlay.mix)throw Error("재생 직전 준비 미완료 "+JSON.stringify(atPlay));
        const raw=new Uint8Array(await (await fetch(a.currentSrc)).arrayBuffer());
        if(raw.length!==S.origAudio.length||raw.some((b,i)=>b!==S.origAudio[i]))throw Error('wrong playback source');
        return dur;
      },start);
      console.log('playing',start,state);
      assert(Math.abs(state-15)<.1);
      await page.waitForFunction(()=>!viewerTest.S.playing&&viewerTest.S.api.player.output.audioElement.paused);
    }
  }
  for(let i=0;i<2;i++){
   if(i===1){
    const snapshot=await page.evaluate(async()=>{

      const f=viewerTest.S.curFiles[0];
      return [f.name,Array.from(new Uint8Array(await f.arrayBuffer())),Array.from(src0)];
    });
    await page.evaluate(async()=>{
      const {S,LAST,auxKey}=viewerTest;
      const k=auxKey(S.fileName,S.score), r=await LAST.getKey(k);
      if(!r)throw Error('no audio');
      r.sync={bpm:96,scoreBpm:96,off:0,pts:Array.from({length:11},(_,i)=>i*2.5)};
      await LAST.putKey(k,r);
    });
    await page.reload();await page.waitForFunction(()=>window.viewerTest?.S.layoutReady);
    await page.evaluate(([name,bytes,src])=>{
      window.src0=Uint8Array.from(src);
      window.previousScore=viewerTest.S.score;
      viewerTest.openFiles([new File([Uint8Array.from(bytes)],name)]);
    },snapshot);
    await ready(N);
    await page.waitForFunction(()=>viewerTest.S.score!==previousScore&&!viewerTest.S.readingScore&&!viewerTest.S.renderingSong&&!viewerTest.S.restoringSound&&viewerTest.AUX.sync&&viewerTest.S.origAudio?.length&&viewerTest.S.origAudio.length!==src0.length);
    assert.deepEqual(await page.evaluate(()=>viewerTest.AUX.sync.skips),[[12.5,22.5]]);
   }
   const h=await heard();await playTwice();
   assert.deepEqual(h.skips,[[12.5,22.5]]);assert(h.same);
   assert.deepEqual(h.bars.slice(0,6),[0,1,2,3,4,9]);assert.equal(h.dur,15);
  }
  await page.evaluate(()=>viewerTest.neMode(true));await page.evaluate(()=>viewerTest.neBarStructUndo());await ready(N);
  await page.waitForFunction(()=>viewerTest.AUX.sync&&!viewerTest.AUX.sync.skips?.length&&viewerTest.S.score.backingTrack?.rawAudioFile?.length);
  const undo=await heard();assert.deepEqual(undo.bars,Array.from({length:N},(_,i)=>i));
  console.log('audio-edit-browser OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
