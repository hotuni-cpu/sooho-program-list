// Eighth-note spacing, shared beats and bar/line navigation. Local assets only.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,entries,NE,loadScore};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const hz of ['0','1']){const c=await b.newContext({viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'1'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  const notes = ':8 5.3 5.3 5.3 5.3 7.3 7.3 7.3 7.3';
  await p.evaluate(notes=>{
    const sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(10).fill(notes).join(' | '),T.S.api.settings);
    for(const bar of sc.tracks[0].staves[0].bars)bar.voices[0].beats.forEach((b,i)=>b.lyrics=[i===3?'long syllable':'La']);
    T.loadScore(sc,'test.gp',false);
  },notes);
  await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length);await p.waitForTimeout(600);
  const data=await p.evaluate(()=>{
    const sys=T.S.api.boundsLookup.staffSystems;
    return {lines:T.S.systems.map(s=>s.bars),xs:sys.flatMap(s=>s.bars).map(m=>m.bars[0].beats.map(b=>b.onNotesX)),len:T.entries().length};
  });
  for(const xs of data.xs){
    assert.equal(xs.length,8);
    const d=(xs[7]-xs[0])/7;
    assert(d>0&&xs.every((x,i)=>Math.abs(x-xs[0]-i*d)<0.01),JSON.stringify(xs));
  }
  for(const edit of [false,true]){
    await p.evaluate(edit=>{T.S.lastTick=T.entries()[0].start; T.NE.on=edit; T.NE.at=edit?{bi:0,bx:2,str:3}:null;},edit);
    for(const [key,expected] of [['ArrowRight',1],['PageDown',5],['PageDown',9],['PageUp',5],['ArrowLeft',4],['PageUp',0],['PageUp',0]]){
      const actual=await p.evaluate(({key,edit})=>{
        document.body.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
        return edit?T.NE.at.bi:T.entries().findIndex(e=>e.start===T.S.lastTick);
      },{key,edit});
      assert.equal(actual,expected,JSON.stringify({hz,edit,key,actual,expected}));
    }
  }
  await p.evaluate(notes=>{
    T.NE.at=null;T.NE.on=false;
    localStorage.setItem('gpv.myInst','모든 파트');
    const sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+notes+' \\track "Electric 1" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 :4 3.3 :16 3.3 3.3 3.3 3.3 :4 3.3 3.3',T.S.api.settings);
    T.loadScore(sc,'two.gp',false);
  },notes);
  await p.waitForTimeout(800);
  const ys=await p.evaluate(()=>T.S.api.boundsLookup.staffSystems[0].bars[0].bars.map(b=>b.beats.map(x=>x.onNotesX)));
  const eight=ys.find(a=>a.length===8),mixed=ys.find(a=>a.length===7);
  assert(eight&&mixed&&[0,1,3,5,6].every((k,i)=>Math.abs(mixed[k]-eight[[0,2,3,4,6][i]])<0.01));
  assert(eight.every((x,i)=>Math.abs(x-eight[0]-i*(eight[7]-eight[0])/7)<0.01));
  console.log('PASS',hz==='1'?'horizontal':'page');
  await c.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});