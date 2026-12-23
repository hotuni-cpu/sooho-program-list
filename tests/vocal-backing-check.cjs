// node tests/vocal-backing-check.cjs — 보컬 악보의 가사 없는 멜로디: 모두 다(회색·소리 없음) / 보컬 파트만(쉼표). 합성 악보만 쓴다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const browser=await chromium.launch();try{const page=await viewerPage(browser);page.setDefaultTimeout(30000);page.on('pageerror',e=>console.error(e.message));
  const run=pick=>page.evaluate(async pick=>{const {S,AT,askBacking,openFiles}=viewerTest,X=viewerTest;
    localStorage.setItem('gpv.myInst','보컬');localStorage.setItem('gpv.vocalView','score');
    // 1마디 반주, 2마디 반주 꼬리 + 쉼 + 노래, 3마디 「시」 가사와 끌어 부르는 음, 4마디 붙임줄로 이어진 노래, 5마디 반주
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "반주"\n\\tempo 120\n.\n\\track "보컬" \\staff {score} \\instrument 52 c4.4 d4.4 e4.4 f4.4 | f4{t}.2 r.4 a4.4 | b4.4 a4.4 g4.2 | g4{t}.1 | r.4 c4.4 r.4 d4.4',S.api.settings);
    const bt=(b,i)=>sc.tracks[0].staves[0].bars[b].voices[0].beats[i];
    // 두 번째 가사 줄에 든 「시」·「라」도 가사다
    for(const [b,i,w] of [[1,2,'다'],[2,0,'시'],[2,1,'라']])bt(b,i).lyrics=['',w];
    const ask=askBacking(sc.tracks[0],'보컬');await new Promise(r=>setTimeout(r,50));const box=document.querySelector('#viewAsk'),text=box.innerText;
    [...box.querySelectorAll('button')].find(b=>b.innerText.startsWith(pick)).click();const ok=await ask;if(pick==='닫기')return {ok,text};
    const old=S.score;openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'반주'+pick.length+'.gp')]);
    for(let i=0;i<200&&(S.score===old||!S.layoutReady);i++)await new Promise(r=>setTimeout(r,50));
    const t=S.score.tracks[0],M=AT.midi,midi=new M.MidiFile(),h=new M.AlphaSynthMidiFileHandler(midi),starts=[],f=h.addNote;h.addNote=function(tr,start){starts.push(Math.floor(start/3840)+1);return f.apply(this,arguments);};
    new M.MidiFileGenerator(S.score,S.api.settings,h).generate();
    return {ok,text,starts,bars:t.staves[0].bars.map(b=>b.voices[0].beats.map(x=>(x.notes.length?(x.__backGray?'회':'노'):(x.__restGray?'흐':'쉼'))+x.duration).join(' ')),words:t.staves[0].bars.flatMap(b=>b.voices[0].beats).map(x=>(x.__ly||[]).join('')).filter(Boolean),asked:!!document.querySelector('#viewAsk')};},pick);
  let r=await run('모두 다');
  assert.match(r.text,/반주 +1~2, 5마디/);assert.deepEqual(r.bars,['회4 회4 회4 회4','회2 쉼4 노4','노4 노4 노2','노1','쉼4 회4 흐4 회4']);
  assert.deepEqual(r.words,['다','시','라']);assert.deepEqual([...new Set(r.starts)],[2,3],'반주 마디는 소리가 나지 않는다');
  r=await run('보컬 파트만');
  assert.deepEqual(r.bars,['쉼1','쉼2 쉼4 노4','노4 노4 노2','노1','쉼1']);assert.deepEqual(r.words,['다','시','라']);
  r=await run('닫기');assert.equal(r.ok,false);
  console.log('PASS 노래·반주 가르기, 회색·무음, 쉼표로 비우기, 취소, 저장 뒤 유지, 가사 「시」 보존');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
