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
   const missing=[32,45,64],requests=[],final=[];
   const orig=window.fetch,progress='sooho.guitar.progress.v1';
   let resume=false;
   const response=o=>({ok:true,json:async()=>({ok:true,model:'gpt-6.3-astra',...o})});
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     if(url.endsWith('/status'))return response({session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarDirect:true,guitarFeedback:true,
       ...(resume?{guitarContextEngine:'TAB-2.5'}:{})});
     const {transcribe,ids,context,draft}=JSON.parse(opt.body);
     if(resume&&transcribe){
       requests.push(...ids);
       if(ids.length!==1||!context?.image||context.terminal!==(ids[0]===64)||context.meter.join()!=='4,4'||draft[0].length)requests.push(-1);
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
   let out;
   const offer=()=>UploadProof.offerReview('viewer',async()=>a,async bytes=>{out=bytes;return null});
   const later=offer();
   const prompt=document.querySelector('.guitarContinue');
   if(!prompt||!['진행 시험','61/64','32, 45, 64','AI 직접 제작'].every(s=>prompt.textContent.includes(s)))throw Error(prompt?.textContent||'missing prompt');
   prompt.querySelector('[data-action=later]').click();await later;
   if(requests.length||final.length)throw Error('started before approval');
   const resumeJob=offer();
   document.querySelector('[data-action=resume]').click();
   for(let j=0;j<100&&!document.querySelector('.gpBrief');j++)await new Promise(r=>setTimeout(r,50));
   const two={d:document.querySelector('.gpBrief')};
   if(!two.d)throw Error(document.querySelector('.guitarContinue')?.textContent||'resume failed');
   for(let j=0;j<300&&two.d.open;j++)await new Promise(r=>setTimeout(r,100));
   if(two.d.open)two.d.querySelector('button').click();
   await resumeJob;
   if(!JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer'))?.done)throw Error('missing result');
   return {saved:saved.length,patches:saved.filter(([,r])=>r.patch).length,requests,final:final.length,
     done:!!out,report:two.d.querySelector('.stats').textContent};
 });
 console.log(result);
 assert.equal(result.saved,61);assert.equal(result.patches,31);assert.deepEqual(result.requests,[32,45,64]);
 assert.equal(result.final,64);assert(result.done);
 await page.evaluate(()=>localStorage.setItem('sooho.guitar.pending.v1.viewer',JSON.stringify({
   id:'reboot',app:'viewer',title:'재시작 테스트',part:'일렉기타 1',count:64,first:61,final:0,
   direct:true,ready:true,at:Date.now(),remaining:'32, 45, 64마디'
 })));
 await page.reload();
 const prompt=page.locator('dialog.guitarContinue');
 await prompt.waitFor({timeout:10000});
 assert.match(await prompt.innerText(),/재시작 테스트/);
 await prompt.locator('[data-action=later]').click();
 await page.reload();
 await prompt.waitFor({timeout:10000});
 const recover=page.locator('dialog.guitarRecover');
 const button=page.locator('#guitarResumeButton');
 await prompt.locator('[data-action=resume]').click();
 await recover.waitFor({timeout:4000});
 await recover.getByText('나중에').click();
 await button.click();
 await prompt.locator('[data-action=no]').click();
 await button.waitFor({state:'hidden'});
 await page.evaluate(()=>{
   localStorage.removeItem('sooho.guitar.pending.v1.viewer');
   localStorage.setItem('sooho.guitar.progress.v1',JSON.stringify([['old',{n:1}]]));
   localStorage.setItem('sooho.guitar.legacy.notice','1');
 });
 await page.reload();
 await prompt.waitFor({timeout:10000});
 await prompt.locator('[data-action=resume]').click();
 await recover.locator('input[type=file]').waitFor({timeout:4000});
 await page.keyboard.press('Escape');
 await button.click();
 await page.keyboard.press('Escape');
 await page.reload();
 await prompt.waitFor({timeout:10000});
 await prompt.locator('[data-action=no]').click();
 await button.waitFor({state:'hidden'});
 await page.reload();
 await page.waitForFunction(()=>window.UploadProof);
 await page.waitForTimeout(450);
 assert.equal(await button.count(),0);
 assert.equal(await prompt.count(),0);
 await page.evaluate(()=>localStorage.removeItem('sooho.guitar.declined.v2.viewer'));
 await page.reload();
 await prompt.locator('[data-action=resume]').click({timeout:10000});
 await recover.locator('select').selectOption({label:'일렉기타 2'});
 await recover.locator('input').setInputFiles([
   {name:'기타.pdf',mimeType:'application/pdf',buffer:Buffer.from('test-pdf')},
   {name:'2.png',mimeType:'image/png',buffer:Buffer.from('test-image')}]);
 await recover.getByText(/2개 저장 확인/).waitFor({timeout:5000});
 await page.reload();
 await prompt.waitFor({timeout:10000});
 assert.match(await prompt.innerText(),/기타.pdf/);
 await page.evaluate(()=>window.__gpv.convertToGp=async(files,save,opt)=>{
   window.recovered=[opt.uploadPart,...await Promise.all(files.map(async f=>[f.name,f.type,await f.text()]))];
 });
 await prompt.locator('[data-action=resume]').click();
 await page.waitForFunction(()=>window.recovered);
 assert.deepEqual(await page.evaluate(()=>window.recovered),['일렉기타 2',['기타.pdf','application/pdf','test-pdf'],['2.png','image/png','test-image']]);
 await page.evaluate(async()=>{
   localStorage.setItem('quota-control','keep');
   for(let n=1024*1024;n;n>>=1){
     try{while(true)localStorage.setItem('fill'+n,(localStorage.getItem('fill'+n)||'')+'x'.repeat(n));}
     catch(e){if(e.name!=='QuotaExceededError')throw e;}
   }
   await UploadProof.keepOriginal([1,2].map(i=>new File(['part'+i],'기타'+i+'.pdf',{type:'application/pdf'})),'일렉기타 1·2');
 });
 await page.reload();
 await prompt.waitFor({timeout:10000});
 assert.match(await prompt.innerText(),/기타1.pdf/);
 await page.evaluate(()=>window.__gpv.convertToGp=async(files,save,opt)=>{
   window.recovered=[opt.uploadPart,...await Promise.all(files.map(async f=>[f.name,await f.text()]))];
 });
 await prompt.locator('[data-action=resume]').click();
 await page.waitForFunction(()=>window.recovered);
 assert.deepEqual(await page.evaluate(()=>window.recovered),['일렉기타 1·2',['기타1.pdf','part1'],['기타2.pdf','part2']]);
 assert.equal(await page.evaluate(()=>localStorage.getItem('quota-control')),'keep');
 console.log('PASS two guitar originals survive full localStorage and reload');
 console.log('PASS raw PDF and image restored after restart before review');
 console.log('PASS restart, missing source, legacy notice, escape, retry, explicit decline');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
