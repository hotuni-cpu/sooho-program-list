const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{
 const p=await viewerPage(browser,false,page=>page.addInitScript(()=>{window.showDirectoryPicker=undefined;}));
 p.on('pageerror',e=>console.error(e.message));
 p.setDefaultTimeout(7000);
 const target=await p.evaluate(async()=>{
  const {S,entries,GPV_BOOST,tapBar}=viewerTest;
  GPV_BOOST.level='mute';S.ciMode=false;
  const e=entries()[2];
  const armed=window.__gpvRec.arm();
  tapBar(e.index,0,0,960);
  await armed;
  return [e.start,window.__gpvRec.state().armed];
 });
 assert(target[1]);
 await p.waitForFunction(()=>viewerTest.MET.counting);
 assert(await p.evaluate(t=>Math.abs(viewerTest.S.lastTick-t)<=1&&window.__gpvRec.state().on&&!viewerTest.S.playing,target[0]));
 await p.waitForFunction(()=>viewerTest.S.playing);
 assert(await p.evaluate(()=>window.__gpvRec.state().on));
 console.log('armed tap waits for microphone and counts at bar 3 PASS');
 }finally{await browser.close()}
})();
