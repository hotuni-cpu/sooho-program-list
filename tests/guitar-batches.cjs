const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const mode of ['agree','conflict','legacy']){
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async mode=>{
   const {S,AT:a}=viewerTest, cfg=new a.Settings();
   const score=a.importer.ScoreLoader.loadAlphaTex(' . '+Array(172).fill(':1 5.3').join(' | '),cfg);
   const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
   const original=UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars[0]);
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);
   g.fillStyle='black';g.fillText('TAB',155,126);
   const tab={bars:Array.from({length:172},()=>({at:{page:0,top:110,gap:14,left:140,edge:510}}))};
   const args={a,bytes,tab,app:'viewer',batch:172,jobTitle:'진행 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const calls=[],orig=window.fetch;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,meterRead:mode!=='legacy',guitarWhole:'TAB-3.3'};
     if(!url.endsWith('/status')){
       calls.push([b.whole,b.images.length]);
       if(b.whole==='meter')reply.meter=mode==='conflict'&&calls.length===3?[3,4]:[2,4];
       else if(b.whole==='write'){
         if(!b.repair)reply.bars=Array(172).fill(':2 5.3');
         else{
           if(document.querySelectorAll('.gpBrief .hold').length>12)throw Error('all marked for retry');
           if(b.images.length>12||b.repair.some(([id],i)=>id!==i+1))throw Error('batch mapping');
           reply.bars=b.images.map(()=>calls.length===(mode==='legacy'?2:4)?':2 5.3':':1 5.3');
         }
       }else{
         if(b.meters.some(m=>m[0]!== (mode==='agree'?2:4)))throw Error('unsafe meter change');
         reply.checked=b.images.map((_,i)=>i+1);
         reply.issues=[];
       }
     }
     return {ok:true,json:async()=>reply};
   };
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode=direct]').click();
   for(let j=0;j<800&&d.open;j++){
     if(d.querySelector('.current').textContent.length>210)throw Error('oversized status');
     await new Promise(r=>setTimeout(r,75));
   }
   if(d.open){console.log(d.querySelector('.current').textContent);d.querySelector('button').click();}
   if(!await run)throw Error('not verified');
   return calls;
 },mode);
 await page.close();
 const checks=mode==='legacy'?[]:[['meter',1],['meter',1]];
 const fixes=mode==='agree'?[]:[...Array(14).fill(['write',12]),['write',4],['write',12]];
 assert.deepEqual(result,[['write',172],...checks,...fixes,['check',172]]);
 console.log('PASS',mode);
 }
 console.log('PASS 172 bars, 16 rhythm repair batches with unchanged retry, final verification');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
