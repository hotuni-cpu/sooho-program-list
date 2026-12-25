// 악보 크기는 개인 옵션: 처음 100%, 고른 크기는 다른 악보(옵션이 담긴 악보 포함)를 열어도, 껐다 켜도 그대로. AT_DIST=alphaTab dist 폴더
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore};').replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});try{
for(const type of ['phone','tablet','pc']){
 const m=type!=='pc',c=await b.newContext({viewport:type==='phone'?{width:360,height:780}:{width:900,height:1200},isMobile:m,hasTouch:m,serviceWorkers:'block'});
 await c.addInitScript(type=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':type,'gpv.staves':'tab','gpv.myInst':'베이스'}),type);
 await c.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
  if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});return r.fulfill({status:404,headers})});
 let p;const open=async()=>{p=await c.newPage();await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api)};
 const load=async n=>{await p.evaluate(n=>{const {S,AT,loadScore}=T;loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 '+Array(n).fill(':8 5.3 5.3 5.3 5.3 7.3 7.3 7.3 7.3').join(' | '),S.api.settings),'f'+n+'.gp',false)},n);await p.waitForTimeout(2200);await p.waitForFunction(()=>T.S.layoutReady)};
 const size=()=>p.evaluate(()=>({label:document.getElementById('scoreZoomValue').textContent,menu:document.getElementById('outZoom').textContent,h:T.S.systems[0].staffs[0].h}));
 await open();await load(12);const a=await size();assert.equal(a.label,'100%',type+' 처음');assert.equal(a.menu,'100%');
 for(let i=0;i<4;i++)await p.evaluate(()=>document.getElementById('btnScoreZoomIn').click());
 await p.waitForTimeout(2200);await p.waitForFunction(()=>T.S.layoutReady);const z=await size();assert.equal(z.label,'120%');assert(Math.abs(z.h/a.h-1.2)<.03,type+' 커진 만큼 '+z.h/a.h);
 await p.evaluate(()=>gpvOpts.apply({'gpv.scoreZoom':'0.5','gpv.noteSize':'1'}));await load(20);assert.deepEqual(await size(),z,type+' 다른 곡');
 assert(!('gpv.scoreZoom' in await p.evaluate(()=>gpvOpts.capture())),'악보에 싣지 않음');
 await p.close();await open();await load(16);assert.deepEqual(await size(),z,type+' 껐다 켬');await c.close();}
console.log('PASS 악보 크기: 처음 100%, 다른 곡·껐다 켜도 그대로');}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
