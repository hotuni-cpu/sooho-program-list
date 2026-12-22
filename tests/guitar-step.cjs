// node tests/guitar-step.cjs — AI 한마디씩 모드: 번호 순서대로 한 마디씩, 통과하면 초록불, 끊겨도 그다음부터. 실제 AI 는 부르지 않는다.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{for(const mode of ['plain','resume','meter']){
  const page=await viewerPage(browser);page.on('pageerror',e=>console.log('오류',e.message));
  await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
  await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
  const r=await page.evaluate(async mode=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=12,off=[6,7],rest=[0];
   const load=b=>a.importer.ScoreLoader.loadScoreFromBytes(b,cfg).tracks[0].staves[0].bars;
   const quiet=i=>off.includes(i)||rest.includes(i);
   const bytes=TabGP.writeGp({title:'x',timeSig:[4,4],tuning:[40,45,50,55,59,64],instrument:'electric',
     bars:Array.from({length:size},(_,i)=>({beats:[{units:16,notes:quiet(i)?[]:[{string:3,fret:5,pitch:60}],rest:quiet(i)}]}))});
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);g.fillStyle='black';
   for(let i=0;i<8;i++)g.fillRect(170+i*35,130,6,7+i);
   const tab={bars:Array.from({length:size},(_,i)=>({at:off.includes(i)?{page:0,edge:300+i,raw:16,timed:1,n:1}:
     {page:0,top:110,gap:14,left:140+i*4,edge:510+i*4,raw:16,n:1,timed:1,printed:i+1}}))};
   const args={a,bytes,tab,app:'viewer',jobTitle:'한마디씩',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const calls=[],orig=window.fetch,tries={};let stopAt=mode==='resume'?5:0,down=0,maxImages=0;
   const dlg=()=>document.querySelector('dialog.gpBrief[open]'),lamps=()=>[...dlg().querySelectorAll('.map span')].map(c=>c.className||'-');
   let snap,tops=new Set();
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body),reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-3.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(b.whole){
       const n=+dlg().querySelector('.current').textContent.match(/^(\d+)마디/)[1],k=b.whole+n;
       tries[k]=(tries[k]||0)+1;calls.push([n,b.whole]);maxImages=Math.max(maxImages,b.images.length);
       tops.add(Math.round(dlg().querySelector('.map').offsetTop));
       if(stopAt===n){stopAt=0;dlg().querySelector('button').click();throw Error('stop');}
       if(n===4&&!down){down=1;throw new TypeError('Failed to fetch');}
       if(b.whole==='write'){
         const good=':4 7.3 7.3 7.3 7.3',bad=':4 7.3 7.3 7.3';
         const cur=mode==='meter'?bad:n===5&&tries[k]===1?bad:good;
         reply.bars=[...Array(b.images.length-1).fill(':1 5.3'),cur];
         if(b.refine)reply.reasons=['다름'];
       }else{
         reply.checked=[1];reply.issues=n===3&&tries[k]===1?[[1,'fret']]:n===9?[[1,'effect']]:[];
         if(n===10)snap=lamps();
       }
     }
     return {ok:true,json:async()=>reply};
   };
   const wait=async(f,n=900)=>{for(let j=0;j<n&&!f();j++)await new Promise(r=>setTimeout(r,50));return f();};
   const run=UploadProof.verify(args);dlg().querySelector('[data-mode=step]').click();
   if(mode==='meter'){
     await wait(()=>dlg().querySelector('.signal').textContent==='적용 보류');
     const text=dlg().querySelector('.current').textContent;dlg().querySelector('button').click();await run;
     return {text,first:calls.map(c=>c[0])};
   }
   let out=await run,first=calls.length,meta0=null;
   if(mode==='resume'){
     meta0=JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer'));
     if(out)throw Error('멈춘 것을 적용함');
     out=await new Promise((resolve,reject)=>{
       UploadProof.offerReview('viewer',async()=>a,async x=>{resolve(x);},()=>reject(Error('pick'))).catch(reject);
       wait(()=>document.querySelector('.guitarContinue [data-action=resume]')).then(b=>{window.SAY=b.closest('dialog').innerText;b.click();});
     });
   }
   await wait(()=>document.querySelector('dialog.guitarContinue[open]'),40);
   const ask=[...document.querySelectorAll('dialog.guitarContinue[open]')].map(x=>x.innerText).join();
   return {calls,first,maxImages,snap,tops:[...tops],meta0,say:window.SAY,ask,got:load(out).map(b=>b.voices[0].beats.map(x=>x.notes[0]?.fret??'r').join(''))};
  },mode);
  if(mode==='meter'){
    assert.match(r.text,/박자표/);assert.ok(Math.max(...r.first)<=5,'네 마디에서 멈춤');console.log('meter',r.text);
  }else{
    console.log(mode,JSON.stringify(r).slice(0,900));
    const order=r.calls.map(c=>c[0]),cut=order.lastIndexOf(12)+1,main=order.slice(0,cut);
    assert.deepEqual(main,[...main].sort((p,q)=>p-q),'번호 순서');
    assert.ok(!order.includes(7)&&!order.includes(8),'원본에 없는 마디는 묻지 않음');
    assert.deepEqual(r.calls.filter(c=>c[0]===1).map(c=>c[1]),['check'],'쉬는 마디는 대조만');
    assert.ok(order.slice(cut).every(n=>n===9),'두 번째는 보류한 마디만');
    assert.equal(r.maxImages,2);assert.equal(r.tops.length,1,'자리가 밀리지 않음');
    assert.equal(r.snap.join(' '),'ok ok ok ok ok ok ok ok hold now - -');
    assert.deepEqual(r.got,['r','7777','7777','7777','7777','7777','r','r','7777','7777','7777','7777']);
    assert.match(r.ask,/마디 · 9(?!\d)/);
    if(mode==='resume'){
      assert.equal(r.meta0.final,6);assert.match(r.say,/AI 한마디씩 모드[\s\S]*초록불 6\/12마디/);
      assert.ok(r.calls.slice(r.first).every(c=>c[0]>=5),'끝낸 마디를 다시 묻지 않음');
    }
  }
  await page.close();
 }console.log('PASS AI 한마디씩 모드');}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
