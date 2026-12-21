const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 {
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async()=>{
   const {S,AT:a}=viewerTest, cfg=new a.Settings();
   const score=a.importer.ScoreLoader.loadAlphaTex(' . '+Array(8).fill(':1 5.3').join(' | '),cfg);
   const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
   const original=UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars[0]);
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);
   g.fillStyle='black';g.fillText('TAB',155,126);
   const tab={bars:Array.from({length:8},()=>({at:{page:0,top:110,gap:14,left:140,edge:510}}))};
   const args={a,bytes,tab,app:'viewer',jobTitle:'진행 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const calls=[],orig=window.fetch;
   const set=window.setTimeout;
   window.setTimeout=(fn,n,...a)=>set(fn,[3000,6000].includes(n)?20:n,...a);
   let singles=0,failures=0,corrected=false;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(b.whole){
       const n=b.images.length;
       calls.push([b.whole,n]);
       if(b.whole==='write'){
         if(b.repair&&n===4&&singles===4)corrected=true;
         reply.bars=Array(n).fill(corrected?':1 7.3':':1 5.3');
       }else{
         if(b.perBar&&n===4&&failures++<2)return {ok:false,status:503,json:async()=>({error:'응답 오류'})};
         if(b.perBar&&n===1)singles++;
         reply.checked=b.images.map((_,i)=>i+1);
         reply.issues=n===8?[[2,'effect'],[4,'effect'],[6,'detail'],[8,'effect']]:
           b.perBar&&singles===3?[[1,'fret']]:[];
       }
     }
     return {ok:true,json:async()=>reply};
   };
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode=direct]').click();
   for(let j=0;j<400&&d.open;j++)await new Promise(r=>setTimeout(r,50));
   if(d.open)d.querySelector('button').click();
   return {ok:!!await run,calls,corrected,singles};
 });
 assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.singles,4);
 assert.equal(result.corrected,true);
 assert.equal(result.calls.filter(([,n])=>n===8).length,2);
 console.log('PASS failed group split into four checks, no full restart',result.calls);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
