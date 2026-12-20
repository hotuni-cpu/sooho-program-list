// node tests/part-tempo.cjs — 실제 GP를 생성해 합치고 다시 연다. 외부 통신은 차단.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);
    page.setDefaultTimeout(9500);
    page.on('pageerror',err=>console.log(err.message));
    await page.evaluate(()=>{
      const {S,AT,openFiles}=viewerTest;
      viewerTest.makeGP=(tempo,base=false)=>{
        const sc=AT.importer.ScoreLoader.loadAlphaTex(['\\title "Tempo"','\\tempo '+tempo,'.',
          '\\track "'+(base?'Acoustic Guitar':'Electric Guitar')+'"',
          '\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 25',
          Array(8).fill('2.3.1').join(' | ')].join('\n'),S.api.settings);
        if(base)sc.masterBars[4].tempoAutomations=[AT.model.Automation.buildTempoAutomation(false,0,105,2,false)];
        return new AT.exporter.Gp7Exporter().export(sc,S.api.settings);
      };
      openFiles([new File([viewerTest.makeGP(96,true)],'tempo.gp')]);
    });
    await page.waitForFunction(()=>!viewerTest.S.isSample && viewerTest.S.layoutReady);
    if(process.env.TEMPO_IMAGE){
      const input=require('node:fs').readFileSync(process.env.TEMPO_IMAGE,'base64');
      const value=await page.evaluate(async data=>{
        const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
        const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
        c.getContext('2d').drawImage(image,0,0);
        return SoohoDrums.sheetTempo(c);
      },input);
      assert.equal(value,73);
    }
    for(const [opt,bpm,expected,edit] of [
      [{},90,96],
      [{printedBpm:15},90,96],
      [{printedBpm:73},73,73],
      [{printedBpm:73},73,73],
      [{tempoFromGP:true},112,112],
      [{printedBpm:73},73,81,81],
      [{printedBpm:79},79,81]
    ]){
      if(edit)await page.evaluate(v=>window.__gpvTempoSet(0,v),edit);
      await page.evaluate(({opt,bpm})=>{
        const t=viewerTest;
        t.done=false;
        t.partAdd(t.makeGP(bpm),'test.gp','일렉기타 1','',opt).then(a=>{t.done=!!a;});
      },{opt,bpm});
      await page.waitForFunction(()=>viewerTest.done && viewerTest.S.layoutReady);
      const data=await page.evaluate(()=>{
        const {S}=viewerTest;
        return [S.score.tempo,S.score.masterBars[4].tempoAutomations[0]?.value,S.score.tracks.length];
      });
      assert.deepEqual(data,[expected,105,2]);
    }
    console.log('PASS · 기본값과 범위 밖 제외, 자동 적용, 같은 값, GP, 직접 수정과 중간 빠르기 보존');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
