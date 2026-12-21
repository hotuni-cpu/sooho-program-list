const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await viewerPage(browser,false,async p=>{
    await p.setViewportSize({width:390,height:840});
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,'userAgent',{value:'Android'});
      localStorage.setItem('sooho.shKey','test-member');
      window.confirm=()=>true;
    });
  },'https://hotuni-cpu.github.io');
  await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
  const result=await page.evaluate(async()=>{
    const {AT:a}=viewerTest, cfg=new a.Settings(), model='gpt-6.3-astra';
    const score=a.importer.ScoreLoader.loadAlphaTex(' . :1 5.3',cfg);
    const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
    const tab={bars:[{at:{page:0,top:110,gap:14,left:140,edge:510,raw:16,n:1,timed:1}}]};
    const calls=[],jobs=new Map();
    window.fetch=async(url,opt)=>{
      if(!url.startsWith('https://sooho-sound.hotuni.workers.dev/astra/'))throw Error('unexpected route');
      const op=url.split('/').pop(),id=opt.headers['X-Job-Key'];
      calls.push(op);
      if(opt.headers.Authorization!=='Bearer test-member')throw Error('bad login');
      if(op==='submit')jobs.set(id,JSON.parse(opt.body).whole);
      return Response.json(op==='ready'?{model}:op==='submit'?{state:'queued'}:
        {state:'done',result:{ok:true,model,...(jobs.get(id)==='write'?{bars:[':1 5.3']}:{checked:[1],issues:[]})}});
    };
    const run=UploadProof.verify({a,bytes,tab,app:'viewer',part:'일렉기타 1',canvases:[canvas],current:()=>true});
    const d=document.querySelector('dialog.gpBrief');
    d.querySelector('[data-mode=fast]').click();
    for(let i=0;i<170&&d.querySelector('.draftActions').hidden;i++)await new Promise(r=>setTimeout(r,50));
    if(d.querySelector('.draftActions').hidden)throw Error(d.innerText);
    d.querySelector('.continueSmart').click();
    for(let i=0;i<170&&d.open;i++)await new Promise(r=>setTimeout(r,50));
    if(d.open)throw Error(d.innerText);
    const out=await run;
    return {bars:a.importer.ScoreLoader.loadScoreFromBytes(out,cfg).masterBars.length,calls,jobs:[...jobs.values()]};
  });
  assert.deepEqual(result,{bars:1,calls:['ready','submit','status','submit','status'],jobs:['write','check']});
  console.log('PASS phone 390px: mobile fast draft -> smart verification -> reopen GP');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
