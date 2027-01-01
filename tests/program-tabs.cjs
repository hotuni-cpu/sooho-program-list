const {chromium}=require('./viewer-browser'),assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs');
const server=http.createServer((req,res)=>{
 let file=req.url.split('?')[0].slice(1);if(file==='alphaTab.min.js')file='alphatab-sooho.js';
 if(!/^(viewer\.html|index\.html|capture7\.html|score4\.html|[\w.-]+\.js)$/.test(file)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':'text/html;charset=utf-8');
 res.end(fs.readFileSync(file,'utf8').replaceAll('https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.4/dist/','http://127.0.0.1:'+server.address().port+'/'));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port+'/';
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 try{
 const ctx=await b.newContext();
 await ctx.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
 await ctx.routeWebSocket('**/*',s=>s.close());
 async function page(path){
   const p=await ctx.newPage();p.setDefaultTimeout(8000);
   p.on('pageerror',e=>console.log(path,e.message.slice(0,100)));
   await p.goto(base+path,{waitUntil:'domcontentloaded'});return p;
 }
 const four=await page('score4.html');
 await four.waitForFunction(()=>window.Score4?.addVideo);
 await four.evaluate(()=>{window.inputs=[];Score4.run=async f=>inputs.push((await f()).name)});
 const seven=await page('capture7.html');
 await seven.waitForFunction(()=>window.ProgramTabs);
 const viewer=await page('viewer.html');
 console.log('register');await viewer.evaluate(async()=>{await navigator.serviceWorker.register('sw.js');});
 await viewer.waitForFunction(()=>navigator.serviceWorker.controller);
 console.log('controlled');if(!await viewer.locator('#openScore4').isVisible())await viewer.click('#btnOpen');await viewer.click('#openScore4');
 await viewer.waitForTimeout(300);
 assert.equal(await viewer.locator('#score4Window').count(),0);
 console.log('existing 4 focused',await four.evaluate(()=>document.hasFocus()));
 await viewer.setInputFiles('#auxInput',{name:'one.mp4',mimeType:'video/mp4',buffer:Buffer.from('synthetic')});
 await four.waitForFunction(()=>inputs.length===1);
 const chooser=viewer.waitForEvent('filechooser');
 await viewer.click('#btnSheetUp');
 await viewer.locator('#viewAsk button').filter({hasText:'모든 악기 영상 한 번에'}).click();
 await viewer.getByRole('button',{name:'모든 파트 자동 분리',exact:true}).click();
 await (await chooser).setFiles({name:'synthetic.webm',mimeType:'video/webm',buffer:Buffer.from('test')});
 await seven.waitForFunction(()=>document.querySelector('#vid').src.startsWith('blob:'));
 assert.equal(await viewer.locator('#coverVideo').count(),0);
 assert.deepEqual(await four.evaluate(()=>inputs),['one.mp4']);assert.equal(ctx.pages().length,3);
 await seven.close();await four.close();await viewer.bringToFront();
 if(!await viewer.locator('#openScore4').isVisible())await viewer.click('#btnOpen');
 await viewer.click('#openScore4');
 const f=viewer.frameLocator('#score4Window iframe');
 await f.locator('#return4').waitFor();
 await f.locator('#return4').click();
 const home=await page('index.html');
 await home.locator('a[href^="score4.html"]').first().click();
 await viewer.locator('#score4Window[open]').waitFor();
 console.log('PASS 1 -> 4 -> home reuse');
 console.log('PASS independent 4 & 7 reused, one synthetic upload');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
