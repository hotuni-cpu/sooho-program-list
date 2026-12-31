const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(b),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150))});
 console.log(await p.evaluate(async()=>{
   const {S,AT,AUX,fillPreview,fillReset,partSheet,firstHitReady}=viewerTest;
   const make=n=>AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+Array.from({length:n},(_,i)=>'\\track "Track'+i+'" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 25 :4 1.3 r r r | :4 2.3 r r r').join(' '),S.api.settings);
   const owner=make(2),all=make(4);
   for(const sc of [owner,all])sc.tracks[1].staves[0].isPercussion=true;
   S.isSample=false;S.score=owner;S.partSheet={owner,score:all,sourceTracks:[0,1,null,null],extra:new Map()};
   const sheet=S.partSheet;
   S.sound='midi';
   const before=firstHitReady();
   for(let i=0;i<30&&!firstHitReady();i++)await new Promise(r=>setTimeout(r,50));
   if(!firstHitReady())throw Error('output not ready');
   AT.importer.ScoreLoader.loadScoreFromBytes=()=>{throw Error('GP reload')};
   const sync=AUX.sync={pts:[0,2,4],off:0,beats:[[0,.5,1,1.5],[2,2.5,3,3.5]]};AUX.bytes=new Uint8Array(1);
   fillPreview(true,-1);
   if(S.score.masterBars.slice(0,2).flatMap(b=>b.tempoAutomations).length!==1||S.score.tracks.some(t=>t.staves[0].bars[0].voices[0].beats.some(b=>b.text?.includes('×'))))throw Error('opening marks');
   fillReset();
   fillPreview(true,1);
   const added=S.score,more=S.partSheet;
   if(partSheet(added)?.tracks.length!==4||more.score.masterBars.length!==3||added.tracks[1].staves[0].bars[0].voices[0].beats.filter(b=>b.notes.length).length!==4||AUX.sync.pts.join()!=='-2,0,2,4')throw Error('add');
   const projected=AUX.sync;
   const es=added.masterBars.map((_,index)=>({index,start:index*3840,end:(index+1)*3840}));
   const token=S.mixToken,raw=S.origAudio;
   for(let j=0;j<3;j++){
     for(const mode of ['hide','add']){
       viewerTest.chooseFill(mode);
       if(viewerTest.firstPlaybackEntry(es)!==es[mode==='hide'?1:0])throw Error('fill start '+mode);
       if(S.score!==added||S.partSheet!==more||AUX.sync!==projected||S.mixToken!==token||S.origAudio!==raw)throw Error('rebuilt '+mode);
     }
   }
   viewerTest.chooseFill('original');
   fillReset();
   if(S.partSheet!==sheet||S.score!==owner||AUX.sync!==sync||owner.masterBars.length!==2)throw Error('restore');
   S.score=added;S.partSheet=more;AUX.sync=projected;
   fillPreview(false,1);
   if(partSheet(S.score)?.tracks.length!==4||S.partSheet.score.masterBars.length!==2||AUX.sync.pts.join()!=='0,2,4')throw Error('hide');
   await new Promise(r=>setTimeout(r,450));const r=S.api.renderer;
   if(S.score!==S.partSheet.owner||(r.tracks||r._trackIndexes)?.length!==4)throw Error("display "+[r.tracks?.length,r._trackIndexes?.length]);
   fillReset();S.score=owner;S.partSheet=sheet;AUX.sync=sync;viewerTest.auxRerender();await new Promise(r=>setTimeout(r,700));viewerTest.neMode(true);
   await new Promise(r=>setTimeout(r,450));
   if((r.tracks||r._trackIndexes).length!==4||S.score.tracks.length!==2)throw Error('edit view');
   const note=owner.tracks[0].staves[0].bars.flatMap(b=>b.voices[0].beats.flatMap(bt=>bt.notes))[0];
   note.fret=7;viewerTest.NE.pending=true;viewerTest.neRender();
   await new Promise(r=>setTimeout(r,450));
   if((r.tracks||r._trackIndexes).length!==4||!viewerTest.NE.boxes.some(b=>b.note===note)||viewerTest.NE.boxes.some(b=>!owner.tracks.includes(b.note.beat.voice.bar.staff.track)))throw Error('edit targets');
   viewerTest.neMode(false);
   await new Promise(r=>setTimeout(r,450));
   return {before,ready:firstHitReady(),parts:(r.tracks||r._trackIndexes).length,times:AUX.sync.pts};
 }));
 await p.waitForTimeout(500);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
