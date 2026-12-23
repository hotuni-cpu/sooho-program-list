// 전체화면은 언제든 세 번 클릭·Esc 로 나간다(수정 중, 음을 고른 때, 한 줄 보기, 재생 중). 바쁜 드럼 마디는 더 길다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const b=await chromium.launch();try{const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.setViewportSize({width:1300,height:850});await p.waitForTimeout(1000);
  const full=()=>p.evaluate(()=>!!viewerTest.S.immersive||!!document.fullscreenElement);
  const tri=async(x=180,y=580)=>{for(let i=0;i<3;i++){await p.mouse.click(x,y);await p.waitForTimeout(70);}await p.waitForTimeout(700);};
  const enter=async()=>{await p.evaluate(()=>viewerTest.S.fsEnter());await p.waitForTimeout(400);assert.equal(await full(),true);};
  for(const edit of [0,1,2]){
    if(edit)await p.evaluate(sel=>{const {S}=viewerTest;viewerTest.neMode(true);if(sel===2)viewerTest.neSelectAt(S.score.tracks[S.trackIndex].staves[0].bars[2].voices[0].beats[0],1,'score');},edit);
    await enter();await tri();assert.equal(await full(),false,'세 번 클릭 '+edit);assert.equal(await p.evaluate(()=>viewerTest.S.playing),false);
    if(edit===2)await p.evaluate(()=>{const {S}=viewerTest;viewerTest.neSelectAt(S.score.tracks[S.trackIndex].staves[0].bars[2].voices[0].beats[0],1,'score');});
    await enter();await p.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));await p.waitForTimeout(400);assert.equal(await full(),false,'Esc '+edit);
  }
  await p.evaluate(()=>viewerTest.neMode(false));
  await tri();assert.equal(await full(),true,'세 번 클릭으로 들어가기는 그대로');await p.keyboard.press('Escape');await p.waitForTimeout(400);assert.equal(await full(),false);
  await enter();await p.evaluate(()=>viewerTest.togglePlay());await p.waitForTimeout(2500);await p.keyboard.press('Escape');await p.waitForTimeout(400);assert.equal(await full(),false);await p.evaluate(()=>{if(viewerTest.S.playing)viewerTest.togglePlay();});
  // 바쁜 마디
  const w=await p.evaluate(async()=>{const {S,AT,openFiles}=viewerTest,m=SoohoDrums.draft('드럼');m.shared=true;m.mode='once';m.once={mode:'once',kept:[],blank:[]};const n=k=>Array.from({length:16},(_,i)=>k===16||i%2===0||(k===12&&i>=8)?[42]:[]);
    m.bars=[n(8),n(8),n(12),n(16),n(8)];localStorage.setItem('gpv.myInst','드럼');const old=S.score;openFiles([new File([SoohoDrums.toGP(m,AT)],'드럼.gp')]);for(let i=0;i<200&&(S.score===old||!S.layoutReady);i++)await new Promise(r=>setTimeout(r,50));document.getElementById('btnHz').click();await new Promise(r=>setTimeout(r,1500));return S.systems.flatMap(s=>s.barBounds).map(x=>Math.round(x.w));});
  console.log('마디 길이',w);assert.equal(w[1],w[4]);assert.ok(w[0]>w[1]+15);assert.ok(w[2]>w[1]+50&&w[3]>w[2]+50);
  // 보컬 자막 검은 화면: 저절로 켜지지만 세 번 클릭·Esc 로 메뉴 화면에 나가고, 다시 세 번이면 돌아온다
  await p.evaluate(async()=>{const {S,AT,openFiles}=viewerTest;document.getElementById('btnHz').click();localStorage.setItem('gpv.myInst','보컬');const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "보컬" \\staff {score} \\instrument 52 '+Array.from({length:8},(_,i)=>'c4.4 d4 e4 r').join(' | '),S.api.settings);
    sc.tracks[0].staves[0].bars.forEach((b,i)=>b.voices[0].beats.slice(0,3).forEach((x,k)=>x.lyrics=['가나다'[k]]));const old=S.score;openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'노래(보컬).gp')]);for(let i=0;i<200&&(S.score===old||!S.layoutReady);i++)await new Promise(r=>setTimeout(r,50));localStorage.setItem('gpv.myInst','보컬');});
  const vox=()=>p.evaluate(()=>({full:!document.getElementById('voxFull')?.hidden,pane:!document.getElementById('voxPane')?.hidden,menu:!!document.getElementById('btnMyInst')?.getClientRects().length&&document.elementFromPoint(60,20)?.closest('#voxFull')==null,play:viewerTest.S.playing}));
  await p.waitForFunction(()=>document.documentElement.classList.contains('vox-full'));
  await tri();await p.waitForTimeout(500);assert.deepEqual(await vox(),{full:false,pane:true,menu:true,play:false},'세 번 클릭');await p.waitForTimeout(1500);assert.equal((await vox()).full,false,'저절로 다시 켜지지 않는다');
  await tri();await p.waitForTimeout(500);assert.equal((await vox()).full,true,'다시 검은 화면');
  await p.keyboard.press('Escape');await p.waitForTimeout(500);assert.deepEqual(await vox(),{full:false,pane:true,menu:true,play:false},'Esc');
  await p.mouse.dblclick(600,500);await p.waitForFunction(()=>viewerTest.S.playing,null,{timeout:15000});await p.evaluate(()=>viewerTest.togglePlay());
  assert.deepEqual(errors,[]);console.log('PASS 전체화면 나가기, 바쁜 마디');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
