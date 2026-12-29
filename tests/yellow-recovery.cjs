const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch();
 try{
 const errors=[];
 const p=await viewerPage(browser,false,async p=>{
   p.on('pageerror',e=>errors.push(e.message));
   await p.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' SoohoEmbedded/1.0.67'}));
 });
 p.setDefaultTimeout(6000);
 await p.evaluate(async()=>{
   const {AT,S,openFiles}=viewerTest;
   const data=new AT.exporter.Gp7Exporter().export(S.score,S.api.settings);
   openFiles([new File([data],'tablet.gp')]);
 });
 await p.waitForFunction(()=>localStorage.getItem('gpv.lastName')==='tablet.gp');
 await p.evaluate(()=>localStorage.setItem('gpv.yellow.viewerStart.v1','opening'));
 await p.reload();
 await p.waitForSelector('#resumeLocalScore');
 assert.equal(await p.evaluate(()=>!!viewerTest.S.curFiles),false);
 await p.click('#resumeLocalScore');
 await p.waitForFunction(()=>viewerTest.S.layoutReady&&viewerTest.S.fileName==='tablet.gp');
 await p.waitForFunction(()=>localStorage.getItem('gpv.yellow.viewerStart.v1')==='ready');
 await p.reload();
 await p.waitForFunction(()=>viewerTest.S.layoutReady&&viewerTest.S.fileName==='tablet.gp');
 assert.deepEqual(errors,[]);
 console.log('PASS recovery and next automatic launch');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
