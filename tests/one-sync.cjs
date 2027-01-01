// 전체 싱크 회귀 시험. 악기별 잠금과 보정은 part-lock.cjs에서 검사한다.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1220,height:844},serviceWorkers:'block'});
 const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace("    createApi();",`    createApi();
    window.T={noRemote(){stemFromServer=async()=>null;},S,AT,loadScore,AUX,auxPanel,auxScoreTimes,drumSyncPanel,syncGo,syncLongGo,firstBeatGo,setBeats(o){dbGet=async()=>o;},Core,auxApply,syncUndo,syncPrevBack,confirmScope,auxRecOk,stemRun,offerStemAfterSync,scopeCompleted,cleanCommonSync,syncIsOk,syncSigOf,completedSignature,recHash,auxBarAt};`)
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','');
 await page.routeWebSocket('**/*',w=>w.close());
 await page.route('**/*',r=>{const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.match(/Bravura\.(woff2?|otf|eot)$/))return r.fulfill({path:path.join(dist,'font',path.basename(p)),headers});
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(root,'alphatab-sooho.js'),headers});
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
   for(const [i,name] of [[-1,'모든 파트']])for(const off of [1.05,1.45]){
     choose(i);set(make(off));await T.syncGo();
     check(!AUX.sync.drumParts&&near(1.23),name+' '+off+' → 모두 1.23');
   }
   // 이미 맞으면 바꾸지 않는다
   const same=JSON.stringify(AUX.sync.pts);await T.syncGo();check(JSON.stringify(AUX.sync.pts)===same,'맞은 싱크는 그대로');
   const engine=window.StemEngine;let attempts=0;
   window.StemEngine={busy(){attempts++;return true;}};
   await T.stemRun();check(!attempts,'완료 전 분리 차단');
   T.noRemote();
   window.StemEngine={...engine,busy:()=>false,separateFile:async file=>{
     attempts++;check(file.name===AUX.name,'연결 음원 전달');throw Object.assign(Error('stop'),{code:'cancelled'});
   }};
   const press=()=>document.querySelector('#auxSyncOkBtn').click();
   press();
   for(let i=0;i<100&&(!attempts||AUX.sep);i++)await new Promise(r=>setTimeout(r,20));
   check(attempts===1&&!document.querySelector('#viewAsk'),'전체 완료 클릭으로 자동 분리');
   const locked=AUX.sync;
   press();await new Promise(r=>setTimeout(r,50));
   check(attempts===2&&locked===AUX.sync,'싱크 유지하고 분리 재시도');
   attempts=0;window.StemEngine={busy(){attempts++;return true;}};
   choose(1);const later=T.offerStemAfterSync();
   const click=async label=>{
     const b=[...document.querySelectorAll('#viewAsk button')].find(b=>b.textContent===label);
     check(b,'분리 제안 '+label);b.click();await Promise.resolve();
   };
   await click('나중에');await later;check(!attempts,'나중에 선택');
   const stale=T.offerStemAfterSync(),original=AUX.bytes;
   AUX.bytes=new Uint8Array(3);await click('음원 분리하기');await stale;AUX.bytes=original;
   check(!attempts,'다른 음원');
   const yes=T.offerStemAfterSync();await click('음원 분리하기');await yes;
   check(attempts===1,'완료 후 선택한 경우에만 분리');
   window.StemEngine=engine;
   check(T.scopeCompleted(),'완료');choose(1);check(T.scopeCompleted(),'다른 악기에서도 완료');
   // 옛 파일: 공통은 완료 안 함, 베이스만 완료 → 베이스 시각이 곡의 싱크
   const part={name:'베이스',pts:at(1.23)},old=make(3,{drumParts:{0:part,1:{name:'드럼',pts:at(1.5)}},partDone:{0:T.recHash(JSON.stringify([part.name,part.pts]))}});
   T.cleanCommonSync(old);check(!old.drumParts&&!old.partDone&&old.pts[0]===1.23&&T.syncIsOk(old),'옛 파트 완료를 곡의 싱크로');
   const plain=make(1.23,{ok:5,drumParts:{1:{name:'드럼',pts:at(2)}}});T.cleanCommonSync(plain);check(plain.pts[0]===1.23&&T.syncIsOk(plain),'완료한 공통 싱크 유지');
   // 되돌리기 두 가지
   set(make(1.6));await T.syncUndo();check(near(1.23)&&T.scopeCompleted(),'직전 완료 싱크로');
   choose(-1);
   // 첫 박 단추: 마디 안에서만. 음원의 진짜 첫 박은 1.23+2j
   const beats=Array.from({length:n*4+4},(_,k)=>1.23+k*.5),D={v:2,beats,downs:beats.filter((_,k)=>k%4===0)},exact=()=>Math.max(...AUX.sync.pts.map((v,j)=>Math.abs(v-1.23-j*2)));
   const bent=(o,f)=>{const y=make(o);y.pts=y.pts.map((v,j)=>+(v+(f?f(j):0)).toFixed(3));y.off=y.pts[0];return y;};
   for(const [db,name] of [[D,'첫 박 찾음'],[null,'첫 박 모델 없음']]){T.setBeats(db);
     for(const [i,who] of [[-1,'모든 파트']])for(const [f,what] of [[null,'0.04초 늦음'],[j=>j>=5&&j<9?.5:-.02,'네 마디만 한 박 밀림'],[j=>((j*7)%5-2)*.03,'마디마다 들쭉날쭉']]){
       choose(i);set(bent(f?1.23:1.27,f));await T.firstBeatGo(false);
       check(exact()<=(db?.012:.03),name+' · '+who+' · '+what+' → 가장 큰 차이 '+(exact()*1000).toFixed(0)+'ms');
     }
   }
   // 옵션 둘: 켜고 끄기, 기억, 네 가지 모두 첫 박을 맞춤
   T.setBeats(D);const opt=k=>document.querySelector('[data-a="beat-'+k+'"]');auxPanel(true);
   check(['kick','fine'].every(k=>opt(k).getAttribute('aria-pressed')==='true'),'옵션 둘 다 켜져 있음');
   const words=[];for(const press of [[],['kick'],['fine'],['kick']]){for(const k of press)opt(k).click();
     choose(-1);set(bent(1.27));await T.firstBeatGo(false);check(exact()<=.03,'옵션 '+['kick','fine'].map(k=>opt(k).getAttribute('aria-pressed')).join('/')+' '+(exact()*1000).toFixed(0)+'ms');words.push(document.querySelector('#astraSyncStatus').textContent);}
   console.log(words.join('\n'));check(/(스네어|킥) [\d.]+초/.test(words[0])&&/베이스 [\d.]+초/.test(words[1])&&words.every(w=>/칼박/.test(w)),'옵션대로 잼');
   check(JSON.parse(localStorage.getItem('gpv.firstBeat.v1')).fine===false,'옵션 기억');opt('fine').click();
   // 마디 순서는 절대 안 바뀐다: 한 마디 통째로 밀린 싱크는 이 단추가 건드리지 않는다
   T.setBeats(D);set(bent(3.23));await T.firstBeatGo(false);check(AUX.sync.pts.every((v,j)=>Math.abs(v-3.23-j*2)<1),'마디 순서 그대로');
   // AI: 가짜 구독 AI가 받아들임 / 거절 / 끊김 / 중지
   const calls=[];const fake=accept=>{window.SoohoAstra={...SoohoAstra,good:()=>true,name:()=>'아스트라 6.3',fetch:async(p,o)=>{const b=JSON.parse(o.body);calls.push([p,b]);
     return new Response(JSON.stringify(p==='status'?{ok:true,model:'m',sync:true,session:'s'}:{ok:true,model:'m',accept:accept?b.rows.map((_,k)=>k+1):[],cause:'mixed'}));}};};
   choose(-1);for(const ok of [true,false]){fake(ok);calls.length=0;set(bent(1.23,j=>j>=5&&j<9?.5:.03));await T.syncLongGo();
     check(exact()<=.012&&calls[0][0]==='status'&&calls.length>=2&&calls.length<=5,'AI '+(ok?'받아들임':'거절해도 나빠지지 않게')+' '+(exact()*1000).toFixed(0)+'ms');
     for(const [p,b] of calls.slice(1))check(b.rows.every(r=>r.length===7&&r.every(Number.isInteger)&&r[0]<=r[1]&&Math.abs(r[2])<=1000&&r[2]&&r[3]>=0&&r[3]<r[4]&&r[4]<=1000&&r[5]>=2&&r[6]>=1),'도우미가 받는 모양');}
   window.SoohoAstra.fetch=async()=>{throw Error('off')};set(bent(1.27));await T.syncLongGo();
   check(exact()<=.012&&/연결하지 못함/.test(document.querySelector('#astraSyncStatus').textContent),'AI 없이도 맞춤');
   set(bent(1.27));const p=T.syncLongGo();for(let k=0;k<400&&!/중지/.test(document.querySelector('[data-a="synclong"]').textContent);k++)await new Promise(r=>setTimeout(r,10));
   check(/중지/.test(document.querySelector('[data-a="synclong"]').textContent),'중지 단추');T.syncLongGo();await p;check(AUX.sync.pts[0]===1.27&&!AUX.busy,'중지하면 그대로');
   set(bent(1.27));await T.firstBeatGo(false);
   const names=[...document.querySelectorAll('#drumSyncScope button')].filter(b=>!b.hidden).map(b=>b.textContent.trim());
   return {log,names,status:document.querySelector('#astraSyncStatus').textContent};
 });
 console.log(out.log.join('\n'));console.log(out.names.join(' | '));console.log(out.status);
 assert(!out.names.some(t=>/미세 싱크|재검사|AI 추천/.test(t)));assert.deepEqual(errors,[]);
 // 전체 싱크 단추와 첫 박 단추는 서로 다른 칸에 있고 이름으로 구분된다 (2026-12-24 22:54 수호)
 const box=await page.evaluate(()=>Object.fromEntries(['syncgo','algolist','front-prev','firstbeat','synclong','beat-kick','beat-fine'].map(a=>{const x=document.querySelector('#auxPad [data-a="'+a+'"]');return [a,x.closest('.sync-box').className+'|'+x.textContent];})));
 for(const a of ['syncgo','algolist','front-prev'])assert.match(box[a],/sync-box whole/);
 for(const a of ['firstbeat','synclong','beat-kick','beat-fine'])assert.match(box[a],/sync-box first/);
 assert.match(box.syncgo,/전체 싱크/);for(const a of ['firstbeat','synclong'])assert.match(box[a],/첫 박/);
 await page.evaluate(()=>document.querySelector('#drumSyncScope').scrollIntoView());await page.screenshot({path:path.join(require('node:os').tmpdir(),'sooho-panel.png')});await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.querySelector('#drumSyncScope').scrollIntoView());await page.screenshot({path:path.join(require('node:os').tmpdir(),'sooho-panel-phone.png')});
 console.log('PASS one sync');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
