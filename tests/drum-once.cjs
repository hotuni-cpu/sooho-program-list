// 드럼 「AI 한 번에 모드」: 109마디 드럼 사진 → 드럼 파트 추가까지. 가짜 PC 도우미, 실제 구독·서버 사용 없음.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{
    const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));
    const run=async(plan)=>{
      await p.evaluate(plan=>{
        const {AT,S}=viewerTest;window.__added=null;window.sent=[];window.pairs=[];window.plan=plan;
        ProofLearning.pair=async(t,files,gp)=>{pairs.push([t,files.map(f=>[f.name,f.size]),gp.byteLength]);return {ok:true};};
        window.fetch0??=window.fetch;
        window.fetch=async(u,o)=>{
          if(!String(u).startsWith('http://127.0.0.1:47863/'))return fetch0(u,o);
          const ok={ok:true,model:'gpt-6.3-astra',session:'x',pairedReview:true},body=JSON.parse(o.body);
          if(!body.bars)return Response.json(ok);
          // 실제 도우미의 입력 규칙
          if(body.bars.length>64||body.images.length!==Math.ceil(body.bars.length/8)||!body.images.every(x=>x.startsWith('data:image/jpeg;base64,')&&x.length<1400000))return Response.json({ok:false,error:'마디 수 오류'});
          sent.push({n:body.bars.length,first:body.bars[0].bar,empty:body.bars.every(r=>r.slots.every(s=>!s.length)),paired:!!body.paired});
          if(plan.fail&&sent.length===2)return Response.json({ok:false,error:'timeout'});
          return Response.json({...ok,bars:body.bars.map(({bar})=>bar===5?{bar,sure:false,edits:[]}:bar===6?{bar,sure:true,edits:[]}:
            {bar,sure:true,edits:[{slot:1,ids:[36,49]},{slot:5,ids:[38]},{slot:9,ids:[36,42]},{slot:13,ids:[38,42]},{slot:15,ids:[50]}]})});
        };
        window.__run=(async()=>{
          const c=document.createElement('canvas');c.width=940;c.height=28*130+60;const x=c.getContext('2d');
          x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';x.font='18px "Times New Roman"';x.fillText('= 126',23,47);
          for(let r=0;r<28;r++){const y=86+130*r,n=r===27?1:4;
            for(let j=0;j<5;j++)x.fillRect(20,y+10*j,225*n,1);for(let j=0;j<=n;j++)x.fillRect(20+j*225,y,1,41);
            for(let j=0;j<n;j++)for(let k=0;k<8;k++){const q=56+j*225+24*k;for(let t=-4;t<=4;t++){x.fillRect(q+t,y-6+t,1,3);x.fillRect(q+t,y-6-t,1,3);}if(k%2===0)x.fillRect(q-5,k%4?y+11:y+31,11,8);}}
          const f=new File([await new Promise(r=>c.toBlob(r,'image/png'))],'드럼.png',{type:'image/png'});
          await S.convertToGp([f],false,{fresh:true,forceDrum:true,uploadPart:'드럼',part:async(bytes,sum,name)=>{
            const s=AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(bytes),S.api.settings);
            window.__added={sum,name,pending:SoohoDrums.pendingDrums(s),tempo:s.tempo,bars:s.tracks[0].staves[0].bars.map(b=>b.voices.flatMap(v=>v.beats.flatMap(bt=>bt.notes.map(n=>(bt.displayStart/240)+':'+s.tracks[0].percussionArticulations[n.percussionArticulation].id))).sort().join(' '))};
            return true;}});
        })().catch(e=>{window.__err=e.message;});
      },plan);
      const once=p.locator('button[data-mode=once]');await once.waitFor({timeout:20000});   // 읽기 전에 먼저 묻는다
      if(process.env.SHOT&&!plan.fail)await p.screenshot({path:process.env.SHOT});
      await p.evaluate(()=>{window.heads=[];new MutationObserver(()=>document.querySelectorAll('dialog').forEach(d=>{const t=d.innerText;if(/재검사/.test(t))heads.push(t.slice(0,80));})).observe(document.body,{childList:true,subtree:true,characterData:true});window.t0=performance.now();});
      await once.click();
      await p.waitForSelector('.drumOnce',{timeout:60000});
      return p.evaluate(()=>({sent,pairs,added:__added,err:window.__err,note:document.querySelector('.drumOnce').innerText,heads,ms:Math.round(performance.now()-t0)}));
    };
    let r=await run({});
    console.log(r.sent,r.pairs,r.added.bars.length,r.added.tempo,'\n'+r.note);
    console.log('걸린 시간',r.ms,'ms');assert.deepEqual(r.heads,[],'한 번에 모드에서는 재검사가 돌지 않는다');
    assert.deepEqual(r.sent.map(s=>[s.n,s.first]),[[64,1],[45,65]]);
    assert.ok(r.sent.every(s=>s.empty&&!s.paired),'프로그램 판독을 힌트로 주지 않는다');
    assert.equal(r.added.bars.length,109);assert.equal(r.added.pending,false);assert.equal(r.added.tempo,126);
    const want='0:36 0:49 12:38 12:42 14:50 4:38 8:36 8:42';
    r.added.bars.forEach((t,i)=>{if(i===4)assert.ok(t&&t!==want,'확실하지 않은 마디는 프로그램이 읽은 대로');else assert.equal(t,i===5?'':want,(i+1)+'마디');});
    assert.match(r.note,/둔 마디 · 5\n/);assert.match(r.note,/한 곳 · 6\n/);assert.equal(r.pairs.length,1);assert.ok(r.pairs[0][1][0][1]>1000);
    await p.locator('.drumOnce button').click();
    // 두 번째 요청이 끊기면 받은 64마디는 다시 보내지 않고 나머지만 작게 나눈다
    r=await run({fail:true});assert.deepEqual(r.sent.map(s=>[s.n,s.first]),[[64,1],[45,65],[32,65],[13,97]]);assert.equal(r.added.bars.length,109);
    assert.deepEqual(errors,[]);
    console.log('PASS 드럼 AI 한 번에 모드');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
