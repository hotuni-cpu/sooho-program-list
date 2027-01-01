// Synthetic GP with a drum lead-in. Test the real media element, never a user's file.
const {chromium, viewerPage, localMix, stageMix} = require('./viewer-browser');
const assert = require('node:assert/strict');

(async()=>{
  const browser = await chromium.launch();
  try {
    const page = await viewerPage(browser, false, localMix);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    for (const bpm of [90,135,180]) {
      await stageMix(page,{bpm,fill:true});
      await page.reload();
      await page.waitForFunction(()=>{
        const {S,OPENING}=viewerTest;
        return S.fileName==='speed.gp' && S.layoutReady && S.mixReady && !S.pendingSeek && !OPENING.on;
      });
      const start=await page.evaluate(()=>{
        const {S,fillInfo}=viewerTest;
        const media=S.api.player.output.audioElement;
        // Simulate a browser that does not deliver timeupdate until the second half-second.
        media.addEventListener('timeupdate',e=>{
          if(!media.paused && media.currentTime<.5)e.stopImmediatePropagation();
        },{capture:true});
        window.x=()=>document.querySelector('.curbeat').getBoundingClientRect().x;
        window.samples=[];
        function frame(){
          if(!media.paused) samples.push([media.currentTime,x()]);
          if(media.currentTime<.7)requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
        return [S.lastTick,x(),fillInfo().has];
      });
      assert.equal(start[0],0);assert.equal(start[2],true);
      await page.click('#btnPlay');
      await page.waitForFunction(()=>samples.at(-1)?.[0]>=.7,null,{timeout:8000});
      const early=await page.evaluate(()=>samples.filter(([s])=>s>.05&&s<.45));
      assert.ok(early.length>=2 && early.some(([,x])=>x>start[1]+2),JSON.stringify(early));
      await page.click('#btnPlay');
      await page.waitForFunction(()=>!viewerTest.S.playing);
      for(const tick of [0,3840,0]){
        const [before,after]=await page.evaluate(async tick=>{
          const {S,seekTick}=viewerTest;
          const media=S.api.player.output.audioElement;
          seekTick(tick,false);
          if(media.seeking)await new Promise(ok=>media.addEventListener('seeked',ok,{once:true}));
          const read=()=>[S.lastTick,x(),media.currentTime];
          const before=read();
          S.api.playerPositionChanged.trigger({currentTick:5800,currentTime:2700,endTick:30720,endTime:16000});
          await new Promise(requestAnimationFrame);
          return [before,read()];
        },tick);
        assert.equal(before[0],tick);assert.deepEqual(after,before);
      }
      console.log('PASS',bpm,'BPM, first frames, pause, home, bar selection and stale position');
    }
    // Exercise animation renewal and a tempo change with the real media clock.
    for(const nextTempo of [0,270]){
      await stageMix(page,{bpm:135,fill:true,nextTempo});
      await page.reload();
      await page.waitForFunction(()=>{
        const {S,OPENING}=viewerTest;
        return S.fileName==='speed.gp'&&S.layoutReady&&S.mixReady&&!S.pendingSeek&&!OPENING.on;
      });
      await page.evaluate(()=>{
        const {S}=viewerTest,media=S.api.player.output.audioElement;
        const clip=document.getElementById('clip');
        const pos=()=>document.querySelector('.curbeat').getBoundingClientRect().x-clip.getBoundingClientRect().x;
        window.motion={seconds:0,reverse:0,error:0,samples:0};
        let previous=pos();
        function check(){
          if(S.playing&&!media.paused&&!media.seeking&&media.currentTime>.05){
            const x=pos(),g=S.hzView?.glide;
            motion.seconds=media.currentTime;
            motion.reverse=Math.max(motion.reverse,previous-x);
            previous=x;
            if(g&&S.hzDirect&&media.currentTime>1.5&&media.currentTime<5){
              const u=Math.max(0,Math.min((document.timeline.currentTime-g.start)/g.step,g.frames.length-1));
              const j=Math.floor(u),a=g.frames[j].tick,b=g.frames[j+1]?.tick??a;
              motion.error=Math.max(motion.error,Math.abs(a+(b-a)*(u-j)-S.hzDirect.tick));
              motion.samples++;
            }
          }
          if(motion.seconds<8.3)requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
      });
      await page.click('#btnPlay');
      await page.waitForFunction(()=>motion.seconds>=8.3,null,{timeout:18000});
      const result=await page.evaluate(()=>motion);
      assert.ok(result.samples>20&&result.error<960&&result.reverse<2,JSON.stringify(result));
      await page.click('#btnPlay');
      await page.waitForFunction(()=>!viewerTest.S.playing);
      console.log('PASS continuous movement',nextTempo||135,result);
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
