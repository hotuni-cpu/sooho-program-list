// 악보 크기는 개인 옵션: 처음 100%, 고른 크기는 다른 악보(옵션이 담긴 악보 포함)를 열어도, 껐다 켜도 그대로. AT_DIST=alphaTab dist 폴더
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore,flowMeasure,flowTarget,flowScroll,el,isFlow};').replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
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

// 기존 115%로 시작. 첫 모드 변경이 아직 열지 않은 쪽의 크기를 덮지 않아야 한다.
for(const type of ['phone','pc']){
 const phone=type==='phone',p=await b.newPage({viewport:phone?{width:390,height:800}:{width:1040,height:840},isMobile:phone,hasTouch:phone,serviceWorkers:'block'});
 await p.addInitScript(type=>{
   if(!localStorage.getItem('gpv.phoneHere'))Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':type,'gpv.myInst':'베이스','gpv.staves':'tab','gpv.hzOne':'0','gpv.scoreZoom':'1.15'});
   window.__gpvNtfyBase='https://blocked.invalid';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';
 },type);
 await p.route('**/*',r=>{
   const u=new URL(r.request().url()).pathname;
   if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});
   if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});
   return r.abort();
 });
 const ready=async()=>{await p.waitForFunction(()=>T.S.layoutReady);await p.waitForTimeout(250)};
 const load=async all=>{
   await p.evaluate(all=>{
     const {S,AT,loadScore}=T,B=Array(64).fill(':4 3.3 3.3 3.3 3.3').join(' | ');
     if(all)localStorage.setItem('gpv.myInst','모든 파트');
     const src=String.raw`\tempo 120 . \track "베이스" \staff {tabs} \tuning G2 D2 A1 E1 ${B} \track "기타" \staff {tabs} ${B}`;
     loadScore(AT.importer.ScoreLoader.loadAlphaTex(src,S.api.settings),all?'two.gp':'one.gp',false);
   },all);
   await ready();
 };
 const open=async()=>{await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);await load(false)};
 const click=async id=>{await p.evaluate(id=>document.getElementById(id).click(),id);await ready()};
 const check=async(hz,percent)=>{
   const vals=await p.evaluate(()=>[T.S.hz,T.S.userScale,T.S.api.settings.display.scale,...['scoreZoomValue','outZoom'].map(id=>document.getElementById(id).textContent),T.el.rngZoom.value]);
   assert.deepEqual(vals,[hz,percent/100,percent/100,percent+'%',percent+'%',String(percent)],type+' 크기');
 };
 const anchor=async single=>{
   const pos=await p.evaluate(()=>{
     const {S,flowMeasure,flowTarget,flowScroll,el,isFlow}=T;
     const sy=S.systems[S.systems.length>>1],m=flowMeasure();
     flowScroll(flowTarget(sy,0),'instant');
     return {single:S.singlePartFlow,flow:isFlow(),ratio:(m.top+sy.y+sy.h/2-el.stage.scrollTop)/m.h};
   });
   assert.equal(pos.flow,true);assert.equal(pos.single,single);
   assert(Math.abs(pos.ratio-((phone?.65:.5)+(single?.10:0)))<.003,JSON.stringify(pos));
 };
 await open();await check(false,115);await anchor(true);
 await click('btnScoreZoomIn');await check(false,120);
 await click('btnHz');await check(true,115);
 await p.evaluate(()=>{T.el.rngZoom.value='85';T.el.rngZoom.dispatchEvent(new Event('change'))});await ready();await check(true,85);
 await click('btnHz');await check(false,120);await click('btnHz');await check(true,85);
 await open();await check(true,85);await click('btnHz');await check(false,120);
 assert.deepEqual(await p.evaluate(()=>Object.keys(gpvOpts.capture()).filter(k=>k.startsWith('gpv.scoreZoom'))),[]);
 await load(true);await check(false,120);await anchor(false);
 await p.close();
}
console.log('PASS 악보 크기: 한 줄 켬·끔 별도 저장, 다른 곡·다시 열기, 단일·여러 파트 커서 높이');}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
