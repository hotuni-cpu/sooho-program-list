const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),engine=process.env.AT_DIST?path.join(process.env.AT_DIST,'alphaTab.min.js'):path.join(root,'alphatab-sooho.js');
const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
  .replace('    createApi();','    createApi(); window.T={S,AT,LAST,WORK,CLOUD,openFiles,workSnap,workTouch,workPush,workCheckpoint,workDev,workBase,neHash,auxKey,NE,ENS,savePos,viewBar};')
  .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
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
     if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:engine,headers});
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
   // The former cross-device snapshot included edit buffers, audio and GP.
   // The new contract is a visit record, even when an audio attachment exists.
   const doc=await a.evaluate(async()=>{
     const {S,WORK,CLOUD,LAST,auxKey,workTouch,workPush}=T;
     await LAST.putKey(auxKey(S.fileName,S.score),{name:'click.mp3',type:'audio/mpeg',blob:new Blob(['sound']),sync:{off:0}});
     WORK.ready=true;WORK.db=CLOUD.db;
     WORK.ref={get:async()=>({exists:false}),set:async d=>window.saved=d};
     workTouch('file');clearTimeout(WORK.timer);
     await workPush();
     return window.saved;
   });
   assert.deepEqual(Object.keys(doc).sort(),['at','dev','done','gpAt','id','k','name','v']);
   assert.equal(doc.name,'서울(베이스).gp');
   assert.equal(doc.done,0);
   const other={...doc,at:Date.now()+10000};
   await send(b,other);
   assert.equal(await b.locator('#viewAsk:visible').count(),0);
   await b.evaluate(d=>{
     const {CLOUD,WORK}=T;
     CLOUD.ready=Promise.resolve(true);CLOUD.uid=WORK.owner='test';
     WORK.db=CLOUD.db={};WORK.ref={get:async()=>({exists:true,data:()=>d})};
   },other);
   await b.click('#btnOpen');
   await b.click('#libResumeVisit');
   await b.getByRole('button',{name:'현재 악보 유지',exact:true}).click();
   await send(b,other);
   assert.equal(await b.evaluate(()=>T.S.fileName),'거제(베이스).gp');
   assert.equal(await b.locator('#viewAsk:visible').count(),0);
   assert.equal(reads.length,0);
   console.log('PASS metadata-only handoff and explicit File > Resume without unsolicited prompts');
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
