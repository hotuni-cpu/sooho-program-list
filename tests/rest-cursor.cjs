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
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Rests" \\tempo 96 . 6.2.1 | r.2 3.2.2 | r.4 r.4 r.2 | \\ts 3 4 r.4 3.2.4 r.4 | 5.2.2 r.4',S.api.settings);
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Rests.gp')]);
  });
  await page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===5);
  await page.evaluate(()=>viewerTest.neMode(true));
  await page.waitForFunction(()=>viewerTest.NE.on);
  const pick=()=>page.evaluate(()=>{
   const {S,neSelectAt}=viewerTest;
   const b=S.score.tracks[0].staves[0].bars[0].voices[0].beats.find(b=>b.notes.length);
   neSelectAt(b,2,'tab');
  });
  const state=()=>page.evaluate(()=>{
   const {S,NE}=viewerTest;
   return [NE.at.bi,NE.at.side||0,S.score.tracks[0].staves[0].bars[0].voices[0].beats.map(b=>b.notes[0]?.fret??'r')];
  });
  const click=a=>page.locator('#nePad [data-a='+a+']:visible').click();
  await pick();await click('left');
  const cursor=()=>page.evaluate(()=>{const c=viewerTest.NE.cur;return c.hidden?null:parseFloat(c.style.left)});
  const left=await cursor();assert(Number.isFinite(left));
  assert.deepEqual(await state(),[0,-1,[6]]);
  await click('right');assert.deepEqual(await state(),[0,0,[6]]);
  await click('right');assert.deepEqual(await state(),[0,1,[6]]);
  assert((await cursor())>left);
  await click('rest');assert.deepEqual(await state(),[0,0,[6,'r']]);
  await pick();await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await state(),[0,-1,[6,'r']]);
  await page.keyboard.press('r');
  assert.deepEqual(await state(),[0,0,['r',6,'r']]);
  await click('undo');assert.deepEqual((await state())[2],[6,'r']);
  await click('redo');assert.deepEqual((await state())[2],['r',6,'r']);
  assert.deepEqual(errors,[]);console.log('rest-cursor OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
