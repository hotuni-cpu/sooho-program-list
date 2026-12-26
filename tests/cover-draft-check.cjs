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
    if(f==='capture7.html'){
      const body=fs.readFileSync(root+'/'+f,'utf8').replace('captureEngine: window.Cap7 && Cap7.version', 'captureEngine: window.fakeOld ? \'7.12.2\' : window.Cap7 && Cap7.version').replace('window.__cap7 = S;',`window.__cap7 = S;window.fakeCapture=()=>{
       const c=mk(940,190),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='#111';
       for(let j=0;j<5;j++)x.fillRect(20,100+8*j,901,1);
       for(let j=0;j<=4;j++)x.fillRect(20+j*225,100,1,33);
       for(let j=0;j<4;j++)for(let k=0;k<8;k++){const xx=50+j*225+25*k;for(let t=-3;t<=3;t++)for(let l=-1;l<=1;l++){x.fillRect(xx+t,96+t+l,1,1);x.fillRect(xx+t,96-t+l,1,1);}if(k%2===0)x.fillRect(xx-4,(k%4?112:128)-3,9,7);}
       x.fillStyle='#333';x.fillRect(0,0,c.width,20);x.fillStyle='#111';x.fillRect(2,20,2,170);window.fakeOld=true;S.systems=[{src:c,g:8,on:true,t:0}];S.requestedPart=0;S.guitar=0;S.fileName='fixture-drum.mp4';S.capId=123;S.vdur=8;
       renderSysList();clearAfterCapture();setRadio('stitch','off');setRadio('bars','raw');setRadio('draw','new');$('playedOrder').checked=true;saveLast();
      };`);
      return r.fulfill({body,contentType:'text/html; charset=utf-8'});
    }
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
    const tex='\\tempo 135 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(4).fill(':4 1.2 2.2 1.2 2.2').join(' | ');
    loadScore(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),'fixture draft.gp',false);
  });
  await p.waitForFunction(()=>testCover.S.layoutReady);
  const open=async part=>{
    await p.locator('#btnSheetUp').click();
    await p.locator('#viewAsk').getByRole('button',{name:part,exact:true}).click();
    const opts=p.locator('#viewAsk button');
    assert.match((await opts.allTextContents()).at(-2),/악보가 있는 커버 동영상/);
    await opts.filter({hasText:'악보가 있는 커버 동영상'}).click();
    const frame=await p.locator('#coverVideo iframe').elementHandle().then(h=>h.contentFrame());
    await frame.waitForFunction(()=>window.__cap7?.coverRestored && !document.getElementById('coverActions').hidden);
    assert.equal(await frame.locator('[name=guitar]:checked').inputValue(),part.endsWith('2')?'2':part.includes('기타')?'1':'0');
    if(!await frame.evaluate(()=>__cap7.finished))assert(await frame.locator('#coverApply').isDisabled());
    return frame;
  };
  const drumPart=process.env.AUTO_DRUM?'여러 파트 (자동 분리 PDF)':'드럼';
  let f=await open(drumPart);assert.equal(await f.locator('[name=draw]:checked').inputValue(),process.env.AUTO_DRUM?'cap':'new');
  await f.evaluate(()=>{fakeCapture();document.getElementById('title').value='fixture draft';document.getElementById('drumTempo').value='135';});
  await f.locator('#btnHome').click();await p.waitForSelector('#coverVideo',{state:'detached'});
  f=await open('베이스');assert.equal(await f.evaluate(()=>__cap7.systems.length),0);await f.locator('#btnHome').click();await p.waitForSelector('#coverVideo',{state:'detached'});
  f=await open(drumPart);assert.equal(await f.evaluate(()=>__cap7.systems.length),1);assert.equal(await f.evaluate(()=>__cap7.systems[0].src.height),170);assert.equal(await f.locator('#title').inputValue(),'fixture draft');assert.equal(await f.locator('#drumTempo').inputValue(),'135');
  assert.equal(await f.locator('[name=draw]:checked').inputValue(),'new');
  await f.locator('#finishBtn').click();
  await f.waitForFunction(()=>__cap7.finished&&__cap7.drumGP?.bytes?.length&&!document.querySelector('#coverApply').disabled,null,{timeout:24000});
  const before=await f.evaluate(()=>{const at=window.alphaTab,s=at.importer.ScoreLoader.loadScoreFromBytes(__cap7.drumGP.bytes,new at.Settings());return {count:__cap7.drumGP.count,notes:s.tracks[0].staves[0].bars.map(b=>b.voices.map(v=>v.beats.map(bt=>[bt.duration,bt.dots,bt.notes.map(n=>n.percussionArticulation)]))),image:__cap7.systems[0].src.toDataURL()}});
  await f.locator('#btnHome').click();await p.waitForSelector('#coverVideo',{state:'detached'});
  // Complete draft and same exact capture survive a close and re-open; test the actual GP cached from preview.
  await p.locator('#btnSheetUp').click();await p.locator('#viewAsk').getByRole('button',{name:drumPart,exact:true}).click();
  await p.locator('#viewAsk button').filter({hasText:'악보가 있는 커버 동영상'}).click();f=await p.locator('#coverVideo iframe').elementHandle().then(h=>h.contentFrame());
  await f.waitForFunction(()=>__cap7?.coverRestored&&__cap7.finished&&__cap7.drumGP?.bytes?.length,null,{timeout:24000});
  const after=await f.evaluate(()=>{const at=window.alphaTab,s=at.importer.ScoreLoader.loadScoreFromBytes(__cap7.drumGP.bytes,new at.Settings());return {count:__cap7.drumGP.count,notes:s.tracks[0].staves[0].bars.map(b=>b.voices.map(v=>v.beats.map(bt=>[bt.duration,bt.dots,bt.notes.map(n=>n.percussionArticulation)]))),image:__cap7.systems[0].src.toDataURL()}});assert.equal(after.count,before.count);assert.equal(after.image,before.image);assert.deepEqual(after.notes,before.notes);
  const inspect=await f.evaluate(()=>{const at=window.alphaTab,s=at.importer.ScoreLoader.loadScoreFromBytes(__cap7.drumGP.bytes,new at.Settings());return [s.masterBars.length,s.masterBars[0].tempoAutomations[0]?.value]});assert.equal(inspect[0],after.count);assert.equal(inspect[1],135);
  // 저해상도 영상의 불안정한 판독은 미리보기에서 바로 적용할 수 없다.
  assert.equal(await f.evaluate(()=>__cap7.drumGP.verification.partReady),false);
  await f.locator('#coverApply').click();
  await f.locator('dialog.gpBrief[open] button[data-mode=smart]').click();
  await f.locator('#workTray').waitFor({timeout:30000});await f.locator('#workTray').click();
  await f.locator('dialog.gpBrief[open] .work').waitFor({timeout:30000});
  assert.deepEqual(await p.evaluate(()=>testCover.S.score.tracks.map(t=>t.name)),['Bass']);
  await f.locator('dialog.gpBrief[open] .top button').first().click();
  // 대조가 끝난 경우를 모의해 같은 전달 경로의 정상 동작도 검증한다.
  await f.evaluate(()=>{
    const D=SoohoDrums,inspect=D.inspectDraft,fetch0=window.fetch;
    window.rounds=0;
    window.fetch=async(url,o)=>{
      if(!String(url).startsWith('http://127.0.0.1:47863/'))return fetch0(url,o);
      const body=JSON.parse(o.body);
      if(body.bars){
        if(!body.paired||!body.images?.length)throw Error('missing GP comparison');
        window.rounds++;
      }
      return Response.json({ok:true,model:'gpt-6.3-astra',session:'test',pairedReview:true,
        bars:body.bars?.map(({bar})=>({bar,sure:true,same:window.rounds>1,edits:[]}))});
    };
    D.inspectDraft=async(m,work)=>{
      await inspect(m,work);
      m.audit=m.bars.map(b=>({tries:14,valid:14,agree:14,conflict:false,ref:b.map(s=>s.slice())}));
    };
  });
  await f.locator('#coverApply').click();
  await f.locator('dialog.gpBrief[open] button[data-mode=smart]').click();
  await f.waitForFunction(()=>window.rounds>=2,null,{timeout:25000});
  await p.waitForSelector('#coverVideo',{state:'detached',timeout:30000});
  const result=await p.evaluate(async()=>{const {S,gpExtractSrc}=testCover;const src=await gpExtractSrc(new Uint8Array(await S.curFiles[0].arrayBuffer()));return {tracks:S.score.tracks.map(t=>t.name),pdf:src.length,playing:S.playing}});
  assert(result.tracks.includes('드럼')&&result.tracks.includes('Bass')&&result.pdf>=1,JSON.stringify(result));
  console.log('PASS isolated drafts, lossless captured page, final GP restore, 135 BPM, direct apply',result);
  assert.deepEqual(errors,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
