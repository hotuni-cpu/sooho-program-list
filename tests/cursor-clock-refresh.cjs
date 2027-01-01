const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch();
 try{
 const p=await viewerPage(b);
 p.on("console",m=>{if(m.type()==="log")console.log(m.text().slice(0,90))});
 const results=await p.evaluate(async()=>{
   const {AT,S,AUX,auxApply,metModel}=viewerTest;
   const out=[];
   for(const tempo of [90,124,156]){
     const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo '+tempo+' . '+Array(6).fill(':4 r r r r').join(' | '),S.api.settings);
     S.score=score;S.hasAudio=true;
     const d=240/tempo;
     AUX.mixBytes=null;
     // During restore the raw timing can start before zero until the padded audio is ready.
     const samples=new Float32Array(24000*18);
     const wav=new Uint8Array(viewerTest.Core.synthToWav(samples,samples,1,24000));
     AUX.bytes=wav;
     AUX.sync={pts:Array.from({length:7},(_,i)=>i*d-1.2),off:-1.2,bpm:tempo,scoreBpm:tempo,keepScore:true};
     const original=score.backingTrack;
     if(auxApply(score,AUX.sync,true)!==null||score.backingTrack!==original)throw Error('provisional timing exposed');
     for(let i=0;i<200&&window.__gpvPrep.jobs().includes('warp');i++)await new Promise(r=>setTimeout(r,25));
     if(!score.__playClock)throw Error('padded audio not ready');
     const ready=metModel();
     if(Math.abs(ready.audioToScoreMs(0))>2)throw Error('first beat mismatch');
     out.push([tempo,0,ready.tickToAudio(0),ready.tickToAudio(3840)]);
     let first;
     for(const offset of [0,1.2,.35,0]){
       const pts=Array.from({length:7},(_,i)=>offset+i*d);
       const sync={pts,off:offset,bpm:tempo,scoreBpm:tempo,keepScore:true};
       AUX.sync=sync;
       auxApply(score,sync);
       first??=score.backingTrack;
       const model=metModel();
       out.push([tempo,offset,model.tickToAudio(0),model.tickToAudio(3840),first===score.backingTrack]);
     }
   }
   return out;
 });
 console.log(results);
 for(const [tempo,offset,start,next] of results){
  assert(Math.abs(start-offset*1000)<2,'stale first beat');
  assert(Math.abs(next-(offset+240/tempo)*1000)<2,'stale next bar');
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
