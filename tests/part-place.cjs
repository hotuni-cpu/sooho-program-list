// 먼저 맞춘 싱크는 그대로 두고, 나중에 넣은 파트의 마디를 음원에 맞추는지 확인한다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);page.setDefaultTimeout(25000);
    page.on('pageerror',e=>console.error('page',e.message));
    let seed=7;const rnd=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
    const N=28,row=(lo,rest)=>Array.from({length:N},(_,i)=>rest(i)?null:Array.from({length:4},()=>lo+rnd(12)));
    const bass=row(0,()=>false).map(b=>b.map(v=>v%8)),guitar=row(1,i=>i>8&&i<13||i>25);
    const pts=[1.2];for(let i=0;i<N;i++)pts.push(+(pts[i]+2+(i%3-1)*.03).toFixed(3));
    const tex=(name,tune,str,rows)=>'\\track "'+name+'" \\staff {tabs} \\tuning '+tune+' \\instrument '+(name==='Bass'?34:29)+' '+rows.map(b=>b?':4 '+b.map(v=>v+'.'+str).join(' '):'r.1').join(' | ');
    await page.evaluate(([bt,gt,bass,guitar,pts])=>{
      const {S,AT,openFiles}=viewerTest;
      window.gp=t=>new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+t,S.api.settings),S.api.settings);
      openFiles([new File([gp(bt)],'place(베이스).gp')]);
      const sr=11025,len=Math.ceil((pts.at(-1)+2)*sr),x=new Float32Array(len);
      const play=(rows,open,amp)=>rows.forEach((b,i)=>b&&b.forEach((v,k)=>{const step=(pts[i+1]-pts[i])/4,a=Math.round((pts[i]+step*k)*sr),f=440*2**((open+v-69)/12);for(let n=0;n<step*sr*.95;n++)x[a+n]+=amp*Math.sin(2*Math.PI*f*n/sr)*Math.exp(-n/sr*1.5);}));
      play(bass,33,.35);play(guitar,55,.3);
      const w=new Uint8Array(44+len*2),d=new DataView(w.buffer),s=(o,t)=>[...t].forEach((c,i)=>w[o+i]=c.charCodeAt(0));
      s(0,'RIFF');d.setUint32(4,36+len*2,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,len*2,true);
      for(let i=0;i<len;i++)d.setInt16(44+i*2,x[i]*26000,true);window.wav=w;
    },[tex('Bass','G2 D2 A1 E1',3,bass),'',bass,guitar,pts]);
    await page.waitForFunction(n=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===n&&!viewerTest.S.restoringSound,N);await page.waitForTimeout(500);
    await page.evaluate(pts=>Object.assign(viewerTest.AUX,{bytes:wav,name:'place.wav',type:'audio/wav',fromVideo:false,stemKey:'',sync:{pts,off:pts[0],bpm:120,scoreBpm:120,nudge:0,shifts:[],refined:1,meas:1,meas2:1,keep:true,method:'dtw'}}),pts);
    const state=()=>page.evaluate(()=>({pts:viewerTest.AUX.sync.pts,t:viewerTest.S.score.tracks.map(t=>t.staves[0].bars.map(b=>{const r=b.voices[0].beats.flatMap(x=>x.notes.map(q=>q.fret));return r.length?r:null;}))}));
    const step=async(f,a)=>{const old=await page.evaluateHandle(()=>viewerTest.S.score);await page.evaluate(f,a);await page.waitForFunction(o=>viewerTest.S.score&&viewerTest.S.score!==o&&viewerTest.S.layoutReady&&viewerTest.AUX.sync&&!viewerTest.S.restoringSound,old);await page.waitForTimeout(1500);};
    const add=rows=>step(t=>{viewerTest.partAdd(gp(t),viewerTest.S.fileName.replace('베이스','일렉기타 1'),'일렉기타 1','',{selectedPart:'일렉기타 1',directGP:true});},tex('일렉기타 1','E4 B3 G3 D3 A2 E2',3,rows));
    const check=async(name,b=bass)=>{const s=await state();assert.deepEqual(s.pts.slice(0,N+1),pts,name+' 싱크');assert.deepEqual(s.t[0].slice(0,N),b,name+' 베이스');const g=s.t[1].slice(0,N);assert.deepEqual(g,guitar,name+' 기타');assert.ok(s.t[1].slice(N).every(v=>!v));console.log(name,'OK');};
    await add(guitar);await check('맞는 기타는 그대로');
    await add(guitar.filter((_,i)=>i<9||i>=12));await check('빠진 쉬는 마디 셋');
    await add([...guitar.slice(0,9),null,null,...guitar.slice(9)]);await check('더 들어간 쉬는 마디 둘');
    {const g=guitar.slice();await add(guitar.filter((_,i)=>i!==18));const s=await state();g[18]=null;assert.deepEqual(s.t[1].slice(0,N),g);assert.deepEqual(s.pts.slice(0,N+1),pts);console.log('빠진 연주 마디 하나 OK');}
    // 이미 들어 있는 파트도 그 파트만 맞춘다.
    await add(guitar);
    await step(()=>{const {S}=viewerTest;window.r=S.partRealign;
      const sc=S.score,tr=sc.tracks[0];localStorage.setItem('gpv.myInst','베이스');viewerTest.el.selTrack.value='0';viewerTest.el.selTrack.dispatchEvent(new Event('change'));viewerTest.neMode(true);viewerTest.neSelectAt(tr.staves[0].bars[9].voices[0].beats[0],3,'tab');viewerTest.neBarStruct('ins');});
    await page.waitForFunction(()=>!viewerTest.NEB.busy);
    // 싱크를 완료한 베이스는 묻고, 「그대로 두기」면 한 마디도 옮기지 않는다.
    const mark=i=>page.evaluate(i=>{const {AUX,completedSignature}=viewerTest;AUX.sync={...AUX.sync,partDone:{...AUX.sync.partDone,[i]:completedSignature(AUX.sync,i)}};},i);
    await mark(0);
    {const before=await state();await page.evaluate(()=>{window.kept=viewerTest.S.partRealign(0);});
      await page.click('#viewAsk button:has-text("그대로 두기")');assert.equal(await page.evaluate(()=>kept),true);assert.deepEqual(await state(),before);console.log('완료한 베이스: 그대로 두기 OK');}
    await step(()=>{viewerTest.S.partRealign(0);const t=setInterval(()=>{const b=[...document.querySelectorAll('#viewAsk button')].find(b=>b.textContent.includes('옮기기'));if(b){clearInterval(t);b.click();}},50);});
    await check('밀린 베이스만 제자리로');
    assert.equal(await page.evaluate(()=>viewerTest.partCompleted(viewerTest.AUX.sync,0)),false);
    assert.equal(await page.evaluate(()=>viewerTest.S.partRealign(0)),false);
    // 완료한 베이스에 더 긴 기타를 넣어도 악보·시각·완료 표시가 그대로다.
    await mark(0);await add([...guitar,null,null,guitar[0],guitar[1]]);
    {const s=await state();assert.ok(s.t[1].length>N);assert.deepEqual(s.t[0].slice(0,N),bass);assert.deepEqual(s.pts.slice(0,N+1),pts);
      assert.equal(await page.evaluate(()=>viewerTest.partCompleted(viewerTest.AUX.sync,0)),true);console.log('완료한 베이스 + 더 긴 기타 OK');}
    // 모든 파트를 맞춰도 완료한 베이스는 건너뛴다.
    {const old=await page.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');return JSON.stringify([viewerTest.AUX.sync.pts,viewerTest.AUX.sync.drumParts?.[0]||null]);});
      await page.evaluate(()=>viewerTest.syncSelectedParts(false,false));
      assert.equal(await page.evaluate(()=>JSON.stringify([viewerTest.AUX.sync.pts,viewerTest.AUX.sync.drumParts?.[0]||null])),old);
      assert.equal(await page.evaluate(()=>viewerTest.partCompleted(viewerTest.AUX.sync,0)),true);console.log('모든 파트 싱크: 완료한 베이스 그대로 OK');}
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
