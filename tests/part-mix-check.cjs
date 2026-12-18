const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:960,height:1200},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
   .replace('    createApi();','    createApi();\n    window.testPart={S,AT,AUX,effectiveVolume,loadScore,instSongKey,soundFontBytes};')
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
  const reopen=file=>page.evaluate(file=>{
    const {S,AT,loadScore}=testPart;
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 136 . '+
      '\\track "일렉기타 2" \\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+Array(8).fill(':4 7.3 6.2 5.1 4.2').join(' | ')+
      ' \\track "보컬" \\staff {score} \\tuning piano \\instrument 53 '+Array(8).fill(':4 C4 D4 E4 F4').join(' | ')+
      ' \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(8).fill(':4 5.3 6.2 5.1 4.2').join(' | '),S.api.settings);
    loadScore(sc,file,false);
  },file);
  await reopen('combined.gp');
  await page.waitForFunction(()=>testPart.S.layoutReady && testPart.S.systems?.[0]?.staffs?.length>=3);
  page.setDefaultTimeout(4000);
  const hit=page.locator('#partHits .part-hit'),menu=page.locator('#partMix[open]');
  const action=k=>menu.locator('[data-do="'+k+'"]').click();
  const close=async()=>{await action('close');await menu.waitFor({state:'hidden'});};
  const name=async n=>{await menu.waitFor();assert.equal(await menu.locator('strong').textContent(),n);};
  const state=()=>page.evaluate(()=>testPart.S.tracks.map(t=>[t.mute,t.solo,t.volume]));
  assert.ok(await page.evaluate(()=>{
    const {S}=testPart;
    return [...document.querySelectorAll("#partHits button")].every((b,i)=>b.offsetWidth<S.systems[Math.floor(i/3)].staffs[i%3].firstInk);
  }));
  await hit.nth(1).click({position:{x:5,y:30}});
  await name('일렉기타 2');
  // 악보 순서와 트랙 순서가 다르다. 메뉴를 연 파트의 음색만 바뀌어야 한다.
  const programs=()=>page.evaluate(()=>testPart.S.score.tracks.map(t=>t.playbackInfo.program));
  const sample=()=>page.evaluate(()=>{
    const {S,AT,soundFontBytes}=testPart, M=AT.midi, midi=new M.MidiFile();
    const gen=new M.MidiFileGenerator(S.score,S.api.settings,new M.AlphaSynthMidiFileHandler(midi));
    gen.generate();
    const opts=new AT.synth.AudioExportOptions();
    opts.soundFonts=[soundFontBytes()];opts.metronomeVolume=0;
    S.score.tracks.forEach((t,i)=>{
      for(const ch of [t.playbackInfo.primaryChannel,t.playbackInfo.secondaryChannel])opts.trackVolume.set(ch,i===0?1:0);
    });
    const audio=AT.synth.AlphaSynth.prototype.exportAudio.call({},opts,midi,[],new Map());
    const samples=audio.render(450).samples;
    return Array.from({length:10},(_,j)=>{
      const n=Math.floor(samples.length/10);
      return samples.subarray(n*j,n*(j+1)).reduce((a,v)=>a+v*v,0)/n;
    });
  });
  const before=await programs(), tone=menu.locator('[data-do=tone] b');
  const pick=c=>menu.locator('.inst-pop-list button[data-c="'+c+'"]').click();
  const current=()=>menu.locator('.inst-pop-list [aria-pressed=true]').getAttribute('data-c');
  await action('tone');
  assert.equal(await current(),'5008');
  await pick(25);
  assert.match(await tone.textContent(),/스틸/);
  const steel=await sample();
  assert.deepEqual(await programs(),[25,...before.slice(1)]);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(testPart.instSongKey()))[0]),25);
  await action('tone');assert.equal(await current(),'25');
  await action('return');assert.deepEqual(await programs(),[25,...before.slice(1)]);
  await action('mute');
  assert.deepEqual((await state()).map(t=>t[0]),[true,false,false]);
  await action('solo');
  assert.deepEqual((await state())[0],[false,true,1]);
  await menu.locator('[aria-label="악기 볼륨"]').fill('75');
  assert.equal((await state())[0][2],.75);
  await close();
  await hit.nth(0).click({position:{x:39,y:25}});
  await name('보컬');await close();
  await hit.nth(1).click({position:{x:39,y:30}});
  await name('일렉기타 2');
  assert.match(await tone.textContent(),/스틸/);
  await action('tone');await action('original');
  assert.deepEqual(await programs(),[27,...before.slice(1)]);
  assert.match(await tone.textContent(),/원래 악기/);
  assert.deepEqual((await state())[0],[false,true,.75]);
  await action('remove');await action('back');await action('remove');await action('drop');
  await page.waitForFunction(()=>testPart.S.layoutReady && !document.querySelector('[aria-label="일렉기타 2 소리와 악기 설정"]'),null,{timeout:4000});
  assert.equal(await hit.count(),4);
  assert.equal(await page.evaluate(()=>testPart.effectiveVolume(0)),0);
  assert.ok(await page.evaluate(()=>testPart.effectiveVolume(1)>0));
  // 새 트랙 객체, 다른 곡, 새로고침을 거쳐도 뺀 악기와 재생 상태가 함께 유지된다.
  const checkOmission=async removed=>{
    await page.waitForFunction(removed=>testPart.S.layoutReady &&
      !!document.querySelector('[aria-label="일렉기타 2 소리와 악기 설정"]')!==removed,removed);
    assert.equal(await page.evaluate(()=>testPart.effectiveVolume(0)===0),removed);
    assert.equal(await page.evaluate(()=>!document.querySelector('#restoreParts').hidden),removed);
  };
  await reopen('other.gp');await checkOmission(false);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  await reopen('combined.gp');await checkOmission(true);
  await page.evaluate(()=>document.querySelector('#restoreParts').click());
  await page.waitForFunction(()=>testPart.S.layoutReady && document.querySelector('[aria-label="일렉기타 2 소리와 악기 설정"]'),null,{timeout:4000});
  await reopen('combined.gp');await checkOmission(false);
  console.log('PASS part omission, reload, other song and restore');
  await page.evaluate(()=>{testPart.S.hasAudio=true;testPart.S.sound="mix";});
  await hit.nth(2).tap({position:{x:38,y:25}});
  await name('베이스');
  await action('tone');
  assert.equal(await menu.locator('[data-c="25"]').count(),0);
  assert.equal(await menu.locator('[data-c="33"]').count(),1);
  await action('return');
  await menu.locator('[aria-label="음원 볼륨"]').fill('65');
  assert.equal(await page.evaluate(()=>testPart.S.vol.audio),.65);
  assert.equal(await menu.locator('output').first().textContent(),'65%');
  await close();
  await page.evaluate(()=>{testPart.S.hasAudio=false;testPart.S.sound="midi";});
  await page.locator('#btnHz').click();
  await page.waitForFunction(()=>testPart.S.hz && testPart.S.layoutReady);
  await page.waitForTimeout(300);
  await hit.nth(1).tap({position:{x:32,y:22}});await name('일렉기타 2');
  await menu.locator('[data-do=tone]').tap();await pick(24);
  assert.deepEqual(await programs(),[24,...before.slice(1)]);
  assert.match(await tone.textContent(),/나일론/);
  const nylon=await sample();
  assert.ok(Math.max(...steel)>0 && Math.max(...nylon)>0);
  assert.notDeepEqual(steel,nylon);
  console.log('PASS selected track sound, original, bass options, single-line touch');
  await close();
  const pos=await hit.nth(1).boundingBox();
  await page.mouse.move(pos.x+30,pos.y+23);await page.mouse.down();await page.mouse.move(pos.x+5,pos.y+23,{steps:5});await page.mouse.up();
  assert.equal(await menu.count(),0);
  console.log('PASS touch and horizontal');
  assert.deepEqual(errors,[]);
  // 모의 음원에서 해당 악기만 빠지고 마스터와 다른 악기는 유지된다.
  await page.evaluate(()=>{
    const {S,AUX}=testPart;
    S.hasAudio=true; S.sound='mix';
    AUX.name='local.wav';AUX.bytes=new Uint8Array(2);AUX.stem={key:'local'};
    AUX.mix={g:{guitar:1,bass:1},m:{},s:{}};
    window.StemEngine={isPlainMix:m=>!m.m.guitar,SOURCES:['guitar','bass'],PRESETS:[],SHORT:{guitar:'기타',bass:'베이스'},
      effGains:m=>({guitar:m.m.guitar?0:1,bass:m.m.bass?0:1}),setMix:()=>{}};
  });
  for(const off of [true,false]){
    await hit.nth(1).tap({position:{x:34,y:24}});
    await name('일렉기타 2');
    await action('remove');await action('stem');
    await menu.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>[testPart.AUX.mix.m.guitar,!!testPart.AUX.mix.m.bass,testPart.S.vol.audio]),[off,false,.65]);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS stem toggle');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
