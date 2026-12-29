const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 const p=await viewerPage(browser,false,async p=>{
   p.on('pageerror',e=>console.log(e.message));
   await p.addInitScript(()=>localStorage.setItem('gpv.hzAll','0'));
 });
 const check=on=>p.waitForFunction(on=>viewerTest.S.layoutReady&&viewerTest.S.hz===on&&document.querySelector('#btnHz').getAttribute('aria-pressed')===String(on),on,{timeout:6000});
 await check(true);
 await p.click('#btnHz');
 await check(false);
 await p.reload();
 await check(true);
 await p.click('#btnHz');
 await check(false);
 await p.evaluate(()=>window.__gpvAllParts('모든 파트','모든 파트',true));
 await check(true);
 console.log('PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
