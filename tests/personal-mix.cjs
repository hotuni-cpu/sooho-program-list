// node tests/personal-mix.cjs · 서버 대신 임시 브라우저 안에서 기본값과 개인 설정을 검사한다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{
    const p=await viewerPage(b);
    p.setDefaultTimeout(10000);
    await p.evaluate(()=>{
      const {AT,S,loadScore}=viewerTest;
      window.openMix=(file,reverse=false)=>{
        const parts=[['베이스',33],['일렉기타 1',27],['일렉기타 2',29],['보컬',52],['통기타',24],['드럼',0]];
        if(reverse)parts.reverse();
        const one=()=>AT.importer.ScoreLoader.loadAlphaTex('\\tempo 100 . \\track "one" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 :4 5.2 6.2 7.2 8.2', S.api.settings);
        const score=one();
        parts.forEach(([name,prog],i)=>{
          const t=i?one().tracks[0]:score.tracks[0];
          t.name=name;t.shortName='';t.playbackInfo.program=prog;t.staves[0].isPercussion=name==='드럼';
          if(i)score.addTrack(t);
        });
        loadScore(score,file+'.gp',false);
      };
      localStorage.setItem('gpv.shopt.a',JSON.stringify({view:{},sound:{tracks: Array(6).fill({mute:true,volume:0,override:5})}}));
      openMix('a');
    });
    const ready=async file=>p.waitForFunction(name=>viewerTest.S.layoutReady && viewerTest.S.fileName===name+'.gp',file);
    const state=()=>p.evaluate(()=>viewerTest.S.tracks.map(t=>[t.override,t.volume,t.mute,t.solo,t.eq,t.fx]));
    await ready('a');
    await p.waitForTimeout(1100);
    const a=await state();
    assert.deepEqual(a.map(t=>t[0]),[null,5264,5264,19,5008,null]);
    assert.ok(a.every(t=>t[1]===1&&!t[2]&&!t[3]));
    assert.deepEqual(a[4][4],[-12,-7,-4,-3,-2,0,0,0,0]);
    assert.deepEqual(a[4][5],{delay:20,reverb:15,drive:0,dist:0,comp:0});
    assert.ok(a[0][4].some(Boolean) && !a[3][4].some(Boolean) && !a[5][4].some(Boolean));
    await p.evaluate(()=>{
      const edit=(id,v)=>{
        const input=document.getElementById(id);input.value=v;input.dispatchEvent(new Event('input'));
      };
      edit('vol-4',75);edit('rngSynth',65);
      const row=document.querySelectorAll('#trackList .track')[4];
      row.querySelector('.chip-mute').click();
      row.querySelector('button[data-k="fx"]').click();
      document.querySelector('#trackList .tfx-reset').click();
    });
    await p.evaluate(()=>openMix('b'));await ready('b');
    // 볼륨·끄기·전체 볼륨은 곡이 바뀌어도 그대로, 소리 종류·EQ·효과는 곡마다 (2026-12-24 06:38)
    const b4=(await state())[4];
    assert.deepEqual([b4[0],b4[4],b4[5]],[a[4][0],a[4][4],a[4][5]]);assert.equal(b4[1],.75);assert.equal(b4[2],true);
    assert.ok((await state()).every((t,i)=>i===4||t[1]===1&&!t[2]));
    assert.equal(await p.evaluate(()=>viewerTest.S.vol.synth),.65);
    await p.evaluate(()=>openMix('a',true));await ready('a');
    const orig=(await state())[1];
    assert.equal(orig[1],.75);assert.equal(orig[2],true);
    assert.equal(orig[5].delay,0);assert.equal(orig[5].reverb,0);
    assert.equal(await p.evaluate(()=>viewerTest.S.vol.synth),.65);
    console.log('PASS · 6개 파트 기본 소리, 통기타 EQ·FX, 공유 설정 제외, 다른 곡에서도 볼륨·끄기 유지, 순서 변경 후 복원');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
