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
    for(const wrongSong of [true,false]){
      await page.evaluate(wrongSong=>{
        const {S,AT,makeGP,partAdd}=viewerTest;
        const sc=AT.importer.ScoreLoader.loadScoreFromBytes(makeGP(73),S.api.settings);
        if(wrongSong)sc.title='인사';
        viewerTest.before=S.score;
        viewerTest.guard=partAdd(new AT.exporter.Gp7Exporter().export(sc,S.api.settings),
          wrongSong?'인사(기타).gp':'Tempo.gp',wrongSong?'일렉기타 1':'베이스','',{tempoFromGP:true});
      },wrongSong);
      const prompt=page.locator('#viewAsk');
      await prompt.waitFor({timeout:5000});
      assert.match(await prompt.innerText(),wrongSong?/맞지 않는 곡입니다/:/다른 파트를 선택/);
      await prompt.locator('button').first().click();
      assert.deepEqual(await page.evaluate(async()=>{
        await viewerTest.guard;
        return [viewerTest.before===viewerTest.S.score,viewerTest.S.score.tempo,viewerTest.S.score.tracks.length];
      }),[true,96,1]);
    }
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
    // PDF가 끝 쉼표 두 마디를 포함할 때 재개방과 음원 복원을 함께 검증한다.
    const merged=await page.evaluate(async()=>{
      const {S,AUX,AT,partAdd,openFiles,makeGP}=viewerTest;
      const before=S.score;
      await openFiles([new File([makeGP(96,true)],'drum-test.gp')]);
      while(before===S.score||!S.layoutReady)await new Promise(r=>setTimeout(r,40));
      const D=SoohoDrums,m=D.draft('Drums'),n=S.score.masterBars.length;
      m.bars=Array.from({length:n+2},(_,i)=>Array.from({length:16},(_,k)=>i<n&&k===0?[36]:[]));
      const bytes=new Uint8Array([1,2,3]);
      Object.assign(AUX,{bytes,name:'linked.wav',type:'audio/wav',
        sync:{off:-2.06,scoreBpm:96,bpm:96,pts:Array.from({length:n+1},(_,i)=>i*2.5-2.06),shifts:[],nudge:0}});
      const result=await partAdd(D.toGP(m,AT),'drums.pdf','드럼','',{selectedPart:'드럼'});
      if(!result||AUX.bytes!==bytes)throw Error('파트 추가 중 음원 연결 끊김');
      const saved=S.curFiles[0],prev=S.score;
      await openFiles([new File([saved],saved.name)]);
      for(let i=0;i<100&&(S.score===prev||!S.layoutReady||!AUX.name);i++)await new Promise(r=>setTimeout(r,50));
      return [S.score!==prev,S.score.masterBars.length,S.score.tracks.length,AUX.name,AUX.sync?.off,AUX.sync?.pts?.length];
    });
    assert.deepEqual(merged,[true,10,2,'linked.wav',-2.06,11]);
    console.log('PASS · 드럼 끝 쉼표 및 음원 재연결');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
