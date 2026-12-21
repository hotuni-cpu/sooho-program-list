// 한 줄 보기(가볍게 그리기 아님, 휴대폰 아님 — 태블릿·PC): 화면에서 먼 그림 조각은 그리지 않고(hz-distant), 가까운 조각은 테두리에서 잘라 그리되 자리는 그대로인지. 바깥 통신 없음.
// 2026-12-19 수호: 「재생때 악보가 막 흔들려」 — 모든 파트 + 한줄로에서 재생 중 화면이 0.5~1초씩 멈춤.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,loadScore,AUX,allPartsRedraw,compactEmptyBars};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 const c=await b.newContext({viewport:{width:700,height:900},serviceWorkers:'block'}),p=await c.newPage();
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
 await p.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.hzOne':'1','gpv.phoneHere':'1','gpv.phone':'pc','gpv.lite':'0','gpv.canvas':'0'});});
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
 await p.evaluate(()=>{const n=':16 '+Array(16).fill('3.3').join(' ');T.loadScore(T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(120).fill(n).join(' | '),T.S.api.settings),'시험.gp',false);});
 await p.waitForFunction(()=>T.S.layoutReady&&T.S.systems?.length);await p.waitForTimeout(900);
 const see=()=>p.evaluate(()=>{const P=document.getElementById('paper').getBoundingClientRect();return [...document.querySelectorAll('#at .at-surface > div')].map(d=>{const s=d.firstElementChild.getBoundingClientRect(),cs=getComputedStyle(d);return {l:Math.round(s.left-P.left),r:Math.round(s.right-P.left),far:d.classList.contains('hz-distant'),cv:cs.contentVisibility,contain:cs.contain};});});
 const a=await see();console.log('조각',a.length,'먼 조각',a.filter(x=>x.far).length);
 assert.equal(await p.evaluate(()=>T.S.hz&&T.S.hzSmooth&&!document.documentElement.classList.contains('phone-mode')),true,'한 줄 보기(휴대폰 아님)');
 assert.ok(a.length>=4,'조각이 여러 개');
 assert.ok(a.some(x=>x.far),'먼 조각이 있다');
 for(const x of a){const on=x.r>0&&x.l<700;if(on)assert.ok(!x.far&&x.cv!=='hidden','화면에 걸친 조각은 그린다');if(x.far)assert.equal(x.cv,'hidden','먼 조각은 안 그린다');assert.ok(/paint/.test(x.contain),'조각 테두리에서 잘라 그리기');}
 for(let i=1;i<a.length;i++)assert.ok(Math.abs(a[i].l-a[i-1].r)<=1,'조각 그림이 틈·겹침 없이 이어짐 '+i);
 // 멀리 건너뛰면 그 자리 조각이 그려진다
 await p.evaluate(()=>{T.S.api.tickPosition=T.S.score.masterBars[100].start;});await p.waitForTimeout(1500);
 const z=await see(),on=z.filter(x=>x.r>0&&x.l<700);assert.ok(on.length&&on.every(x=>!x.far&&x.cv!=='hidden'),'건너뛴 자리의 조각을 그린다');assert.ok(z[0].far,'지나온 첫 조각은 다시 안 그린다');
 const numbers=()=>p.evaluate(()=>[...document.querySelectorAll('#scoreHeaders [data-bar] > span:first-child')].map(n=>+n.textContent));
 assert.deepEqual(await numbers(),Array.from({length:120},(_,i)=>i+1));
 await p.evaluate(()=>{
   const sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 :1 r | r | 3.3 | 2.3 | r \\track "기타" :1 1.3 | 1.3 | r | r | 1.3',T.S.api.settings);
   T.loadScore(sc,'전주.gp',false);
 });
 await p.waitForTimeout(650);
 assert.deepEqual(await numbers(),[3,4]);
 await p.evaluate(()=>{T.AUX.bytes=new Uint8Array([1]);T.allPartsRedraw();});
 await p.waitForTimeout(650);
 assert.deepEqual(await numbers(),[1,2,3,4]);
 await p.evaluate(()=>{T.AUX.bytes=null;T.allPartsRedraw();});
 await p.waitForTimeout(650);
 assert.deepEqual(await numbers(),[3,4]);
 await b.close();console.log('통과');})().catch(e=>{console.error(e);process.exit(1);});
