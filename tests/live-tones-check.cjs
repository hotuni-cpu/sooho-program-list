const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:360,height:760},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const errors=[],kits=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
   .replace('    createApi();','    createApi();\n    window.testPart={S,AT,AUX,effectiveVolume,loadScore,instSongKey,soundFontBytes,bmFetch,liveSample,openPartMix,instPopOpen,synthKeyNow,listen:()=>listenSource?.buffer?.length};')
   .replace('restoreLast().then(ok =>','if(sessionStorage.testRestore) restoreLast().then(ok =>')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(u.hostname==='test.invalid'&&/^\/drum-kits\/\d\d\.txt$/.test(p)){
     kits.push(p);return r.fulfill({path:root+p});
   }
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
  await page.addScriptTag({path:path.join(root,'drum-score.js')});
  const load=async(file,voice=false,raw=false)=>{
    await page.evaluate(({file,voice,raw})=>{
      const {S,AT,loadScore}=testPart,cfg=S.api.settings,loader=AT.importer.ScoreLoader;
      if(voice){
        loadScore(loader.loadAlphaTex('\\tempo 100 . \\track "보컬" \\staff {score} \\tuning piano \\instrument 53 :1 C4 | D4.1',cfg),file,false);
        return;
      }
      const d=SoohoDrums.draft('드럼');
      const notes=[36,38,38,37,42,92,46,44,50,48,45,49,51,53,56];
      d.bars=[Array.from({length:16},(_,j)=>j<notes.length?[notes[j]]:[])];
      const sc=loader.loadScoreFromBytes(SoohoDrums.toGP(d,AT),cfg);
      const t=sc.tracks[0];
      for(const b of t.staves[0].bars[0].voices[0].beats)if(b.displayStart===480)b.notes[0].percussionArticulation=t.percussionArticulations.findIndex(a=>a.id===91);
      if(raw){
        for(const bar of t.staves[0].bars)for(const v of bar.voices)for(const b of v.beats)
          for(const n of b.notes)n.percussionArticulation=t.percussionArticulations[n.percussionArticulation].id;
        t.percussionArticulations=[];
      }
      loadScore(sc,file,false);
    },{file,voice,raw});
    await page.waitForFunction(()=>testPart.S.layoutReady);
  };
  const open=async()=>{
    await page.evaluate(()=>testPart.openPartMix(testPart.S.score.tracks[0],testPart.S.score.tracks[0].name));
    await page.click('#partMix [data-do=tone]');
  };
  const close=()=>page.click('#partMix [data-do=close]');
  const notes=()=>page.evaluate(()=>{
    const {S,AT}=testPart,midi=new AT.midi.MidiFile(),t=S.score.tracks[0],old=t.percussionArticulations;
    new AT.midi.MidiFileGenerator(S.score,S.api.settings,new AT.midi.AlphaSynthMidiFileHandler(midi)).generate();
    if(old!==t.percussionArticulations)throw Error('원본 악기 목록 변경');
    return midi.events.filter(e=>e.type===128).map(e=>e.noteKey);
  });
  const sounds=async n=>{
    const values=await page.evaluate(()=>{
      return Array.from(document.querySelectorAll('#partMix [data-listen]'),b=>{
        const a=testPart.liveSample(+b.dataset.listen);
        return a.reduce((s,x)=>s+x*x,0);
      });
    });
    assert.equal(new Set(values).size,n);
    assert.equal(values.length,n);
    assert.ok(values.every(x=>Number.isFinite(x)&&x>0.01));
  };
  await load('drum.gp');
  const orig=await notes(),desired=[90,93,95,96,98,99,100,101,102,112,104,106,108,109,56];
  await open();await sounds(20);
  assert.equal(await page.locator('#partMix details').count(),8);
  assert.equal(kits.length,0);
  assert.equal(await page.locator('#partMix .kit-picker option').count(),20);
  await page.click('#partMix [data-groove]');
  await page.waitForFunction(()=>testPart.listen()>90000);
  assert.deepEqual(await notes(),orig);
  const signatures=new Set();
  for(let id=1;id<=20;id++){
    await page.selectOption('#partMix .kit-picker',String(id));
    await page.click('#partMix [data-kit=apply]');
    await page.waitForFunction(i=>testPart.S.tracks[0].drumTones.kit===i,id);
    assert.equal(kits.length,id);
    const check=await page.evaluate(async id=>{
      const {S,AT,soundFontBytes,bmFetch,liveSample}=testPart,m=new AT.midi.MidiFile();
      const f=await bmFetch('drum-kits/'+String(id).padStart(2,'0'));
      const preview=liveSample(0,id,f);
      const t=S.score.tracks[0],before=t.playbackInfo.program;
      new AT.midi.MidiFileGenerator(S.score,S.api.settings,new AT.midi.AlphaSynthMidiFileHandler(m)).generate();
      const opt=new AT.synth.AudioExportOptions();
      opt.soundFonts=[soundFontBytes(),f];opt.sampleRate=44100;opt.metronomeVolume=0;opt.useSyncPoints=false;
      const pcm=AT.synth.AlphaSynth.prototype.exportAudio.call({},opt,m,[],new Map()).render(2450).samples;
      return [before===t.playbackInfo.program,preview.reduce((s,x)=>s+x*x,0),pcm.reduce((s,x)=>s+x*x,0),preview.reduce((s,x)=>Math.max(s,Math.abs(x)),0)];
    },id);
    assert.ok(check[0]&&check[1]>0&&check[2]>0,JSON.stringify(check));
    assert.ok(check[3]>0&&check[3]<1);
    signatures.add(check[2]);
  }
  assert.equal(signatures.size,20);
  await close();await load('other.gp');await load('drum.gp');
  assert.equal(await page.evaluate(()=>testPart.S.tracks[0].drumTones.kit),20);
  await open();
  assert.equal(await page.inputValue('#partMix .kit-picker'),'20');
  assert.ok(await page.locator('#partMix').evaluate(m=>m.scrollWidth<=m.clientWidth));
  await page.click('#partMix [data-family="스네어"] summary');
  await page.click('#partMix [data-drum="94"]');
  assert.equal((await notes())[1],94);
  assert.equal(await page.evaluate(()=>testPart.S.tracks[0].drumTones.kit),20);
  await page.click('#partMix [data-family="스네어"] summary');
  await page.click('#partMix [data-kit=live]');
  assert.deepEqual(await notes(),desired);
  await page.click('#partMix [data-family="스네어"] summary');
  await page.click('#partMix [data-listen="94"]');
  await page.waitForFunction(()=>testPart.listen()>0);
  assert.deepEqual(await notes(),desired);
  await page.click('#partMix [data-drum="94"]');
  desired[1]=94;
  assert.deepEqual(await notes(),desired);
  await close();
  await load('other.gp');assert.deepEqual(await notes(),orig);
  await load('drum.gp');assert.deepEqual(await notes(),desired);
  await page.evaluate(()=>testPart.instPopOpen(0));
  await page.click('#instPop [data-kit=reset]');assert.deepEqual(await notes(),orig);
  await page.click('#instPop .inst-pop-head button');
  await load('raw.gp',false,true);await open();await page.click('#partMix [data-kit=live]');
  desired[1]=93;assert.deepEqual(await notes(),desired);await close();
  await load('voice.gp',true);await open();await sounds(6);
  assert.ok(await page.locator('#partMix [data-c="6000"]').isVisible());
  assert.ok(await page.locator('#partMix').evaluate(m=>m.scrollWidth<=m.clientWidth));
  await page.click('#partMix [data-listen="6005"]');
  await page.waitForFunction(()=>testPart.listen()>0);
  const pb=()=>page.evaluate(()=>{
    const {S,AT,soundFontBytes}=testPart,t=S.score.tracks[0],m=new AT.midi.MidiFile();
    new AT.midi.MidiFileGenerator(S.score,S.api.settings,new AT.midi.AlphaSynthMidiFileHandler(m)).generate();
    const o=new AT.synth.AudioExportOptions();o.soundFonts=[soundFontBytes()];o.metronomeVolume=0;o.useSyncPoints=false;
    const a=AT.synth.AlphaSynth.prototype.exportAudio.call({},o,m,[],new Map()).render(1800).samples;
    if(a.slice(-8000).reduce((s,x)=>s+x*x,0)<0.001)throw Error('긴 음 끊김');
    return [t.playbackInfo.program,t.playbackInfo.bank,a.reduce((s,x)=>s+x*x,0)];
  });
  const outputs=new Set();
  for(let j=0;j<6;j++){
    if(j)await page.click('#partMix [data-do=tone]');
    await page.click('#partMix [data-c="'+(6000+j)+'"]');
    const [p,b,r]=await pb();assert.deepEqual([p,b],[52+j%3,6+Math.floor(j/3)]);outputs.add(r);
  }
  assert.equal(outputs.size,6);await close();
  await load('voice.gp',true);assert.deepEqual((await pb()).slice(0,2),[54,7]);
  assert.deepEqual(errors,[]);
  console.log('PASS 20 acoustic kits, 20 drums, 6 singing vowels, audition, GP + raw, kit reset, per-song settings');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
