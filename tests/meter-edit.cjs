const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await viewerPage(browser);p.setDefaultTimeout(6000);
 p.on('pageerror',e=>console.error(e.message));
 await p.evaluate(()=>{
  const {AT,S,openFiles}=viewerTest;
  localStorage.setItem('gpv.myInst','모든 파트');
  const line=':4 3.3 3.3 3.3 3.3 | \\ts 3 4 :4 3.3 3.3 3.3 | \\ts 4 4 :4 3.3 3.3 3.3 3.3';
  const tex=['기타','기타2'].map(t=>'\\track "'+t+'" \\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+line).join(' ');
  const sc=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
  sc.tracks[0].staves[0].bars[2].keySignature=-5;
  window.tsDraws=[];
  openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Meter.gp')]);
 });
 await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.entries().length===3);
 const before=await p.evaluate(()=>{
  const {S,neMode,neSelectAt,neTimeSig,neRender,entries}=viewerTest;
  const data=[entries().map(e=>e.start),window.tsDraws.slice(-8),window.ksBefore,window.ksAfter];
  neMode(true);neSelectAt(S.score.tracks[0].staves[0].bars[1].voices[0].beats[0],1,'tab');neTimeSig(4,4);neRender();return data;
 });assert.deepEqual(before[1],[[1,3,4],[1,3,4],[2,4,4],[2,4,4]]);
 await p.waitForFunction(()=>viewerTest.entries()[2]?.start===7680);
 const keys=await p.evaluate(()=>{
  const {AT}=viewerTest,st=new AT.Settings();st.core.engine="svg";st.display.staveProfile=AT.StaveProfile.Score;
  window.tsDraws=[];for(const [n,d] of [[3,4],[6,8],[4,4]]){
   const sc=AT.importer.ScoreLoader.loadAlphaTex(":4 3.3 3.3 3.3",st);sc.masterBars[0].timeSignatureNumerator=n;sc.masterBars[0].timeSignatureDenominator=d;sc.tracks[0].staves[0].bars[0].keySignature=-5;
   const r=new AT.rendering.ScoreRenderer(st);r.width=800;r.renderScore(sc,[0]);
  }return [window.tsDraws,window.ksBefore,window.ksAfter];
 });assert.deepEqual(keys[0],[[0,3,4],[0,6,8]]);assert.equal(keys[1].length,5);assert.deepEqual(keys[2],keys[1].map(x=>x*.7));
 const output=await p.evaluate(()=>{
  const {S,NE,neSelectAt,finishScoreEdit,recMeter,recProject,recMeterRate,entries}=viewerTest;
  neSelectAt(S.score.tracks[1].staves[0].bars[1].voices[0].beats[0],1,'tab');
  const edit=[NE.at.bi,document.querySelectorAll('#neBad i').length];
  finishScoreEdit(true);
  const grid=recMeter({file:S.fileName},S.score);
  const pts=recProject([[0,0],[2,3840],[3.4,6528],[3.6,6912],[5.5,10560]],grid,entries());
  return {edit,grid,pts,parts:S.score.tracks.map(t=>t.staves[0].bars[1].masterBar.timeSignatureNumerator),rates:[3840,7680].map(t=>recMeterRate(grid,entries(),t))};
 });
 console.log(output);assert.deepEqual(output.rates,[.75,1]);assert.deepEqual(output.parts,[4,4]);assert.deepEqual(output.edit,[1,2]);assert.ok(output.pts.some(([t,k])=>t===3.5&&k===7680));
 }finally{await browser.close()}
})();
