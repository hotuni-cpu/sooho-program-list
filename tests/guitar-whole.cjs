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
   const args={a,bytes,tab,app:'viewer',batch:64,jobTitle:'진행 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const music=Array(64).fill(':1 5.3');
   music[31]=':4 17.1{b (0 4)} 17.1{b (4 0)} 15.1 15.1';
   music[44]=':8 8.1{d} 5.1{gr h} 7.1{d} 3.1 :2 3.2';
   music[63]=':1 r';
   const marked=music.slice();
   marked[58]=':2 (5.2 5.3 5.4) (3.1 4.2 5.3 5.4){bd fermata medium}';
   const markedGp=UploadProof.wholeGp(a,bytes,marked);
   if(markedGp.issues.length)throw Error('effect round-trip '+JSON.stringify(markedGp.issues));
   const markedBar=a.importer.ScoreLoader.loadScoreFromBytes(markedGp.bytes,cfg).tracks[0].staves[0].bars[58];
   const chord=markedBar.voices[0].beats[1];
   if(chord.brushType!==a.model.BrushType.BrushDown||chord.fermata?.type!==1||chord.notes.length!==4)throw Error('stroke or fermata lost');
   if(UploadProof.wholeGp(a,bytes,[':2 r',...music.slice(1)]).issues[0][1]!=='rhythm')throw Error('short measure passed');
   const calls=[],orig=window.fetch;
   let lost=null,recovered=false,previewed=false;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(url.endsWith('/status')&&calls.length===6&&!previewed){
       const grid=document.querySelector('dialog.gpBrief .map');
       if(grid.querySelectorAll('.ok').length!==62||grid.querySelectorAll('.hold').length!==2)
         throw Error('saved audit not shown before handshake');
       previewed=true;
       return {ok:false,status:409,json:async()=>({error:'busy'})};
     }
     if(!url.endsWith('/status')){
       if(calls.length===11&&b.perBar){
         if(!lost){
           lost=opt.body;
           return {ok:false,status:503,json:async()=>({error:'아스트라 응답을 확인하지 못했습니다. 수동으로 검토하세요.'})};
         }
         if(lost!==opt.body)throw Error('unexpected request after lost reply');
         recovered=true;
       }
       calls.push([b.whole,b.images.length]);
       if(calls.length>=10){
         const map=document.querySelector('dialog.gpBrief .map');
         if(![57,59].every(i=>map.children[i].className==='ok')||map.children[58].className!=='now'||
            map.querySelectorAll('.ok').length!==63)throw Error('expected only bar 59 active');
       }
       if(b.whole==='write'){
         if(!b.repair){
           reply.bars=music.slice();
           reply.bars[31]=':4 (17.1';
           reply.bars[58]=':4 (5.3';
         }else{
           if(b.repair.length===1){
             if(b.issues[0][1]!=='effect')throw Error('wrong dispute topic');
             if(!b.refine||(calls.length===13&&!b.refine[0].includes('주법')))throw Error('feedback missing');
             reply.reasons=['주법 차이 확인'];
             reply.bars=[calls.length===13?':1 9.3':b.repair[0][1]];
           }else{
           if(b.repair.length!==2||b.meters.length!==2)throw Error('wrong repair');
           if(b.syntax)reply.bars=[music[31],music[58]];
           else{
             if(b.repair[0][1]!==music[31]||b.repair[1][1]!==music[58]||JSON.stringify(b.issues)!=='[[1,"effect"],[2,"fret"],[1,"rhythm"]]')throw Error('mapping');
             if(calls.length===6){
               d.querySelector('button').click();
               throw new DOMException('stopped','AbortError');
             }
             reply.bars=[music[31],calls.length===7?music[58]:':1 8.3'];
           }
           }
         }
       }
       else if(calls.length===3)return {ok:false,json:async()=>({error:'마디별 오류 표시 확인 실패'})};
       else if(calls.length===4){if(!b.perBar)throw Error('missing alternative check');reply.checked=[1];reply.issues=[];}
       else{
         reply.checked=b.images.map((_,i)=>i+1);
         reply.issues=calls.length===5?[[32,'effect'],[59,'fret'],[32,'rhythm']]:calls.length===9?[[2,'effect']]:calls.length===12?[[1,'effect']]:[];
         if(calls.length===12&&!b.perBar)throw Error('missing independent checks');
       }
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
   if(await run)throw Error('applied on stop');
   let data;
   const resumed=UploadProof.offerReview('viewer',async()=>a,async out=>{data=out;return null;});
   document.querySelector('[data-action=resume]').click();
   await Promise.race([resumed,new Promise((_,reject)=>setTimeout(()=>reject(Error(JSON.stringify(calls))),30000))]);
   if(!previewed)throw Error('busy preview skipped');
   if(!recovered)throw Error('independent retry skipped');
   if(!data)return {calls,error:d.querySelector('.current').textContent,log:d.querySelector('.feed').textContent.slice(0,200)};
   const b=a.importer.ScoreLoader.loadScoreFromBytes(data,cfg).tracks[0].staves[0].bars;
   const patch=Array(64).fill(null);patch[58]=':1 9.3';
   const migrated=UploadProof.wholeGp(a,data,patch,true);
   if(migrated.issues.length)throw Error('legacy GP patch failed');
   const saved=a.importer.ScoreLoader.loadScoreFromBytes(migrated.bytes,cfg).tracks[0].staves[0].bars;
   if(saved[58].voices[0].beats[0].notes[0].fret!==9||saved[31].voices[0].beats[0].notes[0].bendPoints.length!==2)throw Error('legacy notes changed');
   return {calls,corrected:b[58].voices[0].beats[0].notes[0].fret,count:b.length,bend:b[31].voices[0].beats[0].notes[0].bendPoints.length,grace:b[44].voices[0].beats[1].graceType,rest:b[63].voices[0].beats[0].isRest};
 });
 console.log(result);
 const [kind,n]=result.calls[8];
 assert.equal(kind,'check');
 assert.equal(n,2,'only failed measures 32 and 59 should be checked');
 assert.deepEqual(result,{calls:[['write',64],['write',2],['check',64],['check',64],['check',64],['write',2],['write',2],['write',2],['check',n],['write',1],['write',1],['check',1],['write',1],['check',1]],corrected:9,count:64,bend:2,grace:2,rest:true});
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
