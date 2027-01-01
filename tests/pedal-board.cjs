const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(browser,false,page=>page.addInitScript(()=>{
   window.calls=[];
   const original=window.fetch;
   window.fetch=(url,init)=>{
     if(String(url)!=='http://127.0.0.1:47863/bass-fx')return original(url,init);
     const m=JSON.parse(init.body);window.calls.push(m);
     return Promise.resolve(m.op==='finish'?new Response(new Uint8Array(256),{headers:{'content-type':'audio/wav'}}):Response.json({session:'mock',ok:true,ms:6,drops:0}));
   };
   window.showDirectoryPicker=undefined;
 }));
 p.setDefaultTimeout(5000);
 for(const width of [1280,390]){
   await p.setViewportSize({width,height:800});
   if(width===390){await p.reload();await p.waitForFunction(()=>window.viewerTest?.S.layoutReady);}
   await p.click('#btnPedal');
   assert.equal(await p.locator('#fxPower').isDisabled(),true);
   assert.equal(await p.evaluate(()=>calls.length),0);
   assert.equal(await p.evaluate(()=>pedalBoard.scrollWidth<=pedalBoard.clientWidth),true);
   if(width===1280)for(const b of await p.locator('.fxRack button').all())await b.click();
   assert.equal(await p.locator('.fxRack [aria-pressed=true]').count(),5);
   await p.check('#pedalBoard input[type=checkbox]');
   await p.click('#fxPower');
   await p.waitForFunction(()=>btnPedal.classList.contains('fxOn'));
   await p.click('#pedalBoard header button');
   await p.evaluate(async()=>{
     const api=window.__gpvRec;await api.arm();await api.start();
     if(!api.state().on)throw Error('not recording');
     api.stop();await api.closed();
     if(!api.state().last.endsWith('.wav'))throw Error('no wav');
     api.setArmed(false);
   });
   await p.click('#btnPedal');await p.click('#fxPower');
   await p.waitForFunction(()=>!btnPedal.classList.contains('fxOn'));
   assert.deepEqual(await p.evaluate(()=>calls.map(x=>x.op).filter(x=>x!=='check')),['connect','start','set','record','finish','stop']);
   console.log(width,'board, monitor, WAV, stop OK');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
