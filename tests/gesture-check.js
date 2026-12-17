// node tests/gesture-check.js — 예시 악보에서 실제 마우스·터치 입력을 보낸다.
// 음원과 외부 합주 중계는 사용하지 않고, 화면에서 재생·이동 요청이 나오는 지점만 기록한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, viewerPage } = require('./viewer-browser');

const html = fs.readFileSync(process.env.VIEWER || path.join(__dirname,'..','viewer.html'),'utf8')
  .replace('  function loadSample() {', `
  const requests = [];
  window.viewerTest = { S, el, NE, entries, hitTestBar, onStaffLines, requests, pendingTaps,
    watch() {
      seekTick = (tick, play) => requests.push(['seek',tick,play]);
      togglePlay = () => requests.push(['toggle']);
      el.btnPlay.addEventListener('click',e=>{e.stopImmediatePropagation();togglePlay();},true);
      setLoop = (a,b) => requests.push(['loop',a,b]);
    }
  };
  function loadSample() {`);

async function check(browser, canvas) {
  const page = await viewerPage(browser,canvas,p=>p.route('http://127.0.0.1:47777/viewer.html',
    route=>route.fulfill({contentType:'text/html',body:html})));
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const finger = (type,...points)=>cdp.send('Input.dispatchTouchEvent',
    {type,touchPoints:points.map(({x,y},i)=>({x,y,id:i+1}))});
  const move = (p,dx=0,dy=0)=>({x:p.x+dx,y:p.y+dy});
  const press = async (p,touch)=>{
    if (touch) return finger('touchStart',p);
    await page.mouse.move(p.x,p.y); await page.mouse.down();
  };
  const drag = (p,touch)=> touch ? finger('touchMove',p) : page.mouse.move(p.x,p.y,{steps:3});
  const release = touch=>touch ? finger('touchEnd') : page.mouse.up();
  const left = ()=>page.evaluate(()=>viewerTest.el.paper.scrollLeft);
  const read = ()=>page.evaluate(()=>{
    const {requests,pendingTaps,NE,S} = viewerTest;
    return {commands:requests.splice(0),pending:pendingTaps.size,edit:NE.on,select:S.sel.active};
  });
  const expect = async (msg,commands=[])=>assert.deepEqual(await read(),
    {commands,pending:0,edit:false,select:false}, msg);
  // 오선 위 음표와 그 옆의 빈 곳을 실제 렌더링된 좌표로 구한다. 숫자 가운데를 눌러 편집하는 경우는 제외한다.
  const targets = async ()=>{
    await page.evaluate(()=>{viewerTest.el.paper.scrollLeft=0;});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    return page.evaluate(()=>{
      const {S,el,entries,hitTestBar,onStaffLines} = viewerTest;
      const box = el.at.getBoundingClientRect();
      const staff = S.api.boundsLookup.staffSystems[0].bars[1].bars[0];
      const head = staff.beats[0].notes[0].noteHeadBounds;
      const x = Math.round(box.left+head.x+head.w/2), y = Math.round(box.top+head.y+head.h/2);
      const blank = {x:Math.round((x+box.left+staff.beats[1].onNotesX)/2),y};
      for (const p of [{x,y},blank]) {
        if (!document.elementFromPoint(p.x,p.y)?.closest('#clip') ||
            hitTestBar(p.x,p.y)!==1 || !onStaffLines(p.x,p.y)) throw Error('예시 악보 2마디가 보이지 않습니다.');
      }
      return {note:{x,y},blank,tick:entries()[1].start};
    });
  };
  await page.waitForFunction(()=>viewerTest.S.hz && viewerTest.S.api.tracks.length>1 && viewerTest.entries().length>4);
  await page.evaluate(()=>viewerTest.watch());
  for (const touch of [false,true]) {
    const kind = touch ? '터치' : '마우스';
    const {note,blank,tick} = await targets();
    await press(note,touch);
    await page.waitForTimeout(590);
    await expect(kind+' 누르고 있을 때');
    await release(touch);
    await page.waitForTimeout(570);
    await expect(kind+' 제자리에서 뗄 때 한 번만 재생',[['seek',tick,true]]);

    await press(blank,touch);
    await drag(move(blank,7),touch);
    await release(touch);
    await page.waitForTimeout(570);
    await expect(kind+' 짧은 끌기');
    await targets();
    // 직전 클릭을 재생하려고 기다리는 동안 새로 끌기 시작해도 앞의 재생이 실행되면 안 된다.
    await press(blank,touch); await release(touch);
    await press(note,touch);
    await page.waitForTimeout(600);
    await expect(kind+' 끌기 전 길게 누르는 동안 예약 재생 취소');
    await drag(move(note,40),touch);
    await drag(move(note,100),touch);
    const mid=await left();
    assert(mid>70 && mid<=110,kind+' 오른쪽으로 100px 끄는 중 scrollLeft='+mid);
    await release(touch);
    await page.waitForTimeout(80);
    assert(await left()>70,kind+' 놓은 뒤에도 악보가 왼쪽으로 이동');
    await press(blank,touch);
    await drag(move(blank,-60),touch);
    await release(touch);
    assert(await left()<mid-30,kind+' 반대 방향으로 이동');
    await expect(kind+' 스크롤 뒤 동작 예약 없음');

    const fresh = await targets();
    await page.evaluate(()=>{viewerTest.S.playing=true;});
    try {
      for (let k=0;k<2;k++) {
        await press(fresh.blank,touch);
        await drag(move(fresh.blank,76),touch);
        await drag(fresh.blank,touch);
        await release(touch);
      }
      await page.waitForTimeout(580);
      await expect(kind+' 연주 중 원점 복귀 두 번은 더블 탭이 아님');
    } finally { await page.evaluate(()=>{viewerTest.S.playing=false;}); }
    // 두 차례 모두 제자리에서 뗀 경우의 재생·정지 기능은 유지한다.
    for (let k=0;k<2;k++) { await press(fresh.note,touch); await release(touch); }
    await page.waitForTimeout(580);
    await expect(kind+' 더블 탭 한 번',[['toggle']]);
  }
  const { note,blank }=await targets();
  await press(note,false);
  await page.mouse.wheel(72,0);
  await page.waitForFunction(()=>viewerTest.el.paper.scrollLeft>0);
  await release(false);
  await expect('휠로 스크롤한 뒤 같은 자리에서 손을 뗌');
  await targets();
  await press(note,true);
  await page.waitForTimeout(600);
  await finger('touchCancel');
  await finger('touchStart',note);
  await finger('touchStart',note,move(blank,130));
  await finger('touchEnd');
  await page.waitForTimeout(590);
  await expect('길게 누른 뒤 취소, 두 손가락으로 누르기');

  await page.click('#btnHz');
  await page.waitForFunction(()=>!viewerTest.S.hz && viewerTest.S.layoutReady && viewerTest.S.systems.length>1);
  const paged = await targets();
  await press(paged.note,false);
  await drag(move(paged.note,26),false);
  await release(false);
  await page.waitForTimeout(400);
  await expect('페이지 보기에서 같은 마디 안을 끌었을 때');
  await press(paged.blank,false);
  await release(false);
  await page.waitForTimeout(420);
  await expect('페이지 보기에서 제자리 클릭',[['seek',paged.tick,true]]);
  assert.deepEqual(errors,[]);
  console.log(canvas?'Canvas':'SVG','한 줄·페이지 보기, 양방향 스크롤, 복귀·취소, 제자리 재생 통과');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try { for(const canvas of [false,true]) await check(browser,canvas); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
