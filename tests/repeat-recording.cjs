const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--autoplay-policy=no-user-gesture-required']});
 try{
  // Chromium audio worklets bypass Playwright's network interception. Load the same local renderer in this offline test.
 const p=await viewerPage(browser,false,page=>page.addInitScript(code=>{
   const local=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
   const load=Worklet.prototype.addModule;
   Worklet.prototype.addModule=function(url,opts){
     return load.call(this,String(url).endsWith('/alphaTab.min.js')?local:url,opts);
   };
 },require('fs').readFileSync(process.env.ALPHATAB_PATH||require('path').join(__dirname,'../alphatab-sooho.js'),'utf8')));
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>console.log('page',e.stack?.slice(0,500)));
 p.on('console',m=>{if(/worklet|소리 부품/i.test(m.text()))console.log(m.text().slice(0,180))});
  await p.evaluate(()=>{
    const bytes=new Uint8Array(44+9600),v=new DataView(bytes.buffer);
    for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])bytes.set(new TextEncoder().encode(x),k);
    for(const [k,x] of [[4,bytes.length-8],[16,16],[24,8000],[28,16000],[40,bytes.length-44]])v.setUint32(k,x,true);
    for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,x,true);
    window.it={name:'repeat-test.wav',get:async()=>new Blob([bytes],{type:'audio/wav'})};
    window.run=async()=>{
      await recTest.playItem(it);
      window.clip=recTest.REC.audio;window.ends=0;
      clip.addEventListener('ended',()=>ends++);
    };
    viewerTest.S.repeatAll=true;
  });
  await p.evaluate(()=>run());
  await p.waitForFunction(()=>ends>=2&&!clip.paused);
  assert(await p.evaluate(()=>clip===recTest.REC.audio));
  await p.locator('#btnRepeat').evaluate(b=>b.click());
  await p.waitForFunction(()=>recTest.REC.audio===null);
  console.log('recording alone repeated twice then stopped');
  for(const micOnly of [false,true]){
    await p.evaluate(async micOnly=>{
      const {S,entries,LAST,setLoop}=viewerTest;
      const es=entries();S.repeatAll=!micOnly;setLoop(1,2);
      await LAST.putKey('recTl:'+it.name,{file:S.fileName,micOnly,lat:0,adj:0,pts:[[0,0],[.12,es[1].start],[.3,es[2].start],[.48,es[2].end],[.6,es[2].end+1200]]});
      await run();window.cycles=[];
      clip.addEventListener('playing',()=>cycles.push(clip.currentTime));
    },micOnly);
    await p.waitForFunction(()=>cycles.length>=2);
    assert.equal(await p.locator('#btnRecPlay .btn-text').textContent(),'▶ 재생중/■');
    const pos=await p.evaluate(()=>cycles);console.log('range',micOnly,pos);
    assert(pos.every(t=>Math.abs(t-.12)<.04));
    assert.equal(await p.evaluate(()=>ends),0);
    await p.evaluate(()=>{recTest.stopPlay();viewerTest.clearLoop()});
  }
  await p.evaluate(async()=>{
    const {S,LAST}=viewerTest;
    S.repeatAll=true;
    window.launches=[];
    const play=S.api.play.bind(S.api);
    S.api.play=()=>{setTimeout(play,320);return true;};
    const mediaPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){const e={target:this};
      if(e.target===recTest.REC.audio)launches.push({playing:S.playing,position:e.target.currentTime});
      return mediaPlay.call(this);};
    await LAST.putKey('recTl:'+it.name,{file:S.fileName,micOnly:true,lat:0,adj:0,pts:[[.08,3840],[.3,4400],[.6,5000]]});
    await run();
  });
  await p.waitForFunction(()=>ends>=1&&!clip.paused);
  const starts=await p.evaluate(()=>launches);
  console.log(starts);
  assert(starts.length>=2&&starts.every(x=>x.playing&&Math.abs(x.position-.08)<.001),'recording started before score');
  assert(await p.evaluate(()=>recTest.REC.withScore&&clip===recTest.REC.audio));
  await p.evaluate(async()=>{
    const {S}=viewerTest;
    if(!S.recFinishSong(true))throw Error('score ended without replay');

    if(!recTest.REC.withScore||clip!==recTest.REC.audio)throw Error('lost recording');
  });
  await p.waitForFunction(()=>launches.length>=3&&viewerTest.S.playing&&!clip.paused);
  assert(await p.evaluate(()=>launches.every(x=>x.playing)));
  await p.evaluate(async()=>{
    const {syncNudge,recBtLat,REC,latMode,stopPlay,playItem}=recTest;
    await syncNudge(-.010);
    if(recBtLat()!==-10||latMode()!=='custom')throw Error('custom');
    stopPlay();
    const {S,LAST}=viewerTest;
    const other={...it,name:'other.wav'};
    await LAST.putKey('recTl:'+other.name,{file:S.fileName,micOnly:true,lat:.44,adj:.07,pts:[[0,0],[.3,440],[.6,900]]});
    await playItem(other);
    if(REC.tlCur.lat!==-.01||REC.tlCur.adj!==0)throw Error('old file latency');
  });
  await p.evaluate(()=>{recTest.stopPlay();if(viewerTest.S.recReplayEnd||recTest.REC.audio)throw Error('stop');});
  console.log('score-linked recording repeated and stopped');
  const bytes=await p.evaluate(async()=>Array.from(new Uint8Array(await (await it.get()).arrayBuffer())));
  await p.reload();
  await p.waitForFunction(()=>window.recTest&&viewerTest.S.layoutReady);
  assert.deepEqual(await p.evaluate(()=>[recTest.latMode(),recTest.recBtLat(),recTest.box.querySelector('.rl-sync b').textContent]),['custom',-10,'-10ms']);
  console.log('manual sync retained on file change and reload');
  await p.close();
  const endPage=await viewerPage(browser);
  await endPage.evaluate(async bytes=>{
    window.it={get:async()=>new Blob([new Uint8Array(bytes)])};
    window.completeTake=async repeat=>{
      const {REC,finishSave,recSave}=recTest,{S}=viewerTest;
      S.repeatAll=repeat; S.lastTick=4200;
      Object.assign(REC,{on:true,armed:true,chunks:[await it.get()],tl:[],t0:Date.now(),mr:{
        state:'recording',stop(){this.state='inactive';finishSave(recSave('audio/wav'))}
      }});
      if(!S.recFinishSong(true)||REC.on)throw Error('recording still on');
    };
    await completeTake(true);
  },bytes);
  await endPage.waitForFunction(()=>!!recTest.REC.audio);
  await endPage.evaluate(()=>{window.ends=0;recTest.REC.audio.addEventListener('ended',()=>ends++);});
  await endPage.waitForFunction(()=>ends>=2);
  await endPage.evaluate(async()=>{
    const {REC,stopPlay}=recTest;
    if(REC.on||REC.cur!==REC.last)throw Error('wrong take');
    stopPlay();await completeTake(false);
  });
  await endPage.waitForFunction(()=>!recTest.REC.closing);
  assert(await endPage.evaluate(()=>!recTest.REC.audio&&!recTest.REC.on&&viewerTest.S.lastTick===4200));
  await endPage.waitForTimeout(10200);
  const pos=await endPage.evaluate(()=>[viewerTest.S.lastTick,viewerTest.entries()[0].start]);
  assert(Math.abs(pos[0]-pos[1])<1,JSON.stringify(pos));
  assert(await endPage.evaluate(()=>!recTest.REC.audio&&!recTest.REC.on&&!viewerTest.S.playing));
  console.log('song end saves once, repeats playback only, or waits 10 seconds and rewinds');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
