// 코드는 모든 악기가 같이 쓴다 (2026-12-24 수호). 네트워크·개인 악보 없이.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const browser=await chromium.launch({args:['--no-sandbox']});try{
  const page=await browser.newPage({viewport:{width:1300,height:1000},serviceWorkers:'block'}),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>8});window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.testPart={S,AT,loadScore,CHS,draftChords,applySolfa};')
    .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.route('**/*',r=>{const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
    if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
    if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p))return r.fulfill({path:root+p});
    return r.fulfill({status:404,headers});});
  await page.addInitScript(()=>Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':'1','gpv.hzOne':'0','gpv.phoneHere':'1','gpv.phone':'pc'}));
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.testPart?.S.api);
  const load=melody=>page.evaluate(melody=>{
    const {S,AT,loadScore}=testPart,tail=' | r.1 | :4 0.1 r r r';
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 100 . '+[
      // 카포 3 통기타: C, F G 손 모양 = 실제 Eb, Ab Bb
      '\\track "통기타" \\staff {tabs} \\capo 3 \\instrument 25 :2 (0.1 1.2 0.3 2.4 3.5) r | :2 (1.1 1.2 2.3 3.4) (3.1 0.2 0.3 0.4) | :2 (0.1 1.2 0.3 2.4 3.5) r',
      '\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 :1 6.3 | r.1 | :1 6.3',
      ...(melody?['\\track "보컬" \\staff {score} \\tuning piano \\instrument 53 :1 C5 | r.1 | :1 C5']:[])].join(' '),S.api.settings);
    sc.finish(S.api.settings);
    const b=i=>sc.tracks[0].staves[0].bars[i].voices[0].beats;b(0)[0].text='C';b(1)[0].text='F';b(1)[1].text='G';b(2)[0].text='CM7';
    loadScore(sc,'chords'+melody+'.gp',false);
  },melody);
  const see=async()=>{await page.waitForFunction(()=>testPart.S.layoutReady);await page.waitForTimeout(400);return page.evaluate(()=>{const o=[...document.querySelectorAll('#at svg text')].filter(t=>/GpvChord/.test(t.getAttribute('style')||'')).map(t=>{const r=t.getBoundingClientRect();return [t.textContent,Math.round(r.x),Math.round(r.y)];});return o.sort((a,b)=>a[2]-b[2]||a[1]-b[1]);});};
  const choose=async n=>{await page.locator('#btnMyInst').click();await page.locator('#myInstPop [data-i="'+n+'"]:not([data-v="sub"])').click();await page.waitForFunction(t=>testPart.S.layoutReady&&testPart.S.api.tracks.length===1&&testPart.S.api.tracks[0].name===t,n);};
  const names=v=>v.map(x=>x[0]).sort();
  await load(false);let v=await see();
  assert.deepEqual(names(v),['Ab','Bb','Eb','EbM7']);              // 모든 파트: 베이스에만, 실제 소리로
  const x=n=>v.find(t=>t[0]===n)[1];
  assert(x('Eb')<x('Ab')&&x('Ab')+40<x('Bb')&&x('Bb')<x('EbM7'));   // 쉼표뿐인 마디에서도 박 자리대로
  await choose('베이스');assert.deepEqual(names(await see()),['Ab','Bb','Eb','EbM7']);
  await choose('통기타');assert.deepEqual(names(await see()),['C','CM7','F','G']);   // 카포 파트는 손 모양 그대로
  await page.evaluate(()=>{testPart.S.score=null;});await page.goto('https://test.invalid/viewer.html?2',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.testPart?.S.api);
  await load(true);v=await see();
  assert.deepEqual(names(v),['Ab','Ab','Bb','Bb','Eb','Eb','EbM7','EbM7']);          // 멜로디 악보가 있으면 거기에도
  await choose('보컬');assert.deepEqual(names(await see()),['Ab','Bb','Eb','EbM7']);
  assert.deepEqual(await page.evaluate(()=>testPart.S.score.tracks[1].staves[0].bars.flatMap(b=>b.voices[0].beats.map(q=>q.text||q.chordId)).filter(Boolean)),[]);   // 파일은 그대로
  await page.evaluate(()=>{
    const {S,CHS}=testPart;
    for(const bar of S.score.tracks[0].staves[0].bars)for(const b of bar.voices[0].beats)b.text=null;
    CHS.memo.delete(S.score);S.api.render();
  });
  assert.deepEqual(names(await see()),['Ab','Eb','Eb']);
  assert.deepEqual(await page.evaluate(()=>{
    const {S,CHS,draftChords:d}=testPart,sc=S.score;
    const stored=JSON.parse(localStorage.getItem(d.key));
    d.cache=null;
    const reused=d.estimate(sc,0);
    const b=sc.tracks[2].staves[0].bars[0].voices[0].beats[0];
    S.chordExt={owner:sc,bars:new Map([[0,[[0,'G7']]]])};
    const ext=CHS.at(b)[0][1];
    sc.tracks[0].staves[0].bars[0].voices[0].beats[0].text='Am';
    CHS.memo.delete(sc);
    return [stored.length>0,reused,ext,CHS.at(b)[0][1],!!b.text||!!b.chordId];
  }),[true,'Eb','G7','Cm',false]);
  const guitar=await page.evaluate(()=>{
    const {S,AT,applySolfa}=testPart;
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 100 . \\track "기타1" \\staff {tabs} \\instrument 25 :4 (3.5 5.4) (3.5 5.4) (0.1 1.2 0.3 2.4 3.5) 0.1 | :4 (3.5 5.4) (3.5 5.4) r r | :4 (0.1 1.2 0.3 2.4 3.5) (0.1 1.2 0.3 2.4 3.5) r r',S.api.settings);
    sc.finish(S.api.settings);
    const bars=sc.tracks[0].staves[0].bars.map(b=>b.voices[0].beats);
    bars[0][0].text='Cm7';S.chordExt={owner:sc,bars:new Map([[1,[[0,'Cm7']]]])};
    applySolfa(sc);applySolfa(sc);
    return bars.map(row=>row.map(b=>b.lyrics?.[0]?.slice(1)||''));
  });
  assert.deepEqual(guitar[0].slice(0,3),['Cm7','','C']);
  assert.match(guitar[0][3],/[도레미파솔라시]/);
  assert.deepEqual(guitar[1].slice(0,2),['Cm7','']);
  assert.deepEqual(guitar[2].slice(0,2),['C','']);
  assert.deepEqual(errors,[]);console.log('shared-chords OK');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
