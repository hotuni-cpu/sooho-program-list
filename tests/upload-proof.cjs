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
   const s=a.importer.ScoreLoader.loadAlphaTex('\\tempo 73 . :1 5.3 | :1 7.4',cfg);
   const bytes=new a.exporter.Gp7Exporter().export(s,cfg);
   const canvas=document.createElement('canvas');canvas.width=800;canvas.height=260;
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,800,260);ctx.fillStyle='black';ctx.fillText('TAB',25,100);
   const tab={bars:[0,1].map(j=>({at:{page:0,top:90,gap:14,left:400*j,edge:400*j+390}}))};
   const sheet=document.createElement('canvas');sheet.width=460;sheet.height=410;
   const pen=sheet.getContext('2d');
   for(let n=0;n<5;n++)pen.fillRect(0,60+n*10,460,1);
   for(let n=0;n<6;n++)pen.fillRect(0,190+n*14,460,1);
   pen.fillRect(195,71,14,6);
   if(UploadProof.upperStaff(sheet,{left:10,edge:450,top:190},14)!==60)throw Error('upper staff missed');
   const args={a,bytes,tab,part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const batches=[],error=[],response=o=>({ok:true,json:async()=>({ok:true,model:'gpt-6.3-astra',...o})});
   const fixed=[[2,1,0,[[3,5,'']]],[8,0,3,[[2,5,'pm']]],[8,0,3,[[2,7,'pm']]],[8,0,3,[[3,5,'pm']]]];
   const stats={fret:[[0,4],[0,5],[0,0],[4,0],[5,0],[0,0]]};
   if(UploadProof.selectMethod(stats,'fret',new Set())!==4||UploadProof.selectMethod(stats,'fret',new Set([4]))!==3||
      UploadProof.selectMethod(stats,'fret',new Set([4,3]))!==2)error.push('rank did not adapt');
   const orig=window.fetch;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     if(url.endsWith('/status'))return response({session:'fake',uploadProof:true,guitarEngine:'TAB-2.2',guitarFeedback:true});
     const {draft,images,feedback,method}=JSON.parse(opt.body);
     if(batches.length===1&&(feedback[0]?.focus!=='rhythm'||feedback[0]?.events.length!==4||
       JSON.stringify(feedback[0].proposed)!==JSON.stringify(fixed)||feedback[1]))error.push('feedback mismatch');
     if(batches.length===4&&(method!==0||feedback[0]?.focus!=='rhythm'||feedback[0]?.proposed.length))error.push('lesson not reused');
     if(!images.every(x=>x.length>5000))error.push('missing proof');
     batches.push(draft.length);
     return response({pages:draft.map((b,j)=>batches.length<=2&&!j?{same:false,sure:true,reason:'셋잇단음',beats:fixed}:{same:true,sure:true,beats:[],focus:feedback[j]?.focus})});
   };
   const promise=UploadProof.verify(args);
   const d=document.querySelector('dialog[open]:last-of-type'),[stop,start,apply]=d.querySelectorAll('button');
   if(!start.offsetWidth||!apply.offsetWidth||start.dataset.mode!=='engine'||apply.dataset.mode!=='direct'||d.querySelector('select'))error.push('two visible choices');
   const signal=d.querySelector('.signal');
   start.click();
   for(let j=0;j<60 && signal.dataset.proofState!=='running';j++)await new Promise(r=>setTimeout(r,50));
   const css=getComputedStyle(signal);
   if(css.animationName!=='soohoProofPulse'||css.animationDuration!=='2.8s'||!signal.textContent.includes('검수 중')
     ||start.offsetWidth||!stop.offsetWidth||!d.querySelector('.feed li')||d.querySelectorAll('progress').length!==2)error.push('running indicator');
   for(let j=0;d.open&&j<120;j++)await new Promise(r=>setTimeout(r,100));
   if(!d.querySelector('.work details').textContent.includes('프렛')||!d.querySelector('.work details').textContent.includes('셋잇단음'))error.push('missing explanation');
   const learned=JSON.parse(localStorage.getItem('sooho.guitar.strategies.v1'));
   if(learned.ids.length!==6||!learned.stats.rhythm)error.push('learning missing');
   const label=d.querySelector('.current').textContent;
   if(d.open)stop.click();
   const out=await promise;
   if(!JSON.parse(localStorage.getItem('sooho.guitar.reject.v1')||'[]').length)error.push('missing rejection');
   const restored=UploadProof.verify(args),rDlg=document.querySelector('dialog[open]:last-of-type');
   rDlg.querySelectorAll('button')[1].click();
   const cached=await restored;
   if(batches.length!==4||!cached||JSON.stringify(UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(cached,cfg).tracks[0].staves[0].bars[0]))!==JSON.stringify(fixed))error.push('resume failed');
   // The same wrong candidate cannot pass even if the next AI responses falsely accept it.
   const repeat=UploadProof.verify(args),dialog=document.querySelector('dialog[open]:last-of-type');
   dialog.querySelector('input').checked=false;dialog.querySelectorAll('button')[1].click();
   for(let j=0;dialog.open && batches.length<7&&j<100;j++)await new Promise(r=>setTimeout(r,100));
   if(dialog.open)dialog.querySelector('button').click();
   if(await repeat!==null)error.push('previously rejected draft passed');
   // Simulate stopping at the phase boundary, then a mismatch in the final batch.
   ctx.fillRect(100,100,20,15);ctx.fillRect(500,100,20,15);
   const fresh={...args,part:'일렉기타 2'};
   const progress=()=>JSON.parse(localStorage.getItem('sooho.guitar.progress.v1')||'[]').map(([,r])=>r.n);
   const previous=progress().length;
   let calls=0,active;
   const waitFor=async predicate=>{
     for(let k=0;k<180&&!predicate();k++)await new Promise(r=>setTimeout(r,50));
     if(!predicate())throw Error('timeout '+active.textContent.slice(0,200));
   };
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     if(url.endsWith('/status'))return response({session:'fake',uploadProof:true,guitarEngine:'TAB-2.2',guitarFeedback:true});
     const {ids}=JSON.parse(opt.body);
     calls++;
     if(calls===2&&!active.textContent.includes('최종 전체 대조'))error.push('lost first pass');
     if(calls===3){
       if(ids[0]!==1||!active.textContent.includes('전체 재시작')||progress().length!==previous)error.push('failed final did not restart');
       active.querySelector('button').click();
     }
     return response({pages:ids.map(i=>calls===2&&i===2?{same:false,sure:true,reason:'프렛',beats:fixed}:{same:true,sure:true,beats:[]})});
   };
   const one=UploadProof.verify(fresh);
   active=document.querySelector('dialog[open]:last-of-type');active.querySelectorAll('button')[1].click();
   await waitFor(()=>progress().length===previous+2&&progress().slice(-2).every(n=>n===1));
   active.querySelector('button').click();await one;
   const two=UploadProof.verify(fresh);
   active=document.querySelector('dialog[open]:last-of-type');active.querySelectorAll('button')[1].click();
   await waitFor(()=>calls>=3);if(await two!==null)error.push('applied failed final');
   const pipeline=[];
   const directArgs={...args,part:'통기타'};
   const other=UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars[1]);
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     if(url.endsWith('/status'))return response({session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true});
     const {transcribe,ids,draft}=JSON.parse(opt.body);
     pipeline.push(transcribe?'original':'compare');
     if(transcribe&&draft.some(b=>b.length))error.push('draft exposed');
     if(!transcribe&&JSON.stringify(draft[0])!==JSON.stringify(fixed))error.push('incorrect GP');
     return response({pages:ids.map(i=>transcribe?{transcribed:true,same:false,sure:true,beats:i===1?fixed:other}:{same:true,sure:true,beats:[]})});
   };
   const direct=UploadProof.verify(directArgs);
   active=document.querySelector('dialog[open]:last-of-type');
   active.querySelector('[data-mode=direct]').click();
   if(!active.querySelector('.title').textContent.includes('AI 직접'))error.push('direct title');
   await waitFor(()=>!active.open);
   const made=await direct;
   if(!made||JSON.stringify(UploadProof.row(a.importer.ScoreLoader.loadScoreFromBytes(made,cfg).tracks[0].staves[0].bars[0]))!==JSON.stringify(fixed)||
      pipeline.join()!=='original,compare'||!localStorage.getItem('sooho.guitar.study.v1'))error.push('direct pipeline');
   window.fetch=async()=>response({uploadProof:true,session:'waiting'});
   const waiting=UploadProof.verify(args),buttons=document.querySelector('dialog[open]:last-of-type').querySelectorAll('button');
   buttons[1].click();
   await new Promise(r=>setTimeout(r,80));
   const idle=document.querySelector('dialog[open] .signal');if(idle.dataset.proofState!=='wait'||getComputedStyle(idle).animationName!=='none')error.push('waiting indicator');
   buttons[0].click();await waiting;
   const cancel=UploadProof.verify(args);document.querySelector('dialog[open]:last-of-type button').click();
   const track=out&&a.importer.ScoreLoader.loadScoreFromBytes(out,cfg).tracks[0];
   return {batches,error,label,cancelled:await cancel===null,correct:!!track&&JSON.stringify(UploadProof.row(track.staves[0].bars[0]))===JSON.stringify(fixed)};
 });
 console.log(result);assert.deepEqual(result.batches,[2,1,1,2,2,1,1]);assert(result.cancelled&&result.correct&&!result.error.length);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
