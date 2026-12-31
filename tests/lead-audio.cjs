// 선택 파트 유지, 나머지와 음원 2→3마디, 복구.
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
   window.src0=bytes;Object.assign(viewerTest.AUX,{name:'skip.wav',type:'audio/wav',bytes,sync:{off:-BAR,bpm:96,scoreBpm:96,ok:1,pts:Array.from({length:N+1},(_,i)=>BAR*(i-1)),shifts:[],nudge:0}});
   const {AT,S}=viewerTest;
   S.score.backingTrack=new AT.model.BackingTrack();
   S.score.backingTrack.rawAudioFile=bytes;
   window.baseKey=viewerTest.auxKey(S.fileName,S.score);
  },{N,SR,BAR});
  await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(400);
  await page.evaluate(()=>{
    const {S,neSelectAt,AUX}=viewerTest;
    AUX.saved=structuredClone(AUX.sync);
    window.oldMix=AUX.mix={volumes:{}};
    neSelectAt(S.score.tracks[0].staves[0].bars[0].voices[0].beats[0],1,'tab');
  });
  const state=()=>page.evaluate(()=>{
    const {S,AUX}=viewerTest;
    return {source:AUX.bytes===src0,mix:AUX.mix===oldMix,pts:AUX.sync?.pts,notes:S.score.tracks.map(t=>t.staves[0].bars.map(b=>b.voices[0].beats[0].notes[0]?.fret??null))};
  });
  const before=await state();
  assert.equal(before.pts[1],0);
  await page.locator('[data-a=barlead]').click();
  await ready(N+1);
  await page.waitForFunction(()=>!viewerTest.S.restoringSound && viewerTest.S.score.backingTrack?.rawAudioFile?.length && viewerTest.S.origAudio===viewerTest.S.score.backingTrack.rawAudioFile && viewerTest.S.origAudio.length!==src0.length);
  const onset=await page.evaluate(async()=>{
    const {S}=viewerTest,raw=S.score.backingTrack.rawAudioFile,c=new AudioContext();
    const b=await c.decodeAudioData(raw.slice().buffer);await c.close();
    return b.getChannelData(0).findIndex(x=>Math.abs(x)>.02)/b.sampleRate;
  });
  console.log('onset',onset);
  assert(Math.abs(onset-2*BAR)<.12);
  const after=await state();
  assert.deepEqual(after.notes[0],[...before.notes[0],null]);
  assert.deepEqual(after.notes[1],[null,...before.notes[1]]);
  assert.deepEqual(after.pts,[-2*BAR,...before.pts]);
  assert.ok(after.mix&&after.source);
  await page.evaluate(()=>viewerTest.neBarStructUndo());await ready(N);
  assert.deepEqual(await state(),before);
  console.log('lead audio OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
