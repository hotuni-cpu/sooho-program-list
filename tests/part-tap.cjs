// Shared parts after editing the current GP. Offline only.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST;
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={neLoad,neVisibleMeasures,neScale,guestKeys,S,AT,NE,NEB,sharedPartSelections,neMode,neBarStruct,LAST,gpExportBytes,loadScore};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const hz of ['0','1']){const c=await b.newContext({hasTouch:true,viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist?dist+'/alphaTab.min.js':root+'/alphatab-sooho.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'1'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,380))});
  p.on('console',m=>{if(m.type()==='warning'&&/파트 보기|마디 고치기/.test(m.text()))console.log(m.text())});
  await p.evaluate(async cached=>{
    const {S,AT,LAST,loadScore,gpExportBytes}=T;
    const make=(name,inst)=>AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "'+name+'" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument '+inst+' '+Array(6).fill(':4 3.3 3.3 3.3 3.3').join(' | '),S.api.settings);
    const hzDrum=cached;const bass=make('Bass',33),other=hzDrum?AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Drum" \\staff {score} \\instrument percussion '+Array(6).fill(":4 42 42 42 42").join(" | "),S.api.settings):make("Guitar",27),file='Test(베이스).gp';
    const gp=new Blob([gpExportBytes(true,other).bytes]);
    await LAST.putKey('partgp:other',{at:55,gp});
    S.curFiles=[new File([gpExportBytes(true,bass).bytes],file)];
    S.shItem={id:'bass',fileName:file,songFolder:'Test'};
    S.allPartsFile=S.curFiles[0];
    const selection={others:[{id:'other',at:55,title:cached?"Test(드럼)":"Test(일렉기타 1)",gp:true}]};
    if(cached)T.sharedPartSelections.set(S.curFiles[0],selection);
    window.firstParts=[];
    const render=S.api.renderScore;
    S.api.renderScore=function(...args){
      firstParts.push(S.partSheet?.extra.size||0);
      return render.apply(this,args);
    };
    window.__gpvShared.canReadParts=()=>true;
    window.__gpvShared.partGroup=async(link)=>{
      if(link?.id!=='bass')throw Error('missing link');
      if(cached)throw Error('unnecessary second list request');
      await new Promise(r=>setTimeout(r,180));
      return selection;
    };
    localStorage.setItem('gpv.myInst','베이스');
    loadScore(bass,file,false);
  },hz==='1');
  await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length,null,{timeout:6000});
  assert.equal(await p.evaluate(()=>firstParts[0]),1,'first render must include guest instruments');
  const status=()=>p.evaluate(()=>({extra:T.S.partSheet?.extra.size||0,count:T.S.score.tracks.length,bars:T.S.score.masterBars.length,
    mode:localStorage.getItem('gpv.myInst'),link:T.S.shItem?.id,edit:T.NE.on,staff:T.S.systems[0]?.staffs.length}));
  await p.waitForTimeout(700);const before=await status();console.log(before);assert.equal(before.extra,1);assert(before.staff>=2);
  await p.evaluate(()=>T.neMode(true));
  await p.waitForFunction(()=>T.S.layoutReady&&[...T.neVisibleMeasures(0,0)].some(b=>T.guestKeys.has(b.track)),null,{timeout:5000});
  const coords=()=>p.evaluate(()=>{
    const {r,k}=T.neScale();
    return [...T.neVisibleMeasures(0,0)].map(b=>({guest:T.guestKeys.get(b.track),x:r.left+(b.x+b.w*.6)*k,y:r.top+(b.y+b.h/2)*k}));
  });
  const targets=await coords();
  for(const target of targets){
    await p.waitForFunction(()=>T.S.layoutReady);
    const t=(await coords()).find(x=>x.guest===target.guest);
    console.log('tap',t);if(hz==='1')await p.touchscreen.tap(t.x,t.y);else await p.mouse.click(t.x,t.y);
    await p.locator('#nePad').waitFor({state:'visible',timeout:2500});
    assert(!await p.locator('#lyPad').isVisible());
    assert(await p.evaluate(()=>!T.NE.barRange&&T.NE.at?.bi===0));
    await p.keyboard.press("Escape");assert(!await p.locator("#nePad").isVisible());
    if(hz==="1")await p.touchscreen.tap(t.x,t.y);else await p.mouse.click(t.x,t.y);
    await p.locator('#nePad [data-a=lyrics]').click({timeout:2500});
    assert(await p.locator('#lyPad').isVisible());
    await p.locator('#lyPad [data-a=lycancel]').click({timeout:2500});
  }
  assert.equal(await p.evaluate(()=>T.S.score.tracks.length),1);
  if(hz==='0'){
    const xy=await p.evaluate(()=>{
      const b=T.NE.boxes.find(b=>T.guestKeys.has(b.note.beat.voice.bar.staff.track));
      const {r,k}=T.neScale();return [r.left+(b.x+b.w/2)*k,r.top+(b.y+(b.sys?.dy||0)+b.h/2)*k];
    });
    await p.mouse.click(...xy);
    assert(await p.evaluate(()=>T.NE.sel?.fret===3&&!T.NE.barRange&&T.S.score.tracks.length===1));
    await p.keyboard.press('6');
    await p.waitForFunction(()=>T.NE.sel?.fret===6&&!T.NE.pending,null,{timeout:3500});
    const frets=await p.evaluate(()=>{
      const {S,AT,gpExportBytes}=T;
      const read=AT.importer.ScoreLoader.loadScoreFromBytes(gpExportBytes(true).bytes,S.api.settings);
      return read.tracks.map(t=>t.staves[0].bars[0].voices[0].beats[0].notes[0].fret);
    });
    assert.deepEqual(frets,[3,6]);
    await p.keyboard.press('Escape');
    assert(!await p.locator('#nePad').isVisible());
    assert.deepEqual(await p.evaluate(async()=>{
      const {S,AT,neLoad}=T;document.getElementById("btnEditOk").click();
      const original=AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await S.curFiles[0].arrayBuffer()),S.api.settings);
      neLoad(original,S.fileName);
      return original.tracks.map(t=>t.staves[0].bars[0].voices[0].beats[0].notes[0].fret);
    }),[3,6]);
    console.log('guest note edit and export PASS');
  }
  assert.deepEqual(errors,[]);await c.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
