// 드럼: 한 번 만든 AI 결과는 보관했다가 같은 원본이면 꺼내기만 한다. 중간에 멈춘 것은 받은 마디 다음부터. 전에 학습 보관함에 올린 것도 찾는다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const b=await chromium.launch();try{
  const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(60000);await p.waitForTimeout(700);
  await p.evaluate(()=>{
    window.asked=[];window.failFrom=0;window.cloud={};window.hits=0;const f0=window.fetch;localStorage.setItem('sooho.shKey','test');
    window.fetch=async(u,o)=>{u=String(u);
      if(u.includes('/r2/music-score')){hits++;const q=u.split('/r2/music-score')[1];
        if(q.startsWith('?'))return Response.json({items:Object.entries(cloud).map(([name,d])=>({name,size:d.byteLength})),cursor:null});
        return new Response(cloud[decodeURIComponent(q.slice(1))]);}
      if(!u.startsWith('http://127.0.0.1:47863/'))return f0(u,o);
      const body=JSON.parse(o.body||'{}'),ok={ok:true,model:'gpt-6.3-astra',session:'x',pairedReview:true,wholePages:true};if(body.whole){asked.push(Array.from({length:body.images.length*4},(_,i)=>i+1));return Response.json({...ok,tempo:100,meters:[],systems:null,bars:asked.at(-1).map(i=>'1:36+49 '+(5+i%4)+':38')});}if(!body.bars)return Response.json(ok);
      if(failFrom&&asked.length>=failFrom)return Response.json({ok:false,error:'구독 사용량 확인'},{status:400});
      asked.push(body.bars.map(b=>b.bar));return Response.json({...ok,bars:body.bars.map(({bar})=>({bar,sure:true,edits:[{slot:1,ids:[36,49]},{slot:5+bar%4,ids:[38]}]}))});};
    ProofLearning.pair=async()=>({ok:true});
    window.make=async(seed,lines=18)=>Promise.all(Array.from({length:lines},async(_,n)=>{const c=document.createElement('canvas');c.width=940;c.height=200;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,940,200);x.fillStyle='black';
      for(let j=0;j<5;j++)x.fillRect(20,86+10*j,900,1);for(let j=0;j<=4;j++)x.fillRect(20+j*225,86,1,41);
      for(let j=0;j<4;j++)for(let k=0;k<8;k++){const q=56+j*225+24*k;for(let t=-4;t<=4;t++){x.fillRect(q+t,80+t,1,3);x.fillRect(q+t,80-t,1,3);}if(k%2===0)x.fillRect(q-5,(k+n+seed)%4?97:117,11,8);}
      return new File([await new Promise(r=>c.toBlob(r))],'드럼'+seed+'-'+n+'.png',{type:'image/png'});}));
    window.go=(files)=>{window.got=[];window.job=viewerTest.S.convertToGp(files,false,{fresh:true,forceDrum:true,uploadPart:'드럼',part:async bytes=>{got.push(new Uint8Array(bytes));return true;}});};
  });
  const pick=async(use=true,mode='once')=>{const d=p.locator('dialog.gpBrief[open]');await d.locator('[data-mode='+mode+']').waitFor();if(!use)await d.locator('.resume input').uncheck();await d.locator('[data-mode='+mode+']').click();};
  const use=async(how='use')=>{const q=p.locator('dialog.guitarContinue[open] [data-action='+how+']');await q.waitFor();await q.click();};
  const end=async()=>{const yes=p.getByRole('button',{name:'검수한 드럼 파트 적용'});for(let i=0;i<400&&!await p.evaluate(()=>got.length===1);i++){if(await yes.count()&&await yes.isVisible())await yes.click();await p.waitForTimeout(100);}await p.waitForFunction(()=>got.length===1);await p.evaluate(()=>job);await p.evaluate(()=>document.querySelector('.drumOnce button')?.click());return p.evaluate(async()=>({asked:asked.splice(0),hits,gp:await UploadProof.keep.text(JSON.stringify(viewerTest.AT.importer.ScoreLoader.loadScoreFromBytes(got[0],new viewerTest.AT.Settings()).tracks[0].staves[0].bars.map(b=>b.voices.map(v=>v.beats.map(x=>x.notes.map(n=>n.percussionArticulation))))))}));};
  // 1. 두 번째 묶음에서 끊기고 중지 → 다시 하면 받은 64마디는 묻지 않는다
  await p.evaluate(async()=>{window.A=await make(1);failFrom=1;go(A);});await pick(true,'fast');await p.locator('#workTray.need').waitFor();await p.locator('#workTray').click();await p.locator('dialog.gpBrief[open] .top button').first().click();await p.evaluate(()=>job);
  assert.deepEqual(await p.evaluate(()=>asked.splice(0).map(x=>x.length)),[64]);
  await p.evaluate(()=>{failFrom=0;go(A);});await pick(true,'fast');const one=await end();console.log('이어 받기',one.asked.map(x=>x[0]+'~'+x.at(-1)));assert.deepEqual(one.asked.map(x=>[x[0],x.length]),[[65,8]]);
  // 2. 같은 원본(이름만 다름): AI 도 읽기도 없이 바로
  await p.evaluate(()=>{window.B=A.map((f,i)=>new File([f],'다른이름'+i+'.png',{type:f.type}));window.reads=0;const f=SoohoDrums.files;SoohoDrums.files=(...a)=>{reads++;return f(...a);};window.t0=performance.now();go(B);});await pick(true,'fast');await use();const two=await end();
  assert.deepEqual(two.asked,[]);assert.equal(await p.evaluate(()=>reads),0);assert.equal(two.gp,one.gp);console.log('꺼내기만',await p.evaluate(()=>Math.round(performance.now()-t0)),'ms');
  // 3. 다른 악보는 새로, 끄면 새로
  await p.evaluate(async()=>{window.C=await make(2,2);go(C);});await pick();const three=await end();assert.deepEqual(three.asked.map(x=>x.length),[8]);
  await p.evaluate(()=>go(A));await pick(false);const four=await end();assert.equal(four.asked.flat().length,72);
  // 4. 「한 번에」는 새 방식(쪽을 통째로)으로 만든 것만 꺼낸다. 전에 마디로 잘라 만든 결과는 쓰지 않고 새로 만든다
  await p.evaluate(async()=>{window.D=await make(3,2);window.E=await make(4,2);go(D);});await pick();const five=await end();assert.equal(five.asked.flat().length,8);
  await p.evaluate(()=>go(D));await pick();await use();const six=await end();assert.deepEqual([six.asked,six.gp],[[],five.gp]);
  await p.evaluate(()=>go(E));await pick();assert.equal((await end()).asked.flat().length,8);
  // 5. 「AI로 새로 만들기」를 고르면 새로 부르고, 창을 닫으면 아무것도 하지 않는다
  await p.evaluate(()=>go(A));await pick();await use('new');assert.equal((await end()).asked.flat().length,72);
  await p.evaluate(()=>go(A));await pick();await p.locator('dialog.guitarContinue[open]').waitFor();await p.keyboard.press('Escape');await p.evaluate(()=>job);assert.deepEqual(await p.evaluate(()=>[got.length,asked.length]),[0,0]);
  // 6. 메인 메뉴 「AI가 만든 GP 받기」: GP, AI 답만으로 만든 GP, 답 원본
  await p.locator('#btnAiGp').click();const list=p.locator('dialog.aiFiles[open]');await list.waitFor();
  const text=await list.innerText();console.log(text.slice(0,420).replace(/\n+/g,' / '));assert.match(text,/AI가 답한 마디 72 \/ 72 · 아스트라 6\.3/);
  const fs=require('node:fs'),card=list.locator('section').first(),grab=async name=>{const w=p.waitForEvent('download');await card.getByRole('button',{name}).click();return fs.readFileSync(await (await w).path());};
  const main=await grab('GP 받기'),only=await grab('AI 답만으로 만든 GP'),txt=(await grab('AI 답 원본 받기')).toString('utf8');
  const bars=async b=>p.evaluate(a=>viewerTest.AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(a),new viewerTest.AT.Settings()).tracks[0].staves[0].bars.map(b=>b.voices.flatMap(v=>v.beats).reduce((n,x)=>n+x.notes.length,0)),[...b]);
  const [m1,m2]=[await bars(main),await bars(only)];assert.equal(m1.length,72);assert.deepEqual(m2,m1);
  assert.match(txt,/1마디 · 1칸 킥\+크래시/);assert.match(txt,/받은 그대로/);console.log(txt.split('\r\n').slice(0,5).join(' / '));
  assert.deepEqual(errors,[]);console.log('PASS 같은 악보는 꺼내기만');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
