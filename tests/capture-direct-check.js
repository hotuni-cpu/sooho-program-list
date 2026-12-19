const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage();
 const origin='http://127.0.0.1:47777';
 const html=fs.readFileSync('capture7.html','utf8')
  .replace('var S = { vw:0','var S = window.testState = { vw:0')
  .replace('function directMode(){','window.selectRadio=setRadio;function directMode(){')
  .replace('function layout(o){','function layout(o){window.layouts++;')
  .replace('async function aiUpAll(list){','async function aiUpAll(list){window.up++;return [];');
 page.on('pageerror',e=>console.error(e.message));
 await page.routeWebSocket('**/*',s=>s.close());
 await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin===origin && u.pathname==='/capture7.html')return r.fulfill({contentType:'text/html',body:html});
   if(u.origin===origin && u.pathname==='/capture7-core.js')return r.fulfill({path:'capture7-core.js'});
   return r.abort();
 });
 await page.goto(origin+'/capture7.html');
 const result=await page.evaluate(async()=>{
   window.layouts=window.up=0;
   const S=testState;
   S.requestedPart=+document.querySelector('input[name=guitar]:checked').value;
   S.systems=Array.from({length:12},(_,i)=>{
     const src=document.createElement('canvas');src.width=1100;src.height=135;
     const ctx=src.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1100,135);
     ctx.fillStyle='black';for(let j=0;j<6;j++)ctx.fillRect(0,30+j*10,1100,1);
     ctx.fillText(String(i),30,50);
     return {src,on:i!==5,g:10,flow:false};
   });
   selectRadio('bars','raw');selectRadio('draw','cap');
   const btn=document.getElementById('finishBtn');btn.disabled=false;
   const t=performance.now();btn.click();
   while(btn.disabled && performance.now()-t<5000)await new Promise(requestAnimationFrame);
   const chosen=S.systems.filter(x=>x.on);
   return {ms:Math.round(performance.now()-t),layouts,up,pages:S.pages.length,
    pdf:!document.getElementById('pdf').disabled,
    same:S.lines?.length===11 && S.lines.every((x,i)=>x.src===chosen[i].src)};
 });
 console.log(result);
 assert.ok(result.pages>0 && result.pdf && result.same);
 assert.equal(result.layouts,1);assert.equal(result.up,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
