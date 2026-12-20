const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:1240,height:850},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
   .replace('    createApi();','    createApi();\n    window.testPart={S,AT,AUX,loadScore,zipList,saveAsGp};')
   .replace('    S.makeLyricSheet=owner=>','    S.combineForTest=sharedSheet; S.makeLyricSheet=owner=>')
   .replace('restoreLast().then(ok =>','if(sessionStorage.testRestore) restoreLast().then(ok =>')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});
  });
  await page.route('https://ntfy.sh/**',r=>r.abort());
  await page.addInitScript(()=>Object.assign(localStorage,{'gpv.myInst':sessionStorage.mobileRestart?'드럼':'모든 파트','gpv.hzAll':'0','gpv.hzOne':'0','gpv.phoneHere':'1','gpv.phone':sessionStorage.mobileRestart?'phone':'pc'}));
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>console.log(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('resource'))console.log(m.text().slice(0,180))});
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const read=tex=>AT.importer.ScoreLoader.loadAlphaTex('\\tempo 108 . '+tex,S.api.settings);
    const sc=read('\\track "베이스" \\instrument 33 \\tuning G2 D2 A1 E1 3.2.1 | 5.1.1 \\track "일렉기타 1" \\instrument 29 7.2.1 | 9.1.1');
    sc.title='인사';
    loadScore(sc,'인사(베이스).gp',false);
    window.extra=read('\\track "일렉기타 2" \\instrument 28 2.2.1 | 4.1.1');
    window.showSaveFilePicker=undefined;
  });
  await page.waitForFunction(()=>testPart.S.layoutReady);
  const downloads=[];
  page.on('download',d=>downloads.push(d.suggestedFilename()));
  async function save(mode,i,expected){
    await page.evaluate(([mode,i])=>{
      const {S,AT,AUX}=testPart;
      S.trackIndex=i;localStorage.setItem('gpv.myInst',mode);
      AUX.name='음원.mp3';AUX.bytes=new Uint8Array([1,2,3]);AUX.stemKey='stem';
      S.score.backingTrack={rawAudioFile:AUX.bytes};
      if(mode==='모든 파트')S.partSheet=S.combineForTest(S.score,null,[{row:{name:'일렉기타 2'},score:extra}]);
    },[mode,i]);
    await page.locator('#btnSaveGp').evaluate(b=>b.click());
    assert.ok((await page.locator('#saveMenu [data-k=gp]').textContent()).includes(mode));
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#saveMenu [data-k=gp]')]);
    assert.equal(file.suggestedFilename(),'인사('+mode+').gp');
    const out=await page.evaluate(arr=>{
      const {S,AT,zipList}=testPart,b=new Uint8Array(arr);
      const sc=AT.importer.ScoreLoader.loadScoreFromBytes(b,S.api.settings);
      return [sc.tracks.map(t=>[t.name,t.playbackInfo.program,t.staves[0].bars[0].voices[0].beats[0].notes[0]?.fret]),sc.masterBars.length,
        !!sc.backingTrack,zipList(b).filter(x=>/audio|\.mp3|\.wav|\.ogg/i.test(x.name)).map(x=>x.name),
        S.score.tracks.map(t=>t.index),S.score.backingTrack.rawAudioFile.length];
    },Array.from(fs.readFileSync(await file.path())));
    out[0].sort((a,b)=>a[0].localeCompare(b[0]));expected.sort((a,b)=>a[0].localeCompare(b[0]));
    assert.deepEqual(out,[expected,2,false,[],[0,1],3]);
  }
  const programs=await page.evaluate(()=>testPart.S.score.tracks.map(t=>t.playbackInfo.program));
  const bass=['베이스',programs[0],3],guitar=['일렉기타 1',programs[1],7];
  await save('일렉기타 1',1,[guitar]);
  await save('베이스',0,[bass]);
  await save('모든 파트',0,[guitar,['일렉기타 2',28,2],bass]);
  const picked=await page.evaluate(async()=>{
    const {S,AT,saveAsGp}=testPart, result=[];
    window.showSaveFilePicker=async({suggestedName:name})=>({name,createWritable:async()=>({
      write:async blob=>{
        const b=new Uint8Array(await blob.arrayBuffer());
        const sc=AT.importer.ScoreLoader.loadScoreFromBytes(b,S.api.settings);
        result.push([name,sc.tracks.map(t=>t.name),!!sc.backingTrack]);
      },close:async()=>{}
    })});
    S.partsReading=()=>true;await saveAsGp();
    localStorage.setItem('gpv.myInst','일렉기타 1');S.trackIndex=1;
    await saveAsGp();
    return result;
  });
  assert.deepEqual(picked,[['인사(일렉기타 1).gp',['일렉기타 1'],false]]);
  assert.equal(downloads.length,3);
  assert.deepEqual(errors,[]);
  console.log('PASS',downloads);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
