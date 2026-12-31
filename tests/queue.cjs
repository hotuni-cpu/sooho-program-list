const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(browser);
 p.on('pageerror',e=>console.log(e.message));p.on('console',m=>{if(/공유 악보|자동 수정/.test(m.text()))console.log(m.text().slice(0,200))});
 p.setDefaultTimeout(7000);
 await p.evaluate(()=>{
  const {S,CLK,openBegin}=viewerTest;
  S.readingScore=2;CLK.silent=true;openBegin();
  window.calls=0;const hook=S.recHook;S.recHook=()=>{calls++;return hook()};window.ctx=new AudioContext();recTest.REC.mic=ctx.createMediaStreamDestination().stream;recTest.REC.armed=true;
  recTest.REC.arming=true;
  document.getElementById('btnCountGo').click();
 });
 await p.evaluate(()=>{
  const {S,OPENING,openTick}=viewerTest;
  if(!OPENING.request)throw Error('no request');
  S.readingScore=0;openTick();openTick();
  if(calls||!S.recAfterArm)throw Error('arming');
  recTest.REC.arming=false;S.recAfterArm();
 });
 await p.waitForFunction(()=>calls===1&&recTest.REC.on&&viewerTest.MET.counting);await p.close();
 console.log('count after load and arm PASS');
 const q=await viewerPage(browser);
 q.on('console',m=>{if(/공유 악보|자동 수정/.test(m.text()))console.log(m.text().slice(0,200))});
 q.setDefaultTimeout(6000);
 await q.evaluate(()=>{
  const {S,AT,openFiles}=viewerTest;
  window.sheet=name=>{
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\track "Bass" :4 3.3 4.3 5.3 6.3',S.api.settings);sc.title=name;
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],name+'.gp')]);
  };sheet('Alpha');
 });
 await q.waitForFunction(()=>viewerTest.S.fileName==='Alpha.gp'&&viewerTest.S.layoutReady);
 await q.evaluate(async()=>{
  const {S,shMineSet,shGpName,SHA,mockUpload,neMode,neEdit}=viewerTest;
  const id='7'.repeat(24),title='Alpha',gpName=shGpName();
  window.puts=[];window.hold=new Promise(r=>window.release=r);
  shMineSet(gpName,{id,title,at:1});
  mockUpload(async()=>[],async()=>({id,gpName,title,gp:true,at:1,part:'공용'}),async(k,v)=>{puts.push(k);if(k.endsWith('.gp'))await hold;else window.meta=JSON.parse(v)});
  const finish=()=>document.getElementById('btnEditOk').click();
  neMode(true);finish();await SHA.q;
  if(puts.length)throw Error('unmodified uploaded');
  neMode(true);neEdit(0,()=>{S.score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret=9});finish();
 });
 await q.waitForFunction(()=>puts.length===1);
 await q.evaluate(()=>sheet('Beta'));
 await q.waitForFunction(()=>viewerTest.S.fileName==='Beta.gp');
 await q.evaluate(async()=>{release();await viewerTest.SHA.q;});
 assert.deepEqual(await q.evaluate(()=>[puts.length,meta.title,viewerTest.S.fileName]),[2,'Alpha','Beta.gp']);
 console.log('unchanged skipped, changed upload continues PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
