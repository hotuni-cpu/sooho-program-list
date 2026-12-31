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
  const line=':4 3.3 3.3 3.3 3.3 | \\ts 3 4 :4 3.3 3.3 3.3 | \\ts 4 4 :4 3.3 3.3 3.3 3.3';
  const tex=['기타','기타2'].map(t=>'\\track "'+t+'" \\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+line).join(' ');
  const sc=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
  sc.tracks[0].staves[0].bars[0].voices[0].beats[1].notes=[];
  sc.tracks[0].staves[0].bars[0].voices[0].beats[2].duration=8;
  sc.tracks[1].staves[0].bars[2].voices[0].beats[2].duration=2;
  window.tsDraws=[];
  openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Meter.gp')]);
 });
 await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.entries().length===3);
 const warnings=()=>p.evaluate(()=>[...document.querySelectorAll('#neBad i')].map(i=>[i.dataset.track,i.dataset.bar,getComputedStyle(i).pointerEvents]).sort());
 const expected=[['0','0','none'],['1','2','none']];
 console.log(await warnings());assert.deepEqual(await warnings(),expected);
 await p.evaluate(()=>viewerTest.neMode(true));
 await p.waitForTimeout(400);
 assert.deepEqual(await warnings(),expected);
 const positions=await p.evaluate(()=>{
   const {NE,neScale}=viewerTest,{r,k}=neScale();
   return NE.bb.filter(o=>o.bar.bi===0&&o.bar.staff.track.index===0).map(o=>[r.left+o.x*k,r.top+(o.bar.y+o.bar.h/2+(o.sys?.dy||0))*k]);
 });
 await p.mouse.click(...positions[1]);
 assert(await p.evaluate(()=>viewerTest.NE.at?.bx===1&&!viewerTest.NE.barRange&&document.getElementById('neVal').textContent==='쉼'));
 await p.keyboard.press('Escape');
 assert(!await p.locator('#nePad').isVisible());
 await p.mouse.move(positions[0][0]-10,positions[0][1]-25);
 await p.mouse.down();
 await p.mouse.move(positions[3][0]+20,positions[3][1]+25,{steps:8});
 await p.mouse.up();
 assert(await p.evaluate(()=>viewerTest.NE.barRange?.lo===0));
 await p.keyboard.press('Escape');assert(!await p.locator('#nePad').isVisible());
 console.log('warnings, rest, rectangle and Escape PASS');
 }finally{await browser.close()}
})();
