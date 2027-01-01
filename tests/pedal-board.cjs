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
     return Promise.resolve(m.op==='finish'?new Response(new Uint8Array(256),{headers:{'content-type':'audio/wav'}}):Response.json({session:'mock',ok:true,ms:6,drops:0,engine:2,ampSupport:1,liveSwitch:true,gate2Support:true,wahSupport:true,outputSupport:true,inputDb:-62,outputDb:-120,closed:true,...(m.op==='measure'?{noise:-66,recommended:50}:{})}));
   };
   window.showDirectoryPicker=undefined;
 }));
 p.setDefaultTimeout(5000);
 for(const width of [1280,390]){
   await p.setViewportSize({width,height:800});
   if(width===390){await p.reload();await p.waitForFunction(()=>window.viewerTest?.S.layoutReady);}
   await p.click('#btnPedal');
   assert.equal(await p.locator('#fxPower').isDisabled(),false);
   assert.equal(await p.getByText('개별 입력과 출력 경로를 확인했습니다.').count(),0);
   const colors=()=>p.evaluate(()=>[btnPedal,fxPower].map(el=>getComputedStyle(el).backgroundColor));
   const off=await colors();console.log(off);
   assert(off.every(c=>c.includes('255, 255, 255')));
   assert.equal(await p.evaluate(()=>calls.length),0);
   assert.equal(await p.evaluate(()=>pedalBoard.scrollWidth<=pedalBoard.clientWidth),true);
   const pedals=await p.locator('.fxRack article').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
   assert.equal(pedals.length,7);
   assert(pedals.every((b,i)=>!i||b.y>=pedals[i-1].bottom));
   const knob=p.locator('.fxRack input[aria-label="게인"]');
   assert((await knob.boundingBox()).width>(width===390?170:260));
   const gain=Number(await knob.inputValue());
   await p.click('.fxRack [aria-label="게인 늘리기"]');
   assert.equal(Number(await knob.inputValue()),gain+1);
   await p.click('.fxRack [aria-label="게인 줄이기"]');
   assert.equal(Number(await knob.inputValue()),gain);
   if(width===1280)for(const b of await p.locator('.fxRack article>button').all())await b.click();
   assert.equal(await p.locator('.fxRack [aria-pressed=true]').count(),7);
   await p.selectOption('#fxAmp','1');
   assert.equal(await p.locator('#fxModel option').count(),7);
   assert.equal(await p.locator('.fxRack article:visible').count(),5);
   await p.selectOption('#fxModel','4');
   assert.equal(await p.locator('#fxTrim input[type=range]:visible').count(),3);
   await p.selectOption('#fxAmp','2');
   assert.equal(await p.locator('#fxB7 input[type=range]:visible').count(),6);
   assert.equal(await p.locator('#fxModel').isVisible(),false);
   assert.equal(await p.evaluate(()=>pedalBoard.scrollWidth<=pedalBoard.clientWidth),true);
   await p.selectOption('#fxAmp',width===1280?'1':'2');
   if(width===1280)await p.click('#fxPower');
   else{
     await p.click('#pedalBoard header button');
     await p.locator('#btnPedal').click({delay:950});
     assert.equal(await p.locator('#pedalBoard').isVisible(),false);
     await p.click('#btnPedal');
   }
   await p.waitForFunction(()=>btnPedal.classList.contains('fxOn'));
   assert.deepEqual(await colors(),Array(2).fill('rgb(23, 104, 76)'));
   assert.equal(await p.locator('#fxAmp').isDisabled(),false);
   assert.equal(await p.evaluate(()=>calls.find(x=>x.op==='start').settings.amp),width===1280?1:2);
   await p.click('#fxMeasure');
   await p.click('#fxApply');
   assert.match(await p.textContent('#fxAdvice'),/적용했습니다/);
   await p.click('#pedalBoard header button');
   await p.evaluate(async()=>{
     const api=window.__gpvRec;await api.arm();await api.start();
     if(!api.state().on)throw Error('not recording');
     fxAmp.value='0';fxAmp.dispatchEvent(new Event('change'));
     await new Promise(resolve=>{
       const observer=new MutationObserver(()=>{if(fxChange.textContent.includes('적용 완료')){observer.disconnect();resolve();}});
       observer.observe(fxChange,{childList:true});
     });
     if(!api.state().on)throw Error('recording lost');
     if(innerWidth<500)return;
     api.stop();await api.closed();
     if(!api.state().last.endsWith('.wav'))throw Error('no wav');
     api.setArmed(false);
   });
   await p.locator('#btnPedal').click({delay:950});
   assert.equal(await p.locator('#pedalBoard').isVisible(),false);
   await p.waitForFunction(()=>!btnPedal.classList.contains('fxOn'));
   assert(await p.evaluate(()=>window.__gpvRec.state().last.endsWith('.wav')&&!window.__gpvRec.state().on));
   assert.deepEqual(await colors(),off);
   assert.deepEqual(await p.evaluate(()=>calls.map(x=>x.op).filter(x=>x!=='check')),['connect','start','set','measure','set','record','set','finish','stop']);
   await p.click('#btnPedal');await p.selectOption('#fxAmp','0');
   if(width===390){
     assert(await p.evaluate(()=>document.querySelector('.fxMix').nextElementSibling.matches('.fxNoise')));
     await p.click('#fxLimit');assert(await p.isHidden('#fxDynamics'));
     await p.click('#fxLimit');
     await p.locator('#fxFaders [aria-label="추가 부스트"]').fill('38');
     await p.locator('#fxDynamics [aria-label="회복 시간"]').fill('64');
     for(const group of ['기타','베이스'])assert.equal(await p.locator('#fxTone optgroup[label="'+group+'"] option').count(),20);
     for(let i=0;i<40;i++){
       await p.selectOption('#fxTone',String(i));
       const tone=await p.evaluate(()=>JSON.parse(localStorage.getItem('gpv.flowBoard1')));
       assert(tone.amp===1||(tone.amp===2&&tone.bBlend===100),'dry path in preset '+i);
       assert.equal(tone.boost,38);assert.equal(tone.recovery,64);assert.equal(tone.linearOutput,1);
       if(tone.wah)assert.equal(tone.wahMix,100);
     }
     await p.selectOption('#fxTone','25');
     assert.equal(await p.inputValue('#fxWahMode'),'100');
     await p.fill('#fxName','Test');await p.click('#fxSave');
     await p.reload();await p.waitForFunction(()=>window.viewerTest?.S.layoutReady);
     await p.click('#btnPedal');await p.selectOption('#fxTone','3');await p.selectOption('#fxTone','40');
     assert.equal(await p.inputValue('#fxWahMode'),'100');
     p.once('dialog',d=>d.accept());await p.click('#fxRemove');
     assert.equal(await p.locator('#fxTone option').count(),41);
   }
   console.log(width,'board, monitor, WAV, stop OK');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
