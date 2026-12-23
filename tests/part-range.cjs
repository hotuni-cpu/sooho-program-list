// 한 파트의 쉬는 마디만 끌면 그 마디들이 선택되고 그 파트만 당겨진다. 악기 줄 사이 빈 곳은 가사 창을 열지 않는다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1500,height:1150});
  for(const [hz,audio,vocal] of [[1,0,0],[1,1,0],[0,1,1]]){
   const name='Range'+hz+audio+'.gp';
   await page.evaluate(([hz,vocal,name])=>{
    const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.hzAll',hz?'1':'0');localStorage.setItem('gpv.staves','tab');localStorage.setItem('gpv.myInst','모든 파트');
    const N=8,bars=f=>Array.from({length:N},(_,i)=>f(i)).join(' | '),late=t=>bars(i=>i<4?'r.1':t(i));
    const G='\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument ';
    const tex='\\tempo 96 . '+(vocal?'\\track "보컬" \\staff {score} \\tuning piano \\instrument 53 '+bars(()=>':4 C4 D4 E4 F4'):'')+
     ' \\track "통기타" '+G+'25 '+bars(i=>i?':8 '+Array(8).fill(i+'.6').join(' '):'r.1')+' \\track "일렉기타 1" '+G+'29 '+late(i=>':4 '+Array(4).fill(i+'.2').join(' '))+
     ' \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 '+late(i=>':4 '+Array(4).fill(i+'.2').join(' '))+
     ' \\track "드럼" \\staff {score} \\instrument percussion '+late(i=>':4 '+Array(4).fill(i%2?42:38).join(' '));
    window.old=S.score;openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),S.api.settings)],name)]);
   },[hz,vocal,name]);
   await page.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound);
   const pts=Array.from({length:9},(_,i)=>2.5*i);
   if(audio)await page.evaluate(pts=>{const b=new Uint8Array(44+16000*22),v=new DataView(b.buffer);for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])b.set(new TextEncoder().encode(x),k);for(const [k,x] of [[4,b.length-8],[16,16],[24,8000],[28,16000],[40,b.length-44]])v.setUint32(k,x,true);for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,x,true);
     Object.assign(viewerTest.AUX,{name:'i.wav',type:'audio/wav',bytes:b,sync:{off:0,bpm:96,scoreBpm:96,pts,shifts:[],nudge:0}});},pts);
   await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(700);
   const box=(part,lo,hi)=>page.evaluate(([part,lo,hi])=>{const {NE,el}=viewerTest,q=el.at.getBoundingClientRect(),k=q.width/el.at.offsetWidth,bs=NE.barsB.filter(b=>b.staff.track.name===part&&b.bi>=lo&&b.bi<=hi);
     const y=b=>(b.y+(b.sys?.dy||0))*k+q.top;return {l:Math.min(...bs.map(b=>b.x))*k+q.left,r:Math.max(...bs.map(b=>b.x+b.w))*k+q.left,t:Math.min(...bs.map(y)),b:Math.max(...bs.map(b=>y(b)+b.h*k)),w:bs.at(-1).w*k};},[part,lo,hi]);
   const st=()=>page.evaluate(()=>{const v=i=>{const e=document.getElementById(i);return !!e&&!e.hidden&&e.getClientRects().length>0;},{NE,S,AUX}=viewerTest;return {range:NE.barRange,ne:v('nePad'),ly:v('lyPad'),marks:document.querySelectorAll('#neMulti i').length,notes:NE.multi?.size||0,pts:AUX.sync?.pts,
     t:S.score.tracks.map(t=>t.staves[0].bars.map(b=>b.voices[0].beats.map(x=>x.notes.map(n=>n.percussionArticulation>=0&&t.staves[0].isPercussion?n.percussionArticulation:n.isStringed?n.fret:n.realValue).join()).join('/')))};});
   const drag=async(q,rev)=>{const a=[q.l+50,q.t-40],b=[q.r-q.w*.3,q.b+30],[p,s]=rev?[b,a]:[a,b];await page.mouse.move(...p);await page.mouse.down();await page.mouse.move(...s,{steps:12});await page.mouse.up();await page.waitForTimeout(200);};
   const n=vocal?4:3,q=await box('드럼',0,3),before=await st();
   // 빈 곳을 눌러도 가사 창이 뜨지 않는다 (보컬 줄 아래는 전처럼 뜬다)
   const bass=await box('베이스',1,1);await page.mouse.click(bass.l+60,(bass.b+q.t)/2);assert.equal((await st()).ly,false,'가사 창');
   if(vocal){const c=await box('보컬',1,1);await page.mouse.click(c.l+60,c.b+22);assert.equal((await st()).ly,true,'보컬 가사');}
   for(const rev of [false,true]){await drag(q,rev);const s=await st();assert.deepEqual(s.range,{lo:0,hi:3,track:n});assert.equal(s.marks,4);assert.equal(s.ly,false);await page.keyboard.press('Escape');assert.equal((await st()).marks,0);}
   await drag(q);const del=page.locator('#nePad [data-a=bardel]');assert.match(await del.innerText(),/^드럼 1~4마디 삭제$/);
   if(process.env.SHOT&&hz&&!audio)await page.screenshot({path:process.env.SHOT});
   const done=()=>page.waitForFunction(()=>!viewerTest.NEB.busy&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound&&viewerTest.S.score!==old2);
   await page.evaluate(()=>{window.old2=viewerTest.S.score;});await del.click();await done();await page.waitForTimeout(400);
   let s=await st();assert.deepEqual(s.t.slice(0,n),before.t.slice(0,n),'다른 파트');assert.deepEqual(s.t[n].slice(0,4),before.t[n].slice(4));assert.ok(s.t[n].slice(4).every(x=>!x));assert.equal(s.t[n].length,8);if(audio)assert.deepEqual(s.pts,pts);
   await page.evaluate(()=>{window.old2=viewerTest.S.score;});await page.keyboard.press('Control+z');await done();await page.waitForTimeout(400);assert.deepEqual((await st()).t,before.t,'되돌리기');
   // 음이 있는 마디를 끌면 전처럼 음을 고른다
   await page.keyboard.press('Escape');const g=await box('통기타',1,1);await drag({...g,l:g.l-40,t:g.t+28});if(!(await st()).notes)await drag({...g,l:g.l-40,t:g.t+28});/* 되살림 알림이 떠 있으면 첫 누름은 알림을 닫는다 */s=await st();assert.equal(s.range,null);assert.ok(s.notes>=4,'음 '+s.notes);await page.keyboard.press('Escape');
   console.log(hz?'한 줄':'여러 줄',audio?'음원 있음':'음원 없음','OK');
  }
  assert.deepEqual(errors,[]);console.log('모두 통과');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
