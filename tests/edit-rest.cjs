const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{
   const {S,AT,openFiles}=viewerTest;
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Rests" \\tempo 96 . 3.2.8 4.2.8 r.4 5.2.2 | r.2 3.2.2 | r.4 r.4 r.2 | \\ts 3 4 r.4 3.2.4 r.4 | 5.2.2 r.4',S.api.settings);
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Rests.gp')]);
  });
  await page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===5);
  await page.evaluate(()=>viewerTest.neMode(true));
  await page.waitForTimeout(400);
  const state=()=>page.evaluate(()=>viewerTest.S.score.tracks[0].staves[0].bars.map(b=>{
   const a=b.voices[0].beats;
   return [a.length,a.flatMap(x=>x.notes).length,a[0].isFullBarRest,a[0].playbackDuration,b.masterBar.start];
  }));
  const edit=async(i,all,key='Delete')=>{
   await page.evaluate(([i,all])=>{
    const {S,NE,neSelectAt}=viewerTest,a=S.score.tracks[0].staves[0].bars[i].voices[0].beats;
    neSelectAt(a[all?0:1],2,'tab');
    if(all){NE.multiBeats=new Set(a);NE.multi=new Set(a.flatMap(x=>x.notes));}
   },[i,all]);
   await page.keyboard.press(key);
  };
  const before=await state();
  await edit(0,false);
  assert.deepEqual((await state())[0].slice(0,2),[4,2]);
  await edit(0,true);
  assert.deepEqual((await state())[0],[1,0,true,3840,0]);
  await page.keyboard.press('Control+z');
  assert.deepEqual((await state())[0].slice(0,2),[4,2]);
  await edit(1,false);await edit(2,true);await edit(3,false,'r');
  const end=await state();
  console.log(end,errors);
  assert.equal(await page.evaluate(()=>viewerTest.S.score.tracks[0].staves[0].bars[2].voices[0].isEmpty),true);
  for(const i of [1,3])assert.deepEqual(end[i].slice(0,4),[1,0,true,i===3?2880:3840]);
  assert.deepEqual(end.map(a=>a[4]),before.map(a=>a[4]));
  assert.deepEqual(end[4],before[4]);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
