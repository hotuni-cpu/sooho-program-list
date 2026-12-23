// 7번: 드럼·타브·오선의 GP 를 1번과 같은 제작 방식 창으로 만든다. 가짜 PC 도우미, 실제 구독·서버 사용 없음.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const open=async()=>{
   const ctx=await b.newContext({serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));p.errors=errors;
   await p.route('**/*',r=>{
    const f=new URL(r.request().url()).pathname.slice(1);
    if(f==='capture7.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(root+'/'+f,'utf8').replace('window.__cap7 = S;','window.__cap7 = S;window.capT={reviewDrumPair,makeDrumGP,checkedStaff,checkedPart,staffDraft,loadAT,mk,sysCard:()=>{$("astraReview").disabled=$("drumGp").disabled=false;}};')});
    const file=path.join(root,f);
    if(/^[\w./-]+$/.test(f)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file,headers:{'access-control-allow-origin':'*'}});
    return r.abort();
   });
   await p.goto('https://test.invalid/capture7.html');
   await p.evaluate(()=>{
    window.sent=[];window.pairs=[];window.keyHits=0;
    ProofLearning.pair=async(t,files,gp)=>{pairs.push([t,files.length,gp.byteLength]);return {ok:true};};
    const real=window.fetch;
    window.fetch=async(u,o)=>{
     if(!String(u).startsWith('http://127.0.0.1:47863/'))return real(u,o);
     const body=JSON.parse(o.body||'{}'),ok={ok:true,model:'gpt-6.3-astra',session:'x',pairedReview:true,uploadProof:true,guitarEngine:'TAB-3.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3',wholeParts:['bass','vocal','keys'],wholePages:true};
     if(body.whole){sent.push(body.whole+':'+(body.part||''));if(body.whole==='pages'){window.pageImgs=body.images;ok.tempo=100;ok.meters=[[1,4,4]];ok.systems=[4,4,4];ok.bars=Array.from({length:12},()=>body.part==='drum'?'1:36+49 5:38 9:36+42 13:38+42':body.part==='bass'?':4 3.4 3.4 5.3 7.3':':4 c4 d4 f#4 r');}
      if(body.whole==='write')ok.bars=body.images.map(()=>body.part==='bass'?':4 3.4 3.4 5.3 7.3':':4 c4 d4 f#4 r');
      if(body.whole==='check'){ok.checked=body.images.map((_,j)=>j+1);ok.issues=[];}
      return Response.json(ok);}
     if(body.part&&body.images&&!body.bars){sent.push('score-review');return Response.json({...ok,pages:body.images.map(()=>'ok')});}
     if(!body.bars)return Response.json(ok);
     sent.push(body.paired?'pair':'read');
     if(body.paired)return Response.json({...ok,bars:body.bars.map(({bar})=>({bar,same:true,sure:true,reason:'',edits:[]}))});
     return Response.json({...ok,bars:body.bars.map(({bar})=>({bar,sure:true,edits:[{slot:1,ids:[36,49]},{slot:5,ids:[38]},{slot:9,ids:[36,42]},{slot:13,ids:[38,42]}]}))});
    };
    window.staffRow=(drum=true)=>{const c=capT.mk(940,130),x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,940,130);x.fillStyle='black';
     for(let j=0;j<5;j++)x.fillRect(20,50+10*j,900,1);for(let j=0;j<=4;j++)x.fillRect(20+j*225,50,1,41);
     for(let j=0;j<4;j++)for(let k=0;k<8;k++){const q=56+j*225+24*k;for(let t=-4;t<=4;t++){x.fillRect(q+t,44+t,1,3);x.fillRect(q+t,44-t,1,3);}if(k%2===0)x.fillRect(q-5,k%4?61:81,11,8);}
     return c;};
    window.drums=()=>{const S=__cap7;S.systems=[0,1,2].map(i=>({src:staffRow(),g:10,on:true,t:i*8}));S.fileName='시험(드럼).mp4';S.vdur=30;S.busy=false;S.fromUrl=false;S.lastRegion={drum:true};S.drumGP=null;S.finished=false;document.getElementById('title').value='시험';capT.sysCard();};
    window.gp=b=>{const s=alphaTab.importer.ScoreLoader.loadScoreFromBytes(b,new alphaTab.Settings());return [s.masterBars.length,s.tracks[0].staves[0].bars[0].voices.flatMap(v=>v.beats).flatMap(x=>x.notes).length];};
   });
   return p;
  };
  for(const mode of ['once','step','fast','smart','device']){
   const p=await open();
   await p.evaluate(()=>{drums();window.done=0;capT.reviewDrumPair().then(()=>done=1);});
   const pick=p.locator('dialog.gpBrief[open]');await pick.waitFor();
   assert.deepEqual(await pick.locator('[data-mode]:visible').evaluateAll(a=>a.map(x=>x.dataset.mode)),['fast','smart','step','once','device']);
   assert.equal(await p.evaluate(()=>sent.length),0,'방식을 고르기 전에는 AI 를 쓰지 않는다');
   await pick.locator('[data-mode='+mode+']').click();
   for(let i=0;i<600&&!await p.evaluate(()=>window.done);i++){
    const yes=p.getByText('확인하고 PDF + GP 만들기',{exact:true});if(await yes.count()&&await yes.isVisible())await yes.click();
    await p.waitForTimeout(100);
   }
   await p.waitForTimeout(500);
   const r=await p.evaluate(()=>({done,sent,pairs,out:__cap7.drumGP?.pdf&&[gp(__cap7.drumGP.bytes),__cap7.drumGP.pdf.length>1000],say:document.getElementById('drumStatus').textContent,dlg:document.querySelector('dialog[open]')?.innerText.slice(0,200)}));
   console.log('드럼',mode,JSON.stringify(r));
   assert.equal(r.done,1);assert.ok(r.out&&r.out[0][0]===12&&r.out[1]);assert.match(r.say,/12마디/);assert.ok(!r.sent.includes('score-review'));
   assert.equal(r.sent.length>0,mode!=='device');assert.equal(r.pairs.length,mode==='once'?1:0);
   if(mode==='once'||mode==='device'){
    // 받은 결과는 다시 묻지 않고 쓴다
    await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.n0=sent.length;window.done=0;capT.reviewDrumPair().then(()=>done=1);});
    await pick.waitFor();await pick.locator('.top button').first().click();await p.waitForFunction(()=>done);
    assert.match(await p.locator('#drumStatus').textContent(),/취소/);
    if(mode==='once'){
     await p.evaluate(()=>{window.done=0;capT.reviewDrumPair().then(()=>done=1);});await pick.waitFor();await pick.locator('[data-mode=once]').click();await p.locator('dialog.guitarContinue[open] [data-action=use]').click();await p.waitForFunction(()=>done);
     assert.equal(await p.evaluate(()=>sent.length-n0),0,'같은 악보는 AI 를 다시 부르지 않는다');
    }
   }
   if(mode!=='device')assert.ok((await p.evaluate(async()=>(await UploadProof.keep.list()).filter(r=>r.bytes&&r.proof?.answers.length===12).length))>=1,'7번 GP 도 보관함에');
   assert.deepEqual(p.errors,[]);await p.context().close();
  }
  // 드럼 → GP 단추
  {const p=await open();await p.evaluate(()=>drums());const dl=p.waitForEvent('download');await p.evaluate(()=>{capT.makeDrumGP(false);});
   const pick=p.locator('dialog.gpBrief[open]');await pick.waitFor();await pick.locator('[data-mode=once]').click();assert.equal(fs.readFileSync(await (await dl).path()).toString('ascii',0,2),'PK');console.log('드럼 → GP OK');await p.context().close();}
  // 보컬 오선·베이스 타브
  for(const part of ['보컬','건반','베이스']){
   const p=await open();
   const r=p.evaluate(async part=>{
    await capT.loadAT();const c=staffRow();
    if(part==='베이스'){
     const a=alphaTab,cfg=new a.Settings(),src=a.importer.ScoreLoader.loadAlphaTex('\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 . '+Array(4).fill(':4 3.4 3.4 5.3 5.3').join(' | '),cfg);
     const tab={tuning:[28,33,38,43],bars:[0,1,2,3].map(i=>({at:{page:0,top:50,gap:10,left:20+i*225,edge:245+i*225}}))};
     return gp(await capT.checkedPart(new a.exporter.Gp7Exporter().export(src,cfg),{tab,models:[],canvases:[c]},()=>true,[]));
    }
    NoteBeat.readAll=()=>({systems:[{top:50,bot:90,g:10,bars:[0,1,2,3].map(i=>({x0:20+i*225,x1:245+i*225,events:[{step:-6,units:8},{step:2,units:8}]}))}]});
    return gp((await capT.checkedStaff(part,[{src:c}],()=>true)).bytes);
   },part);
   const pick=p.locator('dialog.gpBrief[open]');await pick.waitFor();
   assert.deepEqual(await pick.locator('[data-mode]:visible').evaluateAll(a=>a.map(x=>x.dataset.mode)),['fast','smart','step','once']);
   await pick.locator('[data-mode=once]').click();
   const out=await r,calls=await p.evaluate(()=>sent);console.log(part,out,calls);
   assert.deepEqual(out,[12,part==='베이스'?4:3]);assert.deepEqual(calls,['pages:'+({보컬:'vocal',건반:'keys',베이스:'bass'})[part]]);assert.deepEqual(p.errors,[]);await p.context().close();
  }
  console.log('PASS 7번 네 가지 제작 방식');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
