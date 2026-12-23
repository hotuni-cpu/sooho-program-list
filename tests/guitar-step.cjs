// node tests/guitar-step.cjs — AI 단계 모드(12마디씩, 합격은 마디마다)와 AI 한 번에 모드. 실제 AI 와 서버는 부르지 않는다.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{for(const mode of ['plain','resume','meter','once','oncefail']){
  const page=await viewerPage(browser);page.on('pageerror',e=>console.log('오류',e.message));
  await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
  await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
  const r=await page.evaluate(async mode=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=30,off=[6,7],rest=[0],once=mode.startsWith('once');
   const load=b=>a.importer.ScoreLoader.loadScoreFromBytes(b,cfg).tracks[0].staves[0].bars;
   const quiet=i=>off.includes(i)||rest.includes(i);
   const bytes=TabGP.writeGp({title:'x',timeSig:[4,4],tuning:[40,45,50,55,59,64],instrument:'electric',
     bars:Array.from({length:size},(_,i)=>({beats:[{units:16,notes:quiet(i)?[]:[{string:3,fret:5,pitch:60}],rest:quiet(i)}]}))});
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);g.fillStyle='black';
   for(let i=0;i<8;i++)g.fillRect(170+i*35,130,6,7+i);
   const tab={bars:Array.from({length:size},(_,i)=>({at:off.includes(i)?{page:0,edge:300+i,raw:16,timed:1,n:1}:
     {page:0,top:110,gap:14,left:140+i*4,edge:510+i*4,raw:16,n:1,timed:1,printed:i+1}}))};
   localStorage.setItem('sooho.shKey','test');
   const args={a,bytes,tab,app:'viewer',jobTitle:'흔들리는 (기타1).pdf',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   args.originalId=await UploadProof.keepOriginal([new File(['%PDF-1 원본'],'흔들리는 (기타1).pdf',{type:'application/pdf'})],'일렉기타 1');
   const calls=[],puts=[],orig=window.fetch,tries={};let stopAt=mode==='resume'?13:0,down=0,snap,cut=0;const tops=new Set();
   const dlg=()=>document.querySelector('dialog.gpBrief[open]'),lamps=()=>[...dlg().querySelectorAll('.map span')].map(c=>c.className||'-');
   const spread=t=>t.split(', ').flatMap(x=>{const [p,q=p]=x.split('~').map(Number);return Array.from({length:q-p+1},(_,i)=>p+i);});
   window.fetch=async(url,opt)=>{
     if(String(url).includes('/r2/music-score/')){
       puts.push([decodeURIComponent(String(url).split('/').pop()),opt.body.length,new TextDecoder().decode(opt.body.slice(0,4)),opt.headers.Authorization]);
       return new Response('{}',{status:mode==='oncefail'?403:200});
     }
     if(!String(url).startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body),reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-3.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3',wholePages:true};
     if(b.whole==='pages'){
       calls.push([b.whole,b.images.map(x=>x.slice(0,16)),b.images.length,b.part]);if(calls.length===1)return {ok:false,status:200,json:async()=>({ok:false,error:'악보 전체 마디 번호 확인 실패'})};
       reply.tempo=90;reply.meters=[[1,4,4]];reply.systems=null;reply.bars=Array.from({length:31},(_,i)=>i===4?':4 7.3 7.3 7.3':i===8?':4 {{{':i===9?'?':':4 7.3 7.3 7.3 7.3');
     }else if(b.whole){
       const list=spread(dlg().querySelector('.current').textContent.match(/^([\d~, ]+)마디/)[1]);
       calls.push([b.whole,list,b.images.length]);tops.add(Math.round(dlg().querySelector('.map').offsetTop));
       if(stopAt&&list[0]>=stopAt){stopAt=0;dlg().querySelector('button').click();throw Error('stop');}
       if(!down){down=1;throw new TypeError('Failed to fetch');}
       const bars=list.map(n=>{
         const k=b.whole+n;tries[k]=(tries[k]||0)+1;
         return mode==='meter'?':4 7.3 7.3 7.3':(n===5&&(once||tries[k]===1))?':4 7.3 7.3 7.3':once&&n===9?':4 {{{':once&&n===10?'?':':4 7.3 7.3 7.3 7.3';});
       if(b.whole==='write'){
         // 15마디가 섞인 묶음은 형식 오류로 돌아온다 → 나눠서 다시 물어야 한다
         if(!once&&list.includes(15)&&list.length>1&&cut<9){cut++;return {ok:false,status:200,json:async()=>({ok:false,error:'전체 악보 마디 번호 또는 음표 형식 확인 실패'})};}
         reply.bars=[...Array(b.images.length-list.length).fill(':1 5.3'),...bars];
         if(b.refine)reply.reasons=list.map(()=>'다름');
       }else{
         reply.checked=list.map((_,i)=>i+1);
         reply.issues=list.flatMap((n,j)=>n===3&&(tries['c3']=(tries['c3']||0)+1)===1?[[j+1,'fret']]:n===20?[[j+1,'effect']]:[]);
         if(list.includes(30)&&!snap)snap=lamps();
       }
     }
     return {ok:true,status:200,json:async()=>reply};
   };
   const wait=async(f,n=900)=>{for(let j=0;j<n&&!f();j++)await new Promise(r=>setTimeout(r,50));return f();};
   const run=UploadProof.verify(args);await wait(()=>dlg());dlg().querySelector('[data-mode='+(once?'once':'step')+']').click();
   if(mode==='meter'){
     await wait(()=>dlg().querySelector('.signal').textContent==='적용 보류');
     const text=dlg().querySelector('.current').textContent;dlg().querySelector('button').click();await run;
     return {text,calls,puts};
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
   await wait(()=>document.querySelector('dialog.guitarContinue[open]'),200);
   const ask=[...document.querySelectorAll('dialog.guitarContinue[open]')].map(x=>x.innerText).join();
   return {calls,puts,first,snap,tops:[...tops],meta0,say:window.SAY,ask,gp:out.byteLength,got:load(out).map(b=>b.voices[0].beats.map(x=>x.notes[0]?.fret??'r').join(''))};
  },mode);
  const notes=(r.got||[]).join(' ');
  if(mode==='meter'){
    assert.match(r.text,/박자표/);assert.ok(r.calls.every(c=>c[1].every(n=>n<=14)),'첫 묶음에서 멈춤');assert.equal(r.puts.length,0);
  }else if(mode.startsWith('once')){
    assert.deepEqual(r.calls.map(c=>[c[0],c[2],c[3]]),Array(2).fill(['pages',1,'guitar']),'쪽 전체만 보낸다');
    const want=Array(31).fill('7777');want[4]='777';want[8]=want[9]='rrrr';
    assert.deepEqual(r.got,want,'마디 수까지 받은 그대로');
    assert.match(r.ask,/비워 둔 마디 · 9, 10/);assert.match(r.ask,/GP 파일 받기/);
    if(mode==='once'){
      assert.equal(r.puts.length,2);
      assert.match(r.puts[0][0],/^learnpair__unverified__\d{14}__흔들리는_\(기타1\)__original\.pdf$/);assert.equal(r.puts[0][2],'%PDF');
      assert.match(r.puts[1][0],/__ai\.gp$/);assert.equal(r.puts[1][1],r.gp,'붙인 것과 같은 파일');assert.equal(r.puts[1][3],'Bearer test');
    }else assert.match(r.ask,/올리지 못했습니다 · 이 기기는/);
  }else{
    assert.ok(r.calls.every(c=>c[1].length<=12&&c[2]<=13),'12마디까지만');
    assert.ok(r.calls.every(c=>!c[1].includes(7)&&!c[1].includes(8)),'원본에 없는 마디는 묻지 않음');
    assert.ok(r.calls.filter(c=>c[0]==='write').every(c=>!c[1].includes(1)),'쉬는 마디는 대조만');
    const firsts=[];for(const c of r.calls)for(const n of c[1])if(!firsts.includes(n))firsts.push(n);
    assert.deepEqual(firsts.filter(n=>n!==1),[...firsts].filter(n=>n!==1).sort((p,q)=>p-q),'번호 순서');
    const third=r.calls.filter(c=>c[0]==='check'&&c[1].includes(3)),two=r.calls.filter(c=>c[0]==='check'&&c[1].includes(2));
    assert.equal(third.length,2);assert.equal(two.length,1,'초록불은 다시 보내지 않음');
    assert.equal(r.tops.length,1,'자리가 밀리지 않음');
    assert.equal(r.snap.slice(0,26).filter((c,i)=>c!=='ok'&&i!==19).length,0);assert.equal(r.snap[19],'hold');assert.equal(r.snap[26],'now');
    const want=Array(30).fill('7777');want[0]=want[6]=want[7]='r';assert.deepEqual(r.got,want);
    assert.match(r.ask,/마디 · 20마디/);assert.equal(r.puts.length,0,'단계 모드는 원본을 올리지 않음');
    if(mode==='resume'){
      assert.equal(r.meta0.final,12+2);assert.match(r.say,/AI 단계 모드[\s\S]*초록불 14\/30마디/);
      assert.ok(r.calls.slice(r.first).every(c=>c[1].every(n=>n>12)),'끝낸 마디를 다시 묻지 않음');
    }
  }
  console.log(mode,'통과 ·',r.calls.length,'번 부름',notes.slice(0,60));
  await page.close();
 }console.log('PASS AI 단계 모드 · AI 한 번에 모드');}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
