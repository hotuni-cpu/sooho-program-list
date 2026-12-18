const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:960,height:1200},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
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
  await page.addInitScript(()=>Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':'0','gpv.hzOne':'0','gpv.phoneHere':'1','gpv.phone':'pc'}));
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const D=globalThis.SoohoDrums,m=D.draft('Drum test',4);
    m.bars=Array.from({length:4},()=>Array.from({length:16},(_,i)=>i%8===0?[36,42]:i%8===4?[38,42]:i%2===0?[42]:[]));
    testPart.openFiles([new File([D.toGP(m,AT)],'fixture(드럼).gp')]);
  });
  await page.waitForFunction(()=>testPart.S.layoutReady,{},{timeout:10000});
  assert.deepEqual(await page.evaluate(()=>({mode:localStorage.getItem('gpv.myInst'),label:document.querySelector('#btnMyInst .btn-text').textContent,percussion:testPart.S.api.tracks[0].isPercussion,indices:testPart.viewIdx()})),{mode:'드럼',label:'드럼',percussion:true,indices:[0]});
  console.log('PASS new drum GP selects drum, button matches, drum staff renders');
  const selectPart=async name=>{await page.locator('#btnMyInst').click();await page.locator('#myInstPop [data-i="'+name+'"]').click();};
  for(const name of ['모든 파트','드럼','모든 파트']){
    await selectPart(name);
    const want=name==='드럼'?['드럼']:['보컬','드럼'];
    await page.waitForFunction(want=>testPart.S.layoutReady && testPart.S.api.tracks.map(t=>t.name).join()===want.join(),want,{timeout:6000});
    const state=await page.evaluate(()=>({n:testPart.S.score.tracks.length, label:document.querySelector('#btnMyInst .btn-text').textContent,
      notes:testPart.S.api.boundsLookup.staffSystems[0].bars[0].bars.map(b=>b.beats[0].beat.voice.bar.staff.track.name)}));
    assert.deepEqual(state,{n:2,label:name,notes:want});
  }
  console.log('PASS drum to all twice, only one automatic vocal and drum last');
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const names=['드럼','베이스','일렉기타 2','보컬','통기타','건반','일렉기타 1','보컬','보컬 2'];
    const parts=names.map((n,i)=>'\\track "'+n+'" \\staff {score} \\tuning piano \\instrument 53 '+(i===7?'r.1':':4 C4 D4 E4 F4'));
    const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+parts.join(' '),S.api.settings);
    score.tracks[0].staves[0].isPercussion=true;
    localStorage.setItem('gpv.myInst','모든 파트');window.__gpvMyInstLabel();
    loadScore(score,'all.gp',false);
  });
  await page.waitForFunction(()=>testPart.S.layoutReady,{},{timeout:10000});
  const result=await page.evaluate(()=>{
    const {S,viewIdx}=testPart, first=S.api.boundsLookup.staffSystems[0].bars[0];
    return {all:S.score.tracks.length,indices:viewIdx(),api:S.api.tracks.map(t=>t.name),visual:first.bars.map(b=>b.beats[0]?.beat.voice.bar.staff.track.name),mode:localStorage.getItem('gpv.myInst')};
  });
  const expected=['보컬','보컬 2','건반','통기타','일렉기타 1','일렉기타 2','베이스','드럼'];
  assert.equal(result.all,9);assert.equal(result.mode,'모든 파트');assert.deepEqual(result.api,expected);assert.deepEqual(result.visual,expected);
  assert.deepEqual(errors,[]);console.log('PASS all parts actual visual order, duplicate blank vocal hidden; original 9 tracks kept');

  // Exercise the buttons, then inspect the actual drawn staves rather than just the saved preference.
  const rowNames=()=>page.locator('#myInstPop .mi-row').evaluateAll(rows=>rows.map(r=>r.dataset.part));
  const arrow=(name,d)=>page.locator('#myInstPop [data-part="'+name+'"] [data-move="'+d+'"]');
  const waitOrder=async order=>page.waitForFunction(want=>{
    const {S}=testPart;
    const bars=S.api.boundsLookup?.staffSystems?.[0]?.bars?.[0]?.bars;
    return S.layoutReady && bars && bars.map(b=>b.beats[0]?.beat.voice.bar.staff.track.name).join()===want.join()
      && S.api.tracks.map(t=>t.name).join()===want.join();
  },order,{timeout:6500});
  const original=()=>page.evaluate(()=>testPart.S.score.tracks.map(t=>[t.name,t.index,t.playbackInfo.primaryChannel]));
  const raw=await original();
  await page.locator('#btnMyInst').click();
  assert.deepEqual(await rowNames(),expected);
  assert.equal(await page.locator('#myInstPop [data-move]').count(),16);
  assert.equal(await page.locator('#myInstPop .mi-vocal [data-i]').count(),2);
  assert(await arrow('보컬',-1).isDisabled());assert(await arrow('드럼',1).isDisabled());
  assert.equal(await page.locator('#myInstPop .mi-all [data-move]').count(),0);
  await arrow('드럼',-1).click();
  const changed=expected.slice(0,-2).concat('드럼','베이스');
  assert.deepEqual(await rowNames(),changed);await waitOrder(changed);
  await arrow('보컬',1).click();
  changed.splice(0,2,'보컬 2','보컬');
  assert.deepEqual(await rowNames(),changed);await waitOrder(changed);
  assert.deepEqual(await original(),raw);
  assert.equal(await page.locator('#btnMyInst .btn-text').textContent(),'모든 파트');
  await page.locator('#myInstPop [data-a="x"]').click();
  await page.locator('#btnHz').click();
  await page.waitForFunction(()=>testPart.S.hz && testPart.S.layoutReady);
  await page.locator('#btnMyInst').click();
  await arrow('베이스',-1).click();
  changed.splice(-2,2,'베이스','드럼');
  await waitOrder(changed);
  await page.locator('#myInstPop [data-i="드럼"]').click();
  await waitOrder(['드럼']);
  await page.locator('#btnMyInst').click();
  await arrow('드럼',-1).click();
  changed.splice(-2,2,'드럼','베이스');
  assert.equal(await page.locator('#btnMyInst .btn-text').textContent(),'드럼');
  assert.deepEqual(await rowNames(),changed);await waitOrder(['드럼']);
  await page.locator('#myInstPop [data-i="모든 파트"]').click();
  await waitOrder(changed);assert.deepEqual(await original(),raw);
  assert.deepEqual(errors,[]);console.log('PASS up/down, voice pair, page and single-line staff order, single-part selection, original tracks and channels');
  await page.setViewportSize({width:360,height:780});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const tex=['드럼','건반','베이스','보컬'].map(n=>'\\\\track "'+n+'" \\\\staff {score} \\\\tuning piano \\\\instrument 53 :4 C4 D4 E4 F4').join(' ');
    loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\\\tempo 120 . '+tex,S.api.settings),'second.gp',false);
  });
  await waitOrder(['보컬','건반','드럼','베이스']);
  await page.locator('#btnMyInst').click({timeout:4000});
  assert.deepEqual(await rowNames(),changed);
  assert(await page.locator('#myInstPop .drawer-body').evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  await arrow('건반',-1).click();
  await waitOrder(['건반','보컬','드럼','베이스']);
  assert.deepEqual(errors,[]);console.log('PASS reopen, second song with missing parts, narrow screen and live order');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
