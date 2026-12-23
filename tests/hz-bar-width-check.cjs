// 한 줄 보기: 쉬는 마디도 세로 보기만큼 길고 가사가 다 들어가는지, 음이 많은 마디는 줄지 않는지, 악보 값은 그대로인지. 바깥 통신 없음.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,loadScore,gpExportBytes,compactEmptyBars,beatWords};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']}),res={};
 for(const hz of ['0','1']){const c=await b.newContext({viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'1'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  await p.evaluate(()=>{const n=':16 '+Array(16).fill('3.3').join(' '),sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+[n,':4 3.3 3.3 3.3 3.3',':1 r',':1 r',':1 r',':1 r',n,':1 r'].join(' | '),T.S.api.settings);
   ['추억들을 얘기하는','영화처럼','살고 싶었지만 다시는 생각하기 싫은','기억들에'].forEach((t,i)=>{sc.tracks[0].staves[0].bars[2+i].voices[0].beats[0].lyrics=[t];});T.loadScore(sc,'시험.gp',false);});
  await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length);await p.waitForTimeout(700);
  res[hz]=await p.evaluate(()=>{const sc=T.S.score;return {w:T.S.api.boundsLookup.staffSystems.flatMap(s=>s.bars).map(x=>Math.round(x.realBounds.w)),dw:[...sc.masterBars.map(m=>m.displayWidth),...sc.tracks[0].staves[0].bars.map(x=>x.displayWidth)].every(x=>!(x>0))};});
  await p.evaluate(()=>{
    for(const id of ['Ly','Ch']){
      const sw=document.getElementById('sw'+id+'Color'), pal=document.getElementById(id.toLowerCase()+'Pal');
      if(!pal.hidden) throw Error('palette open');
      sw.click();if(pal.hidden) throw Error('palette closed');sw.click();
    }
    const {S,AT,gpExportBytes,compactEmptyBars,beatWords}=T;
    const sc=S.score;
    if(sc.masterBars.length!==7)throw Error('empty GP tail');
    const reload=AT.importer.ScoreLoader.loadScoreFromBytes(gpExportBytes(true).bytes,S.api.settings);
    if(reload.masterBars.length!==7)throw Error('GP reload');
    const multi=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "A" :1 3.3 | r | r | r | 2.3 | r \\track "B" :1 r | 1.3 | r | r | r | r',S.api.settings);
    multi.tracks[0].staves[0].bars[3].voices[0].beats[0].lyrics=['가사만'];
    if(compactEmptyBars(multi)!==2)throw Error('all parts');
    const gp=AT.importer.ScoreLoader.loadScoreFromBytes(gpExportBytes(true,multi).bytes,S.api.settings);
    if(gp.masterBars.length!==4 || !T.beatWords(gp.tracks[0].staves[0].bars[2].voices[0].beats[0]).includes('가사만') ||
       gp.tracks[1].staves[0].bars[1].voices[0].beats[0].notes.length!==1 ||
       gp.tracks[0].staves[0].bars[3].voices[0].beats[0].notes[0].fret!==2)throw Error('multi GP reload');
    const D=window.SoohoDrums,m=D.draft('Drums',6);
    m.bars=[8,0,16,12,8,0].map(n=>Array.from({length:16},(_,i)=>i===0&&n?[36,42]:i<n&&i%2===0?[42]:n===12&&i===5?[38]:[]));
    const drums=AT.importer.ScoreLoader.loadScoreFromBytes(D.toGP(m,AT),S.api.settings);
    localStorage.setItem('gpv.myInst','드럼');
    T.loadScore(drums,'드럼.gp',false);
  });
  await p.waitForTimeout(800);
  const drum=await p.evaluate(()=>({n:T.S.score.masterBars.length,w:T.S.api.boundsLookup.staffSystems.flatMap(s=>s.bars).map(x=>Math.round(x.realBounds.w))}));
  console.log('drum',hz,drum);
  assert.equal(drum.n,4);assert.equal(drum.w.length,4);
  // 보통 마디는 같은 길이, 첫 마디는 음자리표 자리만큼 더, 열두 자리를 때리는 마디(셋째)는 더 길게
  if(hz==='1'){assert(Math.abs(drum.w[1]-drum.w[3])<=1);assert(drum.w[0]>drum.w[1]+15&&drum.w[0]<drum.w[1]+60);}
  await p.locator('#btnView').click({timeout:2500});
  await p.locator('#grpPage').evaluate(e=>e.open=true);
  assert(await p.locator('#rngBarLength').isVisible(),'마디 길이 조절바');
  for(const value of hz==='1'?[150,75,100]:[8,6]){
    await p.locator('#rngBarLength').evaluate((el,v)=>{el.value=v;for(const kind of ['input','change'])el.dispatchEvent(new Event(kind,{bubbles:true}));},value);
    await p.waitForFunction(()=>T.S.layoutReady,null,{timeout:5000});
    await p.waitForTimeout(300);
    const w=await p.evaluate(()=>T.S.api.boundsLookup.staffSystems.flatMap(s=>s.bars).map(x=>Math.round(x.realBounds.w)));
    console.log('length',value,w);
    assert.equal(w.length,4);
    if(hz==='1'){const lead=drum.w[0]-drum.w[1];assert(w.every((x,j)=>Math.abs(x-(j?drum.w[j]*value/100:lead+(drum.w[0]-lead)*value/100))<2));}
    else if(value===8)assert(w[1]>drum.w[1]*1.5);
  }
  await c.close();}
 console.log('세로',res[0].w.join(' '));console.log('한 줄',res[1].w.join(' '));
 const w=res[1].w;for(const i of [2,3,4,5])assert(w[i]>=180,(i+1)+'마디 '+w[i]);assert(w[4]>w[3]+60,'긴 가사 마디가 더 길어야 함');assert(w[0]>=w[3]);assert(res[0].dw&&res[1].dw,'악보에 길이 값이 남음');
 console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
