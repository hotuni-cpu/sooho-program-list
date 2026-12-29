// Browser fixture. No external network or live song data.
const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const errors=[];
  const p=await viewerPage(browser,false,async page=>{
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/score4.html*',r=>r.fulfill({path:'score4.html'}));
   const src=require('node:fs').readFileSync('score4.js','utf8').replace(
    'window.Score4={reuseVideo',"window.offerTest=items=>{sessionRequests.add('test');offerGP(items)};window.Score4={reuseVideo");
   await page.route('**/score4.js*',r=>r.fulfill({body:src,contentType:'application/javascript'}));
  });
  const results=await p.evaluate(async()=>{
   const {S,AUX,NEB,fillSeen,scheduleFillOption,painted,audioIdle}=viewerTest;
   const log=[];
   S.restoringSound=123;AUX.busy=true;
   const ready=audioIdle(()=>true).then(ok=>log.push(ok));
   S.restoringSound=0;await painted();log.push('busy');
   AUX.busy=false;await ready;
   S.connecting=2;
   const cancelled=audioIdle(()=>true);
   dispatchEvent(new Event('sooho-score-replaced'));
   log.push(await cancelled);S.connecting=0;
   S.isSample=false;localStorage.setItem('gpv.fill.lock.v1','hide');
   NEB.busy=true;S.readingScore=77;
   scheduleFillOption();await painted();
   NEB.busy=false;await painted();log.push(fillSeen.has(S.score));
   S.readingScore=0;await painted();log.push(fillSeen.has(S.score));
   localStorage.removeItem('gpv.fill.lock.v1');S.isSample=true;
   return log;
  });
  assert.deepEqual(results,['busy',true,false,false,true]);
  await p.click('#btnOpen');await p.click('#openScore4');
  await p.waitForFunction(()=>document.querySelector('#score4Window iframe')?.contentWindow?.Score4,null,{timeout:5000});
  const states=await p.evaluate(async()=>{
   const {S,AUX,painted,viewAsk}=viewerTest;
   const f=document.querySelector('#score4Window iframe'),w=f.contentWindow;
   await painted();w.states=[];
   const wake=w.Score4.wake;
   w.Score4.wake=()=>{w.states.push(f.score4.autoState('drums'));wake()};
   AUX.sep=true;S.connecting=7;
   const initial=f.score4.autoState('drums');
   S.connecting=0;await painted();
   AUX.sep=false;await painted();
   const dialog=viewAsk('test',[]);document.querySelector('#viewAsk button').click();await dialog;await painted();
   return [initial,...w.states];
  });
  assert.equal(states[0],'wait');assert.equal(states[1],'wait');
  assert.equal(states.length,4);assert.ok(states.slice(2).every(x=>x!=='wait'));
  const applied=await p.evaluate(async()=>{
   const {AUX,painted}=viewerTest;
   const f=document.querySelector('#score4Window iframe'),w=f.contentWindow,bridge=f.score4;
   const state=bridge.autoState;
   bridge.autoState=part=>state(part)==='wait'?'wait':'ready';
   const calls=[];let inFlight=0,max=0;
   bridge.apply=async ids=>{max=Math.max(max,++inFlight);calls.push(...ids);await Promise.resolve();inFlight--;return true};
   bridge.notify=()=>{};bridge.checkpoint=()=>{};
   AUX.sep=true;
   w.offerTest(['bass','bass','drums'].map((part,i)=>({request:'test',part,gp:{size:1},title:'test',id:String(i),gpAt:i+1})));
   await painted();const held=calls.length;
   bridge.close();AUX.sep=false;
   await painted();await painted();
   return {held,calls,max};
  });
  assert.deepEqual(applied,{held:0,calls:['0','2'],max:1});
  assert.deepEqual(errors,[]);
  console.log('PASS audio release, stale cancellation, fill, score4 and dialog completion');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
