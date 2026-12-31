const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const p=await viewerPage(browser,process.env.CANVAS==="1");p.setDefaultTimeout(12000);
 p.on('pageerror',e=>console.error(e.message));
 await p.evaluate(()=>{
  const {AT,S,openFiles}=viewerTest;
  localStorage.setItem('gpv.myInst','모든 파트');
  const line=':4 3.3 3.3 3.3 3.3 | \\ts 3 4 :2 3.3{d} | \\ts 4 4 :4 3.3 3.3 3.3 3.3';
  const tex=['기타','기타2'].map(t=>'\\track "'+t+'" \\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+line).join(' ');
  const sc=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
  sc.tracks[0].staves[0].bars[2].keySignature=-5;
  window.tsDraws=[];
  openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Meter.gp')]);
 });
 await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.entries().length===3);
 await p.evaluate(()=>viewerTest.neMode(true));
 await p.waitForTimeout(350);
 const coords=await p.evaluate(()=>{
   const {meterBoxes,NE,neScale,meterHit}=viewerTest,sc=neScale();
   return NE.barsB.filter(b=>b.bi===1).map(b=>{
    const a=meterBoxes.get(b.staff.bars[b.bi]),g=a?.tab||a?.score;
    if(!g)return [b.kind,b.x,'missing'];
    const r=g.renderer,k=b.w/r.width;
    const x=sc.r.left+(b.x+k*(g.x+g.width/2))*sc.k,y=sc.r.top+(b.y+(b.sys?.dy||0)+g.y*k)*sc.k;
    const beat=b.beats[0];
    return [x,y,g.width,g.x,g.y,k,meterHit(x,y)?.bi,beat.x-(b.x+b.w/2),meterHit(x+18,y)?.bi];
   })
 });console.log(coords);assert(coords.length===2&&coords.every(c=>c[6]===1&&Math.abs(c[7])<5&&c[8]==null));
 await p.mouse.click(coords[0][0],coords[0][1]);
 await p.waitForSelector('#meterPicker');
 await p.click('#meterPicker button[value="4/4"]');
 await p.waitForFunction(()=>viewerTest.entries()[2]?.start===7680);
 console.log('meter click PASS');
 await p.evaluate(()=>viewerTest.neMode(false));
 for(const option of ['off','thin','bold','mid']){
   const status=await p.evaluate(option=>{
     const key='gpv.solfaWeight';
     const b=document.querySelector('[data-pref="gpv.solfaWeight"] [data-v="'+option+'"]');
     b.click();window.gpvOpts.apply({[key]:'thin'});
     return [b.getAttribute('aria-pressed'),localStorage.getItem('sooho.solfa'),localStorage.getItem(key),key in window.gpvOpts.capture()];
   },option);
   console.log(option,status);assert.equal(status[0],'true');assert.equal(status[1],option==='off'?'0':'1');if(option!=='off')assert.equal(status[2],option);assert(!status[3]);
 }
 await p.reload();await p.waitForFunction(()=>window.viewerTest?.S.layoutReady);
 assert.equal(await p.locator('[data-pref="gpv.solfaWeight"] [data-v="mid"]').getAttribute('aria-pressed'),'true');
 }finally{await browser.close()}
})();
