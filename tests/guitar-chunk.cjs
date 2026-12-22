// 긴 곡을 24마디씩 나눠 제작·대조하는지, 끊겨도 받은 데까지 남는지, 완성한 마디를 다시 보내지 않는지,
// 의견이 갈리거나 읽지 못한 마디에서 끝없이 되풀이하지 않고 끝나는지 확인한다. 실제 AI 는 부르지 않는다.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const mode of ['normal','shrink','resume','stubborn','unreadable','final','badbar','badfix']){
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async mode=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=['normal','shrink','resume','badbar'].includes(mode)?60:8;
   const load=b=>a.importer.ScoreLoader.loadScoreFromBytes(b,cfg).tracks[0].staves[0].bars;
   const tex=Array.from({length:size},(_,i)=>i===1?':4 (5.3 7.2) r 3.6{h} 5.6':i===2?':2 5.3{d} :8 7.1{pm} x.4':mode==='resume'&&i===40?':1 r':mode==='badbar'&&i===29?':1 22.6':':1 '+(i%9+1)+'.3');
   const bytes=new a.exporter.Gp7Exporter().export(a.importer.ScoreLoader.loadAlphaTex(' . '+tex.join(' | '),cfg),cfg);
   const canvas=document.createElement('canvas');canvas.width=900;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,900,280);g.fillStyle='black';
   for(let i=0;i<9;i++)g.fillRect(170+i*37,130,6,7+i);
   const tab={bars:Array.from({length:size},(_,i)=>({at:{page:0,top:110,gap:14,left:140+i*3,edge:510+i*3,raw:16,n:1,timed:1,review:{reasons:['untimed']}}}))};
   if(mode==='resume')tab.bars[40].at={page:0,edge:700,raw:16,n:1,timed:1};   // 타브 없는 줄이 섞인 곡
   const args={a,bytes,tab,app:'viewer',jobTitle:'나눠 보내기',part:'일렉기타 1',canvases:[canvas],current:()=>true};
   const calls=[],hints=[],seen=[],orig=window.fetch;let writes=0,stop=mode==='resume',finals=0;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,...(mode==='final'?{}:{guitarWhole:'TAB-3.3'})};
     if(b.whole){
       calls.push([b.whole,b.images.length]);
       if(mode==='resume'&&!stop)seen.push(document.querySelector('dialog.gpBrief[open] .meters').innerText.replace(/\s+/g,' '));
       if(calls.length>60)throw Error('endless');
       if(b.whole==='write'){
         // 옛 도우미: 한 마디라도 형식이 틀리면 묶음 전체를 거절한다. 30번째 마디(6번 줄 22프렛)를 그런 마디로 둔다.
         const reject={ok:false,status:400,json:async()=>({error:'전체 악보 마디 번호 또는 음표 형식 확인 실패'})};
         if(mode==='badbar'&&b.repair.some(x=>x[1]===':1 (22.6)'))return reject;
         if(mode==='badfix'&&(b.issues.length||b.refine))return reject;
         if(!b.refine&&!b.syntax){
           if(++writes>1&&mode==='shrink'&&b.images.length>13)return {ok:true,status:200,json:async()=>{throw Error('bad json')}};
           if(writes===2&&stop){document.querySelector('dialog.gpBrief[open] button').click();throw new DOMException('x','AbortError');}
           hints.push(...b.repair.map(x=>x[1]));
         }
         reply.bars=b.repair.map(x=>x[1]);
         if(mode==='badfix')reply.bars[6]='?';
         if(mode==='unreadable')reply.bars=b.images.length===1?['?']:reply.bars.map((t,i)=>i===6?'?':t);
         if(mode==='stubborn'&&!b.refine)reply.bars[4]=':1 12.3';
       }else{
         reply.checked=b.images.map((_,i)=>i+1);
         reply.issues=mode==='stubborn'?(b.images.length===1?[[1,'fret']]:[[5,'fret']]):[];
       }
     }else if(b.images){
       calls.push(['pair',b.ids]);
       reply.pages=b.ids.map(id=>{
         if(id===3&&calls.filter(c=>c[1].includes(3)).length===2)return {same:false,sure:true,beats:[[1,0,0,[[4,9,'']]]],reviewedBy:'gpt-6.3-astra'};
         return {same:true,sure:true,beats:[],reviewedBy:'gpt-6.3-astra'};
       });
     }
     return {ok:true,status:200,json:async()=>reply};
   };
   const wait=async f=>{for(let j=0;j<900&&!f();j++)await new Promise(r=>setTimeout(r,50));return f();};
   const run=UploadProof.verify(args),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode='+(mode==='final'?'engine':'smart')+']').click();
   let out=await run,first=0;
   if(mode==='resume'){
     if(out)throw Error('applied');
     stop=false;first=JSON.parse(localStorage.getItem('sooho.guitar.pending.v1.viewer')).first;
     out=await new Promise((resolve,reject)=>{
       UploadProof.offerReview('viewer',async()=>a,async b=>{resolve(b);},()=>reject(Error('pick'))).catch(reject);
       wait(()=>document.querySelector('.guitarContinue [data-action=resume]')).then(b=>b.click());
     });
   }
   const note=document.querySelector('.guitarContinue')?.innerText||'';
   const got=load(out),before=load(bytes);
   const same=got.map((b,i)=>JSON.stringify(UploadProof.row(b))===JSON.stringify(UploadProof.row(before[i])));
   return {seen,calls,note,first,changed:same.map((v,i)=>v?0:i+1).filter(Boolean),hint:hints.slice(0,3),fret:got[4].voices[0].beats[0].notes[0].fret};
 },mode);
 console.log(mode,JSON.stringify(result));
 const check=[['check',24],['check',24],['check',12]];
 if(mode==='normal'){
   // 자신 있게 읽은 것과 AI 가 같으면 끝. 이 시험은 모두 의심 표시라 대조까지 간다. 25·13 = 앞 마디 한 개 포함
   assert.deepEqual(result.calls,[['write',24],['write',25],['write',13],...check]);
   assert.deepEqual(result.hint.map(t=>t.replace(/[()]/g,'')),[':1 1.3',':4 5.3 7.2 :4 r :4 3.6{h} :4 5.6',':2 5.3{d} :8 7.1{pm} :8 x.4']);
 }
 // 세 번 못 받으면 12마디로 줄인다
 if(mode==='shrink')assert.deepEqual(result.calls,[['write',24],['write',25],['write',25],['write',25],['write',13],['write',13],['write',13],...check]);
 if(mode==='resume'){
   assert.equal(result.first,25);
   assert.deepEqual(result.calls,[['write',24],['write',25],['write',25],['write',12],['check',24],['check',24],['check',11]]);
   assert.deepEqual(result.seen.map(t=>+t.match(/1차 확인 (\d+)/)[1]),[25,49,60,60,60],'이어 할 때 받지 않은 마디를 받은 것으로 셈');
 }
 if(['normal','shrink','resume'].includes(mode)){assert.deepEqual(result.changed,[]);assert.equal(result.note,'');}
 if(mode==='stubborn'){assert.equal(result.fret,12);assert.deepEqual(result.changed,[5]);assert.match(result.note,/AI가 최종 결정한 마디 · 5/);
   assert.ok(result.calls.slice(2).every(c=>c[1]===1),'완성한 마디를 다시 보냄');}
 if(mode==='unreadable'){assert.deepEqual(result.changed,[]);assert.match(result.note,/프로그램이 읽은 대로 둔 마디 · 7/);}
 if(mode==='final'){
   const after=result.calls.slice(result.calls.findIndex((c,i)=>c[1].includes(3)&&i>1)+1).flatMap(c=>c[1]);
   assert.ok(after.filter(i=>i===1).length===0,'통과한 마디를 다시 검사');
 }
 if(mode==='badbar'){assert.deepEqual(result.changed,[]);assert.equal(result.note,'');assert.ok(result.calls.length<=14);}
 if(mode==='badfix'){assert.deepEqual(result.changed,[]);assert.match(result.note,/프로그램이 읽은 대로 둔 마디 · 7/);}
 await page.close();
 }
 console.log('나눠 보내기 시험 통과');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
