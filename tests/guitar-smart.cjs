const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 {
 for(const mode of ['apply','fast','smart','stall','early','mixed','recover','broken','split']){
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async mode=>{
   const {S,AT:a}=viewerTest, cfg=new a.Settings();
   const size=mode==='split'?14:8;
   const bars=Array(size).fill(':1 5.3');
   bars[1]=':1 (5.3 7.2)';
   bars[2]=':2 r 5.3';
   bars[3]=':2 5.3{d} :4 6.3';
   const score=a.importer.ScoreLoader.loadAlphaTex(' . '+bars.join(' | '),cfg);
   const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
   const original=UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars[0]);
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);
   g.fillStyle='black';g.fillText('TAB',155,126);
   const tab={bars:Array.from({length:size},(_,i)=>({at:{page:0,top:110,gap:14,left:140+i*4,edge:510+i*4,raw:16,n:1,timed:1}}))};
   const args={a,bytes,tab,app:'viewer',jobTitle:'진행 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   for(const i of [2,3])tab.bars[i].at.n=tab.bars[i].at.timed=2;
   tab.bars[5].at.review={reasons:['untimed']};
   for(let i=0;i<8;i++)g.fillRect(170+i*35,130,6,7+i);
   const calls=[],orig=window.fetch;
   let disconnected=false;
   if(mode==='split'){
     for(const bar of tab.bars)bar.at.review={reasons:['untimed']};
   }
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(b.whole){
       const n=b.images.length;
       calls.push([b.whole,n]);
       if(mode==='recover'&&b.whole==='check'&&!disconnected){disconnected=true;throw TypeError('offline');}
       if(((mode==='broken'&&n===1)||(mode==='split'&&n===12))&&b.whole==='write') return {ok:true,json:async()=>({...reply,bars:[]})};
       if(mode==='early'&&b.whole==='check'){
         document.querySelector('.finishEarly').click();
         throw Error('stop');
       }
       if(b.whole==='write'){
         reply.bars=n===size?bars.slice():Array(n).fill(':1 5.3');if(n===size)reply.bars[4]=':1 7.3';else {reply.bars[0]=' :1  7.3 ';if(n===2)reply.bars[1]=':1 8.3';}
       }else{
         reply.checked=b.images.map((_,i)=>i+1);reply.issues=mode==='split'&&n===14?Array.from({length:n},(_,i)=>[i+1,'detail']):['stall','broken'].includes(mode)?[[n===4?2:1,'fret']]:mode==='mixed'&&n===4?[[2,'fret'],[3,'fret']]:[];
       }
     }
     return {ok:true,json:async()=>reply};
   };
   let saved='',first=false;
   HTMLAnchorElement.prototype.click=function(){saved=this.download};
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode='+(['stall','early','mixed','recover','broken','split'].includes(mode)?'smart':mode==='apply'?'fast':mode)+']').click();
   for(let j=0;j<200&&d.open;j++){
     if(!d.querySelector('.draftActions').hidden&&!first){
       first=true;
       if(['stall','mixed','broken'].includes(mode))throw Error('unexpected manual wait');
       if(calls.length!==1||localStorage.getItem('sooho.guitar.study.v1')||
          JSON.parse(localStorage.getItem('sooho.guitar.suspect.v1')||'[]').length!==1)throw Error('draft or learning');
       d.querySelector('.draftSave').click();
       if(!saved.endsWith('.gp')||!d.open)throw Error('draft applied');
       if(mode==='apply'){
         const apply=d.querySelector('.applyDraft');
         if(apply.hidden)throw Error('apply missing');
         for(const action of ['cancel','useDraft']){
           apply.click();
           document.querySelector('.guitarContinue [data-action='+action+']').click();
           for(let wait=0;wait<100&&(document.querySelector('.guitarContinue')||action==='useDraft'&&d.open);wait++)await new Promise(r=>setTimeout(r,20));
           if(action==='cancel'&&!d.open)throw Error('cancel applied');
         }
         break;
       }
       d.querySelector('.continueSmart').click();
     }
     await new Promise(r=>setTimeout(r,50));
   }
   if(d.open)d.querySelector('button').click();
   const out=await run;
   if(mode==='apply'){
     if(!out)throw Error(JSON.stringify([d.returnValue,d.innerText,calls]));
     const bar=a.importer.ScoreLoader.loadScoreFromBytes(out,cfg).tracks[0].staves[0].bars[4];
     const data=JSON.parse(localStorage.getItem('sooho.guitar.device.v1'));
     return {ok:bar.voices[0].beats[0].notes[0].fret===7&&!data.scores.length&&data.drafts.length===1,calls};
   }
   if(mode==='early'){
     if(out||!saved.endsWith('.gp'))throw Error('early exit');
     saved='';
     const resume=UploadProof.offerReview('viewer',()=>{throw Error('unnecessary engine startup')},()=>{throw Error('no auto-apply')});
     for(let i=0;i<60&&!document.querySelector('button[data-action=takeDraft]');i++)await new Promise(r=>setTimeout(r,30));
     document.querySelector('button[data-action=takeDraft]').click();
     await resume;
     return {ok:saved.endsWith('.gp'),calls};
   }
   if(['stall','mixed','broken'].includes(mode)){
     const meta=JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer'));
     if(meta.final!==7||meta.draftReady!=='5'||meta.done||d.returnValue!=='savedDraft'||!saved.endsWith('.gp'))throw Error(JSON.stringify([meta,d.returnValue,calls]));
     saved='';
     await UploadProof.offerReview('viewer',()=>{throw Error('unexpected engine')},()=>{throw Error('unexpected apply')});
     if(document.querySelector('.guitarContinue[open]'))throw Error('blocking prompt');
     document.querySelector('#guitarResumeButton').click();
     document.querySelector('button[data-action=takeDraft]').click();
     for(let i=0;!saved&&i<60;i++)await new Promise(r=>setTimeout(r,30));
     return {ok:!out&&saved.endsWith('.gp'),calls};
   }
   if(mode==='split'){
     const meta=JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer'));
     return {ok:!out&&meta.final===2&&meta.draftReady.split(', ').length===12&&saved.endsWith('.gp'),calls};
   }
   if(mode==='recover')return {ok:!!out,calls};
   const again=UploadProof.verify(args),next=document.querySelector('dialog.gpBrief[open]');
   const history=JSON.parse(localStorage.getItem('sooho.guitar.device.v1'));
   if(history?.scores.length!==1||history.scores[0][1]!==3||history.scores[0][2]!==4)throw Error(JSON.stringify(history));
   next.querySelector('.device').click();
   for(let j=0;j<100&&next.querySelector('.device').disabled;j++)await new Promise(r=>setTimeout(r,30));
   const info=next.querySelector('.deviceInfo').textContent;
   if(!info.includes('반영 1마디')||next.querySelector('.deviceSave').hidden)throw Error(info);
   next.querySelector('.deviceSave').click();
   if(!saved.includes('기기 초안'))throw Error('missing draft');
   next.querySelector('button').click();
   if(await again)throw Error('draft applied');
   const callsBefore=calls.slice();
   const repeat=UploadProof.verify(args);
   document.querySelector('dialog.gpBrief[open] [data-mode=smart]').click();
   if(!await repeat||JSON.parse(localStorage.getItem('sooho.guitar.device.v1')).scores.length!==1)throw Error('duplicate song');
   return {ok:!!out,calls:callsBefore,first,status:d.querySelector('.current').textContent};
 },mode);
 console.log(mode,result);
 assert.ok(result.ok);
 if(mode==='apply'){
   assert.deepEqual(result.calls,[['write',8]]);
   await page.close();continue;
 }
 if(mode==='recover'||mode==='split'){
   assert.deepEqual(result.calls,mode==='recover'?[['write',8],['check',4],['check',4]]:[['write',14],['check',14],['write',12],['write',2],['check',2]]);
   await page.close();continue;
 }
 if(['stall','early','mixed','broken'].includes(mode)){
   const extra=mode==='mixed'?[['write',2],['check',1]]:['stall','broken'].includes(mode)?[['write',1]]:[];
   assert.deepEqual(result.calls,[['write',8],['check',4],...extra]);
   await page.close();continue;
 }
 assert.equal(result.first,mode==='fast');
 assert.deepEqual(result.calls,[['write',8],['check',4]]);
 await page.close();
 }
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
