// 수정 모드의 한 줄 악보: 가사는 맨 위 한 줄에만. 고치는 악보와 저장하는 파일은 그대로.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1300,height:950});
  await page.evaluate(()=>{const {S,AT,openFiles}=viewerTest;for(const [k,v] of Object.entries({hzAll:'1',staves:'tab',lyricOn:'1',myInst:'모든 파트'}))localStorage.setItem('gpv.'+k,v);
   const bars=f=>Array.from({length:8},(_,i)=>f(i)).join(' | '),G='\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument ',w=['흔들리는','시간','속에','내가','서','있네','그대','없이'];
   const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 96 . \\track "통기타" '+G+'25 '+bars(()=>':4 3.2 5.2 3.2 5.2')+' \\track "일렉기타 1" '+G+'29 '+bars(()=>':4 5.2 5.2 5.2 5.2')+' \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 '+bars(()=>':4 5.2 5.2 5.2 5.2'),S.api.settings);
   sc.tracks.forEach(t=>t.staves[0].bars.forEach((b,i)=>{b.voices[0].beats[0].lyrics=[w[i]];}));window.old=S.score;
   openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Ly.gp')]);});
  await page.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady);await page.waitForTimeout(600);
  const look=()=>page.evaluate(()=>{const {S,NE}=viewerTest,seen=new Set();for(const t of document.querySelectorAll('.at-surface text')){const w=t.textContent.replace(/[^가-힣]/g,'');if(/흔들|시간|속에|내가/.test(w))seen.add(w+'@'+Math.round(t.getBoundingClientRect().y));}
   const tab=S.systems[0].staffs.find(s=>!s.lyricsOnly),top=S.api.container?.element?.getBoundingClientRect?.().top??viewerTest.el.at.getBoundingClientRect().top;
   return {seen:[...seen],tab:top+S.systems[0].y+tab.y,tracks:S.score.tracks.length,rows:S.systems[0].staffs.length,own:NE.barsB.every(b=>S.score.tracks.includes(b.staff.track))};});
  const one=(r,msg)=>{assert.equal(r.seen.length,4,msg+' '+r.seen);assert.ok(r.seen.every(x=>+x.split('@')[1]<r.tab),msg+' 자리');assert.equal(r.tracks,3);assert.equal(r.rows,4);};
  const play=await look();one(play,'보통');
  await page.evaluate(()=>viewerTest.neMode(true));await page.waitForTimeout(1200);
  const edit=await look();one(edit,'수정');assert.equal(edit.own,true);assert.deepEqual(edit.seen,play.seen);console.log('수정 모드에서도 맨 위 한 줄 OK');
  // 음을 고쳐도 가사 줄은 그대로, 고친 음은 원본에
  await page.evaluate(()=>{const {S,neSelectAt}=viewerTest;neSelectAt(S.score.tracks[1].staves[0].bars[0].voices[0].beats[1],5,'tab');});
  await page.keyboard.press('7');await page.waitForTimeout(1800);one(await look(),'고친 뒤');
  assert.equal(await page.evaluate(()=>viewerTest.S.score.tracks[1].staves[0].bars[0].voices[0].beats[1].notes[0].fret),7);
  // 가사를 누르면 가사 창, 파트 사이 빈 곳은 아무 창도 안 뜬다
  await page.keyboard.press('Escape');
  const at=await page.evaluate(()=>{const t=[...document.querySelectorAll('.at-surface text')].find(t=>/시간/.test(t.textContent)),r=t.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];});
  await page.mouse.click(...at);await page.waitForTimeout(200);assert.equal(await page.locator('#lyPad').isVisible(),true);assert.match(await page.locator('#lyTitle').innerText(),/^2마디/);
  await page.locator('#lyPad [data-a=cancel]').click().catch(()=>page.keyboard.press('Escape'));
  // 저장 파일에는 가사 줄이 더 들어가지 않고 파트마다 원래 가사가 남는다
  const file=await page.evaluate(()=>{const {S,AT,gpExportBytes}=viewerTest,sc=AT.importer.ScoreLoader.loadScoreFromBytes(gpExportBytes(true).bytes,S.api.settings);return sc.tracks.map(t=>[t.name,t.staves[0].bars.map(b=>b.voices[0].beats.flatMap(x=>x.lyrics||[]).join('').replace(/[^가-힣]/g,'')).join(' ')]);});
  assert.deepEqual(file.map(x=>x[0]),['통기타','일렉기타 1','베이스']);for(const [,l] of file)'흔들리는 시간 속에 내가 서 있네 그대 없이'.split(' ').forEach((w,i)=>assert.ok(l.split(' ')[i].includes(w),l));
  await page.evaluate(()=>viewerTest.neMode(false));await page.waitForTimeout(1500);one(await look(),'수정 끝');
  assert.deepEqual(errors,[]);console.log('모두 통과');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
