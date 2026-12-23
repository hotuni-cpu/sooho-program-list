// 음표 누르기 = 고르기만, Esc = 수정 모드, ←→ 한 음표씩, 수정 모드에서는 재생 안 됨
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
  const spot=(tr,bi,bx)=>page.evaluate(([tr,bi,bx])=>{const {NE,S,el}=viewerTest,n=S.score.tracks[tr].staves[0].bars[bi].voices[0].beats[bx].notes[0],b=NE.boxes.find(x=>x.note===n),r=el.at.getBoundingClientRect(),k=r.width/el.at.offsetWidth;return [r.left+(b.x+b.w/2)*k,r.top+(b.y+(b.sys?.dy||0)+b.h/2)*k]},[tr,bi,bx]);
  const st=()=>page.evaluate(()=>{const {S,NE}=viewerTest,b=document.getElementById('notePick');return {tick:Math.round(S.lastTick/120)*120,on:NE.on,sel:NE.sel?[NE.at.bi,NE.at.bx]:null,box:!!b&&!b.hidden,play:!!S.playing}});
  const key=async k=>{await page.keyboard.press(k);await page.waitForTimeout(170);return st();};
  // 누르면 고르기만
  await page.mouse.click(...await spot(0,0,1));await page.waitForTimeout(700);
  assert.deepEqual(await st(),{tick:960,on:false,sel:null,box:true,play:false},'고르기만 '+hz);
  if(hz==='1'){await page.evaluate(()=>{const {el}=viewerTest;window.l0=el.paper.scrollLeft});}
  if(hz==='1')await page.screenshot({path:process.env.SHOT||'/tmp/pick.png'});
  // 고른 악기의 음만 따라간다. 쉬는 마디는 한 번 선다
  for(const t of [1920,2880,3840,7680,9600,11520])assert.equal((await key('ArrowRight')).tick,t);
  for(const t of [9600,7680,3840,2880])assert.equal((await key('ArrowLeft')).tick,t);
  // 다시 고르고 Esc = 수정 모드
  await page.mouse.click(...await spot(0,0,2));await page.waitForTimeout(600);
  let a=await key('Escape');await page.waitForTimeout(500);a=await st();assert.deepEqual([a.on,a.sel,a.box],[true,[0,2],false]);
  assert.equal(await page.locator('#neVal').innerText(),'3');assert.equal(await page.locator('#nePad [data-a=play]').count(),0);
  // 수정 모드에서는 스페이스도 재생 단추도 재생하지 않는다
  await key(' ');await page.evaluate(()=>viewerTest.el.btnPlay.click());await page.waitForTimeout(700);assert.equal((await st()).play,false);
  await page.evaluate(()=>viewerTest.neMode(false));await page.waitForTimeout(900);
  // 고른 것이 없으면 보이는 악기들의 음을 차례로(베이스 8분음표)
  await key('Home');assert.equal((await key('ArrowRight')).tick,480);assert.equal((await key('ArrowRight')).tick,960);
  // 수정 모드 밖에서는 그대로 재생
  await page.keyboard.press(' ');await page.waitForFunction(()=>viewerTest.S.playing||document.getElementById('btnPlay').classList.contains('is-playing'));
  console.log(hz==='1'?'한 줄 OK':'쪽 보기 OK');await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
