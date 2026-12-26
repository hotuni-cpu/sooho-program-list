// node tests/part-upload-check.js. 임시 브라우저의 악보와 가짜 공유 폴더만 쓴다.
const assert = require('node:assert/strict');
const { chromium, viewerPage } = require('./viewer-browser');

async function check(browser, remote = false) {
  const page = await viewerPage(browser, false, remote ? mockLibrary : null), writes = [], dialogs = [];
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
    if (path === '/s/wrong.json') return ok({...part,id:'wrong',folder:'two'});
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
    const drop=selector=>page.locator(selector).evaluate((el,{buffer,pdf})=>{
      const dt=new DataTransfer();
      dt.items.add(new File([new Uint8Array(buffer)],pdf?'parts.pdf':'instrument.gp'));
      for(const type of ['dragenter','dragover','drop'])el.dispatchEvent(new DragEvent(type,{dataTransfer:dt,bubbles:true,cancelable:true}));
    },{buffer,pdf});
    if(fret===7)await drop('#btnSheetUp');
    else await page.click('#btnSheetUp');
    if(fret===8)await drop('#viewAsk .sheetDrop');
    await page.locator('#viewAsk button').filter({hasText:target==='all'?'여러 파트':target}).first().click();
    if(pdf)await drop('#viewAsk .sheetDrop');
    else if(fret!==7&&fret!==8){
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'),
        page.locator('#viewAsk button').filter({hasText:'기타프로'}).click()]);
      await chooser.setFiles({name:'instrument.gp',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
    }
    await page.waitForFunction(()=>!viewerTest.part.reading && !viewerTest.part.busy || document.querySelector('#viewAsk'),null,{timeout:10000});
    const asks=await page.evaluate(()=>viewerTest.asks.splice(0));
    assert.equal(asks.length,fret===7||fret===8?1:2,JSON.stringify(asks));
    assert.deepEqual(dialogs,[]);
    return page.evaluate(()=>viewerTest.S.score.tracks.map(t=>[t.name,t.staves[0].bars[0].voices[0].beats[0].notes[0]?.fret]));
  }
  const orig = [['Acoustic Guitar',2],['Electric Guitar 1',3],['Bass',4]];
  assert.deepEqual(await upload(7,'일렉기타 2'),[...orig,['일렉기타 2',7]]);
  if (remote) {
    assert.equal(await page.evaluate(async () => (await viewerTest.S.libVersions(viewerTest.S.fileName)).length), 2);
    await page.waitForFunction(() => fakeR2.held);
  }
  assert.deepEqual(await upload(8,'일렉기타 2'),[...orig,['일렉기타 2',8]]);
  assert.deepEqual(writes,[]);
  // 저장을 마쳤다는 응답 직후의 목록을 한 번만 읽는다. 새로고침을 기다리면 누락을 놓친다.
  const checkVersions = () => page.evaluate(async () => {
    const {S, AT} = viewerTest, frets = [];
    const versions = await S.libVersions(S.fileName);
    if (versions.length !== 3) throw Error('저장 직후 악보함에 원본과 두 판이 모두 있어야 함. 실제 ' + versions.length);
    for (const v of versions) {
      const [f] = await S.libFetch(v.it);
      const sc = AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await f.arrayBuffer()),S.api.settings);
      if (sc.tracks.length === 4) frets.push(sc.tracks[3].staves[0].bars[0].voices[0].beats[0].notes[0].fret);
    }
    if (!frets.includes(7) || !frets.includes(8)) throw Error('기존 악보 판 누락 ' + JSON.stringify(frets));
  });
  await checkVersions();
  if (remote) {
    // 새 판 저장을 먼저 확인한다. r2db의 단일 요청 대기가 끝나야 갱신된 목록을 요청한다.
    await page.waitForFunction(() => fakeR2.savedThird);
    await page.evaluate(() => fakeR2.release());
    await page.waitForFunction(() => fakeR2.oldFinished && fakeR2.freshList);
    await checkVersions();
    console.log('온라인 악보함 저장 직후 조회와 목록 응답 순서 역전 통과');
    return;
  }
  await page.evaluate(meta=>{viewerTest.S.shItem={...meta,fileName:meta.gpName};},meta);
  assert.deepEqual(await upload(9,'일렉기타 2'),[...orig,['일렉기타 2',9]]);
  assert.deepEqual(writes,['/s/main.gp','/s/main.json','/s/part.gp','/s/part.json']);
  // PDF 인식 결과만 모의로 넣고 파트 분리부터는 실제 변환·저장 경로로 확인한다.
  await page.evaluate(()=>{
    const {tab,viewerRecognition}=viewerTest;
    // Conversion proof has independent rendering and cancellation coverage in upload-proof.cjs.
    viewerTest.inspected=[];
    window.UploadProof={...window.UploadProof,choosePart:async()=> 'device',verify:async o=>{viewerTest.inspected.push(o.part);return o.bytes;}};

    viewerRecognition.load = async () => ({recognize:async (_,opt)=>{
      if (opt.ask) throw Error('설치 질문');
      await opt.onParts({layout:{tabParts:2,bad:[],measures:8},parts:[
        {kind:'melody',tab:tab(2)},{kind:'tab',tab:tab(5)},{kind:'tab',tab:tab(6)}]},[],[document.createElement('canvas')]);
      return null;
    }});
  });
  const single=await upload(1,'일렉기타 2',true);
  assert.deepEqual(single,[...orig,['일렉기타 2',6]]);
  const merged=await upload(1,'all',true);
  assert.deepEqual(merged.slice(0,4),[orig[0],['일렉기타 1',5],orig[2],['일렉기타 2',6]]);
  assert.equal(merged[4][0],'보컬');
  assert.deepEqual(await page.evaluate(()=>viewerTest.inspected),['일렉기타 2','보컬','일렉기타 1','일렉기타 2']);
  assert.equal(merged.length,5);
  assert.equal(writes.filter(x=>x==='/s/main.gp').length,5);
  assert(!writes.some(x=>x.includes('wrong')));
  await page.close();
  console.log('파트 먼저 선택 후 추가·교체, 연결된 공유 폴더 갱신, 다중 파트 순차 적용 통과');
}
// viewerPage의 외부 차단을 유지하고 R2 악보함만 메모리에서 흉내 낸다.
async function mockLibrary(page) {
  await page.addInitScript(() => {
    localStorage.setItem('sooho.shKey','offline-fixture');
    const docs = new Map(), blobs = new Map(), prefix = 'data__users__guest__library__items__';
    const state = window.fakeR2 = {}, hold = new Promise(resolve => { state.release = resolve; });
    const original = window.fetch.bind(window);
    window.fetch = async (input, opt = {}) => {
      const u = new URL(input instanceof Request ? input.url : input, location.href);
      if (u.origin !== 'https://sooho-sound.hotuni.workers.dev') return original(input,opt);
      const p = decodeURIComponent(u.pathname);
      if (p === '/check') return Response.json({role:'admin'});
      if (p === '/r2/music-work/owner.json') return Response.json({uid:'guest'});
      if (p === '/r2/music-work' && u.searchParams.get('p') === prefix) {
        const items = [...docs.keys()].map(name => ({name}));
        if (items.length === 2) { state.held = true; await hold; state.released = true; }
        if(items.length===3 && state.released)state.freshList=true;
        return Response.json({items});
      }
      if (p.startsWith('/r2/music-work/' + prefix)) {
        const name = p.split('/').pop();
        if (opt.method === 'PUT') { docs.set(name,JSON.parse(opt.body)); if(docs.size===3)state.savedThird=true; return Response.json({}); }
        // 응답 본문을 소비한 다음 이벤트 루프에서 검사를 재개한다.
        const key = state.released && state.oldFinished ? 'newList' : state.released ? 'oldFinished' : '';
        if (key) setTimeout(() => { state[key] = true; }, 0);
        return Response.json(docs.get(name));
      }
      if (p.startsWith('/r2/music-score/')) {
        if (opt.method === 'PUT') { blobs.set(p,opt.body); return Response.json({}); }
        if (blobs.has(p)) return new Response(blobs.get(p));
      }
      if (p.startsWith('/r2/')) return Response.json({items:[]});
      return Response.json({}, {status:404});
    };
  });
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try { await check(browser); await check(browser, true); } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
