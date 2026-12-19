// 수정 모드에서 박자를 고치면 악기 소리(MIDI)도 다시 만들어지는지. 바깥 통신 없음.
// 2026-12-20 수호(「인사」 5마디): 점2분+4분으로 고쳤는데 악기 재생은 2분+2분 그대로였다.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1220,height:844},serviceWorkers:'block'});
 const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace("    createApi();",`    createApi();
    window.T={S,AT,loadScore,neMode,neSelect,neDot,neDur};`)
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','');
 await page.routeWebSocket('**/*',w=>w.close());
 await page.route('**/*',r=>{const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.match(/Bravura\.(woff2?|otf|eot)$/))return r.fulfill({path:path.join(dist,'font',path.basename(p)),headers});
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid' && /^\/[\w.-]+\.js$/.test(p) && fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});});
 await page.addInitScript(()=>{Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':'pc'})});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.T?.S.api,{},{timeout:15000});
 await page.evaluate(()=>{const sc=T.AT.importer.ScoreLoader.loadAlphaTex('\\tempo 90 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 :2 3.4 5.3 | :2 3.4 2.3 | :1 0.4',T.S.api.settings);T.loadScore(sc,'시험.gp',false);});
 await page.waitForFunction(()=>T.S.layoutReady&&T.S.api.tickCache,{}, {timeout:20000});await page.waitForTimeout(800);
 const look=()=>page.evaluate(()=>{const m=T.S.api.tickCache.masterBars.find(x=>x.masterBar.index===0),o=[];let q=m.firstBeat;while(q){o.push(q.end-q.start);q=q.nextBeat;}return o;});
 assert.deepEqual(await look(),[1920,1920]);
 await page.evaluate(async()=>{const v=T.S.api.score.tracks[0].staves[0].bars[0].voices[0];T.neMode(true);await new Promise(r=>setTimeout(r,600));
   T.neSelect(v.beats[0].notes[0]);T.neDot();T.neSelect(v.beats[1].notes[0]);T.neDur(1);});
 await page.waitForTimeout(2500);
 assert.equal(await page.evaluate(()=>T.S.sound),'midi');
 assert.deepEqual(await look(),[2880,960],'고친 박자가 악기 소리에 들어가야 한다');
 console.log('PASS 수정 뒤 악기 소리 다시 만들기: 2분+2분 → 점2분+4분');
 }finally{await b.close();}
})().catch(e=>{console.error(e.message);process.exit(1);});
