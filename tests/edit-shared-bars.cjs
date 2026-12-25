// Shared parts after editing the current GP. Offline only.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,NE,NEB,sharedPartSelections,neMode,neBarStruct,LAST,gpExportBytes,loadScore};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
 for(const hz of ['0','1']){const c=await b.newContext({viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'1'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  p.on('pageerror',e=>console.error(e.message));
  p.on('console',m=>{if(m.type()==='warning'&&/파트 보기|마디 고치기/.test(m.text()))console.log(m.text())});
  await p.evaluate(async cached=>{
    const {S,AT,LAST,loadScore,gpExportBytes}=T;
    const make=(name,inst)=>AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "'+name+'" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument '+inst+' '+Array(6).fill(':4 3.3 3.3 3.3 3.3').join(' | '),S.api.settings);
    const bass=make('Bass',33),other=make('Guitar',27),file='Test(베이스).gp';
    const gp=new Blob([gpExportBytes(true,other).bytes]);
    await LAST.putKey('partgp:other',{at:55,gp});
    S.curFiles=[new File([gpExportBytes(true,bass).bytes],file)];
    S.shItem={id:'bass',fileName:file,songFolder:'Test'};
    S.allPartsFile=S.curFiles[0];
    const selection={others:[{id:'other',at:55,title:'Test(일렉기타 1)',gp:true}]};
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
  await p.evaluate(async early=>{
    T.neMode(true);T.NE.at={bi:2,bx:0,str:3};
    const done=T.neBarStruct('del');
    if(early)document.getElementById('btnEditOk').click();
    await done;
  },hz==='1');
  await p.waitForFunction(()=>!T.NEB.busy&&T.S.score.masterBars.length===5,null,{timeout:6000});
  if(hz==='0')await p.evaluate(()=>document.getElementById('btnEditOk').click());
  await p.waitForTimeout(1000);
  const after=await status();console.log(after);
  assert.equal(after.edit,false);assert.equal(after.count,1);assert.equal(after.bars,5);
  assert.equal(after.mode,'모든 파트');assert.equal(after.link,'bass');assert.equal(after.extra,1);
  assert.equal(after.staff,before.staff);
  const exported=await p.evaluate(()=>{
    const sc=T.AT.importer.ScoreLoader.loadScoreFromBytes(T.gpExportBytes(true).bytes,T.S.api.settings);
    return [sc.tracks.length,sc.masterBars.length];
  });
  assert.deepEqual(exported,[1,5]);
  await p.evaluate(()=>{
    const {S,AT,loadScore}=T;
    const make=()=>AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . :4 3.3 3.3 3.3 3.3',S.api.settings);
    window.__gpvShared.partGroup=()=>new Promise(resolve=>{window.releaseParts=resolve;});
    S.curFiles=[new File([],'slow.gp')];S.shItem={id:'slow',fileName:'slow.gp'};
    S.allPartsFile=S.curFiles[0];loadScore(make(),'slow.gp',false);
    S.curFiles=[new File([],'next.gp')];S.shItem=null;
    localStorage.setItem('gpv.myInst','베이스');
    loadScore(make(),'next.gp',false);
    releaseParts({others:[{id:'other',at:55,gp:true}]});
  });
  await p.waitForFunction(()=>T.S.fileName==='next.gp'&&T.S.layoutReady&&T.S.score.masterBars.length===1,null,{timeout:5000});
  assert.equal(await p.evaluate(()=>T.S.partSheet?.extra.size||0),0);
  await c.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});