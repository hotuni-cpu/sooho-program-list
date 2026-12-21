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
   const args={a,bytes,tab,app:'viewer',jobTitle:'진행 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const music=Array(64).fill(':1 5.3');
   music[31]=':4 17.1{b (0 4)} 17.1{b (4 0)} 15.1 15.1';
   music[44]=':8 8.1{d} 5.1{gr h} 7.1{d} 3.1 :2 3.2';
   music[63]=':1 r';
   if(UploadProof.wholeGp(a,bytes,[':2 r',...music.slice(1)]).issues[0][1]!=='rhythm')throw Error('short measure passed');
   const calls=[],orig=window.fetch;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.1'};
     if(!url.endsWith('/status')){
       calls.push([b.whole,b.images.length]);
       if(b.whole==='write'){
         if(!b.repair){
           reply.bars=music.slice();
           reply.bars[31]=':4 (17.1';
           reply.bars[58]=':4 (5.3';
         }else{
           if(!b.syntax||b.repair.length!==2||b.meters.length!==2)throw Error('wrong repair');
           reply.bars=[music[31],music[58]];
         }
       }
       else if(calls.length===3)return {ok:false,json:async()=>({error:'마디별 오류 표시 확인 실패'})};
       else if(calls.length===4){if(!b.perBar)throw Error('missing alternative check');reply.checked=[1];reply.issues=[];}
       else{reply.checked=music.map((_,i)=>i+1);reply.issues=[];}
     }
     return {ok:true,json:async()=>reply};
   };
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode=direct]').click();
   for(let j=0;j<300&&d.open;j++){
     const retry=d.querySelector('.retry');
     if(!retry.hidden&&!retry.disabled&&retry.textContent.includes('다시 시도'))retry.click();
     await new Promise(r=>setTimeout(r,75));
   }
   if(d.open){console.log(d.querySelector('.current').textContent);d.querySelector('button').click();}
   const data=await run;
   if(!data)return {calls,error:d.querySelector('.current').textContent,log:d.querySelector('.feed').textContent.slice(0,200)};
   const b=a.importer.ScoreLoader.loadScoreFromBytes(data,cfg).tracks[0].staves[0].bars;
   return {calls,count:b.length,bend:b[31].voices[0].beats[0].notes[0].bendPoints.length,grace:b[44].voices[0].beats[1].graceType,rest:b[63].voices[0].beats[0].isRest};
 });
 console.log(result);
 assert.deepEqual(result,{calls:[['write',64],['write',2],['check',64],['check',64],['check',64]],count:64,bend:2,grace:2,rest:true});
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
