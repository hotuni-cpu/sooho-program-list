// Drum sticking and triangle ride notation after GP reload. Offline only.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,loadScore,applySolfa,captionSource};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const hz of ['0']){const c=await b.newContext({viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q.startsWith('/atfont/'))return r.fulfill({path:root+q});if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'드럼','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'0'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  p.on('pageerror',e=>console.log(e.message));
  await p.evaluate(()=>{
    const D=SoohoDrums,{AT,S}=T,m=D.draft('Test');m.shared=true;
    const bar=Array.from({length:16},(_,k)=>k%2?[]:[42]);
    const ride=Array.from({length:16},(_,k)=>k%4?[]:[51]);
    m.bars=[bar,ride,ride];m.accents=[[4,12]];m.rideTriangles=[[],[0,4,8,12],[]];m.sticking=[{0:'R',2:'L',6:'R',8:'L'}];
    const bytes=D.toGP(m,AT),sc=AT.importer.ScoreLoader.loadScoreFromBytes(bytes,S.api.settings);
    T.loadScore(sc,'Test.gp',false);
  });
  await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length,null,{timeout:5000});
  await p.waitForTimeout(500);
  const data=await p.evaluate(()=>({beats:T.S.score.tracks[0].staves[0].bars[0].voices[0].beats.map(b=>b.lyrics),svg:[...document.querySelectorAll('svg text')].filter(n=>/^[LR]$/.test(n.textContent)).map(n=>[n.textContent,n.getAttribute('x'),n.getAttribute('y')])}));
  assert.deepEqual(data.beats,[['R'],['L'],null,['R'],['L'],null,null,null]);
  assert.equal(data.svg.map(a=>a[0]).join(''),'RLRL');
  assert(data.svg.every((a,i)=>!i||Number(a[1])>Number(data.svg[i-1][1])));
  console.log('PASS drum sticking: GP reload and hidden lyrics');

  const exported=await p.evaluate(()=>{
    const sc=T.AT.importer.ScoreLoader.loadScoreFromBytes(window.__gpvGpSrc.exp(),T.S.api.settings);
    const bars=sc.tracks[0].staves[0].bars, beats=bars[0].voices[0].beats;
    return [beats.filter(b=>b.notes.some(n=>n.accentuated===T.AT.model.AccentuationType.Normal)).map(b=>b.displayStart/240),
      beats.map(b=>b.lyrics?.[0]||'').join(''),bars[1].voices[0].beats.filter(b=>sc.tracks[0].percussionArticulations[b.notes[0].percussionArticulation].noteHeadDefault===T.AT.model.MusicFontSymbol.NoteheadTriangleUpBlack).length];
  });
  assert.deepEqual(exported,[[4,12],'RLRL',4]);
  const kit=await p.evaluate(()=>{
    const t=T.S.score.tracks[0];
    return t.staves[0].bars.map(b=>b.voices[0].beats.map(bt=>{
      const art=t.percussionArticulations[bt.notes[0].percussionArticulation];
      return [art.outputMidiNumber,art.noteHeadDefault===T.AT.model.MusicFontSymbol.NoteheadTriangleUpBlack,art.staffLine];
    }));
  });
  assert.deepEqual(kit[1],Array(4).fill([51,true,-1]));
  assert(kit[0].every(([id,triangle])=>id===42&&!triangle));
  assert(kit[2].every(([id,triangle])=>id===51&&!triangle));
  console.log('PASS triangle ride, normal ride and hi-hat');
  const mixed=await p.evaluate(()=>{
    const {AT,S,applySolfa,captionSource}=T;
    localStorage.setItem('gpv.lyricOn','1');
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 100 . \\track "Guitar" \\staff {tabs} :4 1.3 2.3 3.3 4.3 | :1 1.3 | :1 2.3',S.api.settings);
    const drum=AT.importer.ScoreLoader.loadScoreFromBytes(window.__gpvGpSrc.exp(),S.api.settings).tracks[0];
    sc.addTrack(drum);
    S.trackIndex=0;
    applySolfa(sc);
    const bs=sc.tracks[0].staves[0].bars[0].voices[0].beats;
    const result=[captionSource(sc),bs.some(b=>b.lyrics?.some(w=>/[LR]$/.test(w)))];
    bs[0].__ly=['R'];applySolfa(sc);
    return [...result,captionSource(sc),drum.staves[0].bars[0].voices[0].beats.map(b=>b.lyrics?.[0]||'').join('')];
  });
  assert.deepEqual(mixed,[-1,false,0,'RLRL']);
  console.log('PASS drum hands excluded from captions, literal guitar lyric retained');
  await c.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});