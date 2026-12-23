// 드럼 학습: 적는 법이 다른 악보를 칸마다 견줘 배우고, 확실할 때만 쓰는지. 브라우저 한 장, 바깥 요청 없음.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{
  const b=await chromium.launch();
  try{
    const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.addScriptTag({path:require('node:path').join(__dirname,'../upload-proof.js')});
    const r=await p.evaluate(async()=>{
      const D=SoohoDrums,K='sooho.drum.learn.v1',out={};localStorage.removeItem(K);
      const bar=(hat,extra=[])=>Array.from({length:16},(_,k)=>k%2?[]:[hat,...(k%8===0?[36]:k%8===4?[38]:[]),...(k===6?extra:[])]);
      const song=(n,hat)=>{const m=D.draft('곡'+n);m.bars=Array.from({length:6},()=>bar(hat));m.pixels=[Promise.resolve('곡'+n)];return m;};
      const to=(m,map)=>m.bars.map(x=>x.map(s=>s.map(id=>map[id]??id)));
      let m=song(1,42);out.style=await D.learnDrums(m,to(m,{42:51}),'ai');out.one=D.learnedSwaps();
      await D.learnDrums(m,to(m,{42:51}),'ai');out.same=D.learnedSwaps();                 // 같은 곡을 두 번 해도 한 곡
      m=song(2,42);await D.learnDrums(m,to(m,{42:51}),'ai');out.two=D.learnedSwaps();
      const n=song(3,42);n.audit=[{ref:n.bars[0].map(s=>s.slice())}];D.applySwaps(n,out.two);
      out.applied=[n.bars[0][0],n.audit[0].ref[0],n.raw[0][0],D.compareReadings(n).label.includes('하이햇 자리 → 라이드')];
      await D.learnDrums(n,n.raw,'ai');out.against=D.learnedSwaps();                        // 반대로 나온 곡이 생기면 쓰지 않는다
      localStorage.removeItem(K);m=song(4,49);await D.learnDrums(m,to(m,{49:42}),'user',new Set([0,1,2]));out.user=D.learnedSwaps();
      await D.learnDrums(m,m.bars,'ai');out.keepUser=D.learnedSwaps();
      out.sign=D.swaps(D.slotEvidence(song(5,42).bars,to(song(5,42),{42:46})));             // 열기·닫기는 자리로 배우지 않는다
      const noisy=song(6,42),ans=to(noisy,{42:51});ans[0]=noisy.bars[0];ans[1]=noisy.bars[1];out.noisy=D.swaps(D.slotEvidence(noisy.bars,ans));
      localStorage.removeItem(K);
      // 반복 검수: 하이햇 자리를 라이드로 읽는 악보에서 곡 전체가 바뀌고 다시 대조해 끝난다
      const q=song(7,42);q.shared=true;q.mode='smart';q.preview=q.bars.map(()=>{const c=document.createElement('canvas');c.width=300;c.height=90;c.getContext('2d').fillRect(0,0,9,9);return c.toDataURL('image/jpeg');});
      q.audit=q.bars.map(x=>({tries:14,valid:14,agree:14,conflict:false,ref:x.map(s=>s.slice())}));
      out.rounds=0;const f0=window.fetch;
      window.fetch=async(u,o)=>{if(!String(u).startsWith('http://127.0.0.1:47863/'))return f0(u,o);const body=JSON.parse(o.body),ok={ok:true,model:'gpt-6.3-astra',session:'x',pairedReview:true};
        if(!body.bars)return Response.json(ok);out.rounds++;
        return Response.json({...ok,bars:body.bars.map(({bar,slots})=>{const edits=[];slots.forEach((s,k)=>{if(s.includes(42))edits.push({slot:k+1,ids:s.map(id=>id===42?51:id)});});return {bar,same:!edits.length,sure:true,reason:'라이드',edits};})});};
      const run=D.review(q,{forPart:true});
      out.loop=[await run,q.bars[0][0],D.partHold(q)];window.fetch=f0;
      return out;
    });
    console.log(JSON.stringify(r));
    assert.deepEqual(r.style,{42:51});assert.deepEqual(r.one,{});assert.deepEqual(r.same,{});assert.deepEqual(r.two,{42:51});
    assert.deepEqual(r.applied,[[51,36],[51,36],[42,36],true]);assert.deepEqual(r.against,{});
    assert.deepEqual(r.user,{49:42});assert.deepEqual(r.keepUser,{49:42});assert.deepEqual(r.sign,{});assert.deepEqual(r.noisy,{});
    assert.deepEqual(r.loop,[true,[51,36],'']);assert.equal(r.rounds,2);assert.deepEqual(errors,[]);
    console.log('PASS 드럼 학습');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
