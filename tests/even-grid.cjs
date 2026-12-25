// 모든 파트 한 줄 보기: 다른 파트에 16분음표가 있어도 8분음표 간격이 일정하고, 파트끼리 같은 박은 같은 세로 줄, 마디 폭은 그대로. 0%는 예전 모습. AT_DIST=alphaTab dist 폴더
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore};').replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});try{const run=async(ph,keep,drum)=>{
 const p=await b.newPage({viewport:ph?{width:360,height:780}:{width:1100,height:900},isMobile:ph,hasTouch:ph,serviceWorkers:'block'});
 await p.addInitScript(([ph,keep])=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':ph?'phone':'pc','gpv.staves':'tab','gpv.myInst':'모든 파트','gpv.hzAll':'1','gpv.beatKeep':keep}),[ph,keep]);
 await p.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
  if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});return r.fulfill({status:404,headers})});
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
 await p.evaluate(drum=>{const {S,AT,loadScore}=T,n=x=>Array(3).fill(x).join(' | ');loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "일렉기타 1" \\staff {tabs} '+n(':16 x.3 x.3 x.3 x.3 :8 11.4 11.4 9.4 :16 7.4 7.4 :8 6.4 7.4')+' \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 '+n(':8 5.4 5.4 5.4 5.4 2.4 2.4 2.4 2.4')+(drum?' \\track "드럼" \\staff {score} \\instrument percussion '+n(':8 42 42 42 42 42 42 42 42'):''),S.api.settings),'f.gp',false)},drum);
 await p.waitForTimeout(3000);await p.waitForFunction(()=>T.S.layoutReady);
 const o=await p.evaluate(()=>{const lk=T.S.api.boundsLookup||T.S.api.renderer.boundsLookup,mb=lk.staffSystems[0].bars[1];return {hz:T.S.hz,w:mb.realBounds.w,x:mb.bars.map(q=>q.beats.map(z=>[z.beat.playbackStart,z.onNotesX]))}});await p.close();return o;};
 const spread=o=>{const x=o.x[1].map(q=>q[1]),d=x.slice(1).map((v,i)=>v-x[i]);return Math.max(...d)/Math.min(...d)};
 for(const [ph,drum] of [[false,true],[false,false],[true,true]]){const a=await run(ph,'90',drum),z=await run(ph,'0',drum);console.log(ph?'핸드폰':'PC',drum?'드럼 있음':'드럼 없음','베이스 8분음표 가장 넓은/좁은 간격',spread(a).toFixed(3),'· 0%',spread(z).toFixed(3),'· 마디 폭',a.w.toFixed(1),z.w.toFixed(1));
  assert(a.hz);assert(spread(a)<1.02,'간격이 일정');assert(spread(z)>1.2,'0%는 예전 모습');assert(Math.abs(a.w-z.w)<.5,'마디 폭 그대로');
  const at=new Map(a.x[1]);for(const q of a.x)for(const [t,x] of q)if(at.has(t))assert(Math.abs(at.get(t)-x)<1.5,'세로 줄 '+t);}
 console.log('PASS 음표 간격 일정');}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
