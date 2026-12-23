const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1220,height:844},serviceWorkers:'block'});
 const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace("    createApi();",`    createApi();
    window.T={S,AT,loadScore,AUX,auxPanel,auxScoreTimes,drumMixTiming,drumViewTick,drumSyncPanel,syncGo,Core,auxApply,syncSelectedParts,syncUndo,syncUndoKey,confirmScope,scopeCompleted,simulate(fn){auxSyncFromMono=fn;verifyConnectedDrum=async(t,src)=>({ok:true,...await fn(src.mono,src.sr,t)});}};`)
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
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.evaluate(()=>{
   const {S,AT,loadScore}=T;
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(4).fill(':4 3.4 5.3 2.4 0.3').join(' | '),S.api.settings);
   const m=SoohoDrums.draft('test',0);m.bpm=120;
   m.bars=[[0,2,4,8,12],[0,3,6,10,12],[0,4,5,9,13],[0,4,8,10,12]].map(seq=>Array.from({length:16},(_,i)=>seq.includes(i)?[i%8===0?36:38]:[]));
   sc.addTrack(AT.importer.ScoreLoader.loadScoreFromBytes(SoohoDrums.toGP(m,AT),S.api.settings).tracks[0]);
   sc.finish(S.api.settings);
   loadScore(sc,'drum-sync-test.gp',false);
 });
 await page.waitForFunction(()=>T.S.layoutReady&&T.S.api.tickCache);await page.waitForTimeout(500);
 const before=await page.evaluate(()=>{
   const {S,AUX,AT,auxScoreTimes,auxPanel,Core,auxApply}=T;
   const sr=24000,x=new Float32Array(sr*12),d=auxScoreTimes(S.score,1);
   for(const n of d.notes){
     const j=Math.round((n.t+1.23)*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin((n.p===36?.02:.55)*k)*Math.exp(-k/260);
   }
   const sync={pts:[1,3,5,7,9],bpm:120,scoreBpm:120,nudge:0,off:1,ok:true,keepScore:true};
   Object.assign(AUX,{bytes:new Uint8Array(Core.synthToWav(x,x,1,sr)),sync,name:'test.wav',type:'audio/wav',stem:null});
   auxApply(S.score,sync);S.sound='audio';auxPanel(true);if(document.getElementById('astraSyncOn'))document.getElementById('astraSyncOn').checked=false;
   T.events=()=>{
     const M=AT.midi,midi=new M.MidiFile(),h=new M.AlphaSynthMidiFileHandler(midi);
     T.drumMixTiming(h,S.score,AUX.sync);
     new M.MidiFileGenerator(S.score,S.api.settings,h).generate();
     return [0,9].map(ch=>midi.events.filter(e=>e instanceof M.NoteOnEvent&&e.channel===ch).map(e=>e.tick));
   };
   return {events:T.events(),index:S.trackIndex,tempo:S.score.tempo,points:sync.pts,bytes:AUX.bytes.length};
 });
 assert.equal(before.index,1);assert(before.events.every(a=>a.length>=10));
 const result=await page.evaluate(async()=>{
   const {S,AUX,drumSyncPanel,syncGo,confirmScope,syncUndo,scopeCompleted}=T;
   const calls=[],checks=[];
   const check=(b,msg)=>{if(!b)throw Error(msg);checks.push(msg)};
   const choose=i=>{localStorage.setItem('gpv.myInst',i<0?'모든 파트':i?'드럼':'베이스');S.trackIndex=Math.max(0,i);drumSyncPanel();};
   let offset=0;
   T.simulate(async(_mono,_sr,t)=>{
     calls.push(t.drum?'drums':'bass');
     return {method:t.drum?'drum':'dtw',pts:[1,3,5,7,9].map(v=>v+offset+(t.drum?.02:0))};
   });
   const pts=i=>AUX.sync.drumParts[i].pts[0].toFixed(2);
   const suggest=async n=>{offset=n;await syncGo()};
   choose(0);await suggest(.05);await confirmScope();
   check(pts(0)==='1.05' && !AUX.sync.drumParts[1] && scopeCompleted(),'bass alone');
   const bass=T.events()[0].join();
   choose(1);await suggest(.1);await confirmScope();
   await suggest(.2);await suggest(.3);await confirmScope();
   await suggest(.4);check(!scopeCompleted(),'draft');
   localStorage.setItem(T.syncUndoKey(),JSON.stringify([{sync:{off:99,pts:[99,101,103,105,107]}}]));
   await syncUndo();check(pts(1)==='1.32'&&scopeCompleted(),'latest completed');
   await syncUndo();check(pts(1)==='1.12','skip unconfirmed');
   await syncUndo();check(pts(1)==='1.12','oldest stays');
   check(T.events()[0].join()===bass&&pts(0)==='1.05','bass unaffected by drum undo');
   const drum=T.events()[1].join();
   choose(0);await suggest(.16);await syncUndo();
   check(pts(0)==='1.05'&&T.events()[1].join()===drum,'independent bass undo');
   check(calls.join()==='bass,drums,drums,drums,drums,bass','single scope');
   // 완료한 파트는 모든 파트 맞추기로도 바뀌지 않는다(2026-12-23 수호). 완료를 푼 파트만 다시 맞춘다.
   const unlock=()=>{AUX.sync={...AUX.sync,partDone:undefined};};
   {const was=pts(0)+pts(1),n=calls.length;choose(-1);await suggest(.25);check(pts(0)+pts(1)===was&&calls.length===n,'completed parts stay');}
   unlock();await suggest(.25);
   check(calls.slice(-2).join()==='bass,drums'&&pts(0)==='1.25'&&pts(1)==='1.27','all parts');
   await confirmScope();unlock();await suggest(.35);await confirmScope();await syncUndo();
   check(pts(0)==='1.25'&&pts(1)==='1.27','all completed undo');
   choose(0);T.simulate(async()=>{choose(1);return {pts:[2,4,6,8,10]};});
   await suggest(.5);check(pts(0)==='1.25'&&pts(1)==='1.27','change during analysis');
   return checks;
 });
 assert.deepEqual(errors,[]);
 console.log('PASS',result);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
