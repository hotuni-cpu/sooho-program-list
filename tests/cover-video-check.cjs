// Offline Chromium. Optional COVER_DRUM and COVER_GUITAR paths exercise local video capture.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const b=await chromium.launch();
 try{
  const p=await b.newPage({viewport:{width:1100,height:812},serviceWorkers:'block'});
  if(process.env.ASTRA_LIVE){
    await p.context().grantPermissions(['local-network-access'],{origin:'https://hotuni-cpu.github.io'});
    p.on('requestfailed',r=>{if(r.url().startsWith('http://127.0.0.1:47863/'))console.log(r.failure());});
  }
  p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,200))});
  p.on('dialog',d=>d.accept());
  if(process.env.DEBUG_COVER)p.on('console',e=>{if(!e.text().includes('Failed to load')&&!e.text().startsWith('Canvas2D'))console.log(e.text().slice(0,180))});
  await p.routeWebSocket('**/*',w=>w.close());
  const html=fs.readFileSync(root+'/viewer.html','utf8')
   .replace('    createApi();','    createApi();window.testCover={S,AT,loadScore,gpExtractSrc};')
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  const host=process.env.ASTRA_LIVE?'hotuni-cpu.github.io':'test.invalid';
  await p.route('**/*',r=>{
    const u=new URL(r.request().url()),f=u.pathname.slice(1);
    if(process.env.ASTRA_LIVE && u.hostname==='127.0.0.1' && u.port==='47863' && ['/review','/status'].includes(u.pathname))return r.continue();
    if(f==='viewer.html')return r.fulfill({body:html,contentType:'text/html; charset=utf-8'});
    if(f==='capture7.html')return r.fulfill({path:root+'/'+f});
    if(/(alphaTab.min|alphatab-sooho)\.js$/.test(f))return r.fulfill({path:dist+'/alphaTab.min.js'});
    if(/Bravura\.(woff2?|otf|eot)$/.test(f))return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},path:dist+'/font/'+path.basename(f)});
    if(u.hostname!==host)return r.abort();
    if(/^[\w.-]+\.js$/.test(f)&&fs.existsSync(root+'/'+f))return r.fulfill({path:root+'/'+f});
    if(f==='check')return r.fulfill({json:{role:'admin'}});
    return r.fulfill({status:404,body:''});
  });
  await p.addInitScript(()=>{if(window.top===window)Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':'1','gpv.canvas':'0','sooho.shKey':'fixture'})});
  await p.goto('https://'+host+'/viewer.html');
  await p.waitForFunction(()=>window.testCover?.S.api);
  await p.evaluate(()=>{
    const {S,AT,loadScore}=testCover;
    const tex='\\tempo 135 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(20).fill(':4 1.2 2.2 1.2 2.2').join(' | ');
    loadScore(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),'band.gp',false);
  });
  await p.waitForFunction(()=>testCover.S.layoutReady);
  if(process.env.ALL_PARTS){
    const parts=['보컬','보컬 2','건반','통기타','일렉기타 1','일렉기타 2','베이스','드럼'];
    let calls=[];
    await p.route('http://127.0.0.1:47863/**',r=>{
      const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST'};
      if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
      const json={ok:true,model:'gpt-6.3-astra',session:'mock',scoreReview:true};
      if(r.request().url().endsWith('/score-review')){
        const {part,images}=r.request().postDataJSON();
        calls.push([part,images.length]);json.pages=images.map(()=>'duplicate');
      }
      return r.fulfill({headers,json});
    });
    const capture=fs.readFileSync(root+'/capture7.html','utf8').replace('loadFile(q.file);activeVideo.autoReview=true;',
      "window.testPart=[part,q.file.name,+radio('guitar')];if(part!=='드럼')reviewScorePages(part,Array(9).fill(mk(60,40)),q,q.current);");
    await p.route('**/capture7.html?*',r=>r.fulfill({body:capture,contentType:'text/html; charset=utf-8'}));
    for(const part of parts){
      await p.locator('#btnSheetUp').click();
      await p.locator('#viewAsk button').filter({hasText:'모든 악기 영상 한 번에'}).click();
      const chooser=p.waitForEvent('filechooser');
      await p.locator('#viewAsk').getByRole('button',{name:part,exact:true}).click();
      await (await chooser).setFiles({name:'sample.mp4',mimeType:'video/mp4',buffer:Buffer.from('test')});
      const iframe=p.frameLocator('#coverVideo iframe');
      await iframe.locator('body').evaluate(()=>new Promise(resolve=>{const id=setInterval(()=>{if(window.testPart){clearInterval(id);resolve();}},20)}));
      assert.deepEqual(await iframe.locator('body').evaluate(()=>window.testPart),[part,'sample.mp4',part==='일렉기타 2'?2:part.includes('기타')?1:0]);
      if(part!=='드럼'){
        const dlg=iframe.locator('dialog[open]');
        await dlg.locator('button.main:enabled').waitFor({timeout:6000});
        assert.match(await dlg.textContent(),/9쪽 · 마디 중복 의심/);
        assert.deepEqual(calls.splice(0),[[part,8],[part,1]]);
        await dlg.getByText('취소',{exact:true}).click();
      }
      await p.locator('#coverVideo iframe').evaluate(el=>el.soohoCover.close(true));
    }
    console.log('PASS all 8 quick video choices, score page batches and cancel');return;
  }
  if(process.env.QUICK_DRUM){
    await p.evaluate(()=>{AIHelp.askImages=()=>{throw Error('No AI calls permitted')};});
    await p.locator('#btnSheetUp').click();
    const chooser=p.waitForEvent('filechooser');
    await p.locator('#viewAsk button').filter({hasText:'모든 악기 영상 한 번에'}).click();
    await p.locator('#viewAsk').getByRole('button',{name:'드럼',exact:true}).click();
    await (await chooser).setFiles(process.env.QUICK_DRUM);
    const frame=p.frameLocator('#coverVideo iframe');
    const review=frame.locator('dialog[open]').filter({hasText:'드럼 원본과 수정안'});
    try{await review.waitFor({timeout:500000});}catch(e){
      console.log(await frame.locator('body').evaluate(()=>['info','st','coverHint','saveMsg'].map(k=>document.getElementById(k)?.textContent)));throw e;
    }
    const info=await review.textContent();
    console.log(info.slice(0,260));
    assert.match(info,/아스트라 검토 완료/);
    if(process.env.ASTRA_LIVE)assert.match(info,/아스트라 검토 완료 [1-9]/);
    if(process.env.COVER_BARS)assert(info.includes('/ '+process.env.COVER_BARS+'마디'));
    const offered=review.getByText('아스트라 수정안 적용',{exact:true});
    if(await offered.isVisible())await offered.click();
    else await review.locator('button[aria-label="킥 1번째 16분음표"]').click();
    const box=review.getByText('이 마디의 변경',{exact:false}).locator('input');
    if(await box.isDisabled())await review.locator('button[aria-label="스네어 1번째 16분음표"]').click();
    assert.equal(await p.evaluate(()=>testCover.S.score.tracks.length),1);
    await review.getByText('이 마디의 변경',{exact:false}).locator('input').check();
    await review.getByText('확인하고 드럼 추가',{exact:true}).click();
    await p.waitForSelector('#coverVideo',{state:'detached',timeout:35000});
    const out=await p.evaluate(()=>[testCover.S.score.tracks.map(t=>t.name),Object.keys(localStorage).filter(k=>k.startsWith('sooho.drum.confirmed.')).length]);
    assert.deepEqual(out,[['Bass','드럼'],1]);assert.deepEqual(errors,[]);
    console.log('PASS one video, Astra or manual review, explicit confirmation, saved correction, automatic merge');return;
  }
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
  for(const key of ['click','Escape']){
    const f=await open('드럼');
    await f.waitForFunction(()=>__cap7.coverRestored);
    await f.evaluate(()=>{
      __cap7.busy=true;
      const child=frameElement.soohoCover;
      parent.pendingCapture=child;
      child.flush=()=>{throw Error('must not wait for active capture');};
    });
    if(key==='click'){
      await f.locator('#tuckCapture').click();
      await p.waitForSelector('#workTray');
      assert.equal(await p.locator('dialog:modal').count(),0);
      await p.locator('#workTray').click();
      await f.locator('#btnHome').click();
    }
    else await f.locator('#btnHome').press('Escape');
    await p.waitForSelector('#coverVideo',{state:'detached',timeout:2000});
    assert.deepEqual(await p.evaluate(async()=>{
      let rejected=false;
      try{await pendingCapture.apply({});}catch(e){rejected=true;}
      return [pendingCapture.signal.aborted,rejected,testCover.S.score.tracks.length];
    }),[true,true,1]);
  }
  await open('드럼');
  await p.addScriptTag({url:'/upload-proof.js'});
  await p.evaluate(()=>{
    const child=document.querySelector('#coverVideo iframe').soohoCover;
    window.pendingCapture=child;
    window.previousAI=window.SoohoAstra;
    window.SoohoAstra={...window.previousAI,fetch:(_,opt)=>new Promise((resolve,reject)=>{
      opt.signal.addEventListener('abort',()=>reject(new Error('stopped')),{once:true});
    })};
    child.capturePdf('close-test',new File(['%PDF-test'],'test.pdf'),'드럼',()=>true).catch(()=>{});
  });
  await p.waitForSelector('#workTray');
  assert.equal(await p.locator('dialog:modal').count(),0);
  assert(await p.locator('#btnSheetUp').isEnabled());
  await p.locator('#workTray').click();
  await p.getByRole('button',{name:'캡처 창 닫기',exact:true}).click();
  await p.waitForSelector('#coverVideo',{state:'detached',timeout:3000});
  assert(await p.evaluate(()=>{window.SoohoAstra=window.previousAI;return pendingCapture.signal.aborted}));
  console.log('PASS cover menu order, presets, busy close, Escape, late result rejection and reopen');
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
