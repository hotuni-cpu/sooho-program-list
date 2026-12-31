const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await viewerPage(browser);p.setDefaultTimeout(6000);
 p.on('pageerror',e=>console.error(e.message));
 await p.evaluate(()=>{
  const {AT,S,openFiles}=viewerTest;
  localStorage.setItem('gpv.myInst','모든 파트');
  const line=':4 3.3 3.3 3.3 3.3 | \\ts 3 4 :2 3.3{d} | \\ts 4 4 :4 3.3 3.3 3.3 3.3';
  const tex=['기타','기타2'].map(t=>'\\track "'+t+'" \\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+line).join(' ');
  const sc=AT.importer.ScoreLoader.loadAlphaTex("\\tempo 80 . "+tex,S.api.settings);
  sc.tracks[0].staves[0].bars[2].keySignature=-5;
  window.tsDraws=[];
  openFiles([new File([window.original37=new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Meter.gp')]);
 });
 await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.entries().length===3);
 const result=await p.evaluate(()=>{
   const {AT,S,neMode,neSelectAt,neTimeSig,neEdit,neStoredBars,neLoad,gpExportBytes,applyTempoMode,auxWarpPlan0}=viewerTest;
   const bt=S.score.tracks[1].staves[0].bars[1].voices[0].beats[0];
   neMode(true);neSelectAt(bt,1,'tab');neTimeSig(4,4);
   const unchanged=bt.duration===2&&bt.dots===1;
   neEdit(1,()=>{bt.duration=1;bt.dots=0;});
   document.getElementById('btnEditOk').click();
   const read=sc=>[sc.masterBars[1].timeSignatureNumerator,...sc.tracks.map(t=>t.staves[0].bars[1].voices[0].beats[0].duration)];
   const bytes=gpExportBytes(true).bytes;
   const gp=read(AT.importer.ScoreLoader.loadScoreFromBytes(bytes,S.api.settings));
   const old=AT.importer.ScoreLoader.loadScoreFromBytes(window.original37,S.api.settings);
   neLoad(old,S.fileName);
   const raw=read(old);
   const sc=S.score;
   const y={tempoFit:true,bpm:78.9,scoreBpm:80,off:0,pts:[0,240/78.9,240/78.9+2.25,240/78.9+5.25],sourceMeter:[3840,2880,3840],audioTempo:[[0,240/78.9,78.9],[240/78.9,15,80]]};
   const times=['audio','score','audio','score'].map(mode=>{
     applyTempoMode(sc,y,mode);
     const plan=auxWarpPlan0(sc,y);
     return [sc.tempo,plan.outT[2]-plan.outT[1],plan.outT[3]-plan.outT[2]];
   });
   return {unchanged,gp,raw,times};
 });
 console.log(result);
 assert(result.unchanged);
 assert.deepEqual(result.gp,[4,2,1]);assert.deepEqual(result.raw,result.gp);
 result.times.forEach(([tempo,d,next],i)=>{
  const bpm=i%2?80:78.9;
  assert.equal(tempo,bpm);assert(Math.abs(d-240/bpm)<1e-5);assert(Math.abs(next-3)<1e-5);
 });
 }finally{await browser.close()}
})();
