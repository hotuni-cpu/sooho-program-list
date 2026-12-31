const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(browser);p.setDefaultTimeout(6000);
 p.on('pageerror',e=>console.error(e.stack?.slice(0,300)));
 await p.evaluate(()=>{
  const {AT,S,openFiles}=viewerTest;
  localStorage.setItem('gpv.myInst','모든 파트');
  const tex=String.raw`\tempo 120 . \track "Bass" \staff {tabs} \tuning G2 D2 A1 E1 \instrument 33 :1 3.3 | 3.3 | 3.3 | \ts 3 4 :2 3.3{d} | \ts 6 8 :2 3.3{d} \track "Drum" \staff {score} \instrument percussion :4 42 42 42 42 | r.1 | :4 38 48 47 41 | \ts 3 4 :2 r{d} | \ts 6 8 :2 r{d}`;
  const sc=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
  openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Drums.gp')]);
 });
 await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.entries().length===5);
 await p.evaluate(()=>{
  const {S,neMode,neSelectAt}=viewerTest;
  neMode(true);
  window.barBeats=i=>S.score.tracks[1].staves[0].bars[i].voices[0].beats;
  window.pick=i=>{neSelectAt(barBeats(i)[0],1,'score');document.querySelector('#fillOpen').click()};
 });
 for(const i of [3,4,1]){
  await p.evaluate(i=>pick(i),i);
  assert.equal(await p.locator('.drumChoices button:enabled').count(),20);
  assert.equal(await p.locator(".drumChoices button svg").count(),20);
  for(const color of ["#C33E31","#255BBD","#14BE64","#A45607"])assert(await p.locator('.drumChoices svg [fill="'+color+'"]').count());
  if(i!==1){await p.keyboard.press('Escape');await p.waitForSelector('#drumPatterns',{state:'detached'});}
 }
 console.log(await p.locator('.drumChoices b').first().innerText());
 await p.locator('.drumChoices button').first().click();
 assert.deepEqual(await p.evaluate(()=>barBeats(1).map(b=>[b.duration,b.notes.length])),Array(4).fill([4,1]));
 await p.evaluate(()=>viewerTest.neUndo());
 assert.equal(await p.evaluate(()=>barBeats(1).some(b=>b.notes.length)),false);
 console.log('drum patterns PASS');
 }finally{await browser.close()}
})();
