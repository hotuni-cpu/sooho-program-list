const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch();
 try{
  const page=await viewerPage(b);
  await page.evaluate(async()=>{
    const {AT,S,LAST}=viewerTest;
    const sc=AT.importer.ScoreLoader.loadAlphaTex(' . '+Array(9).fill(':4 1.3 r r r').join(' | '),S.api.settings);
    const blob=new Blob([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)]);
    await LAST.put({at:Date.now(),files:[{name:'idle.gp',blob}]});
  });
  await page.reload();
  await page.waitForFunction(()=>viewerTest.S.fileName==='idle.gp'&&viewerTest.S.layoutReady&&viewerTest.S.api.tickCache);
  await page.waitForFunction(()=>!viewerTest.S.pendingSeek,null,{timeout:8000});
  const rows=await page.evaluate(async()=>{
    const {S,seekTick}=viewerTest;
    const signal=S.api.playerPositionChanged;
    if(!S.idleRestore)throw Error('restore guard missing');
    const rows=[];
    for(const t of [0,3840]){
      if(t)seekTick(t,false);
      const read=()=>[S.lastTick,document.querySelector('.curbeat')?.dataset.x,S.playing];
      const before=read();
      for(const late of [2400,11520]){
        signal.trigger({currentTick:late,currentTime:late/2,endTick:34560,endTime:18000});
        await new Promise(r=>requestAnimationFrame(r));
        rows.push([before,read()]);
      }
    }
    return rows;
  });
  console.log(rows);
  for(const [a,c] of rows)assert.deepEqual(c,a);
  assert.equal(rows[0][0][0],0);assert.equal(rows[2][0][0],3840);
  assert.notEqual(rows[0][0][1],rows[2][0][1]);
  await page.click('#btnPlay');
  await page.waitForFunction(()=>viewerTest.S.playing&&!viewerTest.S.idleRestore&&viewerTest.S.lastTick>3840,null,{timeout:8000});
  console.log('PASS reload, late notifications, selected bar and play');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
