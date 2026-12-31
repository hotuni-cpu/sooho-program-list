const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await viewerPage(b);
  console.log(await page.evaluate(async()=>{
    const {S,AT,OPENING,openBegin,openTick,openHold,chooseFill,fillInfo,songSelectionHold,CLK}=viewerTest;
    const check=(x,msg)=>{if(!x)throw Error(msg)};
    const btn=document.querySelector('#btnPlay');
    S.isSample=false;S.readingScore=12;openBegin();btn.click();
    check(OPENING.request,'press');btn.click();check(!OPENING.request,'cancel');
    let calls=0;
    openHold(()=>calls++);
    window.dispatchEvent(new Event('sooho-score-replaced'));openBegin();
    check(OPENING.request,'handoff');
    S.readingScore=0;
    const old=CLK.silent;CLK.silent=true;openTick();openTick();CLK.silent=old;
    check(calls===1,'one start '+calls);
    S.readingScore=13;openBegin();btn.click();songSelectionHold();check(!OPENING.request,'switch');
    openBegin();btn.click();window.dispatchEvent(new Event('sooho-score-failed'));check(!OPENING.request,'failure');
    S.readingScore=0;
    const score=AT.importer.ScoreLoader.loadAlphaTex('\\track "A" \\staff {tabs} :4 1.3 r r r | :4 2.3 r r r | :4 3.3 r r r \\track "B" \\staff {tabs} :4 1.3 1.3 1.3 1.3 | :4 1.3 1.3 1.3 1.3 | :8 1.3 1.3 r r r r r r',S.api.settings);
    const st=score.tracks[1].staves[0];st.isPercussion=true;
    for(const bar of st.bars)for(const beat of bar.voices[0].beats)for(const note of beat.notes)note.percussionArticulation=36;
    S.score=score;S.partSheet=null;
    check(!fillInfo().has,'bass is not a count');
    score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes=[];
    check(fillInfo().has,'drum intro');
    const prior={sync:{ok:20},sharedHash:'a'},keep=viewerTest.keepConfirmedClock;
    check(keep(prior,{syncAt:30,sync:{ok:10}}),'old sync republished');
    check(keep(prior,{syncAt:30,sync:{}}),'unconfirmed');
    check(keep(prior,{sync:{ok:31}}),'local confirmation wins');
    const {rememberTempo,sourceBpms,audioTempoKey,loadTempo,LAST}=viewerTest;
    const clock={pts:[0,2,5,9],barBpm:[120,80,60]};
    rememberTempo(clock);
    check(sourceBpms({...clock,pts:[0,2,5]}).join()==='120,80','score only');
    check(sourceBpms({...clock,pts:[0,2,6],skips:[[2,5]]}).join()==='120,60','audio cut');
    const bytes=new Uint8Array([1,2,3]),key=await audioTempoKey(bytes);
    const other={pts:[2,5,9],barBpm:[40,40]};
    check(key&&await LAST.putKey(key,clock.audioTempo),'store');
    await loadTempo(other,bytes);
    check(other.barBpm.join()==='80,60','different score');
    check(!keep(prior,{audioHash:'b'}),'other audio');
    const tempoScore=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 150 . :4 1.3 r r r | :4 2.3 r r r',S.api.settings);
    const y={...other,bpm:150,scoreBpm:150};
    const mode=S.tmForce;S.tmForce="audio";
    try{viewerTest.auxApply(tempoScore,y);}finally{S.tmForce=mode;}
    check(tempoScore.masterBars.map(b=>b.tempoAutomations[0]?.value).join()==='80,60','actual tempo map');
    chooseFill('add');check(S.score===score,'no extra bar');
    const es=[0,1,2].map(index=>({index,start:index*3840,end:(index+1)*3840}));
    const {firstPlaybackEntry,fillStartTick,AUX}=viewerTest;
    const sync=AUX.sync,token=S.mixToken,audio=S.origAudio;
    for(let i=0;i<4;i++){
      chooseFill('hide');
      check(firstPlaybackEntry(es)===es[1]&&fillStartTick(0,es)===3840,'skip first');
      check(fillStartTick(8000,es)===8000,'later seek');
      chooseFill('add');
      check(firstPlaybackEntry(es)===es[0],'play fill');
      check(S.score===score&&AUX.sync===sync&&token===S.mixToken&&S.origAudio===audio,'no rebuild');
    }
    return 'open/fill passed';
  }));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
