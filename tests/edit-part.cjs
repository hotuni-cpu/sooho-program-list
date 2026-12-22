const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const page=await viewerPage(browser);
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>console.error(e.message));
    await page.evaluate(()=>{
      const {S,AT,openFiles}=viewerTest;
      const sc=AT.importer.ScoreLoader.loadAlphaTex([
        '\\title "Band"','.',
        '\\track "Bass"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',
        Array(12).fill('5.2.1').join(' | '),
        '\\track "Electric Guitar 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29',
        Array(12).fill('7.3.1').join(' | ')
      ].join('\n'),S.api.settings);
      openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'Band(베이스).gp')]);
    });
    await page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady);
    await page.evaluate(()=>{
      const {S,neMode,neSelectAt,el}=viewerTest;
      localStorage.setItem('gpv.myInst','일렉기타 1');
      el.selTrack.value='1';
      el.selTrack.dispatchEvent(new Event('change'));
      neMode(true);
      neSelectAt(S.score.tracks[1].staves[0].bars[9].voices[0].beats[0],3,'tab');
    });
    const state=()=>page.evaluate(()=>{
      const {S,NE,neTrack}=viewerTest;
      return [S.trackIndex,neTrack(),NE.at?.bi,NE.at?.str,localStorage.getItem('gpv.myInst')];
    });
    const target=[1,1,9,3,'일렉기타 1'];
    assert.deepEqual(await state(),target);
    for(const [op,count] of [['ins',13],['del',12],['undo',13],['undo',12]]){
      await page.evaluate(op=>op==='undo'?viewerTest.neBarStructUndo():viewerTest.neBarStruct(op),op);
      await page.waitForFunction(n=>{
        const {S,NE,NEB}=viewerTest;
        return !NEB.busy&&NE.on&&NE.at&&S.layoutReady&&S.score.masterBars.length===n;
      },count);
      assert.deepEqual(await state(),target,op+' '+JSON.stringify(await state()));
      assert.deepEqual(await page.evaluate(()=>viewerTest.S.score.tracks.map(t=>
        t.staves[0].bars.flatMap(b=>b.voices[0].beats.flatMap(bt=>bt.notes.map(n=>n.fret))))),
        [Array(12).fill(5),Array(12).fill(7)]);
      console.log(op,count,'OK');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
