const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await viewerPage(browser);
  await p.evaluate(()=>{
    const {S,AT,openFiles}=viewerTest;
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Demo" . :4 1.3 r r r | :4 2.3 r r r',S.api.settings);
    openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Demo.gp')]);
  });
  await p.waitForFunction(()=>viewerTest.S.score?.title==='Demo'&&!viewerTest.S.restoringSound);
  await p.evaluate(()=>{
    const {S,BOX,mockUpload,auxRestore}=viewerTest;
    S.shItem={id:'demo',fileName:S.fileName};
    BOX.get=async()=>null;
    window.__gpvShared.partGroup=async()=>null;
    mockUpload(null,async()=>{throw Error('HTTP 503')},()=>{});
    auxRestore(S.score,S.fileName);
  });
  await p.waitForFunction(()=>!viewerTest.S.restoringSound);
  const box=p.locator('#audioNotice');
  if(!await box.isVisible()||!(await box.innerText()).includes('503'))throw Error(await p.evaluate(()=>[viewerTest.AUX.linkProblem,viewerTest.S.isSample,viewerTest.S.fileName].join()));
  await box.locator('button').click();
  if(await box.count()||!(await p.locator('#btnAuxText').innerText()).includes('실패'))throw Error('dismiss');
  await p.evaluate(()=>{const {S,auxRestore}=viewerTest;S.shItem.skipAudio=true;auxRestore(S.score,S.fileName)});
  await p.waitForFunction(()=>!viewerTest.S.restoringSound);
  if(await box.count()||await p.evaluate(()=>viewerTest.AUX.linkProblem))throw Error('stale reason');
  console.log('OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
