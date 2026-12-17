// node tests/strum-viewer-check.js [원본.webp] — 실제 파일 선택부터 운지 수정과 다시 저장까지
const { chromium,viewerPage } = require('./viewer-browser');
const assert = require('node:assert/strict');

async function fixture(p) {
  const {render} = require('./strum-rhythm-check');
  const {page} = require('./strum-diagrams-check');
  const g=20, img=render(g,{padding:6}), diagram=page(img.width,img.height);
  const c=[-1,3,2,0,1,0], d=[-1,-1,0,2,3,2];
  for (const [x,f] of [[8.5,c],[24.5,d],[33.2,c]]) diagram.draw(Math.round(g*x),2*g,12,17,f);
  for(let i=0;i<img.data.length;i++) img.data[i]=Math.min(img.data[i],diagram.data[i]);
  const base64=await p.evaluate(({w,h,raw})=>{
    const c=document.createElement('canvas');c.width=w;c.height=h;
    c.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from(atob(raw),x=>x.charCodeAt(0)),w,h),0,0);
    return c.toDataURL().split(',')[1];
  },{w:img.width,h:img.height,raw:Buffer.from(img.data).toString('base64')});
  return {name:'strum.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')};
}
async function test(browser,real) {
  const p=await viewerPage(browser);
  const names = real ? ['C','Cmaj7','C7','Cmaj7'] : ['C','D','C'];
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.setInputFiles('#scanInput',real || await fixture(p));
  await p.waitForFunction(n=>viewerTest.S.score.masterBars.length===n && viewerTest.S.layoutReady &&
    viewerTest.S.score.stylesheet.globalDisplayChordDiagramsInScore,names.length,{timeout:15000});
  const state=()=>p.evaluate(()=>{
    const {S,AT,entries}=viewerTest;
    const reloaded=AT.importer.ScoreLoader.loadScoreFromBytes(window.__gpvGpSrc.exp(),S.api.settings);
    const summary=sc=>sc.tracks[0].staves[0].bars.map(b=>b.voices[0].beats.map(t=>({
      chord:t.chord?.name, frets:t.chord?.strings, dir:t.brushType, span:t.brushDuration,
      tied:t.notes.filter(n=>n.isTieDestination).length, notes:t.notes.map(n=>[n.string,n.fret])
    })));
    return {now:summary(S.score),saved:summary(reloaded),order:entries().map(e=>e.index),
      diagrams:reloaded.stylesheet.globalDisplayChordDiagramsInScore};
  });
  const a=await state();
  assert.deepEqual(a.now,a.saved);assert(a.diagrams);
  assert.deepEqual(a.now.map(b=>b[0].chord),names);
  const once=names.map((_,i)=>i);
  assert.deepEqual(a.order,once.concat(once));
  if(real) for (const [i,b] of a.now.entries()) {
    assert.equal(b.map(n=>n.dir).join(''),i?'21221012221':'22221012221');
    assert.equal(b[5].tied,5);
  }
  const bi=real?1:0;
  await p.evaluate(i=>{
    const t=viewerTest;t.neMode(true);t.neSelectAt(t.S.score.tracks[0].staves[0].bars[i].voices[0].beats[0],2,'tab');
  },bi);
  await p.click('#neDiagram');
  await p.selectOption('#strumPreset','Am');
  await p.selectOption('#strumDir','up');
  await p.selectOption('#strumScope','bar');
  await p.click('#strumApply');
  await p.waitForSelector('#strumEditor',{state:'detached',timeout:3000});
  const b=await state();assert.deepEqual(b.now,b.saved);
  assert.equal(b.now[bi][0].chord,'Am');
  assert.equal(b.now[bi][0].dir,1);
  assert.deepEqual(b.now[bi][0].frets,[0,1,2,2,0,-1]);
  assert.deepEqual(b.now.at(-1),a.now.at(-1));
  assert(b.now[bi].every(x=>x.notes.length===5));
  assert.equal(b.now[bi][real?5:3].tied,5);
  await p.evaluate(()=>viewerTest.neUndo());
  assert.deepEqual((await state()).now,a.now);
  await p.evaluate(()=>viewerTest.neRedo());
  assert.deepEqual((await state()).now,b.now);
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('사진 선택, 코드 변경, 음과 운지, 되돌리기, 다시 저장한 GP 확인');
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {await test(b);if(process.argv[2]) await test(b,process.argv[2]);} finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
