const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{
   const {S,AT,openFiles}=viewerTest;
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Rests" \\tempo 96 . 6.2.2 r.16 r.16 r.4 r.16 r.16 | r.2 3.2.2 | r.4 r.4 r.2 | \\ts 3 4 r.4 3.2.4 r.4 | 5.2.2 r.4',S.api.settings);
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Rests.gp')]);
  });
  await page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===5);
  await page.evaluate(()=>viewerTest.neMode(true));
  await page.waitForFunction(()=>viewerTest.NE.on);
  const pick=(i,...indices)=>page.evaluate(([i,ids])=>{
    const {S,NE,neSelectAt}=viewerTest,beats=S.score.tracks[0].staves[0].bars[i].voices[0].beats;
    neSelectAt(beats[ids[0]],2,'tab');
    if(ids.length>1)NE.multiBeats=new Set(ids.map(j=>beats[j]));
  },[i,indices]);
  const state=()=>page.evaluate(()=>viewerTest.S.score.tracks[0].staves[0].bars.map(b=>
   b.voices[0].beats.map(x=>x.isEmpty?'empty':x.notes.length?'n'+x.notes[0].fret:x.duration)));
  const del=()=>page.locator('[data-a="del"]:visible').click();
  const original=await state();
  await pick(0,1,2,4,5);await del();
  assert.deepEqual((await state())[0],['n6',4]);
  await page.keyboard.press('Control+z');assert.deepEqual(await state(),original);
  await pick(2,1);await page.keyboard.press('Delete');
  assert.deepEqual((await state())[2],[4,2]);
  await pick(2,0);await del();
  assert.deepEqual((await state())[2],[2]);
  await pick(2,0);await del();
  assert.deepEqual((await state())[2],['empty']);
  await page.keyboard.press('Control+z');assert.deepEqual((await state())[2],[2]);
  await page.locator('[data-a=redo]:visible').click();assert.deepEqual((await state())[2],['empty']);
  await pick(0,3);await del();
  assert.deepEqual((await state())[0],['n6',16,16,16,16]);
  assert.deepEqual((await state()).slice(3),original.slice(3));
  const saved=await page.evaluate(()=>{
    const {S,AT,gpExportBytes}=viewerTest;
    const sc=AT.importer.ScoreLoader.loadScoreFromBytes(gpExportBytes(true).bytes,S.api.settings);
    return sc.tracks[0].staves[0].bars.map(b=>b.voices[0].beats.map(x=>x.isEmpty?'empty':x.duration));
  });
  assert.deepEqual(saved[0],[2,16,16,16,16]);
  assert.deepEqual(saved[2],['empty']);
  await pick(1,0);await page.keyboard.press('Backspace');
  assert.deepEqual((await state())[1],['n3']);
  assert.deepEqual(errors,[]);console.log('delete-rest OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
