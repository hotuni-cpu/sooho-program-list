// node tests/song-end-check.cjs — 곡 뒤 빈 마디 감추기와 끝에서의 재생. 합성 악보와 무음 음원만 쓴다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});try{
  const page=await viewerPage(browser);page.setDefaultTimeout(30000);page.on('pageerror',e=>console.error(e.message));
  const open=(tracks,inst)=>page.evaluate(async([tracks,inst])=>{const {S,AT,openFiles}=viewerTest;localStorage.setItem('gpv.myInst',inst);
    const tex='\\title "끝"\n\\tempo 240\n.\n'+tracks.map(([n,b])=>'\\track "'+n+'" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+b.map(x=>x?'3.4.1':'r.1').join(' | ')).join('\n');
    const sc=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings),old=S.score;
    // 공유 파트처럼 원본 마디 수를 지키는 기록이 든 파일
    const bytes=viewerTest.partGrid(new AT.exporter.Gp7Exporter().export(sc,S.api.settings),sc.masterBars.length);
    openFiles([new File([bytes],'끝시험'+Math.random().toString(36).slice(2,6)+'.gp')]);
    for(let i=0;i<200&&(S.score===old||!S.layoutReady);i++)await new Promise(r=>setTimeout(r,50));await new Promise(r=>setTimeout(r,400));
    return {n:S.score.masterBars.length,shown:S.systems.at(-1).barBounds.at(-1).index+1,text:document.querySelector('#posBar').textContent};},[tracks,inst]);
  const on=(...r)=>Array.from({length:12},(_,i)=>r.some(([a,b])=>i+1>=a&&i+1<=b)?1:0);
  let r=await open([['베이스',on([1,3],[6,8])]],'베이스');
  assert.deepEqual([r.n,r.shown],[12,8]);assert.match(r.text,/\/ 8$/);
  r=await open([['베이스',on([1,3])],['일렉기타 1',on([2,9])]],'모든 파트');assert.deepEqual([r.n,r.shown],[12,9]);
  r=await open([['베이스',on([1,3])],['일렉기타 1',on([2,9])]],'베이스');assert.deepEqual([r.n,r.shown],[12,3]);
  // 음원이 제자리에 서면 악기 소리가 같은 곳을 되풀이하지 않고 기다렸다가 함께 이어 간다.
  const q=await page.evaluate(async()=>{const {S,SYN}=viewerTest;S.sound='mix';S.tail;
    const wav=n=>{const b=new Uint8Array(44+n*2),v=new DataView(b.buffer),t=(o,s)=>[...s].forEach((c,i)=>b[o+i]=c.charCodeAt(0));t(0,'RIFF');v.setUint32(4,36+n*2,true);t(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);t(36,'data');v.setUint32(40,n*2,true);return URL.createObjectURL(new Blob([b],{type:'audio/wav'}));};
    const el=new Audio(wav(80000)),ae={paused:false,ended:false,playbackRate:1,currentTime:1};
    Object.assign(SYN,{el,ae,url:'x',off:false,playT:0});let back=0,last=0;const see=()=>{if(el.currentTime<last-.1)back++;last=el.currentTime;};
    const run=async(ms,move)=>{const t0=performance.now(),c=ae.currentTime;while(performance.now()-t0<ms){if(move)ae.currentTime=c+(performance.now()-t0)/1000;SYN.sync(false);see();await new Promise(r=>setTimeout(r,60));}};
    await run(800,true);back=0;await run(2500,false);const held=el.paused,loops=back;await run(900,true);return {held,loops,again:!el.paused,gap:Math.abs(el.currentTime-ae.currentTime)};});
  assert.equal(q.held,true);assert.ok(q.loops<=1,JSON.stringify(q));assert.equal(q.again,true);assert.ok(q.gap<.35,JSON.stringify(q));
  console.log('PASS 뒤 빈 마디 감춤(한 파트·모든 파트), 원본 마디 수 유지, 멈춘 음원에서 1마디 되풀이 없음');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
