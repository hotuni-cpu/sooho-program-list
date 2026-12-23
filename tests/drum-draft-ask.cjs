// 검수가 덜 끝난 드럼 초안 GP를 파트로 넣을 때 막지 않고 묻는지, 「넣지 않기」면 기존 악보가 그대로인지 확인한다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const p=await viewerPage(b),errors=[];p.setDefaultTimeout(25000);p.on('pageerror',e=>errors.push(e.message));
    await p.evaluate(()=>{
      const {S,AT,openFiles}=viewerTest;
      const tex=n=>'\\tempo 120 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 '+Array(n).fill(':4 3.3 5.3 3.3 5.3').join(' | ');
      openFiles([new File([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(tex(8),S.api.settings),S.api.settings)],'draft(베이스).gp')]);
      // 실제로 GP를 만드는 toGP로 초안 표시가 있는 것과 없는 것을 만든다.
      window.drum=pending=>{
        const m=SoohoDrums.draft('draft',0);m.bpm=120;m.stopped=pending;
        for(let i=0;i<8;i++){const x=Array.from({length:16},()=>[]);for(let k=0;k<16;k+=2)x[k]=k%8===0?[36,42]:k%8===4?[38,42]:[42];m.bars.push(x);m.preview.push('');}
        return new Uint8Array(SoohoDrums.toGP(m,AT));
      };
      window.put=(bytes,o)=>{window.done=undefined;viewerTest.partAdd(bytes,'draft(드럼).gp','드럼','',{selectedPart:'드럼',directGP:true,...o}).then(v=>done={v:!!v});};
    });
    await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===8);await p.waitForTimeout(500);
    const tracks=()=>p.evaluate(()=>viewerTest.S.score.tracks.map(t=>[!!t.staves[0].isPercussion,t.staves[0].bars.reduce((n,b)=>n+b.voices.reduce((n,v)=>n+v.beats.reduce((n,x)=>n+x.notes.length,0),0),0)]));
    const pending=await p.evaluate(()=>[true,false].map(v=>SoohoDrums.pendingDrums(viewerTest.AT.importer.ScoreLoader.loadScoreFromBytes(drum(v),viewerTest.S.api.settings))));
    assert.deepEqual(pending,[true,false]);
    const before=await tracks(),ask=p.locator('#viewAsk',{hasText:'드럼 초안'});
    for(const how of ['넣지 않기','닫기']){
      await p.evaluate(()=>put(drum(true)));await ask.waitFor();
      if(process.env.SHOT&&how==='닫기')await p.screenshot({path:process.env.SHOT});
      await ask.getByRole('button',{name:how}).click();await p.waitForFunction(()=>window.done);
      assert.equal(await p.evaluate(()=>done.v),false);assert.deepEqual(await tracks(),before,how+': 기존 악보 그대로');
    }
    const enter=async pend=>{
      const old=await p.evaluateHandle(()=>viewerTest.S.score);let asked=false;
      await p.evaluate(x=>put(drum(x)),pend);
      for(let i=0;i<200;i++){   // 초안 물음 뒤에 나오는 다른 물음은 「계속」 쪽으로 답한다
        if(await p.evaluate(()=>!!window.done))break;
        if(await ask.count()){asked=true;await ask.getByRole('button',{name:'그래도 넣기'}).click();}
        else if(await p.locator('#viewAsk').count()){console.log('다른 물음',await p.locator('#viewAsk').innerText());await p.locator('#viewAsk button').first().click();}
        await p.waitForTimeout(100);
      }
      await p.waitForFunction(o=>viewerTest.S.score!==o&&viewerTest.S.layoutReady,old);
      assert.equal(await p.evaluate(()=>done.v),true);return asked;
    };
    assert.equal(await enter(true),true,'초안이면 묻는다');
    const after=await tracks();console.log(before,after);
    assert.deepEqual(after.find(t=>!t[0]),before[0],'베이스 그대로');assert.equal(after.find(t=>t[0])[1],8*12);
    assert.equal(await enter(false),false,'검수한 드럼은 묻지 않는다');
    assert.deepEqual(errors,[]);console.log('PASS 드럼 초안 묻고 넣기');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
