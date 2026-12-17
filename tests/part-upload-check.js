// node tests/part-upload-check.js. 임시 브라우저의 악보와 가짜 공유 폴더만 쓴다.
const assert = require('node:assert/strict');
const { chromium, viewerPage } = require('./viewer-browser');

async function check(browser) {
  const page = await viewerPage(browser), writes = [], dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
  page.on('pageerror', e => console.error(e.message));
  page.on('console', m => { if (m.type() === 'warning' && /악보 올리기|파트 파일 공유|공유 악보 자동 수정/.test(m.text())) console.warn(m.text().slice(0,220)); });
  const meta = { id: 'main', kind: 'score', gpName: '테스트(공용).gp', folder: 'one', title: '테스트(공용)', gp: true };
  const part = { ...meta, id: 'part', gpName: '테스트(일렉기타 2).gp' };
  await page.route('https://sooho-sound.hotuni.workers.dev/**', r => {
    const path = new URL(r.request().url()).pathname, ok = json => r.fulfill({ json, headers: {'access-control-allow-origin': '*'} });
    if (path.startsWith('/s/fix-')) return ok({}); // 별도 학습 기록
    if (r.request().method() === 'PUT') { writes.push(path); return ok({}); }
    if (path === '/list') return ok({items: [meta, {...part,id:'wrong',folder:'two'}, part]});
    if (path === '/s/main.json' || path === '/s/part.json') return ok(path === '/s/main.json' ? meta : part);
    return r.abort();
  });
  await page.evaluate(name => {
    const {S, AT, openFiles} = viewerTest;
    const tracks = [['Acoustic Guitar', 2], ['Electric Guitar 1', 3], ['Bass', 4]];
    const lines = tracks.flatMap(([nm, fret]) => ['\\track "' + nm + '"', '\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 25',
      Array(8).fill(fret + '.3.1').join(' | ')]);
    const score = AT.importer.ScoreLoader.loadAlphaTex(['\\title "Test"', '\\tempo 96', '.', ...lines].join('\n'), S.api.settings);
    openFiles([new File([new AT.exporter.Gp7Exporter().export(score, S.api.settings)], name)]);
    viewerTest.tab = fret => ({ title:'test', bpm:96, timeSig:[4,4], instrument:'electric', tuning:[40,45,50,55,59,64], report:{notes:8},
      bars:Array.from({length:8},()=>({beats:[{units:16,notes:[{string:1, fret, pitch:45+fret}]}]})) });
    viewerTest.asks = [];
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
      if (n.id === 'viewAsk') viewerTest.asks.push(n.innerText.split('\n')[0]);
    }))).observe(document.body,{childList:true});
  }, meta.gpName);
  await page.waitForFunction(() => !viewerTest.S.isSample && viewerTest.S.layoutReady);
  async function upload(fret, target, pdf=false) {
    const buffer = await page.evaluate(({fret,target}) => {
      localStorage.setItem('gpv.myInstPrev',target);
      return [...TabGP.writeGp(viewerTest.tab(fret))];
    },{fret,target});
    await page.click('#btnSheetUp');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),
      page.locator('#viewAsk button').filter({hasText:pdf?'PDF':'기타프로'}).click()]);
    await chooser.setFiles({name:pdf?'parts.pdf':'instrument.gp',mimeType:pdf?'application/pdf':'application/octet-stream',buffer:Buffer.from(buffer)});
    await page.waitForFunction(()=>!viewerTest.part.reading && !viewerTest.part.busy || document.querySelector('#viewAsk'),null,{timeout:10000});
    const asks=await page.evaluate(()=>viewerTest.asks.splice(0));
    assert.equal(asks.length,1,JSON.stringify(asks));
    assert.deepEqual(dialogs,[]);
    return page.evaluate(()=>viewerTest.S.score.tracks.map(t=>[t.name,t.staves[0].bars[0].voices[0].beats[0].notes[0]?.fret]));
  }
  const orig = [['Acoustic Guitar',2],['Electric Guitar 1',3],['Bass',4]];
  assert.deepEqual(await upload(7,'일렉기타 2'),[...orig,['일렉기타 2',7]]);
  assert.deepEqual(await upload(8,'일렉기타 2'),[...orig,['일렉기타 2',8]]);
  assert.deepEqual(writes,[]);
  // 같은 이름으로 저장된 이전 판도 열 수 있어야 한다.
  await page.waitForFunction(async () => {
    const {S} = viewerTest;
    return (await S.libVersions(S.fileName)).length >= 3;
  }, null, {timeout: 5000});
  await page.evaluate(async () => {
    const {S, AT} = viewerTest, frets = [];
    for (const v of await S.libVersions(S.fileName)) {
      const [f] = await S.libFetch(v.it);
      const sc = AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await f.arrayBuffer()),S.api.settings);
      if (sc.tracks.length === 4) frets.push(sc.tracks[3].staves[0].bars[0].voices[0].beats[0].notes[0].fret);
    }
    if (!frets.includes(7) || !frets.includes(8)) throw Error('기존 악보 판 누락 ' + JSON.stringify(frets));
  });
  await page.evaluate(meta=>{viewerTest.S.shItem={...meta,fileName:meta.gpName};},meta);
  assert.deepEqual(await upload(9,'일렉기타 2'),[...orig,['일렉기타 2',9]]);
  assert.deepEqual(writes,['/s/main.gp','/s/main.json','/s/part.gp','/s/part.json']);
  // PDF 인식 결과만 모의로 넣고 파트 분리부터는 실제 변환·저장 경로로 확인한다.
  await page.evaluate(()=>{
    const {tab,viewerRecognition}=viewerTest;
    viewerRecognition.load = async () => ({recognize:async (_,opt)=>{
      if (opt.ask) throw Error('설치 질문');
      await opt.onParts({layout:{tabParts:2,bad:[],measures:8},parts:[
        {kind:'melody',tab:tab(2)},{kind:'tab',tab:tab(5)},{kind:'tab',tab:tab(6)}]},[]);
      return null;
    }});
  });
  const merged=await upload(1,'베이스',true);
  assert.deepEqual(merged.slice(0,4),[orig[0],['일렉기타 1',5],orig[2],['일렉기타 2',6]]);
  assert.equal(merged[4][0],'보컬');
  assert.equal(merged.length,5);
  assert.equal(writes.filter(x=>x==='/s/main.gp').length,4);
  assert(!writes.some(x=>x.includes('wrong')));
  console.log('선택 후 질문 없이 파트 추가·교체, 연결된 공유 폴더 갱신, 다중 파트 순차 적용 통과');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try { await check(browser); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
