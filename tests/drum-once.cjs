// 드럼 「AI 한 번에 모드」: 109마디 드럼 사진 → 드럼 파트 추가까지. 가짜 PC 도우미, 실제 구독·서버 사용 없음.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{
    const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));
    const run=async(plan)=>{
      await p.evaluate(plan=>{
        const {AT,S}=viewerTest;window.__added=null;window.sent=[];window.checks=[];window.tries={};window.pairs=[];window.plan=plan;
        window.keepOff=setInterval(()=>{if(window.UploadProof?.keep){UploadProof.keep.get=UploadProof.keep.cloud=async()=>null;clearInterval(keepOff);}},5);ProofLearning.pair=async(t,files,gp)=>{pairs.push([t,files.map(f=>[f.name,f.size]),gp.byteLength]);return {ok:true};};
        window.fetch0??=window.fetch;
        window.fetch=async(u,o)=>{
          if(!String(u).startsWith('http://127.0.0.1:47863/'))return fetch0(u,o);
          const ok={ok:true,model:'gpt-6.3-astra',session:'x',pairedReview:true,wholePages:!plan.old},body=JSON.parse(o.body);
          if(body.whole){sent.push({whole:body.whole,part:body.part,pages:body.images.length,keys:Object.keys(body).sort().join()});
            if(plan.fail&&sent.length===1)return Response.json({ok:false,error:'timeout'},{status:502});
            return Response.json({...ok,tempo:126,meters:[[1,4,4]],systems:null,bars:Array.from({length:110},(_,i)=>i===4?'?':i===5?'-':'1:36+49 5:38g 9:36+42 13:38r+42 15:50')});}
          if(!body.bars)return Response.json(ok);
          if(body.paired){checks.push(body.bars.length);if(body.bars.length>8)return Response.json({ok:false,error:'마디 수 오류'});
            return Response.json({...ok,bars:body.bars.map(({bar})=>{const n=tries[bar]=(tries[bar]||0)+1,bad=bar===20||bar===7&&n<2;return {bar,same:!bad,sure:!bad,reason:bad?'다름':'',edits:[]};})});}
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
      const once=p.locator('dialog.gpBrief[open] button[data-mode='+(plan.mode||'once')+']');await once.waitFor({timeout:20000});await p.waitForFunction(n=>document.querySelectorAll('dialog.gpBrief button[data-mode]').length>=4,0);   // 읽기 전에 먼저 묻는다
      if(process.env.SHOT&&!plan.fail)await p.screenshot({path:process.env.SHOT});
      await p.evaluate(()=>{window.heads=[];new MutationObserver(()=>document.querySelectorAll('dialog').forEach(d=>{const t=d.innerText;if(/자동 재검사/.test(t))heads.push(t.slice(0,80));})).observe(document.body,{childList:true,subtree:true,characterData:true});window.t0=performance.now();});
      await once.click();
      if(plan.mode){
        if(plan.mode==='step'){await p.waitForFunction(()=>checks.length>2,null,{timeout:60000});console.log('진행 창',await p.evaluate(()=>[document.querySelectorAll('.gpBrief .map span').length,document.querySelectorAll('.gpBrief .map .ok').length,document.querySelector('.gpBrief .overall').innerText,document.querySelector('.gpBrief .title').textContent]));
          if(process.env.SHOT)await p.screenshot({path:process.env.SHOT.replace('.png','_run.png')});}
        // 끝나면 마디마다 넘겨 보는 확인 창
        const yes=p.getByRole('button',{name:'검수한 드럼 파트 적용'});await yes.waitFor({timeout:120000});
        await p.getByRole('button',{name:'다음 ▶'}).first().click();
        if(process.env.SHOT)await p.screenshot({path:process.env.SHOT.replace('.png','_'+plan.mode+'.png')});
        await yes.click();
      }
      await p.waitForSelector('.drumOnce',{timeout:60000});
      return p.evaluate(()=>({checks,sent,pairs,added:__added,err:window.__err,note:document.querySelector('.drumOnce').innerText,heads,ms:Math.round(performance.now()-t0)}));
    };
    let r=await run({});const gp=p.waitForEvent('download');await p.locator('.drumOnce .getGp').click();const got=await gp;
    assert.match(got.suggestedFilename(),/\.gp$/);assert.equal(require('node:fs').readFileSync(await got.path()).toString('latin1',0,2),'PK');
    console.log(r.sent,r.pairs,r.added.bars.length,r.added.tempo,'\n'+r.note);
    console.log('걸린 시간',r.ms,'ms');assert.deepEqual(r.heads,[],'한 번에 모드에서는 재검사가 돌지 않는다');
    assert.deepEqual(r.sent,[{whole:'pages',part:'drum',pages:1,keys:'images,part,whole'}],'쪽 그림만 한 번 보낸다');
    assert.equal(r.added.bars.length,110,'마디 수는 AI가 센 대로');assert.equal(r.added.pending,false);assert.equal(r.added.tempo,126);
    const want='0:36 0:49 12:38 12:42 14:50 4:38 8:36 8:42',wantOnce=r.added.bars[0].split(' ').filter((x,k,a)=>a.indexOf(x)===k).join(' ');console.log('첫 마디',r.added.bars[0]);for(const t of want.split(' '))assert.ok(wantOnce.split(' ').includes(t),t);void'0:36 0:49 12:38 12:42 14:50 4:38 8:36 8:42';
    r.added.bars.forEach((t,i)=>{assert.equal(t.split(' ').filter((x,k,a)=>a.indexOf(x)===k).join(' '),i===4||i===5?'':wantOnce,(i+1)+'마디');});
    assert.match(r.note,/비워 둔 마디 · 5\n/);assert.match(r.note,/원본 1쪽을 통째로/);assert.equal(r.pairs.length,1);assert.ok(r.pairs[0][1][0][1]>1000);
    await p.locator('.drumOnce button').first().click();
    r=await run({mode:'fast'});console.log('빠른',r.sent,r.note);
    assert.deepEqual(r.sent.map(s=>s.empty),[false,false],'빠른 제작은 프로그램 초안을 같이 보낸다');assert.equal(r.added.bars.length,109);assert.equal(r.added.pending,false);assert.equal(r.pairs.length,0);assert.deepEqual(r.heads,[]);
    await p.locator('.drumOnce button').first().click();
    r=await run({mode:'step'});console.log('단계',r.sent.slice(0,4),r.checks.slice(0,6),r.note,r.ms+'ms');
    assert.ok(r.sent.every(s=>s.n<=12&&s.empty));assert.equal(r.sent[0].first,1);assert.equal(r.added.bars.length,109);
    assert.match(r.note,/일치한 마디 108 \/ 109/);assert.match(r.note,/다르다고 본 마디 · 20\n?/);
    await p.locator('.drumOnce button').first().click();
    r=await run({mode:'device'});console.log('엔진',r.sent,r.checks,r.note,r.ms+'ms');
    assert.deepEqual([r.sent,r.checks,r.pairs],[[],[],[]],'드럼 전용 엔진은 AI 를 부르지 않는다');assert.equal(r.added.bars.length,109);assert.match(r.note,/드럼 전용 엔진/);
    assert.deepEqual(errors,[]);
    console.log('PASS 드럼 다섯 가지 방식');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
