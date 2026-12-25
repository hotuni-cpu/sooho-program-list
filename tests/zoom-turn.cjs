// 재생 중 화면을 돌려도 바로 맞는 크기(페이지 2배, 핸드폰 한 줄 보기 1배)이고, 크기 「+」는 한 칸(5%)만, 멈춰도 크기가 바뀌지 않는다. AT_DIST=alphaTab dist 폴더
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore};')
 .replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});try{
 for(const hz of ['1','0'])for(const land of [false,true]){
  const vp=l=>l?{width:780,height:360}:{width:360,height:780};
  const p=await b.newPage({viewport:vp(land),isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await p.addInitScript(hz=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':'phone','gpv.staves':'tab','gpv.myInst':'베이스','gpv.hzOne':hz}),hz);
  await p.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});
   if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});return r.fulfill({status:404,headers})});
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  await p.evaluate(()=>{const {S,AT,loadScore}=T;loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 '+Array(12).fill(':8 5.3 5.3 5.3 5.3 7.3 7.3 7.3 7.3').join(' | '),S.api.settings),'f.gp',false)});
  const staff=async()=>{await p.waitForTimeout(2200);await p.waitForFunction(()=>T.S.layoutReady);return p.evaluate(()=>T.S.systems[0].staffs[0].h)};
  const first=await staff();
  await p.evaluate(()=>{T.S.playing=true});await p.setViewportSize(vp(!land));
  const turned=await staff();const want=hz==='1'?1:land?.5:2;assert(Math.abs(turned/first/want-1)<.01,`돌린 뒤 ${(turned/first).toFixed(2)}배`);
  await p.evaluate(()=>document.getElementById('btnScoreZoomIn').click());
  const zoomed=await staff();assert(zoomed/turned>1.01&&zoomed/turned<1.12,`+ 한 번에 ${(zoomed/turned).toFixed(2)}배`);
  await p.evaluate(()=>{T.S.playing=false});
  const done=(await staff())/zoomed;assert(Math.abs(done-1)<.01,`멈춘 뒤 ${done.toFixed(2)}배`);
  await p.close();}
 console.log('PASS 재생 중 돌려도 바로 맞는 크기, + 한 칸, 멈춰도 그대로');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
