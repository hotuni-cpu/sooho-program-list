const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const browser=await chromium.launch();
  try{
    const page=await viewerPage(browser,false,async p=>{
      await p.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
      await p.addInitScript(()=>{
        const fetch0=window.fetch;
        window.fetch=async(url,opt)=>{
          if(!String(url).startsWith('http://127.0.0.1:47863/'))return fetch0(url,opt);
          const b=JSON.parse(opt.body);
          const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
          if(b.whole){
            const calls=JSON.parse(sessionStorage.calls||'[]');
            calls.push([b.whole,b.images.length]);sessionStorage.calls=JSON.stringify(calls);
            if(b.whole==='write')reply.bars=b.images.map(()=>':1 5.3');
            else if(calls.length===2)return new Promise(()=>{});
            else if(calls.length===3){reply.checked=[1,2];reply.issues=[[1,'detail']];}
            else if(calls.length===5)return new Promise(()=>{});
            else {reply.checked=[1];reply.issues=[];}
          }
          return {ok:true,json:async()=>reply};
        };
      });
    });
    await page.waitForFunction(()=>window.UploadProof);
    await page.evaluate(()=>{
      const a=viewerTest.AT,cfg=new a.Settings(),canvas=document.createElement('canvas');
      canvas.width=800;canvas.height=300;
      const score=a.importer.ScoreLoader.loadAlphaTex(' . :1 5.3 | :1 5.3 | :1 5.3',cfg);
      const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
      const tab={bars:[0,1,2].map(i=>({at:{page:0,top:110,gap:14,left:50+i*190,edge:235+i*190,raw:16,n:1,timed:1}}))};
      UploadProof.verify({a,bytes,tab,app:'viewer',jobTitle:'새로고침 시험',part:'일렉기타 1',canvases:[canvas],current:()=>true});
      document.querySelector('dialog.gpBrief [data-mode=smart]').click();
    });
    await page.waitForFunction(()=>JSON.parse(sessionStorage.calls||'[]').length===2);
    await page.reload();
    await page.waitForFunction(()=>JSON.parse(sessionStorage.calls).length===5);
    assert.equal(await page.locator('dialog.gpBrief[open]').count(),1);
    await page.reload();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer')||'{}').done);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.calls)),
      [['write',3],['check',2],['check',2],['write',1],['check',1],['check',1],['check',1]]);
    console.log('새로고침 후 1차 판독 및 확대 대조 복원, 최종 대조 후 완료 확인');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
