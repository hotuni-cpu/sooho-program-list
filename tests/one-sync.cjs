// 싱크는 곡에 하나: 어느 악기에서 맞춰도 모든 악기가 같은 시각을 쓴다 (2026-12-24 20:01 수호). 구독 AI는 가짜 답.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 try{
 const page=await b.newPage({viewport:{width:1220,height:844},serviceWorkers:'block'});
 const html=fs.readFileSync(process.argv[2]||path.join(root,'viewer.html'),'utf8').replace("    createApi();",`    createApi();
    window.T={S,AT,loadScore,AUX,auxPanel,auxScoreTimes,drumSyncPanel,syncGo,syncLongGo,Core,auxApply,syncUndo,syncPrevBack,confirmScope,scopeCompleted,cleanCommonSync,syncIsOk,syncSigOf,completedSignature,recHash,auxBarAt};`)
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
   for(const [i,name] of [[0,'베이스'],[1,'드럼'],[-1,'모든 파트']])for(const off of [1.05,1.45]){
     choose(i);set(make(off));await T.syncGo();
     check(!AUX.sync.drumParts&&near(1.23),name+' '+off+' → 모두 1.23');
   }
   // 이미 맞으면 바꾸지 않는다
   const same=JSON.stringify(AUX.sync.pts);await T.syncGo();check(JSON.stringify(AUX.sync.pts)===same,'맞은 싱크는 그대로');
   await T.confirmScope();check(T.scopeCompleted(),'완료');choose(1);check(T.scopeCompleted(),'다른 악기에서도 완료');
   // 옛 파일: 공통은 완료 안 함, 베이스만 완료 → 베이스 시각이 곡의 싱크
   const part={name:'베이스',pts:at(1.23)},old=make(3,{drumParts:{0:part,1:{name:'드럼',pts:at(1.5)}},partDone:{0:T.recHash(JSON.stringify([part.name,part.pts]))}});
   T.cleanCommonSync(old);check(!old.drumParts&&!old.partDone&&old.pts[0]===1.23&&T.syncIsOk(old),'옛 파트 완료를 곡의 싱크로');
   const plain=make(1.23,{ok:5,drumParts:{1:{name:'드럼',pts:at(2)}}});T.cleanCommonSync(plain);check(plain.pts[0]===1.23&&T.syncIsOk(plain),'완료한 공통 싱크 유지');
   // 되돌리기 두 가지
   set(make(1.6));await T.syncUndo();check(near(1.23)&&T.scopeCompleted(),'직전 완료 싱크로');
   // AI 오래 검사: 가짜 구독 AI
   const calls=[];window.SoohoAstra={...SoohoAstra,good:()=>true,name:()=>'아스트라 6.3',fetch:async(p,o)=>{const b=JSON.parse(o.body);calls.push([p,b]);
     return new Response(JSON.stringify(p==='status'?{ok:true,model:'m',sync:true,session:'s'}:{ok:true,model:'m',accept:b.rows.map((_,k)=>k+1),cause:'mixed'}));}};
   choose(0);const bent=make(1.23);for(const k of [5,6])bent.pts[k]+=.21;set(bent);await T.syncLongGo();
   check(near(1.23)&&calls[0][0]==='status','AI 검사 뒤 모두 맞음');
   // 연결 안 되면 기기 안에서만
   window.SoohoAstra.fetch=async()=>{throw Error('off')};set(make(1.4));await T.syncLongGo();
   check(near(1.23)&&/연결하지 못함/.test(document.querySelector('#astraSyncStatus').textContent),'AI 없이도 맞춤');
   // 중지
   set(make(1.4));const p=T.syncLongGo();for(let k=0;k<400&&!/중지/.test(document.querySelector('[data-a="synclong"]').textContent);k++)await new Promise(r=>setTimeout(r,10));
   check(/중지/.test(document.querySelector('[data-a="synclong"]').textContent),'중지 단추');T.syncLongGo();await p;check(AUX.sync.pts[0]===1.4&&!AUX.busy,'중지하면 그대로');
   const names=[...document.querySelectorAll('#drumSyncScope button')].filter(b=>!b.hidden).map(b=>b.textContent.trim());
   return {log,names,status:document.querySelector('#astraSyncStatus').textContent};
 });
 console.log(out.log.join('\n'));console.log(out.names.join(' | '));
 assert(!out.names.some(t=>/미세 싱크|재검사|AI 추천/.test(t)));assert.deepEqual(errors,[]);
 await page.evaluate(()=>document.querySelector('#drumSyncScope').scrollIntoView());await page.screenshot({path:'/tmp/panel.png'});
 console.log('PASS one sync');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
