// 한 줄 보기: 쉬는 마디도 세로 보기만큼 길고 가사가 다 들어가는지, 음이 많은 마디는 줄지 않는지, 악보 값은 그대로인지. 바깥 통신 없음.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,loadScore};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']}),res={};
 for(const hz of ['0','1']){const c=await b.newContext({viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'1'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  await p.evaluate(()=>{const n=':16 '+Array(16).fill('3.3').join(' '),sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+[n,':4 3.3 3.3 3.3 3.3',':1 r',':1 r',':1 r',':1 r',n,':1 r'].join(' | '),T.S.api.settings);
   ['추억들을 얘기하는','영화처럼','살고 싶었지만 다시는 생각하기 싫은','기억들에'].forEach((t,i)=>{sc.tracks[0].staves[0].bars[2+i].voices[0].beats[0].lyrics=[t];});T.loadScore(sc,'시험.gp',false);});
  await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length);await p.waitForTimeout(700);
  res[hz]=await p.evaluate(()=>{const sc=T.S.score;return {w:T.S.api.boundsLookup.staffSystems.flatMap(s=>s.bars).map(x=>Math.round(x.realBounds.w)),dw:[...sc.masterBars.map(m=>m.displayWidth),...sc.tracks[0].staves[0].bars.map(x=>x.displayWidth)].every(x=>!(x>0))};});await c.close();}
 console.log('세로',res[0].w.join(' '));console.log('한 줄',res[1].w.join(' '));
 const w=res[1].w;for(const i of [2,3,4,5,7])assert(w[i]>=180,(i+1)+'마디 '+w[i]);assert(w[4]>w[3]+60,'긴 가사 마디가 더 길어야 함');assert(w[0]>=w[3]);assert(res[0].dw&&res[1].dw,'악보에 길이 값이 남음');
 console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
