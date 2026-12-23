const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:960,height:1200},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  page.setDefaultTimeout(8500); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
   .replace('    createApi();','    createApi();\n    window.testPart={S,AT,loadScore,viewIdx,openFiles};')
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});
  });
  await page.addInitScript(()=>Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.partOrder.v1':JSON.stringify(['보컬','일렉기타 1','베이스','드럼']),'gpv.hzAll':'0','gpv.hzOne':'0','gpv.phoneHere':'1','gpv.phone':'pc'}));
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const lines=[
      '\\track "보컬" \\staff {score} \\tuning piano \\instrument 53 :4 C4 D4 E4 F4',
      '\\track "일렉기타 1" \\staff {tabs} \\instrument 27 :4 1.1 2.2 3.3 4.4',
      '\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 :4 5.4 7.4 8.4 5.3',

    ];
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+lines.map(l=>l+' | r.1 | r.1 | r.1').join(' '),S.api.settings);
    const D=window.SoohoDrums,m=D.draft('Drum',4);
    m.bars=Array.from({length:4},(_,j)=>Array.from({length:16},(_,i)=>i%8===0?[36,42]:i%8===4?[38,42]:j===2&&i===14?[36,42]:i%2===0?[42]:[]));
    const drum=AT.importer.ScoreLoader.loadScoreFromBytes(D.toGP(m,AT),S.api.settings).tracks[0];
    sc.addTrack(drum);
    sc.finish(S.api.settings);
    sc.tracks.forEach((t,i)=>{let b=t.staves[0].bars[0].voices[0].beats;b[0].text=['C','G7','Dm','F#'][i];if(i===1)b[1].text='rit.';});
    const bass=sc.tracks[2].staves[0],ch=new AT.model.Chord();ch.name='B7';bass.addChord('b',ch);
    bass.bars[0].voices[0].beats[1].chordId='b';
    bass.bars[1].voices[0].beats[0].text='A7';
    loadScore(sc,'display.gp',false);
  });
  await page.waitForFunction(()=>testPart.S.layoutReady,null,{timeout:8000});
  const inspect=async()=>page.evaluate(()=>{
    const {S}=testPart;
    const marks=[...document.querySelectorAll('#at svg text,#scoreHeaders span')].filter(t=>getComputedStyle(t).visibility!=='hidden' && t.getBoundingClientRect().height).map(t=>{
      const r=t.getBoundingClientRect();return [t.textContent,r.y+r.height/2];
    });
    const find=re=>marks.filter(([word])=>re.test(word));
    return {tracks:S.api.tracks.map(t=>t.name),chords:find(/^(C|G7|Dm|F#|A7|B7)$/),other:find(/^rit\./),sol:find(/^\u2060[도레미파솔라시]/),rests:find(/[\uE4E5\uE4E6]/),hits:find(/[\uE0A4\uE0A9]/)};
  });
  const choose=async (name,track)=>{
    await page.locator('#btnMyInst').click();
    await page.locator('#myInstPop [data-i="'+name+'"]').click();
    await page.waitForFunction(t=>testPart.S.layoutReady && testPart.S.api.tracks.length===1 && testPart.S.api.tracks[0].name===t,track,{timeout:6000});
  };
  const verify=async()=>{
    const r=await inspect();
    if(process.env.DEBUG_NOTATION)console.log(JSON.stringify(r));
    assert.deepEqual(r.chords.map(c=>c[0]).sort(),['A7','A7','B7','C','Dm']);
    const y=label=>r.chords.find(c=>c[0]===label)[1];
    assert(y('C')<y('Dm'));
    assert(r.chords.some(([s,h])=>s==='A7' && h<y('Dm')-20));
    assert(r.other.length);
    assert(r.sol.some(([s])=>s==='\u2060라'));
    assert.equal(r.rests.length,8);
    const bottom=Math.max(...r.hits.map(h=>h[1]));
    assert(Number.isFinite(bottom));
    assert(r.rests.every(([s,y])=>Math.abs(y-bottom)<13));
    return r;
  };
  await verify();
  await page.locator('#btnMyInst').click();
  await page.locator('#myInstPop [data-part="보컬"] [data-move="1"]').click();
  await page.locator('#myInstPop [data-a="x"]').click();
  await page.waitForFunction(()=>testPart.S.layoutReady && testPart.S.api.tracks[0].name!=='보컬');
  await page.locator('#btnHz').click();
  await page.waitForFunction(()=>testPart.S.hz && testPart.S.layoutReady);
  const moved=await verify();
  assert(moved.chords.every(ch=>ch[1]>moved.other[0][1]));
  console.log('PASS 킥의 4분·8분쉼표 위치, 보컬·베이스 코드, 베이스 코드 보충, 악기 순서 변경과 한 줄 화면');
  await choose('베이스','베이스');
  const bass=await inspect();
  assert.deepEqual(bass.chords.map(c=>c[0]).sort(),['A7','B7','Dm']);
  assert.deepEqual(bass.sol.map(x=>x[0].slice(1)),['라','시','도','레']);
  await choose('일렉기타 1','일렉기타 1');
  const guitar=await inspect();
  assert.equal(guitar.other.length,1);
  assert.deepEqual(guitar.chords.map(c=>c[0]),['G7']);
  await choose('드럼','드럼');
  const solo=await inspect();
  assert.deepEqual(solo.chords.map(c=>c[0]).sort(),['A7','B7','Dm']);   // 드럼도 단독이면 같은 코드
  assert.equal(solo.rests.length,8);
  assert(solo.rests.every(x=>Math.abs(x[1]-Math.max(...solo.hits.map(h=>h[1])))<13));
  assert.deepEqual(await page.evaluate(()=>testPart.S.score.tracks.map(t=>t.staves[0].bars[0].voices[0].beats[0].text)),['C','G7','Dm','F#']);
  assert.deepEqual(errors,[]);
  console.log('PASS 단독 베이스 계이름, 단독 드럼·기타의 공유 코드 표시, 연주 지시와 원래 코드 보존');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
