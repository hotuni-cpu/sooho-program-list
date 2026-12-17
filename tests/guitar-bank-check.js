// node tests/guitar-bank-check.js — 실제 플레이어의 악기 합성 출력 검사. 외부 요청은 차단한다.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium, viewerPage } = require('./viewer-browser');
const root = path.join(__dirname,'..');
const html = fs.readFileSync(path.join(root,'viewer.html'),'utf8').replace('  function loadSample() {',
  '  window.viewerTest = { S, AT, loadScore, bmNeed, renderSynth };\n  function loadSample() {');
async function check(browser, offline) {
  let fetched=0;
  const page = await viewerPage(browser, false, async p=>{
    await p.route('http://127.0.0.1:47777/viewer.html',r=>r.fulfill({contentType:'text/html',body:html}));
    await p.route('**/guitar-more/fb-dist.txt',r=>{
      fetched++;
      return offline ? r.abort() : r.fulfill({path:path.join(root,'guitar-more','fb-dist.txt')});
    });
  });
  await page.evaluate(()=>{
    const {AT,S,loadScore}=viewerTest;
    const score=AT.importer.ScoreLoader.loadAlphaTex('0.1.4 1.1.4 2.1.4 3.1.4',S.api.settings);
    Object.assign(score.tracks[0].playbackInfo,{bank:95,program:24});
    loadScore(score,'test.gp',true);
  });
  await page.waitForFunction(()=>viewerTest.S.layoutReady && viewerTest.S.tracks.length===1);
  const result = await page.evaluate(async ()=>{
    const {S,bmNeed,renderSynth}=viewerTest;
    const ok=await renderSynth(1,()=>true);
    const peak=S.synthL.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
    const {bank,program}=S.score.tracks[0].playbackInfo;
    return {ok,peak,bank,program,files:bmNeed(),override:S.tracks[0].override};
  });
  assert(fetched>0 && result.ok);
  assert.deepEqual(result.files,['guitar-more/fb-dist']);
  assert.deepEqual([result.bank,result.program,result.override],[95,24,null]);
  assert(result.peak>0.0001);
  await page.close();
  return result.peak;
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const bank=await check(browser,false), fallback=await check(browser,true);
    assert.notEqual(bank,fallback);
    console.log('GP 원본 기타 음색과 오프라인 대체 음색에서 각각 소리 확인', {bank,fallback});
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
