// Isolated Chrome. No external audio, credentials or real song data.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);
    page.setDefaultTimeout(8000);
    const setup=async first=>page.evaluate(async first=>{
      const {AUX,lyricJobs}=viewerTest;
      const rate=StemEngine.SR, pcm=new Float32Array(4*rate);
      for(const t of [1,1.5,2,2.5]){
        for(let k=0;k<rate*.13;k++)pcm[Math.round(t*rate)+k]=.08*Math.sin(k*.11);
      }
      const bytes=new Uint8Array(44+2*pcm.length),v=new DataView(bytes.buffer);
      const str=(i,s)=>bytes.set(new TextEncoder().encode(s),i);
      str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data');
      for(const [i,n] of [[4,bytes.length-8],[16,16],[24,rate],[28,2*rate],[40,2*pcm.length]])v.setUint32(i,n,true);
      for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(i,n,true);
      for(let i=0;i<pcm.length;i++)v.setInt16(44+2*i,pcm[i]*32767,true);
      Object.assign(AUX,{bytes,name:'onsets.wav',dur:4});
      if(first){
        await StemEngine.save({name:AUX.name,size:bytes.length,dur:4},{vocals:[pcm,pcm]});
        lyricJobs().add('hold');
      }
      await __gpvTest.lyOpen();
      if(first){
        const ta=document.querySelector('#lySyncText');
        ta.value='1마디 [00:00.92] 다시 <00:01.42>다시\n2마디 [00:01.92] 다시 <00:02.42>다시';
        ta.dispatchEvent(new Event('input'));
        await __gpvTest.lyOpen();
      }
    },first);
    const times=()=>page.locator('#lyChips input.tm').evaluateAll(xs=>xs.map(x=>x.value));
    await setup(true);
    await page.waitForTimeout(450);
    assert.equal((await times())[0],'0:00.92');
    await page.evaluate(()=>viewerTest.lyricJobs().delete('hold'));
    await page.waitForFunction(()=>document.querySelector('#lyChips input.tm')?.value==='0:01.00');
    const corrected=await times();
    assert.deepEqual(corrected,['0:01.00','0:01.50','0:02.00','0:02.50']);
    await page.reload();
    await page.waitForFunction(()=>window.viewerTest?.S.layoutReady);
    await setup(false);
    assert.deepEqual(await times(),corrected);
    const log=await page.evaluate(async()=>{
      const panel=document.querySelector('#lySyncDlg'),seen=new Map();
      document.querySelector('#lyChips .ln-no').click();
      const end=performance.now()+3500;
      while(performance.now()<end&&seen.size<4){
        const el=document.querySelector('#lyChips input.lynow'),now=panel.__lineAudio?.currentTime;
        if(el&&now&&!seen.has(el.dataset.k))seen.set(el.dataset.k,now);
        await new Promise(done=>setTimeout(done,10));
      }
      return [...seen.values()];
    });
    assert.equal(log.length,4);
    log.forEach((time,i)=>assert.ok(Math.abs(time-(1+i*.5))<.15,JSON.stringify(log)));
    console.log('PASS queued vocal repair, stored times after reload and cursor transitions',log);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
