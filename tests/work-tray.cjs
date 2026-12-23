// 오래 걸리는 창은 가운데 떠 있지 않고 진행바 오른쪽 단추로: 깜빡임, 눌러 보기·접기, 작업 중 연주, 끝나면 사라짐, 자리 안 밀림.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{for(const [w,h] of [[1250,820],[390,800]]){
    const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.setViewportSize({width:w,height:h});await p.waitForTimeout(700);
    await p.evaluate(()=>{
      const f0=window.fetch;window.hold=true;window.fetch=async(u,o)=>{if(!String(u).startsWith('http://127.0.0.1:47863/'))return f0(u,o);const body=JSON.parse(o.body||'{}'),ok={ok:true,model:'gpt-6.3-astra',session:'x',pairedReview:true,wholePages:true};
        if(!body.bars&&!body.whole)return Response.json(ok);while(hold)await new Promise(r=>setTimeout(r,50));if(body.whole)return Response.json({...ok,tempo:null,meters:[],systems:null,bars:Array(4).fill('1:36+49')});
        return Response.json({...ok,bars:body.bars.map(({bar})=>({bar,sure:true,edits:[{slot:1,ids:[36,49]}]}))});};
      window.keepOff=setInterval(()=>{if(window.UploadProof?.keep){UploadProof.keep.get=UploadProof.keep.cloud=async()=>null;clearInterval(keepOff);}},5);ProofLearning.pair=async()=>({ok:true});
    });
    const seat=()=>p.evaluate(()=>[...document.querySelectorAll('#timeline .seg, .transport button')].filter(e=>e.getClientRects().length).slice(0,14).map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width].map(Math.round);}));
    const before=await seat();
    const start=()=>p.evaluate(()=>{window.added=0;const {S}=viewerTest;window.job=(async()=>{
      const c=document.createElement('canvas');c.width=940;c.height=200;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,940,200);x.fillStyle='black';
      for(let j=0;j<5;j++)x.fillRect(20,86+10*j,900,1);for(let j=0;j<=4;j++)x.fillRect(20+j*225,86,1,41);
      for(let j=0;j<4;j++)for(let k=0;k<8;k++){const q=56+j*225+24*k;for(let t=-4;t<=4;t++){x.fillRect(q+t,80+t,1,3);x.fillRect(q+t,80-t,1,3);}if(k%2===0)x.fillRect(q-5,k%4?97:117,11,8);}
      const f=new File([await new Promise(r=>c.toBlob(r))],'드럼.png',{type:'image/png'});
      await S.convertToGp([f],false,{fresh:true,forceDrum:true,uploadPart:'드럼',part:async()=>{added++;return true;}});})();});
    await start();await p.locator('dialog.gpBrief[open] [data-mode=once]').click();
    await p.waitForFunction(()=>document.querySelector('#workTray')&&document.querySelector('dialog.gpBrief .work:not([hidden])'));await p.waitForTimeout(1300);
    const look=()=>p.evaluate(()=>{const t=document.querySelector('#workTray'),d=document.querySelector('dialog.gpBrief'),r=t?.getBoundingClientRect(),line=document.querySelector('#timeline'),seg=[...line.querySelectorAll('.seg')].at(-1).getBoundingClientRect();
      return {text:t?.textContent,cls:t?.className,anim:t&&getComputedStyle(t).animationName,shown:!!d?.getClientRects().length,modal:!!document.querySelector('dialog:modal'),in:t?.parentNode===line,gap:r&&Math.round(r.left-seg.right),right:r&&Math.round(innerWidth-r.right),w:r&&Math.round(r.width),fit:t&&t.scrollWidth<=t.clientWidth+1};});
    let s=await look();console.log(w,s);
    assert.equal(s.shown,false,'가운데 창이 떠 있지 않다');assert.equal(s.modal,false);assert.equal(s.in,true);assert.equal(s.anim,'workTray');assert.ok(s.gap>=0&&s.right>=0&&s.fit);
    assert.deepEqual(await seat(),before,'다른 단추 자리는 그대로');
    if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+w+'.png'});
    await p.locator('#workTray').click();s=await look();assert.equal(s.shown,true,'누르면 자세히');if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+w+'b.png'});
    await p.locator('dialog.gpBrief .tuck').click();assert.equal((await look()).shown,false);
    await p.locator('#workTray').click();await p.keyboard.press('Escape');assert.equal((await look()).shown,false,'Esc 는 접기');assert.ok(await p.evaluate(()=>!!document.querySelector('dialog.gpBrief[open]')),'일은 계속');
    await p.locator('#workTray').click();await p.mouse.click(5,h/2);assert.equal((await look()).shown,false,'바깥을 누르면 접기');
    // 작업 중에도 연주할 수 있고, 다 되어도 연주를 끊지 않는다
    await p.evaluate(()=>{viewerTest.S.playing=true;hold=false;});await p.waitForTimeout(1500);assert.equal(await p.evaluate(()=>added),0,'연주 중에는 붙이지 않는다');
    await p.evaluate(()=>{viewerTest.S.playing=false;});await p.waitForFunction(()=>added===1);await p.waitForTimeout(300);assert.equal(await p.evaluate(()=>!!document.querySelector('#workTray')),false,'끝나면 단추도 없어진다');
    await p.locator('.drumOnce button').first().click();
    // 중지, 오류
    await p.evaluate(()=>{hold=true;});await start();await p.locator('dialog.gpBrief[open] [data-mode=once]').click();await p.locator('#workTray.run').waitFor();await p.waitForTimeout(600);await p.locator('#workTray').click();await p.locator('dialog.gpBrief[open] .top button').first().click();await p.evaluate(()=>job);
    assert.equal(await p.evaluate(()=>!!document.querySelector('#workTray')||!!document.querySelector('dialog[open]')),false);
    await p.evaluate(()=>{window.fetch=async()=>Response.json({ok:false,error:'구독 사용량 확인'});});await start();await p.locator('dialog.gpBrief[open] [data-mode=once]').click();
    await p.locator('#workTray.need').waitFor({timeout:15000});s=await look();assert.equal(s.anim,'none');assert.match(s.text,/확인/);assert.equal(s.shown,false);
    assert.deepEqual(errors,[]);await p.close();
  }console.log('PASS 진행바 오른쪽 단추');}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
