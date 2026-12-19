// Offline Chromium. Optional COVER_DRUM and COVER_GUITAR paths exercise local video capture.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const b=await chromium.launch();
 try{
  const p=await b.newPage({viewport:{width:1100,height:812},serviceWorkers:'block'});
  p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,200))});
  p.on('dialog',d=>d.accept());
  if(process.env.DEBUG_COVER)p.on('console',e=>{if(!e.text().includes('Failed to load')&&!e.text().startsWith('Canvas2D'))console.log(e.text().slice(0,180))});
  await p.routeWebSocket('**/*',w=>w.close());
  const html=fs.readFileSync(root+'/viewer.html','utf8')
   .replace('    createApi();','    createApi();window.testCover={S,AT,loadScore,gpExtractSrc};')
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await p.route('**/*',r=>{
    const u=new URL(r.request().url()),f=u.pathname.slice(1);
    if(f==='viewer.html')return r.fulfill({body:html,contentType:'text/html; charset=utf-8'});
    if(f==='capture7.html')return r.fulfill({path:root+'/'+f});
    if(/(alphaTab.min|alphatab-sooho)\.js$/.test(f))return r.fulfill({path:dist+'/alphaTab.min.js'});
    if(/Bravura\.(woff2?|otf|eot)$/.test(f))return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},path:dist+'/font/'+path.basename(f)});
    if(u.hostname!=="test.invalid")return r.abort();
    if(/^[\w.-]+\.js$/.test(f)&&fs.existsSync(root+'/'+f))return r.fulfill({path:root+'/'+f});
    if(f==='check')return r.fulfill({json:{role:'admin'}});
    return r.fulfill({status:404,body:''});
  });
  await p.addInitScript(()=>{if(window.top===window)Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':'1','gpv.canvas':'0','sooho.shKey':'fixture'})});
  await p.goto('https://test.invalid/viewer.html');
  await p.waitForFunction(()=>window.testCover?.S.api);
  await p.evaluate(()=>{
    const {S,AT,loadScore}=testCover;
    const tex='\\tempo 135 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(20).fill(':4 1.2 2.2 1.2 2.2').join(' | ');
    loadScore(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),'band.gp',false);
  });
  await p.waitForFunction(()=>testCover.S.layoutReady);
  const open=async part=>{
    await p.locator('#btnSheetUp').click();
    await p.locator('#viewAsk').getByRole('button',{name:part,exact:true}).click();
    const opts=p.locator('#viewAsk button');
    assert.match((await opts.allTextContents()).at(-2),/악보가 있는 커버 동영상/);
    await opts.filter({hasText:'악보가 있는 커버 동영상'}).click();
    const frame=await p.locator('#coverVideo iframe').elementHandle().then(h=>h.contentFrame());
    await frame.waitForFunction(()=>window.__cap7 && !document.getElementById('coverActions').hidden);
    assert.equal(await frame.locator('[name=guitar]:checked').inputValue(),part.endsWith('2')?'2':part.includes('기타')?'1':'0');
    assert(await frame.locator('#coverApply').isDisabled());
    return frame;
  };
  for(const part of ['일렉기타 2','드럼','베이스','일렉기타 1']){
    const f=await open(part);
    await f.locator('#btnHome').click();
    await p.waitForSelector('#coverVideo',{state:'detached'});
    assert.equal(await p.evaluate(()=>testCover.S.score.tracks.length),1);
  }
  console.log('PASS cover menu order, presets, cancel and reopen');
  for(const [part,file] of [['드럼',process.env.COVER_DRUM],['일렉기타 1',process.env.COVER_GUITAR]]){
    if(!file)continue;
    const f=await open(part==='드럼' && process.env.AUTO_DRUM ? '여러 파트 (자동 분리 PDF)' : part);
    try{
      await f.evaluate(()=>document.getElementById('diagOn').checked=false);
      await f.setInputFiles('#vf',file);
      await f.waitForFunction(()=>__cap7.systems.length&&!__cap7.busy,null,{timeout:150000});
      console.log('captured',part,await f.locator('#sysCount').innerText());
      await f.evaluate(()=>document.querySelector('input[name=draw][value=cap]').checked=true);
      // Short excerpts may stop between repeat signs. Test them in recorded order.
      await f.getByText('반복 구간 확인·수정',{exact:true}).click();
      await f.locator('#playedOrder').check();
      await f.locator('#finishBtn').click();
      await f.waitForFunction(()=>!document.querySelector('#coverApply').disabled,null,{timeout:45000});
      assert(await f.locator('#coverSoundLabel').isVisible());
      if(part==='드럼'){
        const counts=await f.evaluate(()=>__cap7.playPlan.rows.map(r=>r.bars.length));
        console.log('drum measures',counts,counts.reduce((a,b)=>a+b,0));
        if(process.env.COVER_PDF_OUT){
          const download=p.waitForEvent('download');
          await f.locator('#pdf').click();
          await (await download).saveAs(process.env.COVER_PDF_OUT);
        }
        if(process.env.COVER_BARS)assert.equal(counts.reduce((a,b)=>a+b,0),Number(process.env.COVER_BARS));
      }
      await f.locator('#coverApply').click();
      if(part==='드럼')await f.getByText('GP 만들기',{exact:true}).click();
      await p.waitForSelector('#coverVideo',{state:'detached',timeout:35000});
      const result=await p.evaluate(async()=>{
        const {S,gpExtractSrc}=testCover;
        const src=await gpExtractSrc(new Uint8Array(await S.curFiles[0].arrayBuffer()));
        return {tracks:S.score.tracks.map(t=>t.name),pdf:src.length,playing:S.playing};
      });
      assert(result.tracks.includes(part)&&result.tracks.includes('Bass')&&result.pdf>=1,JSON.stringify(result));
      console.log('PASS apply to current score with PDF',result);
    }catch(e){
      console.log('parent',await p.locator('#viewAsk').allTextContents());
      if(!f.isDetached())console.log(await f.evaluate(()=>['st','saveMsg','coverHint','info','sysCount'].map(id=>document.getElementById(id)?.innerText)));
      throw e;
    }
  }
  assert.deepEqual(errors,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
