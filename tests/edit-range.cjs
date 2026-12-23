const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);
  page.on('pageerror',e=>console.error(e.message));

  page.setDefaultTimeout(9000);
  await page.setViewportSize({width:1850,height:1150});
  await page.evaluate(hz=>{
   const {S,AT,openFiles}=viewerTest;
   localStorage.setItem('gpv.hzAll',hz?'1':'0');
   localStorage.setItem('gpv.staves','tab');
   const line=(k)=>Array.from({length:8},(_,i)=>i<4&&k?'r.1':(i+1+k)+'.2.1').join(' | ');
   const tex=['\\title "Intro"','\\tempo 96 .',
      '\\track "기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',line(0),
      '\\track "기타 2"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29',line(1),
      '\\track "Bass"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',line(2),
      '\\track "Drum"','\\staff {score} \\instrument percussion',Array(8).fill('r.1').join(' | ')].join('\n');
   const sc=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   localStorage.setItem('gpv.myInst','모든 파트');
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Intro.gp')]);
  },!!process.env.HZ);
  await page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===8);
  await page.evaluate(()=>viewerTest.neMode(true));
  await page.waitForTimeout(450);
  const coords=()=>page.evaluate(()=>{
    const {NE,el}=viewerTest,box=el.at.getBoundingClientRect(),k=box.width/el.at.offsetWidth;
    const bs=NE.barsB.filter(b=>b.bi<4);
    return [Math.min(...bs.map(b=>b.x))*k+box.left+2,Math.min(...bs.map(b=>b.y+(b.sys?.dy||0)))*k+box.top-10,Math.max(...bs.map(b=>b.x+b.w))*k+box.left-4,Math.max(...bs.map(b=>b.y+(b.sys?.dy||0)+b.h))*k+box.top+10,new Set(bs.map(b=>b.staff.track.index)).size];
  });
  const drag=async(reverse=false)=>{
   const [l,t,r,b,count]=await coords();
   assert.equal(count,4);
   await page.mouse.move(reverse?r:l,reverse?b:t);await page.mouse.down();
   await page.mouse.move(reverse?l:r,reverse?t:b,{steps:12});await page.mouse.up();
   const range=await page.evaluate(()=>viewerTest.NE.barRange);
   assert.deepEqual(range,{lo:0,hi:3});
  };
  await drag();
  const del=page.locator('#nePad [data-a=bardel]');
  assert.match(await del.innerText(),/1~4/);
  const wait=n=>page.waitForFunction(n=>{const {S,NEB}=viewerTest;return !NEB.busy&&S.layoutReady&&S.score.masterBars.length===n},n);
  const state=()=>page.evaluate(()=>{const {S,NE}=viewerTest;return [NE.at?.bi,S.score.masterBars[0].start,S.score.tempo,...S.score.tracks.map(t=>[t.staves[0].bars.length,t.staves[0].bars[0].voices[0].beats[0].notes[0]?.fret??null])]});
  await del.click();await wait(4);
  const cut=[0,0,96,[4,5],[4,6],[4,7],[4,null]];
  const full=[0,0,96,[8,1],[8,null],[8,null],[8,null]];
  assert.deepEqual(await state(),cut);
  await page.keyboard.press('Control+z');await wait(8);
  assert.deepEqual(await state(),full);
  await page.evaluate(()=>{
   const {AUX}=viewerTest;
   const bytes=new Uint8Array(44+2*8000*22),v=new DataView(bytes.buffer);
   for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])bytes.set(new TextEncoder().encode(x),k);
   for(const [k,x] of [[4,bytes.length-8],[16,16],[24,8000],[28,16000],[40,bytes.length-44]])v.setUint32(k,x,true);
   for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,x,true);
   Object.assign(AUX,{name:'intro.wav',type:'audio/wav',bytes,sync:{off:0,bpm:96,pts:Array.from({length:9},(_,i)=>2.5*i),shifts:[],nudge:0}});
  });
  await page.keyboard.press('Escape');
  await drag(true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#neMulti i').count(),0);
  await drag(true);
  await page.keyboard.press('Control+Delete');await page.locator('#viewAsk').getByRole('button',{name:/^예/}).click();await wait(4);
  assert.deepEqual(await state(),cut);
  await page.waitForFunction(()=>viewerTest.AUX.sync?.pts?.length===5);
  const pos=await page.evaluate(()=>viewerTest.syncFirstPosition());
  assert.equal(pos.tick,0);assert.equal(pos.seconds,10);
  await page.locator('#nePad [data-a=undo]').click();await wait(8);
  assert.deepEqual(await state(),full);
  await page.waitForFunction(()=>viewerTest.AUX.sync?.pts?.length===9);
  assert.equal(await page.evaluate(()=>viewerTest.AUX.sync.pts[0]),0);
  console.log('range delete and undo OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
