// 꾸밈음과 고스트 노트 단축키, 혼합 재생 준비 지연 확인
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{for(const hz of ['1','0']){
  const page=await viewerPage(browser);page.on('pageerror',e=>{console.error('page:',e.message);process.exitCode=1});page.setDefaultTimeout(12000);
  await page.setViewportSize({width:1700,height:950});
  await page.evaluate(hz=>{const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.hzAll',hz);localStorage.setItem('gpv.staves','tab');localStorage.setItem('gpv.myInst','모든 파트');
   const tex=['\\title "Pick"','\\tempo 96 .','\\track "일렉기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',':4 1.2 2.2 3.2 5.2 | r.1 | :2 7.2 8.2 | :4 1.2 1.2 1.2 1.2','\\track "베이스"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',':8 1.2 1.2 1.2 1.2 1.2 1.2 1.2 1.2 | r.1 | :4 3.2 3.2 3.2 3.2 | :1 1.2'].join('\n');
   openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),S.api.settings)],'Pick.gp')]);},hz);
  await page.waitForFunction(()=>{const {S}=viewerTest;return !S.isSample&&S.layoutReady&&S.score.masterBars.length===4&&S.api.isReadyForPlayback});await page.waitForTimeout(700);
  await page.evaluate(()=>{const {S,neMode,neSelectAt}=viewerTest;neMode(true);const bt=S.score.tracks[0].staves[0].bars[0].voices[0].beats[0];neSelectAt(bt,bt.notes[0].string,'tab');});
  const state=()=>page.evaluate(()=>{const b=viewerTest.S.score.tracks[0].staves[0].bars[0].voices[0].beats[0];return [!!b.graceType,!!b.notes[0].isGhost,b.duration]});
  await page.evaluate(()=>{const {S}=viewerTest;S.sound="mix";window.previousTimer=S.mixTimer;});
  await page.keyboard.press('g');await page.waitForTimeout(900);
  assert.equal((await state())[0],true);
  assert.ok(await page.evaluate(()=>viewerTest.NE.deferredMix===viewerTest.S.score&&window.previousTimer===viewerTest.S.mixTimer));
  await page.click('#neGrace');
  assert.deepEqual(await state(),[false,false,4]);
  await page.keyboard.press('Shift+g');
  assert.deepEqual(await state(),[false,true,4]);
  await page.click('#neGhost');
  assert.deepEqual(await state(),[false,false,4]);
  await page.waitForTimeout(900);
  assert.ok(await page.evaluate(()=>{const {neMode,NE,S}=viewerTest;neMode(false);return !NE.deferredMix&&S.mixTimer!==previousTimer;}));
  await page.close();
 }}finally{await browser.close()}
 console.log('ornament PASS');
})();
