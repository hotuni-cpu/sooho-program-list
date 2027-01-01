// 재생 중 악보한줄로·모든 파트를 누르면 바로 그려지고, 저절로 들어온 그리기는 흐리게 남지 않고 멈춘 뒤 한 번 그리는지. 바깥 통신 없음.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,loadScore};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']}),res={};
 for(const hz of ['0']){const c=await b.newContext({viewport:{width:900,height:900},serviceWorkers:'block'}),p=await c.newPage();
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(hz=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':hz,'gpv.phoneHere':'1','gpv.phone':'pc','gpv.lyricOn':'1'});},hz);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  await p.evaluate(()=>{const n=':16 '+Array(16).fill('3.3').join(' '),sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+[n,':4 3.3 3.3 3.3 3.3',':1 r',':1 r',':1 r',':1 r',n,':1 r'].join(' | ')+' \\track "보컬" \\staff {score} \\instrument 53 '+Array(8).fill(':4 c4 d4 e4 f4').join(' | '),T.S.api.settings);
   ['추억들을 얘기하는','영화처럼','살고 싶었지만 다시는 생각하기 싫은','기억들에'].forEach((t,i)=>{sc.tracks[0].staves[0].bars[2+i].voices[0].beats[0].lyrics=[t];});T.loadScore(sc,'시험.gp',false);});
  await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length);await p.waitForTimeout(700);
  await p.evaluate(()=>{window.n=0;T.S.api.postRenderFinished.on(()=>n++);});
  const st=()=>p.evaluate(()=>({n,hz:T.S.hz,ready:T.S.layoutReady,gray:document.getElementById('paper').classList.contains('is-rendering')}));
  await p.evaluate(()=>{T.S.playing=true;document.getElementById('btnHz').click();});await p.waitForTimeout(700);let r=await st();console.log('재생 중 한 줄로',r);assert(r.n===1&&r.hz&&!r.gray&&r.ready);
  await p.evaluate(()=>{T.S.layoutReady=false;document.getElementById('paper').classList.add('is-rendering');T.S.api.render();});await p.waitForTimeout(700);r=await st();console.log('저절로 그리기',r);assert(r.n===1&&!r.gray&&r.ready);
  await p.evaluate(()=>{T.S.playing=false;window.dispatchEvent(new Event('sooho-stopped'));});await p.waitForTimeout(1200);r=await st();console.log('멈춘 뒤',r);assert(r.n===2&&!r.gray);
  await p.evaluate(()=>{T.S.playing=true;localStorage.setItem('gpv.hzAll','1');});await p.locator('#btnMyInst').click();await p.locator('#myInstPop button',{hasText:'모든 파트'}).first().click();await p.waitForTimeout(900);r=await st();console.log('재생 중 모든 파트',r);assert(r.n>=3&&r.hz&&!r.gray);
  await c.close();}
 console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
