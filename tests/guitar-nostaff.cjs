// 여러 단 악보에서 그 기타의 타브가 없는 줄(left·top 없는 마디)이 있어도 검수가 멈추지 않는지,
// 그 마디는 AI 로 보내지 않고 쉬는 마디로 남는지, 멈춘 뒤 시계가 서는지 확인한다. 실제 AI 는 부르지 않는다.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium,viewerPage}=require('./viewer-browser');
// tabscan 이 실제로 만드는 모양에서 시험 값을 가져온다.
const made=fs.readFileSync(path.join(__dirname,'../tabscan.js'),'utf8').match(/out\.push\(\{ beats: \[\{ units: ALLOWED[^;]*?at: (\{[^}]*\}) \}\)/);
assert.ok(made&&!/left|top/.test(made[1]),'tabscan 의 타브 없는 줄 표시가 바뀜');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const mode of ['smart','fast','engine','meter','notes','resume']){
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async mode=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=12,off=[0,6,7];
   const load=b=>a.importer.ScoreLoader.loadScoreFromBytes(b,cfg).tracks[0].staves[0].bars;
   const bars=Array.from({length:size},(_,i)=>off.includes(i)&&mode!=='notes'?':1 r':':1 5.3');
   let bytes=new a.exporter.Gp7Exporter().export(a.importer.ScoreLoader.loadAlphaTex(' . '+bars.join(' | '),cfg),cfg);
   // 실제 프로그램이 만드는 GP(마디마다 성부 4개)로 시험한다. 2026-12-23 이 차이로 저장이 멈췄다.
   if(mode!=='meter')bytes=TabGP.writeGp({title:'x',timeSig:[4,4],tuning:[40,45,50,55,59,64],instrument:'electric',
     bars:bars.map(t=>({beats:[{units:16,notes:t.includes('r')?[]:[{string:3,fret:5,pitch:60}],rest:t.includes('r')}]}))});
   if(mode==='meter'){
     const out=UploadProof.wholeGp(a,bytes,bars.map((t,i)=>off.includes(i)?null:':4 5.3 5.3 5.3'),false,[3,4],new Set(off));
     const got=load(out.bytes);
     return {ok:!out.issues.length&&off.every(i=>got[i].voices[0].beats.length===3&&got[i].voices[0].beats.every(b=>b.isRest))};
   }
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);g.fillStyle='black';
   for(let i=0;i<8;i++)g.fillRect(170+i*35,130,6,7+i);
   const tab={bars:Array.from({length:size},(_,i)=>({at:off.includes(i)?{page:0,edge:300+i,raw:16,timed:1,n:1}:
     {page:0,top:110,gap:14,left:140+i*4,edge:510+i*4,raw:16,n:1,timed:1,review:{reasons:['untimed']}}}))};
   const args={a,bytes,tab,app:'viewer',jobTitle:'타브 없는 줄',part:'일렉기타 1',multi:true,canvases:[canvas],current:()=>true};
   const calls=[],orig=window.fetch;let refuse=mode==='resume';
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body),whole=mode!=='engine';
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,...(whole?{guitarWhole:'TAB-3.3'}:{})};
     if(b.whole){
       calls.push([b.whole,b.images.length]);
       if(b.whole==='write')reply.bars=Array(b.images.length).fill(':1 7.3');
       else{
         if(refuse){document.querySelector('dialog.gpBrief[open] button').click();throw Error('stop');}
         reply.checked=b.images.map((_,i)=>i+1);reply.issues=[];
       }
     }else if(b.images){
       calls.push(['pair',b.ids]);
       reply.pages=b.ids.map(()=>({same:true,sure:true,beats:[],reviewedBy:'gpt-6.3-astra'}));
     }
     return {ok:true,json:async()=>reply};
   };
   const wait=async(f,n=400)=>{for(let j=0;j<n&&!f();j++)await new Promise(r=>setTimeout(r,50));return f();};
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief'),q=s=>d.querySelector(s);
   q('[data-mode='+(['smart','notes','resume'].includes(mode)?'smart':mode)+']').click();
   if(mode==='notes'){
     if(!await wait(()=>q('.signal').textContent==='적용 보류'))throw Error('no stop');
     const text=q('.current').textContent,t=q('.elapsed').textContent;
     await new Promise(r=>setTimeout(r,2300));
     const same=t===q('.elapsed').textContent;q('button').click();await run;
     return {ok:same&&text.includes('1마디 원본 좌표 누락')&&!calls.length,text,t};
   }
   if(mode==='fast'){
     if(!await wait(()=>!q('.draftActions').hidden))throw Error(q('.work').innerText);
     if(q('.overall span').textContent!=='초안 완성')throw Error('멈춘 표시');
     const t=q('.elapsed').textContent;await new Promise(r=>setTimeout(r,2300));
     if(t!==q('.elapsed').textContent)throw Error('clock');
     q('.continueSmart').click();
   }
   let out=await run;
   if(mode==='resume'){
     if(out)throw Error('stopped job applied');
     refuse=false;
     // 05:04 판이 남긴 상태: 쉬는 마디가 고칠 목록에 들어 있음
     await new Promise((ok,no)=>{const r=indexedDB.open('sooho-local-guitar-review',1);r.onerror=no;r.onsuccess=()=>{
       const t=r.result.transaction('jobs','readwrite'),s=t.objectStore('jobs'),g=s.get('viewer');
       g.onsuccess=()=>s.put({...g.result,wholeCandidate:null,wholeFix:{issues:off.map(i=>[i+1,'effect'])}},'viewer');
       t.oncomplete=()=>{r.result.close();ok();};};});
     out=await new Promise((resolve,reject)=>{
       UploadProof.offerReview('viewer',async()=>a,async(...x)=>{resolve(x);},()=>reject(Error('pick'))).catch(reject);
       wait(()=>document.querySelector('.guitarContinue [data-action=resume]')).then(b=>b.click());
     });
     const meta=JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer'));
     return {ok:meta.final===size,calls};
   }
   const got=load(out);
   return {ok:off.every(i=>got[i].voices[0].beats.every(b=>b.isRest))&&got.every((b,i)=>off.includes(i)||b.voices[0].beats[0].notes[0].fret===(mode==='engine'?5:7)),calls};
 },mode);
 console.log(mode,JSON.stringify(result));
 assert.ok(result.ok,mode);
 if(['smart','fast'].includes(mode))assert.deepEqual(result.calls,[['write',9],['check',9]]);
 if(mode==='engine')assert.ok(result.calls.every(([,ids])=>ids.every(i=>![1,7,8].includes(i))));
 await page.close();
 }
 console.log('타브 없는 줄 시험 통과');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
