const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
  .replace('    createApi();','    createApi(); window.T={S,AT,LAST,WORK,openFiles,workLocal,workSnap,workTouch,workPush,workCheckpoint,workDev,workBase,neHash,auxKey,NE,ENS,savePos,viewBar};')
  .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const assets=new Map(), reads=[],errors=[];
 async function device(name) {
   const p=await browser.newPage({viewport:{width:950,height:1150},serviceWorkers:'block'});
   p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(m.text().includes('작업 이어 하기')) console.log(m.text().split('\n')[0]);});
   p.setDefaultTimeout(10000);
   await p.addInitScript(()=>{
     window.__gpvNtfyBase='https://test.invalid/blocked'; window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';
     Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':'pc'});
   });
   await p.routeWebSocket('**/*',ws=>ws.close());
   await p.route('**/*',r=>{
     const u=new URL(r.request().url()),q=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
     if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
     if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
     if(q.startsWith('/_blob/')){
       const id=q.split('/').pop();reads.push(id);
       return assets.has(id)?r.fulfill({body:assets.get(id)}):r.fulfill({status:404});
     }
     if(u.hostname==='test.invalid' && /^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))
       return r.fulfill({path:root+q});
     return r.fulfill({status:404,headers});
   });
   await p.route('https://ntfy.sh/**',r=>r.abort());
   await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.T?.S.layoutReady);
   await p.evaluate(name=>{
     const {AT,S,openFiles}=T;
     const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+['보컬','베이스'].map(n=>
       '\\track "'+n+'" \\staff {score} \\tuning piano \\instrument 53 :4 C4 D4 E4 F4 | C4 D4 E4 F4').join(' '),S.api.settings);
     openFiles([new File([new AT.exporter.Gp7Exporter().export(score,S.api.settings)],name)]);
   },name);
   await p.waitForFunction(n=>T.S.fileName===n && T.S.layoutReady,name);
   return p;
 }
 const send=(p,d)=>p.evaluate(d=>T.workSnap({docs:[{data:()=>d}]}),d);
 try{
   const a=await device('서울(베이스).gp'), b=await device('거제(베이스).gp');
   const doc=await a.evaluate(async()=>{
     const {S,WORK,workPush,workTouch,neHash,LAST,auxKey}=T;
     window.assets={};WORK.ready=true;
     WORK.ref={get:async()=>({exists:false}),set:async d=>window.saved=d};
     WORK.A={upload:async blob=>{const id='file'+Object.keys(assets).length;assets[id]=await blob.text();return {id};}};
     localStorage.setItem('gpv.myInstPrev','베이스'); localStorage.setItem('gpv.myInst','모든 파트');
     localStorage.setItem('gpv.hzAll','1'); localStorage.setItem('gpv.lyricSize','1.1');
     localStorage.setItem('gpvne2.title.'+neHash(S.fileName+'|'+S.score.tracks.length),'서울 연습');
     localStorage.setItem('gpvne2.hist.'+neHash(S.fileName+'|'+S.score.tracks.length),'[{"t":1,"bi":0}]');
     window.__gpvAllParts('베이스','모든 파트');
     S.speed=.8;S.lastTick=3840;
     await LAST.putKey(auxKey(S.fileName,S.score),{name:'click.mp3',type:'audio/mpeg',blob:new Blob(['sound']),sync:{off:0,pts:[0,2,4]}});
     workTouch('ne');clearTimeout(WORK.timer);
     await workPush(true);
     return window.saved;
   });
   for (const [key,v] of Object.entries(await a.evaluate(()=>assets)))assets.set(key,v);
   assert(doc?.file?.id && doc?.aux?.id);
   assert.deepEqual([doc.view.part.mode,doc.view.part.prev,doc.view.part.hz,doc.view.pos.tick],['모든 파트','베이스',true,0]);
   // 예전 기기가 중간 위치를 보내도 악보는 첫 마디에서 정지한다.
   doc.view.pos.tick=3840;
   const checkStart=async p=>{
     await p.waitForTimeout(400);
     assert.deepEqual(await p.evaluate(()=>[T.S.lastTick,T.viewBar(),!!T.S.playing,!!T.S.pendingSeek?.play]),[0,1,false,false]);
   };
   const local=()=>b.evaluate(async()=>[T.S.fileName,(await T.LAST.get()).files[0].name,localStorage.getItem('gpv.lyricSize'),localStorage.getItem('gpv.myInst'),T.S.lastTick]);
   // 첫 렌더의 재생 위치 복원이 끝난 다음 비교 기준을 읽는다.
   await b.waitForTimeout(900);
   const start=await local(), dialog=b.locator('#resumeChoice');
   doc.at=Date.now()+1500;
   await send(b,doc);await dialog.waitFor();
   assert.match(await dialog.innerText(),/서울.*gp/);assert.match(await dialog.innerText(),/\d{2}:\d{2}/);
   await send(b,doc);assert.equal(await dialog.count(),1);
   assert.deepEqual(await local(),start);assert.equal(reads.length,0);
   await dialog.getByText('이 기기 그대로').click();
   await send(b,doc);await b.waitForTimeout(300);
   assert.equal(await dialog.count(),0);assert.deepEqual(await local(),start);assert.equal(reads.length,0);
   console.log('PASS decline leaves local GP, position and settings intact, repeated snapshot silent');
   await b.addInitScript(()=>{
     localStorage.setItem('gpv.resumePos','1');
     localStorage.setItem('gpv.lastPos',JSON.stringify({mode:'score',tick:3840,track:0}));
   });
   await b.reload({waitUntil:'domcontentloaded'});
   await b.waitForFunction(()=>window.T?.S.layoutReady && T.S.fileName==='거제(베이스).gp');
   await checkStart(b);
   await send(b,doc);assert.equal(await dialog.count(),0);
   await b.evaluate(()=>{T.S.playing=true;});
   doc.at+=5000;
   await send(b,doc);assert.equal(await dialog.count(),0);
   await b.evaluate(()=>{T.S.playing=false;});
   await dialog.waitFor();await dialog.getByText('이어서 하기').click();
   await b.waitForFunction(()=>!T.WORK.applying && !T.WORK.asking);
   const got=await b.evaluate(async()=>{
     const {S,neHash,LAST,auxKey}=T;
     return [S.fileName,S.speed,S.lastTick,localStorage.getItem('gpv.myInst'),localStorage.getItem('gpv.myInstPrev'),
       S.hzSmooth,localStorage.getItem('gpv.lyricSize'),localStorage.getItem('gpvne2.title.'+neHash(S.fileName+'|'+S.score.tracks.length)),
       localStorage.getItem('gpvne2.hist.'+neHash(S.fileName+'|'+S.score.tracks.length)),
       (await LAST.getKey('workbak'))?.files[0].name,(await LAST.getKey(auxKey(S.fileName,S.score)))?.sync.pts];
   });
   assert.deepEqual(got,[doc.name,.8,0,'모든 파트','베이스',true,'1.1','서울 연습','[{"t":1,"bi":0}]','거제(베이스).gp',[0,2,4]]);
   await checkStart(b);
   assert.equal(await b.evaluate(()=>JSON.parse(localStorage.getItem('gpv.lastPos')).tick),0);
   console.log('PASS local restart and accepted GP start paused at bar 1 with title, speed, sync, parts, options and backup');
   const same=await local();const n=reads.length;
   await send(b,{...doc,at:doc.at+1,dev:await b.evaluate(()=>T.workDev())});
   assert.equal(await dialog.count(),0);
   await send(b,{...doc,at:doc.at+2,fsig:'broken',file:{id:'missing'}});
   await dialog.waitFor();await dialog.getByText('이어서 하기').click();
   await b.waitForFunction(()=>!T.WORK.applying && !T.WORK.asking);
   assert.deepEqual(await local(),same);assert.equal(reads.length,n+1);
   console.log('PASS same-device silent, failed fetch preserves local state');
   // A cached file should reset the cursor too, while keeping the new sync.
   const again={...doc,at:doc.at+3,view:{...doc.view,speed:.9,pos:{...doc.view.pos,tick:1920}},
     aux:{...doc.aux,sync:JSON.stringify({off:.2,pts:[.2,2.2,4.2]})}};
   await b.evaluate(()=>{T.S.lastTick=3840;T.ENS.on=true;});
   await send(b,again);assert.equal(await dialog.count(),0);
   await b.evaluate(()=>{T.ENS.on=false;T.workSnap(T.WORK.pend);});
   await dialog.waitFor();await dialog.getByText('이어서 하기').click();
   await b.waitForFunction(()=>!T.WORK.applying && !T.WORK.asking);
   assert.deepEqual(await b.evaluate(async()=>[T.S.lastTick,T.S.speed,(await T.LAST.getKey(T.auxKey(T.S.fileName,T.S.score))).sync.off]),[0,.9,.2]);
   await checkStart(b);
   assert.equal(reads.length,n+1);
   console.log('PASS no prompt during ensemble, same-file cursor reset and sync restored without downloading audio again');
   const prev=await a.evaluate(()=>{
     T.WORK.ready=false; T.S.lastTick=4800; T.S.speed=.75; T.workTouch('view');
     const pending=JSON.parse(localStorage.getItem('sooho.viewer.unsent.v1'));
     pending.view.pos.tick=4800;
     localStorage.setItem('sooho.viewer.unsent.v1',JSON.stringify(pending));
     return window.saved;
   });
   await a.reload({waitUntil:'domcontentloaded'});
   await a.waitForFunction(()=>window.T?.S.layoutReady && T.S.fileName==='서울(베이스).gp');
   await a.evaluate(prev=>{
     T.WORK.ref={get:async()=>({exists:true,data:()=>prev}),set:async d=>window.resent=d};
     T.WORK.A={upload:async()=>{throw Error('unexpected reupload');}};
     T.workSnap({docs:[{data:()=>prev}]});
   },prev);
   await a.waitForFunction(()=>window.resent);
   assert.deepEqual(await a.evaluate(()=>[resent.view.pos.tick,resent.view.speed,localStorage.getItem('sooho.viewer.unsent.v1')]),[0,.75,null]);
   console.log('PASS interrupted transfer retries saved view on restart and reuses GP and audio');
   const common=await browser.newPage({serviceWorkers:'block'});
   await common.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}));
   await common.goto('https://test.invalid/common');
   await common.evaluate(()=>{
     window.other={dev:'elsewhere',at:Date.now(),name:'다른 작업',meta:JSON.stringify({name:'다른 작업'}),parts:[]};
     window.claude={use:async k=>k==='db'?{doc:()=>({get:async()=>({exists:true,data:()=>other})})}:{id:async()=>'test'}};
   });
   await common.addScriptTag({path:path.join(root,'resume.js')});
   const first=common.evaluate(()=>SoohoResume.load('capture7'));
   await common.getByText('이 기기 그대로').click();
   assert.equal(await first,null);
   assert.equal(await common.evaluate(()=>SoohoResume.load('capture7')),null);
   const next=common.evaluate(()=>SoohoResume.load('mp3tab'));
   await common.getByText('이어서 하기').click();
   assert.equal((await next).meta.name,'다른 작업');
   console.log('PASS capture and MP3 use separate decisions');
   assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
