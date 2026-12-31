const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--autoplay-policy=no-user-gesture-required']});
 try{
  const p=await viewerPage(browser);
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>console.log('page',e.message));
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
  await p.evaluate(async()=>{
    const {S,LAST}=viewerTest;
    S.repeatAll=true;
    await LAST.putKey('recTl:'+it.name,{file:S.fileName,micOnly:true,lat:0,adj:0,pts:[[0,3840],[.3,4400],[.6,5000]]});
    await run();
  });
  await p.waitForFunction(()=>ends>=1&&!clip.paused);
  assert(await p.evaluate(()=>recTest.REC.withScore&&clip===recTest.REC.audio));
  await p.evaluate(async()=>{
    const {S}=viewerTest;
    if(!S.recFinishSong(true))throw Error('score ended without replay');
    if(S.lastTick!==3840)throw Error('unexpected position '+S.lastTick);
    await clip.play();
    if(!recTest.REC.withScore||clip!==recTest.REC.audio)throw Error('lost recording');
  });
  await p.evaluate(()=>{recTest.stopPlay();if(viewerTest.S.recReplayEnd||recTest.REC.audio)throw Error('stop');});
  console.log('score-linked recording repeated and stopped');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
