const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1220,height:844},serviceWorkers:'block'});
 const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace("    createApi();",`    createApi();
    window.T={S,AT,loadScore,microGrid,mockBeat(beats){const old=dbGet,go=syncDoneGo;dbGet=async()=>({beats});syncDoneGo=()=>{};return ()=>{dbGet=old;syncDoneGo=go;}},AUX,auxPanel,auxScoreTimes,drumMixTiming,drumViewTick,drumSyncPanel,syncGo,Core,auxApply,syncSelectedParts,repairProfile,repairHistory,syncOk,algoSaveCur,repairCandidates,applyRepairs,startOptions,syncFirstPosition,syncDoneGo,compareStarts,chooseStart,auxEnvelope};`)
   .replace(/const useAI=location\.origin[^;]*;/,'const useAI=true;')
   .replace('window.T={S,AT,','window.T={vocalTempoFit,S,AT,')
   .replace('const stpAe = () => {','const stpAe = () => { if(window.testPlayer)return window.testPlayer;')
   .replace("check.disabled=i<0||!AUX.sync||location.origin!=='https://hotuni-cpu.github.io'", "check.disabled=i<0||!AUX.sync")
   .replace("location.origin==='https://hotuni-cpu.github.io'&&AUX.pad", "location.origin==='https://test.invalid'&&AUX.pad")
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','');
 await page.routeWebSocket('**/*',w=>w.close());
 await page.route('**/*',r=>{const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.match(/Bravura\.(woff2?|otf|eot)$/))return r.fulfill({path:path.join(dist,'font',path.basename(p)),headers});
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid' && /^\/[\w.-]+\.js$/.test(p) && fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});});
 // 이 시험은 AI 검토 길을 본다. 평소에는 꺼져 있고 「AI 추천」 단추를 누른 동안만 켜진다.
 await page.addInitScript(()=>{new MutationObserver(()=>{const c=document.getElementById('astraSyncOn');if(c&&!c.dataset.t){c.dataset.t=1;c.checked=true;}}).observe(document,{childList:true,subtree:true});});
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
   const original=window.fetch;
   window.fetch=async(url,...args)=>{
     if(!String(url).startsWith('http://127.0.0.1:47863/'))return original(url,...args);
     const body=JSON.parse(args[0].body),data={ok:true,model:'gpt-6.3-astra',sync:true,barReview:true,drumTiming:true,session:'demo'};
     if(T.reviewStart!=null)data.startReview=true;
     if(url.endsWith('/sync')){
       T.request=body;
       if(body.timing){
         T.rounds=(T.rounds||0)+1;
         const checked=body.timing.map(r=>r[0]);
         return Response.json({...data,checked,retry:T.rounds===1?[checked[0]]:[]});
       }
       if(T.reviewStart!=null){
         const id=body.starts?.find(r=>r[0]&&Math.abs(r[1]-T.reviewStart)<40)?.[0];
         return Response.json({...data,accept:[],choice:0,...(T.hold?{listen:id,cause:'uncertain'}:{start:id,cause:'beat'})});
       }
       if(T.waitForReview)await new Promise(resolve=>T.releaseReview=resolve);
       if(T.chooseBar)return Response.json({...data,choice:1,accept:[],cause:'beat'});
       Object.assign(data,body.rows.length?{accept:[1],cause:'early'}:{accept:[],cause:'uncertain'});
     }
     return Response.json(data);
   };
   const {S,AUX,AT,auxScoreTimes,auxPanel,Core,auxApply}=T;
   const sr=24000,x=new Float32Array(sr*12),d=auxScoreTimes(S.score,1);
   for(const n of d.notes){
     const j=Math.round((n.t+1.23)*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin((n.p===36?.02:.55)*k)*Math.exp(-k/260);
   }
   const sync={pts:[1,3,5,7,9],bpm:120,scoreBpm:120,nudge:0,off:1,ok:true,keepScore:true};
   Object.assign(AUX,{bytes:new Uint8Array(Core.synthToWav(x,x,1,sr)),sync,name:'test.wav',type:'audio/wav',stem:null});
   auxApply(S.score,sync);S.sound='audio';auxPanel(true);
   T.events=()=>{
     const M=AT.midi,midi=new M.MidiFile(),h=new M.AlphaSynthMidiFileHandler(midi);
     T.drumMixTiming(h,S.score,AUX.sync);
     new M.MidiFileGenerator(S.score,S.api.settings,h).generate();
     return [0,9].map(ch=>midi.events.filter(e=>e instanceof M.NoteOnEvent&&e.channel===ch).map(e=>e.tick));
   };
   return {events:T.events(),index:S.trackIndex,tempo:S.score.tempo,points:sync.pts,bytes:AUX.bytes.length};
 });
 assert.equal(before.index,1);assert(before.events.every(a=>a.length>=10));
 const micro=await page.evaluate(async()=>{
   const {AUX,S,Core,microGrid}=T,old=AUX.bytes,snapshot=()=>JSON.stringify(AUX.sync,(k,v)=>k==="okSig"?undefined:v),original=snapshot();
   const beats=Array.from({length:16},(_,i)=>1+i*.5+(i%2?.04:.03));
   const env=new Float32Array(1100),x=new Float32Array(24000*11);
   for(const t of beats){
     env[Math.round(t*100)]=1;
     for(let k=0;k<600;k++)x[Math.round(t*24000)+k]=Math.sin(k*.51)*Math.exp(-k/120);
   }
   const fit=(b,skip=0,e=env)=>microGrid({bars:[0,4,8,12],end:16},[1,3,5,7,9],null,{beats:b},e,skip);
   const full=fit(beats),skip=fit(beats,1),quiet=fit(beats,0,new Float32Array(1100)),far=fit(beats.map(t=>t+.2));
   AUX.bytes=new Uint8Array(Core.synthToWav(x,x,1,24000));
   const restore=T.mockBeat(beats),before=T.events();
   const click=async id=>{
     AUX.pad.querySelector('[data-a="'+id+'"]').click();
     for(let n=0;AUX.busy&&n<200;n++)await new Promise(r=>setTimeout(r,20));
   };
   await click('micro-sync');
   const part=AUX.sync.drumParts?.[1],after=T.events(),visible=!AUX.pad.querySelector('[data-a="micro-back"]').hidden;
   await click('micro-back');
   restore();AUX.bytes=old;
   return {full,skip,quiet:quiet.moved,far:far.moved,part,visible,before,after,restored:original===snapshot()};
 });
 assert.equal(micro.full.moved,16);assert.equal(micro.full.max,40);assert.equal(micro.skip.moved,12);
 assert.equal(micro.quiet+micro.far,0);
 assert(micro.part?.grid&&micro.visible&&micro.restored,JSON.stringify(micro));
 assert.deepEqual(micro.before[0],micro.after[0]);assert.notDeepEqual(micro.before[1],micro.after[1]);
 assert.equal(micro.part.grid[0][1],1.54);
 console.log('PASS micro sync, beat timing, skip, silence, limit, isolation and undo');
 const go=page.locator('#auxPad [data-a="syncgo"]');
 assert.match(await go.textContent(),/드럼만/);
 await go.click({timeout:4000});
 await page.waitForFunction(()=>!T.AUX.busy);
 assert.equal(await page.evaluate(()=>T.rounds),2);
 const after=await page.evaluate(()=>{
   const {AUX,S,drumViewTick}=T;
   const tick=drumViewTick(3840,true),inverse=drumViewTick(tick);
   const state={events:T.events(),pts:AUX.sync.pts,part:AUX.sync.drumParts?.[1],tempo:S.score.tempo,ok:AUX.sync.ok,tick,inverse};
   S.trackIndex=0;T.drumSyncPanel();state.bass=drumViewTick(3840,true);
   return state;
 });
 console.log('First drum hit',after.part?.pts[0],'bass notes',before.events[0].length);
 assert.deepEqual(before.events[0],after.events[0]);assert.deepEqual(after.pts,before.points);assert.equal(before.tempo,after.tempo);
 assert(after.ok);assert(after.part);assert(Math.abs(after.part.pts[0]-1.23)<.05);
 assert.equal(after.bass,3840);assert(Math.abs(after.inverse-3840)<2);assert(after.tick>4100);
 assert(Math.abs(after.events[1][0]-442)<100);
 // Separately exercise the saved correction profile from the original timings.
 const saved=await page.evaluate(async()=>{
   T.S.trackIndex=1;T.drumSyncPanel();
   await T.syncSelectedParts(true,false);
   await T.syncGo();
   T.algoSaveCur();
   const draft=T.repairProfile();
   T.syncOk();T.syncOk();
   const result={draft,history:T.repairHistory(),request:T.request,button:document.querySelector('[data-a="repair-run"]')?.textContent};
   T.S.trackIndex=0;T.drumSyncPanel();result.common=T.repairProfile();
   return result;
 });
 assert.equal(saved.draft,undefined);assert.equal(saved.common,undefined);
 assert.equal(saved.history[0].wins,1);assert.equal(saved.history[0].range,300);
 assert.deepEqual(Object.keys(saved.request),['rows','audit','eligible']);assert.equal(saved.request.rows[0][2],230);
 assert.match(saved.button,/아스트라/);
 assert.doesNotMatch(await go.textContent(),/드럼만/);
 await page.evaluate(()=>{
   T.S.trackIndex=1;T.drumSyncPanel();
   T.AUX.sync=JSON.parse(JSON.stringify(T.AUX.sync));
   const silence=new Float32Array(24000*10);
   T.AUX.bytes=new Uint8Array(T.Core.synthToWav(silence,silence,1,24000));
 });
 const beforeSilence=await page.evaluate(()=>T.events());
 assert.equal(await page.locator('[data-a="drum-go"]').count(),0);
 assert.equal(await page.locator('#drumSyncScope [data-a="syncgo"]').count(),1);
 await go.click({timeout:4000});
 await page.locator('dialog[open] button').filter({hasText:'중지'}).evaluate(b=>b.click());
 await page.waitForFunction(()=>!T.AUX.busy);
 assert.deepEqual(await page.evaluate(()=>T.events()),beforeSilence);
 await page.click('[data-a="drum-reset"]',{timeout:4000});
 assert.deepEqual(await page.evaluate(()=>T.events()),before.events);
 const rerun=await page.evaluate(async()=>{
   const {S,AUX}=T;
   const sr=24000,x=new Float32Array(sr*12);
   for(const n of T.auxScoreTimes(S.score,1).notes){
     const j=Math.round((n.t+1.16)*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin(.55*k)*Math.exp(-k/260);
   }
   AUX.bytes=new Uint8Array(T.Core.synthToWav(x,x,1,sr));
   await T.syncGo(300);
   return AUX.sync.drumParts[1].pts[0];
 });
 assert(Math.abs(rerun-1.16)<.03);
 const common=await page.evaluate(async()=>{
   const {S,AUX}=T;
   S.trackIndex=0;T.drumSyncPanel();
   const sr=24000,x=new Float32Array(sr*12);
   for(const n of T.auxScoreTimes(S.score,0).notes){
     const j=Math.round((n.t+1.12)*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin(.55*k)*Math.exp(-k/260);
   }
   AUX.bytes=new Uint8Array(T.Core.synthToWav(x,x,1,sr));
   await T.syncGo();
   return {pts:AUX.sync.pts,bass:AUX.sync.drumParts[0].pts,drum:AUX.sync.drumParts[1].pts,play:S.pendingSeek?.play};
 });
 assert.deepEqual(common.pts,before.points);assert(Math.abs(common.bass[0]-1.12)<.03);assert.equal(common.drum[0],rerun);assert(common.play);
 await page.evaluate(()=>{
   const {S,AUX}=T;
   S.trackIndex=1;T.drumSyncPanel();
   const sr=24000,x=new Float32Array(sr*13);
   const note=(t,p)=>{const j=Math.round(t*sr);for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin((p===36?.02:.55)*k)*Math.exp(-k/260);};
   note(1,36);
   for(const n of T.auxScoreTimes(S.score,1).notes)note(n.t+3,n.p);
   AUX.bytes=new Uint8Array(T.Core.synthToWav(x,x,1,sr));
   AUX.sync={...AUX.sync,drumParts:{...AUX.sync.drumParts,1:{name:S.score.tracks[1].name,pts:[1,3,5,7,9]}}};
   S.pendingSeek=null;T.waitForReview=true;T.chooseBar=true;T.job=T.syncGo();
 });
 await page.waitForFunction(()=>!!T.releaseReview,null,{timeout:5000});
 const waiting=await page.evaluate(()=>[T.request.eligible,T.AUX.sync.drumParts[1].pts[0],!!T.S.pendingSeek?.play,document.querySelector('#astraSyncStatus').textContent]);
 assert.deepEqual(waiting,[[1],1,false,'아스트라 답변 대기 중…']);
 const shifted=await page.evaluate(async()=>{
   T.releaseReview();await T.job;
   return [T.AUX.sync.drumParts[1].pts[0],T.S.pendingSeek?.play,document.querySelector('#astraSyncStatus').textContent];
 });
  const preview=await page.evaluate(()=>[T.S.pendingSeek?.tick,T.syncFirstPosition().seconds]);
 assert.deepEqual(preview,[3840,3]);
 assert.equal(shifted[0],3);assert(shifted[1]);assert.match(shifted[2],/아스트라.*1마디 뒤로/);
 const hold=await page.evaluate(async()=>{
   T.waitForReview=false;T.chooseBar=false;T.request=null;
   T.S.countIn=false;
   T.S.api.play=()=>{T.playRequested=true;};
   Object.defineProperty(T.S.api,'isReadyForPlayback',{value:true,configurable:true});
   await T.syncGo();
   return [T.request?.audit?.[0],T.AUX.sync.drumParts[1].pts[0]];
 });
 assert(hold[0]);assert.equal(hold[1],3);
 await page.waitForFunction(()=>T.playRequested,null,{timeout:5000});
 const start=await page.evaluate(async()=>{
   const {S,AUX,Core}=T;
   const sr=24000,x=new Float32Array(sr*16);
   T.auxScoreTimes(S.score,1).notes.forEach(n=>{
     const j=Math.round((n.t+.45)*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin(.55*k)*Math.exp(-k/260);
   });
   AUX.bytes=new Uint8Array(Core.synthToWav(x,x,1,sr));
   AUX.sync={...AUX.sync,pts:[-2,0,2,4,6],off:-2,drumParts:{...AUX.sync.drumParts,1:{name:'드럼',pts:[-2,0,2,4,6]}}};
   const bass=T.events()[0];
   T.reviewStart=450;
   await T.syncGo();
   const from=T.syncFirstPosition(),buttons=Array.from(document.querySelectorAll('[data-a="start-choice"]'));
   const labels=buttons.map(x=>x.textContent);
   buttons[1].click();const to=T.syncFirstPosition();
   document.querySelector('[data-a=start-choice]').click();
   const back=T.syncFirstPosition();
   const p=S.pendingSeek;window.testPlayer={currentTime:0};p.before();
   return {from,to,back,labels,played:window.testPlayer.currentTime,same:bass.join()===T.events()[0].join(),tick:p.tick};
 });
 assert(start.labels.length>=3);assert(start.same);
 assert(Math.abs(start.from.seconds-.45)<.04);assert(start.to.seconds!==start.from.seconds);assert.equal(start.from.tick,start.back.tick);assert(Math.abs(start.from.seconds-start.back.seconds)<1e-6);
 assert(start.tick>3840);assert(Math.abs(start.played-.45)<.04);
 console.log('PASS first bar, different recommendations, stable replay',start);
 console.log('PASS one-bar shift, wait for review, replay, review with no changes',shifted);
 // 음원이 첫 마디 중간에서 시작하면 첫 마디 시각은 마이너스다 (2026-12-20 수호 「인사」).
 const minus=await page.evaluate(async()=>{
   const {S,AUX,Core}=T,sr=24000,x=new Float32Array(sr*16),lead=-1.1;
   T.auxScoreTimes(S.score,1).notes.forEach(n=>{
     const j=Math.round((n.t+lead)*sr);if(j<0)return;
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin(.55*k)*Math.exp(-k/260);
   });
   const run=async first=>{
     AUX.bytes=new Uint8Array(Core.synthToWav(x,x,1,sr));
     const pts=[0,2,4,6,8].map(t=>t+first);
     AUX.sync={...AUX.sync,pts:[0,2,4,6,8].map(t=>t+lead),off:lead,beats:undefined,drumParts:{1:{name:S.score.tracks[1].name,pts}}};
     await T.compareStarts();
     const from=T.syncFirstPosition(),p=S.pendingSeek;window.testPlayer={currentTime:5};p.before();
     const menu=Array.from(document.querySelectorAll('[data-a="start-choice"]'),b=>b.textContent);
     return {first:AUX.sync.drumParts[1].pts[0],from,menu,played:window.testPlayer.currentTime};
   };
   const kept=await run(lead),lost=await run(.4);
   const i=lost.menu.findIndex(t=>t.includes('음원보다 먼저')&&Math.abs(parseFloat(t.split('·').at(-1))-lead)<.04);
   if(i>=0)document.querySelectorAll('[data-a="start-choice"]')[i].click();
   return {kept,lost,i,picked:AUX.sync.drumParts[1].pts[0]};
 });
 console.log('Minus start',JSON.stringify(minus));
 assert(Math.abs(minus.kept.first+1.1)<.001);assert.equal(minus.kept.played,0);
 assert(Math.abs(minus.kept.from.tick-1.1*1920)<3);
 assert(minus.i>=0);assert(Math.abs(minus.picked+1.1)<.04);
 console.log('PASS minus start kept, recommended and replayed from the first audible beat');
 const reviewed=await page.evaluate(async()=>{
   const {S,AUX,Core}=T,sr=24000;
   const run=async(lead,old,hold=false)=>{
     const x=new Float32Array(sr*26);
     for(const n of T.auxScoreTimes(S.score,1).notes){
       const j=Math.round((n.t+lead)*sr);if(j<0)continue;
       for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin(.55*k)*Math.exp(-k/260);
     }
     AUX.bytes=new Uint8Array(Core.synthToWav(x,x,1,sr));
     AUX.sync={...AUX.sync,drumParts:{1:{name:S.score.tracks[1].name,pts:[0,2,4,6,8].map(t=>t+old)}}};
     T.reviewStart=Math.round(lead*1000);T.hold=hold;T.request=null;S.pendingSeek=null;
     await T.syncGo();
     return {first:AUX.sync.drumParts[1].pts[0],starts:T.request?.starts,play:S.pendingSeek?.play,status:document.querySelector('#astraSyncStatus').textContent};
   };
   return [await run(-1.1,.4),await run(17.2,-.8),await run(-1.1,.4,true)];
 });
 for(const [i,lead] of [-1.1,17.2,.4].entries()){
   const r=reviewed[i];console.log('Astra',r.status,r.first);
   assert(r.starts?.length>1&&r.play&&Math.abs(r.first-lead)<.04,JSON.stringify(r));
   assert.match(r.status,i===2?/아스트라 비교 추천/:/아스트라 · 첫 마디/);
 }
 const held=await page.evaluate(async()=>{
   const {S,AUX}=T,sr=24000,x=new Float32Array(sr*9),d=T.auxScoreTimes(S.score,1);
   T.reviewStart=null;T.chooseBar=T.waitForReview=false;T.request=null;
   for(const n of d.notes){
     const j=Math.round((n.t+1+(n.t>=2&&n.t<4?.23:0))*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin((n.p===36?.02:.55)*k)*Math.exp(-k/260);
   }
   const audit=SoohoDrums.compareBars(x,sr,d,[-1,1,3,5,7]).audit;
   AUX.bytes=new Uint8Array(T.Core.synthToWav(x,x,1,sr));
   AUX.sync={...AUX.sync,drumParts:{...AUX.sync.drumParts,1:{name:S.score.tracks[1].name,pts:[1,3,5,7,9]}}};
   T.drumSyncPanel();
   const check=document.querySelector('#astraSyncOn'),go=document.querySelector('[data-a="syncgo"]');
   check.click();const local=go.textContent;check.click();
   const before=JSON.stringify(AUX.sync.drumParts);
   await T.syncGo();
   const btn=document.querySelector('[data-a="repair-toggle"]'),status=document.querySelector('#astraSyncStatus').textContent;
   const same=before===JSON.stringify(AUX.sync.drumParts),visible=!btn.hidden,req=T.request;
   const bass=JSON.stringify(AUX.sync.drumParts[0]);
   btn.click();const changed=before!==JSON.stringify(AUX.sync.drumParts)&&bass===JSON.stringify(AUX.sync.drumParts[0]);
   btn.click();const back=before===JSON.stringify(AUX.sync.drumParts);
   S.trackIndex=0;T.drumSyncPanel();
   return {local,status,same,visible,changed,back,cleared:btn.hidden,once:req===T.request,ids:audit.map(r=>r[0])};
 });
 console.log('Held',held);
 assert.match(held.local,/싱크 맞추기$/);assert.match(held.status,/기존 싱크 유지/);
 assert(held.ids.includes(-1)&&held.ids.includes(2));
 assert(held.same&&held.visible&&held.changed&&held.back&&held.cleared&&held.once);
 const front=await page.evaluate(async()=>{
   const {S,AUX,Core}=T,sr=24000,x=new Float32Array(sr*13);
   S.trackIndex=1;
   const original=[.5,2.5,4.5,6.5,8.5];
   for(const n of T.auxScoreTimes(S.score,1).notes){
     const j=Math.round((n.t+2.5+(n.t>=6?.12:0))*sr);
     for(let k=0;k<1000;k++)x[j+k]+=.6*Math.sin(.55*k)*Math.exp(-k/260);
   }
   AUX.bytes=new Uint8Array(Core.synthToWav(x,x,1,sr));
   AUX.sync={...AUX.sync,drumParts:{...AUX.sync.drumParts,1:{name:S.score.tracks[1].name,pts:original}}};
   const bass=AUX.sync.drumParts[0];T.drumSyncPanel();
   const click=async a=>{
     S.pendingSeek=null;
     document.querySelector('[data-a="front-'+a+'"]').click();
     for(let i=0;i<300&&AUX.busy;i++)await new Promise(r=>setTimeout(r,10));
     if(!S.pendingSeek?.play)throw Error('no replay '+a);
     return AUX.sync.drumParts[1].pts.slice();
   };
   const next=await click('next'),prev=await click('prev'),back=await click('back');
   window.__gpvVocalTest=()=>{
     const v=new Float32Array(44100*5);
     for(let i=Math.round(1.64*44100);i<v.length;i++)v[i]=.2*Math.sin(i*.1);
     return v;
   };
   const vocal=await click('vocal'),fit=await click('fit');
   delete window.__gpvVocalTest;
   return {next,prev,back,vocal,fit,bass:bass===AUX.sync.drumParts[0]};
 });
 console.log('Front',front);
 assert.deepEqual(front.next.slice(0,3),[2.5,4.5,6.5]);
 assert(Math.abs(front.next[4]-10.62)<.035);
 assert.equal(front.prev[0],.5);
 assert.deepEqual(front.back,[.5,2.5,4.5,6.5,8.5]);
 assert(front.bass&&Math.abs(front.vocal[1]-1.64)<.02);
 assert.deepEqual(front.fit.slice(0,3),front.vocal.slice(0,3));
 const tempo=await page.evaluate(()=>{
   const bars=Array.from({length:65},(_,i)=>4*i),end=260;
   const onsets=bars.slice(1).flatMap((t,i)=>[t,t+.25*(i%5+1),t+2.25]);
   const pts=[...bars,end].map(t=>1.64+(t-4)*60/90),env=new Float32Array(21576);
   const fit=()=>T.vocalTempoFit({bars,end,onsets},pts,env,1);
   const unchanged=fit()===pts;
   for(const t of onsets)env[Math.round((1.64+(t-4)*60/73)*100)]=1;
   const aligned=fit();
   return {unchanged,start:aligned[1],end:aligned.at(-1)};
 });
 assert(tempo.unchanged&&Math.abs(tempo.start-1.64)<.001&&Math.abs(tempo.end-(1.64+256*60/73))<.02);
 assert.deepEqual(errors,[]);
 console.log('PASS drum-only alignment, bass, tempo, cursor, seek and reset');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
