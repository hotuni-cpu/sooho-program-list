const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await viewerPage(b);
  await p.evaluate(()=>{
   const {S,AT,openFiles}=viewerTest;
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\track "Bass" \\staff {tabs} :1 1.1 | -.1 | 3.1',S.api.settings);
   const render=S.api.renderScore;
   window.calls=0;
   S.api.renderScore=function(...args){
    if(++window.calls===1)throw Error('test first render failure');
    return render.apply(this,args);
   };
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Test(Bass).gp')]);
  });
  await p.waitForFunction(()=>window.calls>=2&&viewerTest.S.layoutReady&&viewerTest.entries().length===3,null,{timeout:8000});
  assert(await p.locator('#at svg').count()>0);
  console.log('first render failure recovered');
 }finally{await b.close()}
})();
