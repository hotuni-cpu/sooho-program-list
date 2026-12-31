// Single TAB arrow moves the selected note without changing its fret.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{for(const hz of ['1','0']){
  const page=await viewerPage(browser);page.on('pageerror',e=>{console.error('page:',e.message);process.exitCode=1});page.setDefaultTimeout(12000);
  await page.setViewportSize({width:1700,height:950});
  await page.evaluate(hz=>{const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.hzAll',hz);localStorage.setItem('gpv.staves','tab');localStorage.setItem('gpv.myInst','모든 파트');
   const tex=['\\title "Pick"','\\tempo 96 .','\\track "일렉기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',':4 2.2 2.2 3.2 5.2 | r.1 | :2 7.2 8.2 | :4 1.2 1.2 1.2 1.2','\\track "베이스"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',':8 1.2 1.2 1.2 1.2 1.2 1.2 1.2 1.2 | r.1 | :4 3.2 3.2 3.2 3.2 | :1 1.2'].join('\n');
   openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),S.api.settings)],'Pick.gp')]);},hz);
  await page.waitForFunction(()=>{const {S}=viewerTest;return !S.isSample&&S.layoutReady&&S.score.masterBars.length===4&&S.api.isReadyForPlayback});await page.waitForTimeout(700);
  await page.evaluate(()=>{const {S,neMode,neSelectAt}=viewerTest;neMode(true);const bt=S.score.tracks[0].staves[0].bars[0].voices[0].beats[0];neSelectAt(bt,bt.notes[0].string,'tab');});
  const state=()=>page.evaluate(()=>{const {NE}=viewerTest;return [NE.sel?.string,NE.sel?.fret,NE.at.str]});
  assert.deepEqual(await state(),[5,2,5]);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(950);
  assert.deepEqual(await state(),[6,2,6]);
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await state(),[6,2,6]);
  await page.keyboard.press('ArrowDown');
  assert.deepEqual(await state(),[5,2,5]);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await state(),[6,2,6]);
  await page.close();
 }}finally{await browser.close()}
 console.log('TAB arrows PASS');
})();
