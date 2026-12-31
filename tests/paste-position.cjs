// Paste at either edge and fill the last sixteenth without replacing existing notes.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{for(const hz of ['1','0']){
  const page=await viewerPage(browser);page.on('pageerror',e=>{console.error('page:',e.message);process.exitCode=1});page.setDefaultTimeout(12000);
  await page.setViewportSize({width:1700,height:950});
  await page.evaluate(hz=>{const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.hzAll',hz);localStorage.setItem('gpv.staves','tab');localStorage.setItem('gpv.myInst','모든 파트');
   const tex=['\\title "Pick"','\\tempo 96 .','\\track "일렉기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',':16 1.2 :2 2.2 :4 3.2 :8 5.2 | r.1 | :2 7.2 8.2 | :4 1.2 1.2 1.2 1.2','\\track "베이스"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',':8 1.2 1.2 1.2 1.2 1.2 1.2 1.2 1.2 | r.1 | :4 3.2 3.2 3.2 3.2 | :1 1.2'].join('\n');
   openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),S.api.settings)],'Pick.gp')]);},hz);
  await page.waitForFunction(()=>{const {S}=viewerTest;return !S.isSample&&S.layoutReady&&S.score.masterBars.length===4&&S.api.isReadyForPlayback});await page.waitForTimeout(700);
  await page.evaluate(()=>{const {S,neMode,neSelectAt}=viewerTest;neMode(true);const bt=S.score.tracks[0].staves[0].bars[0].voices[0].beats[0];neSelectAt(bt,bt.notes[0].string,'tab');});
  const notes=()=>page.evaluate(()=>viewerTest.S.score.tracks[0].staves[0].bars[0].voices[0].beats.map(b=>b.notes[0]?.fret));
  const pick=idx=>page.evaluate(idx=>{const {S,neSelectAt}=viewerTest,b=S.score.tracks[0].staves[0].bars[0].voices[0].beats[idx];neSelectAt(b,b.notes[0].string,'tab')},idx);
  await page.keyboard.press('Control+c');
  await pick(3);
  await page.keyboard.press('Control+v');
  assert.deepEqual(await notes(),[1,2,3,5,1]);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await notes(),[1,2,3,5]);
  await pick(1);
  await page.keyboard.press('ArrowRight');
  await page.click('#nePad [data-a=paste]');
  assert.deepEqual(await notes(),[1,2,1,3,5]);
  await page.keyboard.press('Control+z');
  await pick(1);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Control+v');
  assert.deepEqual(await notes(),[1,1,2,3,5]);
  await page.waitForTimeout(1200);
  assert.deepEqual(await notes(),[1,1,2,3,5]);
  await pick(2);
  assert.ok(await page.evaluate(()=>{const {NE}=viewerTest;const rect=NE.cur.getBoundingClientRect();NE.padPos={x:rect.left-50,y:rect.top-40};const b=NE.sel.beat;viewerTest.neSelectAt(b,NE.sel.string,"tab");const c=NE.cur.getBoundingClientRect(),p=NE.pad.getBoundingClientRect();return c.width>0&&(p.right<c.left||p.left>c.right||p.bottom<c.top||p.top>c.bottom)}));
  await page.close();
 }}finally{await browser.close()}
 console.log('paste PASS');
})();
