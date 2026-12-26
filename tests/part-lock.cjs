const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1220,height:844},serviceWorkers:'block'});
 const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace("    createApi();",`    createApi();
    window.T={drumMap,unlockScope,auxTweak,S,AT,loadScore,AUX,auxPanel,auxScoreTimes,drumSyncPanel,syncGo,syncLongGo,firstBeatGo,setBeats(o){dbGet=async()=>o;},Core,auxApply,syncUndo,syncPrevBack,confirmScope,auxRecOk,stemRun,offerStemAfterSync,scopeCompleted,cleanCommonSync,syncIsOk,syncSigOf,completedSignature,recHash,auxBarAt};`)
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','');
 await page.routeWebSocket('**/*',w=>w.close());
 await page.route('**/*',r=>{const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.match(/Bravura\.(woff2?|otf|eot)$/))return r.fulfill({path:path.join(dist,'font',path.basename(p)),headers});
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid' && /^\/[\w.-]+\.js$/.test(p) && fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});});
 await page.addInitScript(()=>{Object.assign(localStorage,{'gpv.myInst':'드럼','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':'pc'})});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.T?.S.api,{},{timeout:15000});
 page.on('console',m=>console.log(m.text()));const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluate(()=>{
   const {S,AT,loadScore}=T;
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(4).fill([':4 3.4 5.3 2.4 0.3',':8 3.4 3.4 r 5.3 :4 2.4 0.3',':4 r 5.3 :8 2.4 2.4 r 0.3']).flat().join(' | '),S.api.settings);
   const m=SoohoDrums.draft('test',0);m.bpm=120;
   m.bars=Array(3).fill([[0,2,4,8,12],[0,3,6,10,12],[0,4,5,9,13],[0,4,8,10,12]]).flat().map(seq=>Array.from({length:16},(_,i)=>seq.includes(i)?[i%8===0?36:38]:[]));
   sc.addTrack(AT.importer.ScoreLoader.loadScoreFromBytes(SoohoDrums.toGP(m,AT),S.api.settings).tracks[0]);
   sc.finish(S.api.settings);
   loadScore(sc,'drum-sync-test.gp',false);
 });
 await page.waitForFunction(()=>T.S.layoutReady&&T.S.api.tickCache);await page.waitForTimeout(500);
 const out=await page.evaluate(async()=>{
   const {S,AUX,auxScoreTimes,auxPanel,Core,auxApply}=T,sr=24000,n=S.score.masterBars.length,x=new Float32Array(sr*(n*2+4)),log=[];
   const check=(b,m)=>{if(!b)throw Error(m+' '+JSON.stringify(AUX.sync?.pts?.slice(0,3)));log.push(m);};
   for(const i of [0,1])for(const e of auxScoreTimes(S.score,i).notes){
     const j=Math.round((e.t+1.23)*sr);for(let k=0;k<1600;k++)x[j+k]+=.4*Math.sin((i?.31:.04+e.p*.001)*k)*Math.exp(-k/420);
   }
   const at=o=>Array.from({length:n+1},(_,j)=>Math.round((o+j*2)*1000)/1000);
   const make=(o,more)=>({pts:at(o),bpm:120,scoreBpm:120,nudge:0,off:o,keepScore:true,...more});
   const set=y=>{AUX.sync=y;auxApply(S.score,AUX.sync);auxPanel(true);};
   Object.assign(AUX,{bytes:new Uint8Array(Core.synthToWav(x,x,1,sr)),name:'test.wav',type:'audio/wav',stem:null});S.sound='audio';
   const choose=i=>{localStorage.setItem('gpv.myInst',i<0?'모든 파트':i?'드럼':'베이스');S.trackIndex=Math.max(0,i);T.drumSyncPanel();};
   const near=(o,tol=.03)=>AUX.sync.pts.every((v,j)=>Math.abs(v-o-j*2)<=tol);
   choose(0);set(make(1.05));await T.confirmScope(false);
   check(T.scopeCompleted(),'bass locked');
   const before=JSON.stringify(AUX.sync.pts);
   choose(1);
   check(!T.scopeCompleted(),'drums open');
   const find=document.querySelector('[data-a="part-find"]');
   check(find&&!find.disabled&&!find.hidden,'part button');
   await T.syncGo();
   check(before===JSON.stringify(AUX.sync.pts),'common unchanged');
   const clock=T.drumMap(S.score,AUX.sync,1);
   check(clock&&Math.abs(clock.part.pts[0]-1.23)<.06,'drum timing adjusted');
   check(!T.drumMap(S.score,AUX.sync,0),'bass timing untouched');
   await T.confirmScope(false);
   const fixed=JSON.stringify(AUX.sync);
   await T.syncGo();await T.firstBeatGo(false);T.auxTweak('nudge',.2);
   check(JSON.stringify(AUX.sync)===fixed,'locked drum');
   choose(-1);await T.syncGo();check(JSON.stringify(AUX.sync)===fixed,'whole blocked');
   choose(1);document.querySelector('[data-a="unlock-sync"]').click();
   check(!T.scopeCompleted(),'explicit unlock');
   choose(0);check(T.scopeCompleted(),'bass still locked');
   set(JSON.parse(JSON.stringify(AUX.saved)));
   check(T.scopeCompleted()&&before===JSON.stringify(AUX.sync.pts),'saved lock');
   return log;
 });
 console.log(out);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
