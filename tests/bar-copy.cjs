// 드럼 마디째 고르기·복사·붙이기: 손과 발 두 성부가 모두 옮겨진다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1300,height:1000});
  const hand=i=>i===5?':1 r':':8 '+[0,1,2,3,4,5,6,7].map(k=>k%4===2?'(42 38)':(i+k)%5===0?'46':'42').join(' '),foot=i=>i===5?':1 r':':4 36 r :8 36 36 :4 r';
  const drum=(N=8)=>'\\track "드럼" \\staff {score} \\instrument percussion \\voice '+Array.from({length:N},(_,i)=>hand(i)).join(' | ')+' \\voice '+Array.from({length:N},(_,i)=>foot(i)).join(' | ');
  const bass='\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array.from({length:8},(_,i)=>':4 '+Array(4).fill(i+'.3').join(' ')).join(' | ')+' ';
  const open=async(tex,name,view,hz)=>{
   await page.evaluate(([tex,name,view,hz])=>{const {S,AT,openFiles}=viewerTest;for(const [k,v] of Object.entries({myInst:view,hzAll:hz,hzOne:hz,staves:'tab',barsMode:'4'}))localStorage.setItem('gpv.'+k,v);
    window.old=S.score;openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 96 . '+tex,S.api.settings),S.api.settings)],name)]);},[tex,name,view,hz]);
   await page.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady);await page.waitForTimeout(500);
   await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(700);
  };
  const st=()=>page.evaluate(()=>{const {S,NE}=viewerTest;return {r:NE.barRange,marks:document.querySelectorAll('#neMulti i').length,t:S.score.tracks.map(t=>t.staves[0].bars.map(b=>b.voices.map(v=>v.beats.filter(x=>x.notes.length).map(x=>x.playbackStart+':'+x.duration+':'+x.notes.map(n=>t.staves[0].isPercussion?'d'+(t.percussionArticulations[n.percussionArticulation]?.id??n.percussionArticulation):n.string+'/'+n.fret).sort().join('+')).join(' ')).join('|').replace(/\|+$/,'')))};});
  const box=(part,lo,hi=lo)=>page.evaluate(([part,lo,hi])=>{const {S,NE,el}=viewerTest;if(S.hz){const b=NE.barsB.find(b=>b.staff.track.name===part&&b.bi===lo);el.paper.scrollLeft=Math.max(0,b.x*el.at.getBoundingClientRect().width/el.at.offsetWidth-300);}const q=el.at.getBoundingClientRect(),k=q.width/el.at.offsetWidth,bs=NE.barsB.filter(b=>b.staff.track.name===part&&b.bi>=lo&&b.bi<=hi),y=b=>(b.y+(b.sys?.dy||0))*k+q.top;return {l:Math.min(...bs.map(b=>b.x))*k+q.left,r:Math.max(...bs.map(b=>b.x+b.w))*k+q.left,t:Math.min(...bs.map(y)),b:Math.max(...bs.map(b=>y(b)+b.h*k))};},[part,lo,hi]);
  const drag=async(b,x0=.02,x1=.98,up=30)=>{const X=f=>b.l+(b.r-b.l)*f;await page.mouse.move(X(x0),b.t-up);await page.mouse.down();await page.mouse.move(X(x1),b.b+20,{steps:10});await page.mouse.up();await page.waitForTimeout(150);};
  const press=a=>page.locator('#nePad .ne-bar-actions [data-a='+a+']').click();
  for(const [tex,name,view,hz,n,file] of [[bass+drum(),'둘.gp','드럼','0',1,1],[bass+drum(),'한줄.gp','드럼','1',1,1],[drum(),'드럼만.gp','드럼','0',0,0]]){
   await open(tex,name,view,hz);const a=await st();assert.match(a.t[n][4],/\|.*d3[56]/,'킥');
   await drag(await box('드럼',4));let s=await st();assert.deepEqual(s.r,{lo:4,hi:4,track:n});assert.equal(s.marks,1);
   for(const k of ['copy','paste','bardel','barcancel'])assert.equal(await page.locator('#nePad .ne-bar-actions [data-a='+k+']').isVisible(),true,k);
   if(process.env.SHOT&&hz==='0'&&n)await page.screenshot({path:process.env.SHOT});
   await press('copy');await page.waitForTimeout(100);
   await drag(await box('드럼',5));assert.equal((await st()).r?.lo,5,'복사 직후 첫 끌기');
   await press('paste');await page.waitForTimeout(1500);s=await st();
   const want=a.t[n].slice();want[5]=a.t[n][4];assert.deepEqual(s.t[n],want,name+' 붙이기');if(n)assert.deepEqual(s.t[0],a.t[0]);assert.deepEqual(s.r,{lo:5,hi:5,track:n});assert.equal(s.marks,1);
   // 저장 파일과 다시 열기에도 킥까지 남는다
   const out=await page.evaluate(()=>{const {S,AT,gpExportBytes}=viewerTest,t=AT.importer.ScoreLoader.loadScoreFromBytes(gpExportBytes(true).bytes,S.api.settings).tracks.at(-1).staves[0].bars;return [4,5].map(i=>t[i].voices.map(v=>v.beats.filter(x=>x.notes.length).map(x=>x.duration+':'+x.notes.length).join()).join('|'));});assert.equal(out[0],out[1]);assert.match(out[1],/\|.*:1/);
   await page.waitForTimeout(700);await page.evaluate(()=>{window.old=viewerTest.S.score;viewerTest.openFiles(viewerTest.S.curFiles.slice(),true);});await page.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady);await page.waitForTimeout(500);assert.deepEqual((await st()).t[n],want,name+' 다시 열기');
   await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(600);
   await drag(await box('드럼',5));await page.keyboard.press('Control+z');await page.waitForTimeout(900);s=await st();assert.deepEqual(s.t[n],a.t[n],name+' 되돌리기');assert.equal(s.r?.lo,5);
   // 여러 마디 · 살짝 모자라게 끌기 · 단축키
   await page.keyboard.press('Escape');await drag(await box('드럼',0,1),.03,.99);assert.deepEqual((await st()).r,{lo:0,hi:1,track:n});await page.keyboard.press('Control+c');
   const q=await box('드럼',6);await drag(q,.55,.95);assert.deepEqual((await st()).r,{lo:6,hi:6,track:n},'모자라게');
   await page.keyboard.press('Control+v');await page.waitForTimeout(900);s=await st();assert.deepEqual(s.t[n].slice(6),a.t[n].slice(0,2));assert.deepEqual(s.r,{lo:6,hi:7,track:n});
   await page.keyboard.press('Control+z');await page.waitForTimeout(700);assert.deepEqual((await st()).t[n],a.t[n]);console.log(name,'OK');
  }
  // 모든 파트를 감싸면 모든 파트의 마디가 복사된다. 드럼 마디는 베이스에 붙지 않는다.
  await open(bass+drum(),'모두.gp','모든 파트','0');const a=await st(),b1=await box('베이스',2),d1=await box('드럼',2);
  await drag({...b1,b:d1.b});assert.deepEqual((await st()).r,{lo:2,hi:2});await page.keyboard.press('Control+c');
  const b2=await box('베이스',3),d2=await box('드럼',3);await drag({...b2,b:d2.b});
  await page.keyboard.press('Control+v');await page.waitForTimeout(900);let s=await st();for(const k of [0,1]){assert.equal(s.t[k][3],a.t[k][2]);assert.equal(s.t[k][2],a.t[k][2]);assert.equal(s.t[k][4],a.t[k][4]);}
  await page.keyboard.press('Control+z');await page.waitForTimeout(700);assert.deepEqual((await st()).t,a.t);console.log('모든 파트 OK');
  await page.keyboard.press('Escape');await drag(await box('드럼',2),.02,.98,12);assert.deepEqual((await st()).r,{lo:2,hi:2,track:1});await page.keyboard.press('Control+c');
  await page.evaluate(()=>{const {S,neSelectAt}=viewerTest;neSelectAt(S.score.tracks[0].staves[0].bars[4].voices[0].beats[0],2,'tab');});await page.keyboard.press('Control+v');await page.waitForTimeout(500);assert.deepEqual((await st()).t,a.t,'드럼→베이스');
  // 북 차례가 다른 악보에 붙여도 같은 북이 된다
  await page.keyboard.press('Escape');await drag(await box('드럼',2),.02,.98,12);await page.keyboard.press('Control+c');const src=(await st()).t[1][2];
  await open('\\track "드럼" \\staff {score} \\instrument percussion '+Array(8).fill(':4 49 38 49 38').join(' | '),'다른북.gp','드럼','0');
  await drag(await box('드럼',3));await page.keyboard.press('Control+v');await page.waitForTimeout(1200);
  const z=await st();assert.equal(z.t[0][3],src);assert.equal(z.t[0][2],z.t[0][4]);console.log('다른 악보 OK');
  // 첫 줄 위 제목 칸에서 끌기를 시작해도 마디가 선택된다
  await drag(await box('드럼',1),.02,.98,60);assert.deepEqual((await st()).r,{lo:1,hi:1,track:0},'제목 칸에서 시작');
  // 제목 칸은 그냥 누르면 여전히 제목 고치기
  const t=await page.locator('#neTitleHit').boundingBox();await page.mouse.click(t.x+t.width/2,t.y+t.height/2);await page.waitForTimeout(200);assert.equal(await page.locator('#neTitleEdit').count(),1);await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);console.log('모두 통과');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
