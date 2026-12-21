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
   const score=a.importer.ScoreLoader.loadAlphaTex(' . '+Array(16).fill(':1 5.3').join(' | '),cfg);
   const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
   const original=UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars[0]);
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);
   g.fillStyle='black';g.fillText('TAB',155,126);
   const tab={bars:Array.from({length:16},()=>({at:{page:0,top:110,gap:14,left:140,edge:510}}))};
   const args={a,bytes,tab,app:'viewer',jobTitle:'진행 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const calls=[],orig=window.fetch;
   const render=SoohoDrums.renderPartProof;
   let renders=0;
   SoohoDrums.renderPartProof=(...args)=>{renders++;return render(...args);};
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(b.whole){
       const n=b.images.length;
       calls.push([b.whole,n]);
       if(calls.length>12)throw Error('rotation loop');
       if(b.whole==='write'){
         if(b.repair){
           if(!JSON.parse(localStorage.getItem('sooho.guitar.study.v1')||'[]').length)throw Error('final bars not learned');
           const dialog=document.querySelector('.gpBrief');
           if(!dialog.querySelector('.meters b').textContent.startsWith('16 / 16'))throw Error('lost first pass');
           if(dialog.querySelectorAll('.map .ok').length!==3)throw Error('lost final pass');
         }
         reply.bars=Array(n).fill(':1 5.3');
       }else{
         reply.checked=b.images.map((_,i)=>i+1);
         reply.issues=n===16?Array.from({length:13},(_,i)=>[i+1,'detail']):[];
       }
     }
     return {ok:true,json:async()=>reply};
   };
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode=direct]').click();
   for(let j=0;j<400&&d.open;j++)await new Promise(r=>setTimeout(r,50));
   if(d.open)d.querySelector('button').click();
   return {ok:!!await run,calls,renders};
 });
 assert.ok(result.ok,JSON.stringify(result));
 assert.deepEqual(result.calls,[['write',16],['check',16],['write',12],['write',1],['write',12],['write',1],['check',12],['check',12],['check',1],['check',1],['check',13]]);
 assert.ok(result.renders<=2);
 console.log('PASS 13 disputed bars, first-pass retained, renders',result.renders);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
