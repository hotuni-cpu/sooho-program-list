// 싱크를 맞춘 합주 악보에서 파트를 추가하거나 한 파트의 마디를 끼우고 지워도
// 먼저 넣은 파트의 음과 마디 시각이 바뀌지 않는지 확인한다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);page.setDefaultTimeout(20000);
    page.on('pageerror',e=>console.error('page',e.message));
    // 공유 목록 응답 전에는 이전 화면의 준비 신호로 편집을 확정하거나 복구하면 안 된다.
    if(process.argv.includes('--edit-ready')){
      await page.evaluate(async()=>{
       const {AT,S,openFiles}=viewerTest;

       const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 90 . '+[1,2,3].map(k=>'\\track "일렉기타 '+k+'" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29 '+Array(8).fill(':4 '+(k*2+1)+'.3 5.2 5.1 4.2').join(' | ')).join(' '),S.api.settings);
       await openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'삭제시험.gp')]);
      });
      await page.waitForFunction(()=>viewerTest.S.layoutReady&&!viewerTest.S.isSample);
      await page.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');window.__gpvAllParts('일렉기타 1','모든 파트',true)});
      const state=()=>page.evaluate(()=>{const {S}=viewerTest;return S.score.tracks.map(t=>[t.name,t.staves[0].bars[0].voices[0].beats[0].notes[0].fret])});

      await page.evaluate(()=>{const {S}=viewerTest;S.shItem={fileName:S.fileName,id:'test'};window.__gpvShared.canReadParts=()=>true;window.__gpvShared.partGroup=async()=>{await new Promise(resolve=>window.releaseGroup=resolve);return {others:[],group:{tracks:[]}};};window.events=[];for(const event of ['sooho-score-replaced','sooho-score-ready','sooho-score-failed'])window.addEventListener(event,()=>events.push([event,S.score?.tracks.length,S.layoutReady]));});console.log('before',await state());
      await page.locator('.part-hit[aria-label^="일렉기타 1"]').first().evaluate(b=>b.click());
      await page.locator('#partMix [data-do=remove]').click();await page.locator('#viewAsk .primary').click();
      await page.waitForFunction(()=>!!window.releaseGroup);
      assert.equal(await page.evaluate(()=>{window.dispatchEvent(new Event('sooho-score-ready'));return viewerTest.part.busy}),true);
      await page.evaluate(()=>{window.__gpvShared.partGroup=async()=>({others:[],group:{tracks:[]}});releaseGroup()});
      await page.waitForFunction(()=>!viewerTest.part.busy&&viewerTest.S.layoutReady);console.log('events',await page.evaluate(()=>window.events));
      const hit=page.locator('#tempoHitOv .tempo-hit').first();
      const mark=page.locator('#at svg text').filter({hasText:/^\s*=\s*90$/}).first();
      const h=await hit.boundingBox(),m=await mark.boundingBox();
      assert(h&&m&&m.x>=h.x&&m.x-h.x<24&&m.x+m.width<=h.x+h.width);
      await page.mouse.click(m.x+m.width/2,m.y+m.height/2);
      assert.equal(await page.locator('#tempoEdit input').inputValue(),'90');
      await page.locator('#tempoEdit input').fill('106');
      await page.locator('#tempoEdit .ok').click();
      await page.waitForFunction(()=>viewerTest.S.score.tempo===106&&viewerTest.S.layoutReady);
      await page.locator('#at svg text').filter({hasText:/^\s*=\s*106$/}).first().waitFor({state:'visible'});
      console.log('왼쪽 숫자 클릭 및 BPM 수정 확인');
      assert.equal(await page.evaluate(()=>events.filter(e=>e[0]==='sooho-score-replaced').length),1);
      assert.deepEqual(await state(),[['일렉기타 2',5],['일렉기타 3',7]]);
      await page.evaluate(async()=>{const {S,openFiles}=viewerTest;await openFiles([new File([await S.curFiles[0].arrayBuffer()],S.fileName)],false,true)});
      await page.waitForFunction(()=>viewerTest.S.layoutReady);console.log('reopen',await state());assert.deepEqual(await state(),[['일렉기타 2',5],['일렉기타 3',7]]);

      return;
    }
    // 서로 다른 기타 성부를 한 번에 적용하고 취소·재열기·파트 복원을 검증한다.
    if(process.argv.includes('--guitar-split')){
      await page.evaluate(async()=>{
       const {AT,S,openFiles}=viewerTest;
       window.makeGP=(label,instrument,notes)=>{
       const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 90 . \\track "'+label+'" \\staff '+instrument+' '+Array(8).fill(notes).join(' | '),S.api.settings);
       return new AT.exporter.Gp7Exporter().export(score,S.api.settings)};

       window.guitar=(k,n)=>makeGP('일렉기타 '+k,'{tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29',':4 '+n+'.3 5.2 5.1 4.2');
       await openFiles([new File([guitar(2,3)],'테스트.gp')]);
      });
      await page.waitForFunction(()=>viewerTest.S.layoutReady&&!viewerTest.S.isSample);
      await page.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');window.__gpvAllParts('일렉기타 1','모든 파트',true)});
      await page.waitForFunction(()=>viewerTest.S.layoutReady);

      const send=async(separate,n)=>page.evaluate(async([separate,n])=>{
      const {S,AT}=viewerTest,read=b=>AT.importer.ScoreLoader.loadScoreFromBytes(b,S.api.settings);
      const a=read(guitar(1,5)),b=read(guitar(3,n));
      if(separate)a.addTrack(b.tracks[0]);
      else a.tracks[0].staves[0].bars.forEach((bar,i)=>{
        const v=b.tracks[0].staves[0].bars[i].voices[0];
        if(i%2){v.beats=[];const r=new AT.model.Beat();r.duration=AT.model.Duration.Whole;v.addBeat(r)}
        bar.addVoice(v);
      });
      let id=1;for(const t of a.tracks)for(const st of t.staves)for(const bar of st.bars){bar.id=id++;for(const v of bar.voices){v.id=id++;for(const bt of v.beats){bt.id=id++;for(const note of bt.notes)note.id=id++;}}}
      const f=new File([new AT.exporter.Gp7Exporter().export(a,S.api.settings)],'테스트_Guitar1.gp');
      const original=read(new Uint8Array(await f.arrayBuffer()));console.log('input',original.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret);if(original.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret!==5)throw Error('fixture');
      document.getElementById('btnSheetUp').receiveSheet([f]);
      Array.from(document.querySelectorAll('#viewAsk button')).find(b=>b.textContent==='일렉기타 1').click();
      },[separate,n]);
      const state=()=>page.evaluate(()=>viewerTest.S.score.tracks.map(t=>[t.name,t.staves[0].bars.map(b=>b.voices[0].beats[0].notes[0]?.fret??0),Math.max(...t.staves[0].bars.map(b=>b.voices.length))]));
      const idle=()=>page.waitForFunction(()=>!viewerTest.part.busy&&!viewerTest.part.reading&&viewerTest.S.layoutReady);
      await send(false,9);await idle();const first=await state();console.log('split',JSON.stringify(first));
      assert.deepEqual(first,[['일렉기타 2',Array(8).fill(3),1],['일렉기타 1',Array(8).fill(5),1],['일렉기타 3',[9,0,9,0,9,0,9,0],1]]);
      await send(true,11);await page.locator('#viewAsk button').getByText('취소',{exact:true}).click();await idle();assert.deepEqual(await state(),first);
      await send(true,11);await page.locator('#viewAsk .primary').click();await idle();
      const second=await state();console.log('replace',JSON.stringify(second));assert.deepEqual(second,[...first.slice(0,2),['일렉기타 3',Array(8).fill(11),1]]);
      await page.evaluate(async()=>{const {S,openFiles}=viewerTest;await openFiles([new File([await S.curFiles[0].arrayBuffer()],S.fileName)],false,true)});
      await idle();assert.deepEqual(await state(),second);
      await page.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');window.__gpvAllParts('일렉기타 1','모든 파트',true)});
      await page.locator('.part-hit[aria-label^="일렉기타 3"]').first().evaluate(b=>b.click());
      await page.locator('#partMix [data-do=previous]').click();
      await page.locator('#viewAsk .primary').click();
      await page.waitForFunction(()=>viewerTest.S.score.tracks[2].staves[0].bars[0].voices[0].beats[0].notes[0]?.fret===9);
      await idle();assert.deepEqual(await state(),first);console.log('reopen ok');

      return;
    }
    // 공유 파트가 있는 곡은 원본 GP와 실제 렌더링된 악기 목록을 모두 확인한다.
    if(process.argv.includes('--ensemble-only')){
      await page.evaluate(async()=>{
       const {AT,S,openFiles}=viewerTest;
       window.makeGP=(label,instrument,notes)=>{
       const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 90 . \\track "'+label+'" \\staff '+instrument+' '+Array(label==='베이스'?10:8).fill(notes).join(' | '),S.api.settings);
       return new AT.exporter.Gp7Exporter().export(score,S.api.settings)};
       window.guitar=n=>makeGP('일렉기타 1','{tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29',':4 '+n+'.3 5.2 5.1 4.2');
       await openFiles([new File([guitar(3)],'테스트(통기타).gp')]);
      });
      await page.waitForFunction(()=>viewerTest.S.layoutReady&&!viewerTest.S.isSample);
      await page.evaluate(async()=>{
       const {S,LAST}=viewerTest;localStorage.setItem('gpv.myInst','모든 파트');
       const rows=[];
       for(const [id,part,b] of [['g','일렉기타 1',guitar(3)],['a','베이스',makeGP('베이스','{tabs} \\tuning G2 D2 A1 E1 \\instrument 33',':4 5.3 6.2 5.1 4.2')],['b','드럼',makeGP('드럼','{score} \\instrument percussion',':4 36 38 36 38')]]){
       const row={id,at:100,part,title:'테스트('+part+')',gp:true,_m:{part,title:'테스트('+part+')'}};
       rows.push(row);await LAST.putKey('partgp:'+id,{at:100,gp:new Blob([b])})}
       await S.readParts(true,{anchor:{title:'테스트(통기타)',part:'통기타',_m:{part:'통기타'}},others:rows,group:{tracks:rows}});
      });
      await page.waitForFunction(()=>document.querySelector('.part-hit[aria-label^="드럼"]'));
      const state=()=>page.evaluate(()=>{const {S}=viewerTest;return {mode:localStorage.getItem('gpv.myInst'),guitars:(S.partSheet?.score||S.score).tracks.filter(t=>t.name.includes('기타')).map(t=>[t.name,t.staves[0].bars[0].voices[0].beats[0]?.notes[0]?.fret]),base:S.score.tracks.map(t=>t.name),guests:[...S.partSheet?.extra?.keys()||[]],shown:[...new Set(Array.from(document.querySelectorAll('.part-hit'),b=>b.ariaLabel.split(' 소리')[0]))],fret:S.score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret}});
      assert.deepEqual((await state()).guitars,[['일렉기타 1',3]]);
      assert.deepEqual((await state()).guests.sort(),['드럼','베이스']);
      await page.evaluate(()=>{const {S,partAdd}=viewerTest;window.done=partAdd(guitar(9),S.fileName,'일렉기타 1','',{directGP:true,selectedPart:'일렉기타 1',sourceIndex:0})});
      await page.locator('#viewAsk .primary').click();await page.evaluate(()=>window.done.then(()=>true));await page.waitForFunction(()=>viewerTest.S.layoutReady);
      const result=await state();assert.equal(result.mode,'모든 파트');assert.equal(result.fret,9);assert.deepEqual(result.guitars,[['일렉기타 1',9]]);for(const n of ['베이스','드럼','일렉기타 1'])assert(result.shown.includes(n));
      await page.locator('.part-hit[aria-label*="드럼"]').first().evaluate(b=>b.click());
      await page.locator('#partMix [data-do=remove]').click();await page.locator('#viewAsk .primary').click();await page.waitForFunction(()=>viewerTest.S.score.__removedParts?.includes('드럼')&&viewerTest.S.layoutReady&&!viewerTest.part.busy);
      const del=await state();console.log('delete',del);assert(!del.shown.includes('드럼'));assert(del.shown.includes('베이스'));
      await page.locator('.part-hit[aria-label*="일렉기타"]').first().evaluate(b=>b.click());
      await page.locator('#partMix [data-do=remove]').click();
      await page.locator('#viewAsk .primary').click();
      await page.waitForFunction(()=>viewerTest.S.score.__removedParts?.includes('일렉기타 1')&&viewerTest.S.layoutReady&&!viewerTest.part.busy);
      const removed=await state();
      assert.deepEqual(removed.guitars,[]);
      assert.equal(await page.evaluate(()=>viewerTest.S.score.masterBars.length),10);
      assert(removed.shown.includes('베이스'));
      console.log('기타 삭제 후',removed);
      await page.evaluate(async()=>{const {S,openFiles}=viewerTest;await openFiles([new File([guitar(4)],'다른곡.gp')])});
      await page.waitForFunction(()=>viewerTest.S.fileName==='다른곡.gp'&&viewerTest.S.layoutReady);const other=await state();console.log('unrelated',other);assert.equal(other.guests.length,0);assert.equal(other.fret,4);
      console.log('모든 파트 교체·삭제·곡 전환 통과');
      return;
    }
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
    assert.equal(b.sync.drumParts,undefined);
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
      assert.equal(b.sync.drumParts,undefined);
    }
    console.log('더 긴 기타 추가: 먼저 맞춘 시각 그대로');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
