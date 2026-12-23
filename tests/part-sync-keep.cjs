// 싱크를 맞춘 합주 악보에서 파트를 추가하거나 한 파트의 마디를 끼우고 지워도
// 먼저 넣은 파트의 음과 마디 시각이 바뀌지 않는지 확인한다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);page.setDefaultTimeout(20000);
    page.on('pageerror',e=>console.error('page',e.message));
    const idle=()=>page.waitForFunction(()=>{const {S,NEB,AUX}=viewerTest;return !NEB.busy&&S.layoutReady&&AUX.sync&&AUX.bytes&&!S.restoringSound;});
    const open=async(bass,guitar)=>{
      await page.evaluate(([bass,guitar])=>{
        const {S,AT,openFiles}=viewerTest;
        const bar=v=>v==null?'r.1':v+'.1';
        const tex=['\\tempo 120','.','\\track "Bass"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',bass.map(v=>v==null?'r.1':v+'.2.1').join(' | ')];
        if(guitar)tex.push('\\track "일렉기타 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29',guitar.map(v=>v==null?'r.1':v+'.3.1').join(' | '));
        const sc=AT.importer.ScoreLoader.loadAlphaTex(tex.join('\n'),S.api.settings);
        openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'keep'+(window.keepNo=(window.keepNo||0)+1)+'(베이스).gp')]);
      },[bass,guitar]);
      const n=bass.length;
      await page.waitForFunction(n=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===n&&!viewerTest.S.restoringSound&&!viewerTest.AUX.name,n);
      await page.waitForTimeout(400);
    };
    const attach=async part=>page.evaluate(part=>{
      const {S,AUX}=viewerTest,n=S.score.masterBars.length,pts=[1.2];
      for(let i=0;i<n;i++)pts.push(+(pts[i]+2+(i%3-1)*.03).toFixed(3));
      const sr=8000,len=Math.ceil((pts[n]+30)*sr),b=new Uint8Array(44+len*2),d=new DataView(b.buffer),w=(o,s)=>[...s].forEach((c,i)=>b[o+i]=c.charCodeAt(0));
      w(0,'RIFF');d.setUint32(4,36+len*2,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,len*2,true);
      Object.assign(AUX,{bytes:b,name:'keep.wav',type:'audio/wav',fromVideo:false,stemKey:'',sync:{pts,off:1.2,bpm:120,scoreBpm:120,nudge:.05,shifts:[],refined:1,meas:1,meas2:1,tempoFit:true,keep:true,method:'dtw',
        beats:Array(n).fill(null),...(part?{drumParts:{[part.i]:{name:S.score.tracks[part.i].name,pts:pts.map(v=>+(v-.3).toFixed(3))}}}:{})}});
    },part||null);
    const state=()=>page.evaluate(()=>{
      const {S,AUX}=viewerTest;
      return {n:S.score.masterBars.length,sync:JSON.parse(JSON.stringify(AUX.sync)),tracks:S.score.tracks.map(t=>t.staves[0].bars.map(b=>b.voices[0].beats[0]?.notes[0]?.fret??null))};
    });
    const pick=(track,bar)=>page.evaluate(([track,bar])=>{
      const {S,el,neMode,neSelectAt}=viewerTest;
      localStorage.setItem('gpv.myInst',track?'일렉기타 1':'베이스');
      el.selTrack.value=String(track);el.selTrack.dispatchEvent(new Event('change'));neMode(true);
      neSelectAt(S.score.tracks[track].staves[0].bars[bar].voices[0].beats[0],3,'tab');
    },[track,bar]);
    const act=async op=>{const old=await page.evaluateHandle(()=>viewerTest.S.score);await page.evaluate(op=>op==='undo'?viewerTest.neBarStructUndo():viewerTest.neBarStruct(op),op);await page.waitForFunction(o=>viewerTest.S.score&&viewerTest.S.score!==o,old);await idle();await page.waitForTimeout(300);};
    const core=y=>({pts:y.pts,off:y.off,nudge:y.nudge,shifts:y.shifts,bars:y.bars,drumParts:y.drumParts,refined:y.refined,meas2:y.meas2,keep:y.keep});

    // 1. 기타에 빈 마디 네 개: 실제로 문제가 난 순서
    const bass=[1,2,3,4,5,6,7,8,9,10,11,12],guitar=[21,22,23,24,12,13,14,15,null,null,null,null];
    await open(bass,guitar);await attach({i:0});await pick(1,4);
    const a=await state();
    for(let i=1;i<=4;i++){
      await act('ins');const b=await state();
      assert.equal(b.n,12);assert.deepEqual(b.tracks[0],bass,'베이스가 밀림');assert.deepEqual(core(b.sync),core(a.sync),'싱크가 바뀜');
      assert.deepEqual(b.tracks[1].slice(0,4+i+1),[21,22,23,24,...Array(i).fill(null),12]);
    }
    let b=await state();assert.deepEqual(b.tracks[1],[21,22,23,24,null,null,null,null,12,13,14,15]);
    console.log('기타 마디 끼우기: 베이스·싱크 그대로');
    await act('undo');b=await state();assert.deepEqual(b.tracks[1].slice(4,8),[null,null,null,12]);assert.deepEqual(core(b.sync),core(a.sync));
    await pick(1,4);await act('del');b=await state();assert.deepEqual(b.tracks[1].slice(4,7),[null,null,12]);assert.deepEqual(b.tracks[0],bass);assert.deepEqual(core(b.sync),core(a.sync));
    console.log('되돌리기·지우기: 베이스·싱크 그대로');
    // 2. 베이스만 앞으로 당겨 이미 밀린 악보를 고친다
    await pick(0,2);await act('del');b=await state();assert.deepEqual(b.tracks[0],[1,2,4,5,6,7,8,9,10,11,12,null]);assert.deepEqual(b.tracks[1].slice(4,7),[null,null,12]);assert.deepEqual(core(b.sync),core(a.sync));
    console.log('베이스만 당기기: 기타 그대로');
    // 3. 끝까지 음이 있는 파트는 끝에 한 마디만 늘린다
    await open(bass,bass.map(v=>v+5));await attach({i:0});await pick(1,4);const c=await state();await act('ins');b=await state();
    assert.equal(b.n,13);assert.deepEqual(b.tracks[0],[...bass,null]);assert.deepEqual(b.tracks[1],[6,7,8,9,null,...bass.slice(4).map(v=>v+5)]);
    assert.deepEqual(b.sync.pts.slice(0,13),c.sync.pts);assert.equal(b.sync.pts.length,14);assert.equal(b.sync.nudge,.05);
    assert.deepEqual(b.sync.drumParts[0].pts.slice(0,13),c.sync.drumParts[0].pts);assert.equal(b.sync.drumParts[0].pts.length,14);
    console.log('끝 마디 늘리기: 앞 시각 그대로');
    // 4. 빠르기가 다르고 더 긴 기타를 추가
    for(const own of [false,true]){
      await open(bass,null);await attach(own?{i:0}:null);const d=await state();
      const old=await page.evaluateHandle(()=>viewerTest.S.score);
      await page.evaluate(async()=>{
        const {S,AT,partAdd}=viewerTest;
        const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 97 . \\track "일렉기타 1" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29 '+Array(15).fill('7.3.1').join(' | '),S.api.settings);
        window.addResult=partAdd(new AT.exporter.Gp7Exporter().export(sc,S.api.settings),S.fileName.replace('베이스','일렉기타 1'),'일렉기타 1','',{selectedPart:'일렉기타 1',directGP:true,printedBpm:97}).catch(e=>console.error('add',e.message));
      });
      await page.waitForFunction(o=>viewerTest.S.score&&viewerTest.S.score!==o&&viewerTest.S.score.tracks.length===2,old);await idle();await page.waitForTimeout(2500);b=await state();
      assert.equal(b.n,15);assert.deepEqual(b.tracks[0].slice(0,12),bass);assert.deepEqual(b.sync.pts.slice(0,13),d.sync.pts);assert.equal(b.sync.pts.length,16);assert.equal(b.sync.nudge,.05);
      if(own){assert.deepEqual(b.sync.drumParts[0].pts.slice(0,13),d.sync.drumParts[0].pts);assert.equal(b.sync.drumParts[0].pts.length,16);}
    }
    console.log('더 긴 기타 추가: 먼저 맞춘 시각 그대로');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
