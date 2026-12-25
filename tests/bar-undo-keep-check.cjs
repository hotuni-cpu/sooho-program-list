// 「순서대로 복구」가 마디 지우기·끼워 넣기도 되돌리고, 새로고침한 뒤에도 되는지 (2026-12-25 23:53 수호: 「되돌릴 수정 기록이 없어요」)
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);page.setDefaultTimeout(20000);const errs=[];page.on('pageerror',e=>errs.push(e.message));
    const wait=()=>page.waitForFunction(()=>!viewerTest.NEB.busy&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound).then(()=>page.waitForTimeout(900));
    const frets=()=>page.evaluate(()=>viewerTest.S.score.tracks.map(t=>t.staves[0].bars.map(b=>b.voices[0].beats[0]?.notes[0]?.fret??null)));
    const pick=(t,b)=>page.evaluate(([t,b])=>{const {S,el,neMode,neSelectAt}=viewerTest;el.selTrack.value=String(t);el.selTrack.dispatchEvent(new Event('change'));neMode(true);neSelectAt(S.score.tracks[t].staves[0].bars[b].voices[0].beats[0],3,'tab');},[t,b]);
    const changed=async f=>{const old=await page.evaluateHandle(()=>viewerTest.S.score);await f();await page.waitForFunction(o=>viewerTest.S.score&&viewerTest.S.score!==o,old,{timeout:8000});await wait();};
    const step=()=>page.evaluate(()=>document.getElementById('btnNeStep').click());
    const toast=()=>page.evaluate(()=>document.body.innerText.includes('되돌릴 수정 기록이 없어요.'));
    const take=()=>page.evaluate(async()=>Array.from(new Uint8Array(await viewerTest.S.curFiles[0].arrayBuffer())));
    const open=async(bytes,n)=>{await page.evaluate(b=>viewerTest.openFiles([new File([new Uint8Array(b)],'되돌리기(드럼).gp')]),bytes);await page.waitForFunction(n=>!viewerTest.S.isSample&&viewerTest.S.fileName==='되돌리기(드럼).gp'&&viewerTest.S.score.masterBars.length===n,n);await wait();};
    const reload=async()=>{await page.reload();await page.waitForFunction(()=>window.viewerTest?.S.layoutReady);await page.waitForTimeout(500);};
    const A=Array.from({length:12},(_,i)=>i+1);
    const file=await page.evaluate(A=>{const {S,AT}=viewerTest,row=a=>a.map(v=>v+'.2.1').join(' | ');
      const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 '+row(A),S.api.settings);return Array.from(new AT.exporter.Gp7Exporter().export(sc,S.api.settings));},A);

    await open(file,12);await pick(0,8);
    await changed(()=>page.evaluate(()=>viewerTest.neBarStruct('del')));
    const cut=A.filter(x=>x!==9);assert.deepEqual((await frets())[0],cut);
    await changed(step);assert.deepEqual((await frets())[0],A);console.log('바로 되돌리기: 지운 마디가 살아남');

    await pick(0,8);await changed(()=>page.evaluate(()=>viewerTest.neBarStruct('del')));
    await pick(0,2);await changed(()=>page.evaluate(()=>viewerTest.neBarStruct('ins')));
    const two=[1,2,null,...cut.slice(2)];assert.deepEqual((await frets())[0],two);
    const saved=await take();await reload();await open(saved,12);
    await changed(step);assert.deepEqual((await frets())[0],cut);console.log('새로고침 뒤 되돌리기 1: 끼운 마디가 빠짐');
    const saved2=await take();await reload();await open(saved2,11);
    await pick(0,3);await page.evaluate(()=>document.activeElement?.blur());
    await page.keyboard.press('7');await page.waitForTimeout(2200);
    const noted=(await frets())[0];assert.notDeepEqual(noted,cut,'음표를 못 고침');
    await step();await page.waitForTimeout(1500);assert.deepEqual((await frets())[0],cut,'나중에 고친 음표가 먼저 되돌아가야 함');
    await changed(step);assert.deepEqual((await frets())[0],A);console.log('새로고침 뒤 되돌리기 2: 음표 → 지운 마디 순서로 살아남');
    await step();await page.waitForTimeout(600);assert(await toast());
    // 같은 이름의 다른 악보에는 쓰지 않는다
    await pick(0,8);await changed(()=>page.evaluate(()=>viewerTest.neBarStruct('del')));await reload();
    const other=await page.evaluate(()=>{const {S,AT}=viewerTest;const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 '+Array(11).fill('0.1.1').join(' | '),S.api.settings);return Array.from(new AT.exporter.Gp7Exporter().export(sc,S.api.settings));});
    await open(other,11);await page.evaluate(()=>viewerTest.neMode(true));await step();await page.waitForTimeout(800);assert.deepEqual((await frets())[0],Array(11).fill(0));console.log('이름만 같은 다른 악보는 그대로');
    assert.deepEqual(errs,[]);console.log('PASS');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
