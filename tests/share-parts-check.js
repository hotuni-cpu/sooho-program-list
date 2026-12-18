// node tests/part-upload-check.js. 임시 브라우저의 악보와 가짜 공유 폴더만 쓴다.
const assert = require('node:assert/strict');
const { chromium, viewerPage } = require('./viewer-browser');

async function check(browser) {
  const page = await viewerPage(browser, false, null), writes = [], dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
  page.on('pageerror', e => console.error(e.message));
  page.on('console', m => { if (m.type() === 'warning' && /악보 올리기|파트 파일 공유|공유 악보 자동 수정/.test(m.text())) console.warn(m.text().slice(0,220)); });
  const meta = { id: 'main', kind: 'score', gpName: '테스트(공용).gp', folder: '', title: '테스트(공용)', gp: true };
  const part = { ...meta, id: 'part', gpName: '테스트(일렉기타 2).gp' };
  await page.route('https://sooho-sound.hotuni.workers.dev/**', r => {
    const path = new URL(r.request().url()).pathname, ok = json => r.fulfill({ json, headers: {'access-control-allow-origin': '*'} });
    if (path.startsWith('/s/fix-')) return ok({}); // 별도 학습 기록
    if (r.request().method() === 'PUT') { writes.push([path,r.request().postDataBuffer()]); return ok({}); }
    if (path === '/list') return ok({items: [meta, {...part,id:'wrong',folder:'two'}, part]});
    if (path === '/s/wrong.json') return ok({...part,id:'wrong',folder:'two'});
    if (path === '/s/main.json' || path === '/s/part.json') return ok(path === '/s/main.json' ? meta : part);
    return r.abort();
  });
  await page.evaluate(name => {
    const {S, AT, openFiles} = viewerTest;
    const tracks = [['일렉기타', 2], ['일렉기타', 3], ['Bass', 4]];
    const lines = tracks.flatMap(([nm, fret]) => ['\\track "' + nm + '"', '\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 25',
      Array(8).fill(fret + '.3.1').join(' | ')]);
    const score = AT.importer.ScoreLoader.loadAlphaTex(['\\title "테스트"', '\\tempo 96', '.', ...lines].join('\n'), S.api.settings);
    openFiles([new File([new AT.exporter.Gp7Exporter().export(score, S.api.settings)], name)]);
    viewerTest.tab = fret => ({ title:'test', bpm:96, timeSig:[4,4], instrument:'electric', tuning:[40,45,50,55,59,64], report:{notes:8},
      bars:Array.from({length:8},()=>({beats:[{units:16,notes:[{string:1, fret, pitch:45+fret}]}]})) });
    viewerTest.asks = [];
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
      if (n.id === 'viewAsk') viewerTest.asks.push(n.innerText.split('\n')[0]);
    }))).observe(document.body,{childList:true});
  }, meta.gpName);
  await page.waitForFunction(() => !viewerTest.S.isSample && viewerTest.S.layoutReady);
  await page.evaluate(()=>document.getElementById('shParts').click());
  await page.waitForFunction(()=>!document.getElementById('shParts').disabled);
  const gp=writes.filter(([p])=>p.endsWith('.gp'));
  assert.equal(gp.length,3);
  assert(gp.some(([p])=>p==='/s/part.gp'));
  const names=await page.evaluate(list=>list.map(data=>{
    const {AT,S}=viewerTest;
    const sc=AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(data),S.api.settings);
    return [sc.tracks.length,sc.masterBars.length,sc.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret];
  }),gp.map(([,buf])=>Array.from(buf)));
  assert.deepEqual(names,[[1,8,2],[1,8,3],[1,8,4]]);
  assert.equal(await page.evaluate(()=>viewerTest.S.score.tracks.length),3);
  assert.deepEqual(dialogs,[]);
  console.log('세 파트 분리와 같은 폴더 갱신 통과');
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});try{await check(b)}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
