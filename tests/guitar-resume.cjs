const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async()=>{
   const {S,AT:a}=viewerTest, cfg=new a.Settings();
   const score=a.importer.ScoreLoader.loadAlphaTex(' . '+Array(64).fill(':1 5.3').join(' | '),cfg);
   const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
   const original=UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars[0]);
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);
   g.fillStyle='black';g.fillText('TAB',155,126);
   const tab={bars:Array.from({length:64},()=>({at:{page:0,top:110,gap:14,left:140,edge:510}}))};
   const args={a,bytes,tab,part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const missing=[32,45,64],requests=[],final=[];
   const orig=window.fetch,progress='sooho.guitar.progress.v1';
   let resume=false;
   const response=o=>({ok:true,json:async()=>({ok:true,model:'gpt-6.3-astra',...o})});
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     if(url.endsWith('/status'))return response({session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarDirect:true,guitarFeedback:true,
       ...(resume?{guitarContextEngine:'TAB-2.4'}:{})});
     const {transcribe,ids,context,draft}=JSON.parse(opt.body);
     if(resume&&transcribe){
       requests.push(...ids);
       if(ids.length!==1||!context?.image||context.meter.join()!=='4,4'||draft[0].length)requests.push(-1);
     }
     if(!transcribe)final.push(...ids);
     return response({pages:ids.map(i=>!transcribe?{same:true,sure:true,beats:[]}:
      !resume&&missing.includes(i)?{same:false,sure:false,beats:[],reason:'unclear',transcribed:true}:
      {same:false,sure:true,beats:i<=31?[[1,0,0,[[3,6,'']]]]:original,transcribed:true})});
   };
   function begin(){
     const promise=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
     d.querySelector('[data-mode=direct]').click();return {promise,d};
   }
   const one=begin();
   for(let j=0;j<300&&JSON.parse(localStorage.getItem(progress)||'[]').length<61;j++)await new Promise(r=>setTimeout(r,100));
   one.d.querySelector('button').click();await one.promise;
   const saved=JSON.parse(localStorage.getItem(progress)||'[]');
   resume=true;
   const two=begin();
   for(let j=0;j<300&&two.d.open;j++)await new Promise(r=>setTimeout(r,100));
   if(two.d.open)two.d.querySelector('button').click();
   const out=await two.promise;
   return {saved:saved.length,patches:saved.filter(([,r])=>r.patch).length,requests,final:final.length,
     done:!!out,report:two.d.querySelector('.stats').textContent};
 });
 console.log(result);
 assert.equal(result.saved,61);assert.equal(result.patches,31);assert.deepEqual(result.requests,[32,45,64]);
 assert.equal(result.final,64);assert(result.done);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
