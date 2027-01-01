// Isolated GP, silent embedded audio. Observe the actual backing element, not just mixer flags.
const assert=require('node:assert/strict');
const {chromium,viewerPage,localMix,stageMix}=require('./viewer-browser');
(async()=>{
  const browser=await chromium.launch();
  try{
    const page=await viewerPage(browser,false,localMix);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const proto=HTMLMediaElement.prototype,d=Object.getOwnPropertyDescriptor(proto,'src');
      window.sources=[];
      Object.defineProperty(proto,'src',{...d,set(value){
        if(value&&this===window.viewerTest?.S.api?.player?.output?.audioElement)sources.push(value);
        return d.set.call(this,value);
      }});
    });
    for(const fill of [true,false])for(const initial of ['hide','add']){
      const bpm=initial==='hide'?120:150;
      await page.evaluate(mode=>localStorage.setItem('gpv.fill.lock.v1',mode),initial);
      await stageMix(page,{bpm,fill});
      await page.reload();
      await page.waitForFunction(()=>{
        const {S,OPENING}=viewerTest,m=S.api.player?.output?.audioElement;
        return S.fileName==='speed.gp'&&S.layoutReady&&S.mixReady&&!S.pendingSeek&&!OPENING.on&&m?.readyState>=3&&!m.seeking;
      },null,{timeout:20000});
      await page.evaluate(()=>{
        const {S}=viewerTest,media=S.api.player.output.audioElement,score=S.score,bytes=S.origAudio,token=S.mixToken;
        window.inspectIntro=()=>({
          same:media===S.api.player.output.audioElement&&score===S.score&&bytes===S.origAudio&&token===S.mixToken,
          sources:sources.length,bars:S.score.masterBars.length,first:S.systems[0].bars[0],
          visible:!!document.querySelector('.curbeat:not([hidden])'),tick:S.lastTick,
          time:media.currentTime,duration:media.duration
        });
      });
      for(const mode of [null,'hide','add','hide','add']){
        if(mode)await page.evaluate(m=>viewerTest.chooseFill(m),mode);
        await page.waitForFunction(()=>!viewerTest.S.api.player.output.audioElement.seeking);
        const r=await page.evaluate(()=>inspectIntro()),skip=(mode||initial)==='hide';
        assert.ok(r.same&&r.sources===1&&r.visible&&r.first===0,JSON.stringify(r));
        assert.equal(r.bars,fill?8:9);
        assert.equal(r.tick,skip?3840:0);
        assert.ok(Math.abs(r.time-(skip?240/bpm:0))<.004,JSON.stringify(r));
        assert.ok(Math.abs(r.duration-Math.ceil(8*240/bpm)-(fill?0:240/bpm))<.004);
      }
      await page.click('#btnPlay');
      await page.waitForFunction(()=>inspectIntro().time>.35);
      const r=await page.evaluate(()=>inspectIntro());
      assert.ok(r.same&&r.sources===1&&r.tick>0&&r.tick<3840,JSON.stringify(r));
      await page.click('#btnPlay');
      await page.waitForFunction(()=>!viewerTest.S.playing);
      console.log('PASS',fill,initial,bpm);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
