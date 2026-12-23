// 드럼 필인이 한 마디 먼저 시작하는 곡: 넣은 뒤 묻기 → 다른 파트만 한 마디 뒤로, 음원 시각 그대로, 되돌리기.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{
    const page=await viewerPage(b),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(25000);
    const N=9;
    const open=async (sync,at=3.2)=>{
      await page.evaluate(([N,sync])=>{
        const {S,AT,openFiles,AUX}=viewerTest;window.L=t=>AT.importer.ScoreLoader.loadAlphaTex('\\title "'+(window.T||'x')+'" \\tempo 120 . '+t,S.api.settings);
        const bars=f=>Array.from({length:N},(_,i)=>f(i)).join(' | ');
        window.T='시험곡'+((window.no||0)+1);const sc=L('\\track "보컬" \\staff {score} \\instrument 52 '+bars(i=>(i===4?'\\section "A" ':'')+':4 c4 {lyrics "가'+(i+1)+'"} d4 e4 r')+' \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+bars(i=>':4 '+(i+1)+'.3 5.3 5.3 5.3'));
        window.gp=x=>new AT.exporter.Gp7Exporter().export(x,S.api.settings);
        window.T='시험곡'+(window.no=(window.no||0)+1);const m=SoohoDrums.draft(T);m.shared=true;m.mode='once';m.once={mode:'once',kept:[],blank:[]};
        const beat=i=>Array.from({length:16},(_,k)=>k%2?[]:[42,...(k%8===0||(i%2&&k===10)?[36]:k%8===4?[38]:[])]);
        const fill=[[36,50],[],[38],[38],[],[45],[45],[],[50],[48],[48],[],[45],[45],[38],[38]];
        m.bars=[fill,...Array.from({length:N-1},(_,i)=>beat(i))];window.drum=SoohoDrums.toGP(m,AT);
        window.longer=(()=>{const q={...m,bars:[fill,...Array.from({length:N+1},(_,i)=>beat(i))]};return SoohoDrums.toGP(q,AT);})();
        window.steady=(()=>{const q={...m,bars:Array.from({length:N},(_,i)=>beat(i))};return SoohoDrums.toGP(q,AT);})();
        window.wantSync=sync;openFiles([new File([gp(sc)],T+'(합본).gp')]);
      },[N,sync]);
      await page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.tracks.length===2&&!viewerTest.S.restoringSound);await page.waitForTimeout(500);
      if(sync)await page.evaluate(([N,at])=>{const {AUX}=viewerTest;const pts=Array.from({length:N+1},(_,i)=>+(at+i*2.01).toFixed(3)),w=new Uint8Array(44+22050*2*30);const d=new DataView(w.buffer),s=(o,t)=>[...t].forEach((c,i)=>w[o+i]=c.charCodeAt(0));s(0,'RIFF');d.setUint32(4,w.length-8,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,22050,true);d.setUint32(28,44100,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,w.length-44,true);
        Object.assign(AUX,{bytes:w,name:'a.wav',type:'audio/wav',fromVideo:false,stemKey:'',sync:{pts,off:pts[0],bpm:120,scoreBpm:120,nudge:0,shifts:[],refined:1,ok:1,keep:true,method:'dtw'}});},[N,at]);
    };
    const state=()=>page.evaluate(()=>{const {S,AUX}=viewerTest;return {n:S.score.masterBars.length,pts:AUX.sync?.pts,name:S.score.tracks.map(t=>t.name),sec:S.score.masterBars.map(m=>m.section?.text||m.section?.marker||'').join(','),edit:viewerTest.NE.on,
      t:S.score.tracks.map(t=>t.staves[0].bars.map(b=>b.voices.flatMap(v=>v.beats.flatMap(x=>x.notes.map(q=>t.staves[0].isPercussion?'d':q.fret>=0?q.fret:q.realValue))).slice(0,1).join()||'-').join(' ')),
      ly:S.score.tracks[0].staves[0].bars.map(b=>b.voices[0].beats[0].__ly?.[0]??b.voices[0].beats[0].lyrics?.[0]??'').join(' ')};});
    const add=async(bytes,name)=>{await page.evaluate(([k,name])=>{window.done=0;viewerTest.partAdd(window[k],T+'('+name+').gp',name,'',{selectedPart:name,directGP:true}).finally(()=>window.done=1);},[bytes,name]);await page.waitForFunction(()=>window.done).catch(async e=>{console.log(await ask());throw e;});await page.waitForTimeout(700);};
    const ask=()=>page.evaluate(()=>document.getElementById('viewAsk')?.innerText||'');
    for(const sync of [false,true]){
      await open(sync);await add('steady','드럼');assert.equal(await ask(),'','고른 드럼은 묻지 않는다');
      await add('drum','드럼');assert.match(await ask(),/필인/);const was=await state();
      const old=await page.evaluateHandle(()=>viewerTest.S.score);
      await page.locator('#viewAsk button').first().click();await page.waitForFunction(o=>viewerTest.S.score&&viewerTest.S.score!==o&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound,old);await page.waitForTimeout(900);
      const now=await state();console.log(sync?'음원 있음':'음원 없음',now);
      assert.equal(now.n,N+1);assert.equal(now.edit,false,'수정 모드로 들어가지 않는다');
      assert.equal(now.t[1],'- 1 2 3 4 5 6 7 8 9');assert.equal(now.t[0],'- '+Array(9).fill(60).join(' '));assert.equal(now.t[2],Array(9).fill('d').join(' ')+' -');
      assert.equal(now.ly.trim(),'가1 가2 가3 가4 가5 가6 가7 가8 가9');assert.equal(now.sec.indexOf('A'),5);
      if(sync){assert.equal(now.pts.length,N+2);assert.deepEqual(now.pts.slice(1),was.pts,'다른 파트의 음원 시각은 그대로');assert.ok(Math.abs(now.pts[0]-(3.2-2.01))<.002);}
      // 드럼이 먼저인 곡에 기타를 넣으면 2마디부터 넣을지 묻는다
      await page.evaluate(N=>{window.gt=gp(L('\\track "일렉기타 1" \\staff {tabs} \\instrument 29 '+Array.from({length:N},(_,i)=>':4 '+(i+1)+'.2 7.2 7.2 7.2').join(' | ')));},N);
      await add('gt','일렉기타 1');
      const q=await ask();
      if(q){assert.match(q,/2마디부터/);const o2=await page.evaluateHandle(()=>viewerTest.S.score);await page.locator('#viewAsk button').first().click();await page.waitForFunction(o=>viewerTest.S.score&&viewerTest.S.score!==o&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound,o2);await page.waitForTimeout(900);
        const s=await state(),g=s.name.indexOf('일렉기타 1');assert.equal(s.t[g],'- 1 2 3 4 5 6 7 8 9');assert.equal(s.t[1],now.t[1]);assert.equal(s.n,N+1);if(sync)assert.deepEqual(s.pts,now.pts);}
      else {assert.ok(sync);console.log('음원으로 자리를 정함');}
    }
    // 드럼이 뒤로도 더 길면(11마디 / 9마디) 묻지 않고 다른 악보에 빈 1마디를 넣는다. 음원에 앞자리가 없으면 1마디는 건너뛰는 자리로 적는다
    for(const at of [3.2,.5,0]){
      await open(true,at);const was=await state(),old=await page.evaluateHandle(()=>viewerTest.S.score);await add('longer','드럼');
      await page.waitForFunction(()=>viewerTest.S.score.tracks[1].staves[0].bars[0].voices[0].beats.every(b=>!b.notes.length)&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound);await page.waitForTimeout(900);
      assert.equal(await ask(),'','묻지 않는다');const now=await state(),y=await page.evaluate(()=>({skip:viewerTest.AUX.sync.skipHead,cut:viewerTest.AUX.sync.headCut}));console.log('자동',at,now.t,now.pts,y);
      assert.equal(now.t[1],'- 1 2 3 4 5 6 7 8 9 -');assert.equal(now.t[2],Array(11).fill('d').join(' '),'필인은 그대로');
      assert.deepEqual(now.pts.slice(2,N+2),was.pts.slice(1,N+1));assert.ok(now.pts[0]>=0&&now.pts.every((v,i)=>!i||v>now.pts[i-1]));
      if(at===3.2)assert.equal(y.skip,undefined);else assert.equal(y.skip,1);if(at===.5)assert.ok(Math.abs(y.cut.f-1.51/2.01)<.002);
    }
    // 이미 들어 있는 드럼: 수정 창의 단추와 되돌리기
    await open(false);await add('drum','드럼');await page.locator('#viewAsk button').nth(1).click();await page.waitForTimeout(400);
    const before=await state(),o=await page.evaluateHandle(()=>viewerTest.S.score);
    await page.evaluate(()=>{const {S,el}=viewerTest,k=S.score.tracks.findIndex(t=>t.staves[0].isPercussion);el.selTrack.value=String(k);el.selTrack.dispatchEvent(new Event('change'));});await page.waitForFunction(()=>viewerTest.S.layoutReady);await page.waitForTimeout(500);
    await page.evaluate(()=>{const {S}=viewerTest;viewerTest.neMode(true);viewerTest.neSelectAt(S.score.tracks[S.trackIndex].staves[0].bars[3].voices[0].beats[0],1,'score');});
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT});
    await page.evaluate(()=>document.querySelector('#nePad [data-a=barlead]').click());await page.waitForFunction(o=>viewerTest.S.score!==o&&viewerTest.S.layoutReady&&!viewerTest.NEB.busy,o);
    assert.equal((await state()).t[1],'- 1 2 3 4 5 6 7 8 9');
    const o3=await page.evaluateHandle(()=>viewerTest.S.score);await page.evaluate(()=>viewerTest.neUndo());await page.waitForFunction(o=>viewerTest.S.score!==o&&viewerTest.S.layoutReady&&!viewerTest.NEB.busy,o3);
    const back=await state();assert.deepEqual(back.t.map(x=>x.replace(/( -)+$/,'')),before.t.map(x=>x.replace(/( -)+$/,'')));
    assert.deepEqual(errors,[]);console.log('PASS 드럼이 한 마디 먼저');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
