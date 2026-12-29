const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const errors=[];
  const page=await viewerPage(browser,false,async p=>{
   p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>{
    const interval=window.setInterval;
    window.hits={};
    for(const name of ['setTimeout','requestAnimationFrame']){
      const original=window[name];
      window[name]=(fn,...args)=>fn?.name!=='voxTick'?original(fn,...args):original((...values)=>{
        hits.voxTick=(hits.voxTick||0)+1;return fn(...values);
      },...args);
    }
    window.setInterval=(fn,ms,...args)=>{
     const key=ms+' '+new Error().stack.split('\n')[2].slice(-62);
     return interval((...a)=>{hits[key]=(hits[key]||0)+1;return fn(...a)},ms,...args);
    };
   });
  });
  await page.waitForTimeout(2200);
  await page.evaluate(()=>window.hits={});
  const requests=[];
  page.on('request',r=>requests.push(new URL(r.url()).pathname));
  page.on('websocket',ws=>errors.push('socket '+new URL(ws.url()).pathname));
  await page.waitForTimeout(10000);
  const hits=await page.evaluate(()=>window.hits);
  console.log({hits,requests,errors});
  assert.deepEqual(requests,[]);
  assert.deepEqual(hits,{});
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
