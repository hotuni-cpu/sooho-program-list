// 음원보다 먼저 시작하는 파트: 다른 악보 앞에 빈 마디가 생기고 음원도 같이 뒤로 밀린다(앞에 빈 시간). 원래 소리와 마디 시각은 그대로.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser,false,p=>p.addInitScript(()=>localStorage.setItem('gpv.speedCal','1')));page.setDefaultTimeout(25000);   // 앞에 둔 빈 시간의 소리 견본을 그대로 견주려고 배수 1로
    page.on('pageerror',e=>console.error('page',e.message));
    let seed=7;const rnd=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
    const N=28,row=(lo,rest)=>Array.from({length:N},(_,i)=>rest(i)?null:Array.from({length:4},()=>lo+rnd(12)));
    const bass=row(0,()=>false).map(b=>b.map(v=>v%8)),guitar=row(1,i=>i>8&&i<13||i>25);
    const pts=[+(process.env.AT||'0.3')];for(let i=0;i<N;i++)pts.push(+(pts[i]+2+(i%3-1)*.03).toFixed(3));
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
    const base=await page.evaluateHandle(()=>viewerTest.S.score);
    for(const k of [1,2]){
      // 음원에는 없는 앞 k마디를 더 가진 기타
      const extra=Array.from({length:k},(_,i)=>[3+i,5,7,8+i]);
      await add([...extra,...guitar]);
      const s=await state();
      assert.deepEqual(s.t[0].slice(0,N+k),[...Array(k).fill(null),...bass],'베이스 앞 빈 마디 '+k);
      assert.deepEqual(s.t[1].slice(0,N+k),[...extra,...guitar],'기타는 그대로');
      assert.deepEqual(s.pts.slice(k,N+k+1),pts,'원래 마디의 음원 시각');
      assert.deepEqual(await page.evaluate(()=>viewerTest.S.score.masterBars.map(b=>b.tempoAutomations.length).slice(0,6)),[1,0,0,0,0,0],'빠르기 표시는 1마디에 하나');
      const len=+(pts[1]-pts[0]).toFixed(3);for(let i=0;i<k;i++)assert.ok(Math.abs(s.pts[i]-(pts[0]-(k-i)*len))<.003);
      // 재생하는 음원: 앞에 빈 시간, 그 뒤는 원래 소리 그대로
      await page.waitForFunction(()=>{const b=viewerTest.S.score.backingTrack?.rawAudioFile;return b&&b!==viewerTest.AUX.bytes&&viewerTest.S.layoutReady;});
      const r=await page.evaluate(async()=>{const {S,AUX}=viewerTest,dec=async b=>{const c=new OfflineAudioContext(1,1,11025);return (await c.decodeAudioData(b.slice().buffer)).getChannelData(0);};
        const a=await dec(AUX.bytes),b=await dec(S.score.backingTrack.rawAudioFile),pad=Math.round(-AUX.sync.pts[0]*11025);let q=0,e=0;for(let i=0;i<pad-2;i++)q=Math.max(q,Math.abs(b[i]));
        let best=1e9;for(let o=-2;o<2;o+=.1){e=0;let t=0;for(let i=2000;i<a.length-2000;i+=7){e+=((()=>{const x=i+pad+o,j=Math.floor(x),f=x-j;return Math.abs(a[i]-(b[j]*(1-f)+b[j+1]*f));})())**2;t+=a[i]**2;}e=Math.sqrt(e/t);best=Math.min(best,e);}
        const at=i=>S.score.masterBars[i].syncPoints?.[0]?.syncPointValue.millisecondOffset;
        return {pad,quiet:q,diff:best,longer:b.length-a.length,at:[0,1,2,3].map(at),want:[0,1,2,3].map(i=>Math.round((AUX.sync.pts[i]-AUX.sync.pts[0])*1000)),first:viewerTest.syncFirstPosition?.()};});
      console.log(k,r,s.pts.slice(0,4));
      assert.equal(r.quiet,0);assert.ok(r.diff<.02);assert.ok(Math.abs(r.longer-r.pad)<3);r.at.forEach((v,i)=>assert.ok(Math.abs(v-r.want[i])<=1));
      // 되돌려 다음 경우를 처음부터
      await page.evaluate(([bt,pts])=>{const {S,AUX,openFiles}=viewerTest;window.old=S.score;S.fileName='';openFiles([new File([gp(bt)],'place(베이스).gp')]);},[tex('Bass','G2 D2 A1 E1',3,bass),pts]);
      await page.waitForFunction(n=>viewerTest.S.score!==old&&viewerTest.S.layoutReady&&viewerTest.S.score.masterBars.length===n&&!viewerTest.S.restoringSound,N);await page.waitForTimeout(700);
      await page.evaluate(pts=>Object.assign(viewerTest.AUX,{bytes:wav,name:'place.wav',type:'audio/wav',fromVideo:false,stemKey:'',sync:{pts,off:pts[0],bpm:120,scoreBpm:120,nudge:0,shifts:[],refined:1,meas:1,meas2:1,keep:true,method:'dtw'}}),pts);
    }
    // 앞이 쉬는 마디여도 원래 있던 마디는 빼지 않는다: 다른 파트와 음원이 뒤로
    await add([null,...guitar]);{const s=await state();assert.deepEqual(s.t[1].slice(0,N+1),[null,...guitar]);assert.deepEqual(s.t[0].slice(0,N+1),[null,...bass]);assert.deepEqual(s.pts.slice(1,N+2),pts);}
    // 실제로 틀기: 앞의 빈 시간에도 커서가 1마디를 제 빠르기로 지나고, 저장했다가 다시 열어도 같다(수정 창 단추 길)
    await step(()=>{viewerTest.neBarStruct('lead',{track:1,quiet:true,own:true});});
    await page.waitForFunction(()=>{const b=viewerTest.S.score.backingTrack?.rawAudioFile;return b&&b!==viewerTest.AUX.bytes&&viewerTest.S.layoutReady&&!viewerTest.NEB.busy;});await page.waitForTimeout(3500);
    {const s=await state();assert.ok(s.pts[0]<-1.5&&s.pts[2]===pts[0],JSON.stringify(s.pts.slice(0,3)));}
    await page.evaluate(()=>viewerTest.togglePlay());await page.waitForFunction(()=>viewerTest.S.playing&&viewerTest.S.lastTick>200,null,{timeout:20000});
    const run=await page.evaluate(async()=>{const {S}=viewerTest,o=[];for(let i=0;i<14;i++){const a=S.api.player?.output?.audioElement;o.push([+(a?.currentTime||0).toFixed(2),Math.round(S.lastTick)]);await new Promise(r=>setTimeout(r,250));}return {o,bar2:S.score.masterBars[1].start};});
    console.log('재생',JSON.stringify(run));
    for(const [t,k] of run.o)if(t>.3){const want=t<1.97?t/1.97*3840:3840+(t-1.97)/1.97*3840;assert.ok(Math.abs(k-want)<700,t+' '+k+' '+want);}
    await page.evaluate(()=>viewerTest.togglePlay());
    // 전에 두 번 적혀 저장된 악보는 열 때 하나로, 정말 바뀌는 빠르기는 그대로
    for(const [mark,want] of [['120',[1,0,0,0]],['96',[1,1,0,0]]]){
      await page.evaluate(m=>{const {S,AT,openFiles}=viewerTest;window.old=S.score;const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Bass" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 r.1 | 3.3.4 3.3 3.3 3.3 | 3.3 3.3 3.3 3.3 | r.1',S.api.settings);
        sc.masterBars[1].tempoAutomations.push(AT.model.Automation.buildTempoAutomation(false,0,+m,2,false));openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'두번'+Math.random()+'.gp')]);},mark);
      await page.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady);
      assert.deepEqual(await page.evaluate(()=>viewerTest.S.score.masterBars.map(b=>b.tempoAutomations.length)),want,mark);
    }
    console.log('PASS 음원보다 먼저 시작하는 파트');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
