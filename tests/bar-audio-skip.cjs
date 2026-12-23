// 마디 삭제 때 음원도 건너뛸지 묻기 · 음원 파일은 그대로 · Home/End/PageUp/PageDown
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);page.on('pageerror',e=>console.error('page:',e.message));page.setDefaultTimeout(15000);
  await page.setViewportSize({width:1850,height:1150});
  const N=24,SR=8000,BAR=2.5,hz=k=>200+40*k;
  await page.evaluate(({N})=>{
   const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.hzAll',new URLSearchParams(location.search).get('hz')||'1');localStorage.setItem('gpv.staves','tab');localStorage.setItem('gpv.myInst','모든 파트');
   const line=k=>Array.from({length:N},(_,i)=>(i%12+1)+'.2.1').join(' | ');
   const tex=['\\title "Skip"','\\tempo 96 .','\\track "일렉기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',line(0),'\\track "베이스"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',line(1)].join('\n');
   openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),S.api.settings)],'Skip.gp')]);
  },{N});
  const ready=n=>page.waitForFunction(n=>{const {S,NEB}=viewerTest;return !NEB.busy&&!S.isSample&&S.layoutReady&&S.score?.masterBars.length===n},n);
  await ready(N);
  await page.evaluate(({N,SR,BAR})=>{
   const n=N*BAR*SR,bytes=new Uint8Array(44+2*n),v=new DataView(bytes.buffer);
   for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])bytes.set(new TextEncoder().encode(x),k);
   for(const [k,x] of [[4,bytes.length-8],[16,16],[24,SR],[28,SR*2],[40,2*n]])v.setUint32(k,x,true);
   for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,x,true);
   for(let i=0;i<n;i++){const b=Math.floor(i/SR/BAR);v.setInt16(44+2*i,9000*Math.sin(2*Math.PI*(200+40*b)*i/SR),true);}   // 마디마다 다른 음
   window.src0=bytes;Object.assign(viewerTest.AUX,{name:'skip.wav',type:'audio/wav',bytes,sync:{off:0,bpm:96,scoreBpm:96,ok:1,pts:Array.from({length:N+1},(_,i)=>BAR*i),shifts:[],nudge:0}});
  },{N,SR,BAR});
  await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(400);
  const pick=(lo,hi)=>page.evaluate(([lo,hi])=>{const {NE,neSelectAt,S}=viewerTest;neSelectAt(S.score.tracks[0].staves[0].bars[lo].voices[0].beats[0],1,'tab');NE.barRange={lo,hi};},[lo,hi]);
  const del=()=>page.keyboard.press('Control+Delete');
  const ask=page.locator('#viewAsk');
  // 들리는 소리의 마디마다 음 높이
  const heard=()=>page.evaluate(async()=>{
   const {S,AUX}=viewerTest,raw=S.score.backingTrack.rawAudioFile,c=new AudioContext(),b=await c.decodeAudioData(raw.slice().buffer);c.close();const d=b.getChannelData(0),sr=b.sampleRate;
   const pts=S.score.exportFlatSyncPoints().filter(p=>p.barPosition===0||p.barPosition===1).map(p=>p.millisecondOffset/1000);
   const f=(a,z)=>{let n=0,p=0;const A=Math.round((a+.2*(z-a))*sr),Z=Math.round((a+.8*(z-a))*sr);for(let i=A;i<Z;i++){if(p<=0&&d[i]>0)n++;p=d[i];}return Math.round((n/((Z-A)/sr)-200)/40);};
   return {bars:pts.slice(0,-1).map((t,i)=>f(t,pts[i+1])),len:+pts.at(-1).toFixed(2),dur:+b.duration.toFixed(2),same:AUX.bytes.length===src0.length&&AUX.bytes.every((x,i)=>x===src0[i]),skips:AUX.sync.skips||null,n:AUX.sync.pts.length-1,first:pts[0]};
  });
  const soundReady=n=>page.waitForFunction(n=>viewerTest.AUX.sync?.pts?.length===n+1&&viewerTest.S.score.backingTrack?.rawAudioFile?.length&&(!viewerTest.AUX.sync.skips||viewerTest.S.score.backingTrack.rawAudioFile!==viewerTest.AUX.bytes),n);
  const seq=(...skip)=>Array.from({length:N},(_,i)=>i).filter(i=>!skip.includes(i));
  // 닫기 = 아무것도 안 바뀜
  await pick(4,5);await del();await ask.waitFor();assert.match(await ask.innerText(),/5~6마디[\s\S]*음원도 같이 건너뛸까요/);
  await page.keyboard.press('Escape');await ask.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>viewerTest.S.score.masterBars.length),N);
  // 예
  await pick(4,5);await del();await ask.getByRole('button',{name:/^예/}).click();await ready(N-2);await soundReady(N-2);
  let h=await heard();assert.deepEqual(h.skips,[[10,15]]);assert.ok(h.same,'원본 음원 그대로');assert.deepEqual(h.bars,seq(4,5));assert.equal(h.dur,(N-2)*BAR);
  // 이어서 바로 뒤 마디도 → 한 구간으로
  await page.waitForTimeout(600);await pick(4,4);await del();await ask.getByRole('button',{name:/^예/}).click();await ready(N-3);await soundReady(N-3);
  h=await heard();assert.deepEqual(h.skips,[[10,17.5]]);assert.deepEqual(h.bars,seq(4,5,6));
  // 끝 마디
  await page.waitForTimeout(600);await pick(N-5,N-4);await del();await ask.getByRole('button',{name:/^예/}).click();await ready(N-5);await soundReady(N-5);
  h=await heard();assert.deepEqual(h.bars,seq(4,5,6,N-2,N-1));assert.equal(h.dur,(N-5)*BAR);assert.ok(h.same);
  // 되돌리기 세 번
  for(const n of [N-3,N-2,N]){await page.waitForTimeout(600);await page.evaluate(()=>viewerTest.neBarStructUndo());await ready(n);await soundReady(n);}
  h=await heard();assert.equal(h.skips,null);assert.deepEqual(h.bars,seq());
  // 아니요: 음원은 처음부터 끝까지, 악보만 당김
  await page.waitForTimeout(600);await pick(4,5);await del();await ask.getByRole('button',{name:/^아니요/}).click();await ready(N-2);await soundReady(N-2);
  h=await heard();assert.equal(h.skips,null);assert.deepEqual(h.bars,Array.from({length:N-2},(_,i)=>i));assert.equal(h.dur,N*BAR);
  // 맨 앞도 아니요면 음원 처음부터
  await page.waitForTimeout(600);await pick(0,0);await del();await ask.getByRole('button',{name:/^아니요/}).click();await ready(N-3);await soundReady(N-3);
  h=await heard();assert.equal(h.first,0);assert.equal(h.bars[0],0);
  // 이동 키: 고른 마디가 있어도, 고치는 커서도, 막대에 초점이 있어도
  const at=()=>page.evaluate(()=>{const {S,NE,entries}=viewerTest,e=entries();return [e.findIndex(x=>S.lastTick>=x.start&&S.lastTick<x.end),NE.at?.bi]});
  const M=N-3;await page.waitForTimeout(700);await page.evaluate(()=>{const {S,neSelectAt}=viewerTest;neSelectAt(S.score.tracks[0].staves[0].bars[0].voices[0].beats[0],1,'tab')});
  const key=async k=>{await page.keyboard.press(k);await page.waitForTimeout(200);return at();};
  assert.deepEqual(await key('End'),[M-1,M-1]);assert.deepEqual(await key('Home'),[0,0]);assert.deepEqual(await key('PageDown'),[4,4]);assert.deepEqual(await key('PageDown'),[8,8]);assert.deepEqual(await key('PageUp'),[4,4]);
  await page.evaluate(()=>{viewerTest.neMode(false);const r=document.createElement('input');r.type='range';r.id='rr';document.body.append(r);r.focus();});await page.waitForTimeout(500);
  assert.equal((await key('End'))[0],M-1);assert.equal((await key('PageUp'))[0],M-5);assert.equal((await key('Home'))[0],0);
  console.log('bar-audio-skip OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
