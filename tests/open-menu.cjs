const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch();
 try{
 const p=await viewerPage(b);
 p.setDefaultTimeout(4000);
 await p.locator('#fileMenu #btnOrig').evaluate(el=>el.hidden=false);
 await p.click('#btnOpen');
 for(const id of ['openDevice','libResumeVisit','btnLib','btnDrive','btnShared','btnScan','btnAiGp','openScore4','coverLibrary','btnOrig']){
 assert.equal(await p.locator('#'+id).count(),1);
 assert.ok(await p.isVisible('#fileMenu #'+id),id);
 }
 assert.equal(await p.locator('#btnDrumGp').count(),0);
 const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.click('#openDevice')]);
 assert.equal(await picker.element().getAttribute('id'),'fileInput');
 assert.equal(await p.isVisible('#fileMenu'),false);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
