// 한 줄 보기: 멈춰 있을 때도 왼쪽 아래에 크기 +- 가 있고, 재생해도 자리가 그대로다. 보통 화면에는 커서·음원 단추가 겹쳐 나오지 않고(전체화면에만), 메뉴의 커서·음원 단추는 그대로 있다. 페이지 보기는 전과 같다. AT_DIST=alphaTab dist 폴더 (SHOT=폴더 면 그림도 남긴다)
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore};').replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});try{
for(const [nm,w,h,ph,hz,inst] of [['pc-all',988,1129,0,'1','모든 파트'],['pc-one',988,1129,0,'1','베이스'],['pc-page',988,1129,0,'0','베이스'],['phone',360,780,1,'1','베이스']]){
 const p=await b.newPage({viewport:{width:w,height:h},isMobile:!!ph,hasTouch:!!ph,serviceWorkers:'block'});
 await p.addInitScript(([hz,ph,inst])=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':ph?'phone':'pc','gpv.staves':'tab','gpv.myInst':inst,'gpv.hzOne':hz,'gpv.hzAll':hz}),[hz,ph,inst]);
 await p.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
  if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});return r.fulfill({status:404,headers})});
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
 await p.evaluate(()=>{const {S,AT,loadScore}=T,B=Array(30).fill(':8 5.3 5.3 5.3 5.3 7.3 7.3 7.3 7.3').join(' | ');loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 '+B+' \\track "일렉기타 1" \\staff {tabs} '+B,S.api.settings),'f.gp',false)});
 await p.waitForTimeout(3000);await p.waitForFunction(()=>T.S.layoutReady);
 const box=q=>p.evaluate(q=>{const r=document.querySelector(q).getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width}},q);
 const play=on=>p.evaluate(on=>document.querySelector('.app').classList.toggle('is-playing',on),on), shot=n=>process.env.SHOT&&p.screenshot({path:process.env.SHOT+'/'+nm+n+'.png'});
 const stop=await box('.score-zoom-float'),stage=await box('.stage');await shot('-stop');await play(true);await p.waitForTimeout(200);const go=await box('.score-zoom-float'),tools=await box('.fs-tools');await shot('-play');await play(false);
 console.log(nm,JSON.stringify({stop,go,tools}));
 assert.equal(tools.w,0,'재생 중 커서·음원 단추 없음');await p.evaluate(()=>document.querySelector('.app').classList.add('immersive'));assert((await box('.fs-tools')).w>0,'전체화면에는 그대로');await p.evaluate(()=>document.querySelector('.app').classList.remove('immersive'));
 console.log(' 메뉴 단추',JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('button')].filter(x=>!x.closest('.fs-tools')&&x.offsetWidth&&/^(커서|.*음원연결)/.test(x.textContent.trim())).map(x=>x.id))));
 if(hz==='0'){assert.equal(stop.w,0);assert(go.l>w/2);await p.close();continue;}
 assert(stop.w>0&&stop.l<20,'왼쪽');assert(stage.b-stop.b<20&&stop.b<=stage.b,'아래');assert.deepEqual(go,stop,'재생해도 같은 자리');
 const z=()=>p.evaluate(()=>Math.round(T.S.userScale*100)),z0=await z();
 await p.click('#btnScoreZoomIn');await p.waitForFunction(()=>T.S.layoutReady);const z1=await z();await p.click('#btnScoreZoomOut');await p.waitForFunction(()=>T.S.layoutReady);
 assert.equal(z1,z0+5);assert.equal(await z(),z0);assert.equal(await p.textContent('#scoreZoomValue'),z0+'%');await p.close();}
console.log('PASS 한 줄 보기 왼쪽 아래 크기 단추');}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
