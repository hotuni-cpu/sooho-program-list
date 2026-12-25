// 키: ← → 한 마디씩, PageUp/PageDown 한 줄씩. 멈춘 뒤 다시 재생은 언제나 마디 첫 박부터 (2026-12-25 19:01 수호). 진짜 연주기로 재생한다. AT_DIST=alphaTab dist 폴더
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore,entries,Core,AUX,MET};').replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>');
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required']});
for(const hz of ['1','0']){const p=await b.newPage({viewport:{width:1100,height:900},serviceWorkers:'block'});p.on('pageerror',e=>console.log('ERR',e.message));
await p.addInitScript(hz=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':'pc','gpv.staves':'tab','gpv.myInst':'베이스','gpv.hzOne':hz}),hz);
await p.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
 if(/alphaTab[\w.]*\.m?js$/.test(u))return r.fulfill({path:dist+'/'+u.split('/').pop(),headers});if(/soundfont\//.test(u)&&fs.existsSync(dist+'/soundfont/'+u.split('/').pop()))return r.fulfill({path:dist+'/soundfont/'+u.split('/').pop(),headers});if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
 if(/^\/[\w./-]+$/.test(u)&&!u.includes('..')&&fs.existsSync(root+u)&&fs.statSync(root+u).isFile())return r.fulfill({path:root+u,headers});return r.fulfill({status:404,headers})});
await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
await p.evaluate(()=>{const {S,AT,loadScore}=T;loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 '+Array(24).fill(':8 5.3 5.3 5.3 5.3 7.3 7.3 7.3 7.3').join(' | '),S.api.settings),'f.gp',false);
 window.L=[];S.api.playerPositionChanged.on(e=>{if(S.playing&&window.first==null){window.first=e.currentTick;}});});
await p.waitForFunction(()=>T.S.layoutReady&&T.S.api.isReadyForPlayback,null,{timeout:60000});await p.waitForTimeout(1500);
const tk=()=>p.evaluate(()=>T.S.lastTick/3840),play=async()=>{await p.evaluate(()=>{window.first=null});await p.keyboard.press(' ');await p.waitForFunction(()=>T.S.playing,null,{timeout:15000});await p.waitForFunction(()=>window.first!=null);return p.evaluate(()=>+(window.first/3840).toFixed(2));};
const pause=async()=>{await p.keyboard.press(' ');await p.waitForFunction(()=>!T.S.playing);};
console.log('한 줄',hz,'소리',await p.evaluate(()=>T.S.sound));
for(const [nm,wait,act] of [['1.2초 뒤',1200],['0.2초 뒤',200],['바로',0],['마디 이동(→) 뒤',900,async()=>{await p.keyboard.press('ArrowRight');await p.waitForTimeout(300);}],['화면 스크롤 뒤',900,async()=>{await p.mouse.move(500,500);await p.mouse.wheel(0,60);await p.waitForTimeout(400);}]]){
 await play();await p.waitForTimeout(3300);await pause();await p.waitForTimeout(wait);const at=await tk();if(act)await act();const f=await play();console.log('  멈춘 곳',at.toFixed(2),nm,'→ 시작',f);assert.equal(f,Math.floor(at)+(act&&/이동/.test(nm)?1:0),nm);await p.waitForTimeout(400);await pause();await p.waitForTimeout(700);}
const lines=await p.evaluate(()=>T.S.systems.map(y=>y.bars[0])),go=async k=>{await p.keyboard.press(k);await p.waitForTimeout(250);return +(await tk()).toFixed(2);};
 assert.equal(await go('Home'),0);assert.equal(await go('ArrowRight'),1);assert.equal(await go('ArrowRight'),2);assert.equal(await go('ArrowLeft'),1);await go('ArrowRight');
 const L=hz==='1'?[0,4,8,12]:lines;console.log('  줄 첫 마디',L.join());assert(L.length>2);assert.equal(await go('PageDown'),L[1]);assert.equal(await go('PageDown'),L[2]);await go('ArrowRight');assert.equal(await go('PageUp'),L[1]);assert.equal(await go('PageUp'),0);assert.equal(await go('End'),23);
 await p.close();}console.log('PASS 마디·줄 키, 다시 재생은 첫 박부터');await b.close();})().catch(e=>{console.error(e);process.exit(1)});
