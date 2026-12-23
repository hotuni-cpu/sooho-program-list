// 드럼 싱크: 음원과 안 맞는 마디가 있어도 끝나고 추천하는지, AI 는 단추를 누를 때만 부르는지, 되돌리기 두 가지.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{
    const p=await viewerPage(b,false,async page=>{await page.context().addInitScript(()=>Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140'}));},'https://hotuni-cpu.github.io');
    const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(60000);
    await p.evaluate(()=>{
      const {S,AT,openFiles}=viewerTest,N=24,m=SoohoDrums.draft('곡');m.shared=true;m.mode='once';m.once={mode:'once',kept:[],blank:[]};
      m.bars=Array.from({length:N},(_,i)=>Array.from({length:16},(_,k)=>k%2?[]:[42,...(k===0||k===(i%3?10:6)?[36]:k%8===4?[38]:[])]));
      window.calls=0;const f0=window.fetch;window.fetch=async(u,o)=>{if(!String(u).startsWith('http://127.0.0.1:47863/'))return f0(u,o);calls++;const body=JSON.parse(o.body||'{}');
        return Response.json(String(u).endsWith('/status')?{ok:true,model:'gpt-6.3-astra',session:'x',sync:true,drumTiming:true}:{ok:true,model:'gpt-6.3-astra',checked:body.timing.map(r=>r[0]),retry:[body.timing[2][0]]});};
      openFiles([new File([SoohoDrums.toGP(m,AT)],'곡(드럼).gp')]);
    });
    await p.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound);await p.waitForTimeout(400);
    await p.evaluate(()=>{
      const {S,AUX,auxScoreTimes,Core}=viewerTest,T=auxScoreTimes(S.score,0),sr=22050,x=new Float32Array(sr*54);
      // 12·15·16·24마디에는 드럼 소리가 없다 → 어떤 조건에서도 통과하지 못한다
      for(const n of T.notes){const i=Math.floor(n.t/2+1e-6);if([11,14,15,23].includes(i))continue;const a=Math.round((1.5+n.t)*sr);for(let k=0;k<700;k++)x[a+k]+=.5*Math.sin((n.p===36?.02:.6)*k)*Math.exp(-k/160);}
      const w=new Uint8Array(44+x.length*2),d=new DataView(w.buffer),s=(o,t)=>[...t].forEach((c,i)=>w[o+i]=c.charCodeAt(0));s(0,'RIFF');d.setUint32(4,w.length-8,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,x.length*2,true);x.forEach((v,i)=>d.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*30000,true));
      const pts=Array.from({length:25},(_,i)=>+(1.9+i*2).toFixed(3));
      Object.assign(AUX,{bytes:w,name:'a.wav',type:'audio/wav',fromVideo:false,stemKey:'',sync:{pts,off:pts[0],bpm:120,scoreBpm:120,nudge:0,shifts:[],refined:1,keep:true,method:'dtw'}});
    });
    await p.locator('#btnAudio, button:has-text("음원연결")').first().click();await p.waitForSelector('[data-a="syncprev"]',{state:'attached'});await p.waitForTimeout(500);
    const state=()=>p.evaluate(()=>{const y=viewerTest.AUX.sync;return {pts:(y.drumParts?.[0]?.pts||y.pts).map(v=>+v.toFixed(2)),status:document.querySelector('#astraSyncStatus').textContent,calls,dialog:!!document.querySelector('dialog[open]')};});
    const click=a=>p.evaluate(a=>document.querySelector('[data-a="'+a+'"]').click(),a);
    const idle=()=>p.waitForFunction(()=>!viewerTest.AUX.busy);
    const seen=await p.evaluate(()=>['syncgo','syncai','algolist','syncprev','syncundo'].map(a=>{const b=document.querySelector('[data-a="'+a+'"]');return [b.textContent,b.disabled,!!b.offsetParent];}));console.log(seen);
    if(process.env.SHOT)await p.screenshot({path:process.env.SHOT});
    const first=await state();
    await p.evaluate(()=>{const {S,el}=viewerTest;localStorage.setItem('gpv.myInst','드럼');});
    let t=Date.now();await click('drum-audit');await p.waitForTimeout(300);await idle();
    const local=await state();console.log('프로그램',Date.now()-t,'ms',local.status);
    assert.equal(local.calls,0,'평소에는 AI 를 부르지 않는다');assert.equal(local.dialog,false);assert.match(local.status,/들어 볼 마디/);
    for(const k of [0,5,13,20])assert.ok(Math.abs(local.pts[k]-(1.5+2*k))<.06,k+'마디 '+local.pts[k]);
    for(const k of [11,12,14,15,16,24])assert.ok(Math.abs(local.pts[k]-(1.5+2*k))<.12,'소리 없는 '+k+' '+local.pts[k]);
    assert.ok(Date.now()-t<60000);
    // 직전 싱크
    await p.waitForTimeout(1600);await click('syncprev');await p.waitForTimeout(500);assert.deepEqual((await state()).pts,first.pts,'직전 싱크로');
    await click('syncprev');await p.waitForTimeout(300);assert.deepEqual((await state()).pts,first.pts,'더 없으면 그대로');
    // 완료해 둔 싱크와 직전 싱크는 다르다
    await click('drum-audit');await p.waitForTimeout(300);await idle();const good=await state();await click('syncok');await p.waitForTimeout(900);
    await p.waitForTimeout(1600);
    for(const d of [.3,.6]){await p.evaluate(d=>{const {AUX}=viewerTest;const q=AUX.sync.drumParts?AUX.sync.drumParts[0].pts:AUX.sync.pts,n=q.map(v=>v+d);AUX.sync={...AUX.sync,...(AUX.sync.drumParts?{drumParts:{0:{...AUX.sync.drumParts[0],pts:n}}}:{pts:n,off:n[0]})};viewerTest.auxSave();},d);await p.waitForTimeout(1700);}
    const far=await state();await click('syncprev');await p.waitForTimeout(400);const one=await state();
    assert.ok(Math.abs(far.pts[0]-one.pts[0]-.6)<.02,'한 단계만');assert.ok(Math.abs(one.pts[0]-good.pts[0]-.3)<.02);
    await click('syncundo');await p.waitForTimeout(900);assert.deepEqual((await state()).pts,good.pts,'완료한 싱크로 바로');
    // AI 단추: 누를 때만, 두 번까지만 묻고 끝난다
    const ai=await p.evaluate(()=>document.querySelector('[data-a="syncai"]').disabled);
    if(ai)console.log('AI 단추: 전체 파트에서는 꺼짐');
    await p.evaluate(()=>{const c=document.querySelector('#astraSyncOn');c.disabled=false;document.querySelector('[data-a="syncai"]').disabled=false;});
    t=Date.now();await click('syncai');await p.waitForTimeout(300);await idle();const asked=await state();console.log('AI',asked.calls,'번',Date.now()-t,'ms',asked.status);
    assert.equal(asked.calls,4,"AI 는 두 번까지만");assert.equal(await p.evaluate(()=>document.querySelector('#astraSyncOn').checked),false);assert.equal(asked.dialog,false);
    assert.deepEqual(errors,[]);console.log('PASS 드럼 싱크 끝나는 재검사, 되돌리기 두 가지');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
