const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const p=await viewerPage(browser);
  p.on("console",m=>{if(m.text().startsWith("tick"))console.log(m.text())});
  await p.evaluate(()=>{
   const {AT,S,openFiles}=viewerTest;
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Navigate" \\tempo 96 . '+Array.from({length:24},(_,i)=>i%2&&i!==23?'r.1':'3.2.1').join(' | '),S.api.settings);
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Navigate.gp')]);
  });
  await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.entries().length===24);
  await p.evaluate(()=>{
   const {S,el}=viewerTest;
   el.app.classList.add('immersive');
   document.querySelector('#ovl .curbeat')?.remove();
   window.plays=0;S.api.play=()=>{window.plays++};
   document.getElementById('rngSpeed').focus();
  });
  const key=async k=>{
   await p.keyboard.press(k);
   const [i,visible,played]=await p.evaluate(()=>{
    const {S,entries}=viewerTest,c=document.querySelector('#ovl .curbeat');
    console.log("tick",S.lastTick,entries()[0].start);return [entries().findIndex(e=>e.start===S.lastTick),!!c&&!c.hidden&&getComputedStyle(c).visibility==='visible',!!S.playing||!!window.plays];
   });
   console.log(k,i,visible,played);assert(!played);assert(visible);return i;
  };
  assert.equal(await key('Home'),0);assert.equal(await key('ArrowRight'),1);
  await p.evaluate(()=>document.activeElement.blur());
  assert.equal(await key('ArrowLeft'),0);assert((await key('PageDown'))>0);
  assert.equal(await key('PageUp'),0);assert.equal(await key('End'),23);
  assert.equal(await key('Home'),0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
