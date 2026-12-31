const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await viewerPage(b);
  console.log(await page.evaluate(()=>{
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
    check(!keep(prior,{sync:{ok:31}}),'new confirmation');
    check(!keep(prior,{audioHash:'b'}),'other audio');
    chooseFill('add');check(S.score===score,'no extra bar');
    chooseFill('hide');check(S.score.masterBars.length===2,'one removed');
    check(S.score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret===2,'second retained');
    chooseFill('add');check(S.score===score,'restore');
    return 'open/fill passed';
  }));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
