// 실제로 멈췄던 곡과 같은 조건으로 처음부터 끝까지: 100마디, 타브 없는 줄, 옮기지 못하는 마디, 문법이 틀린 마디, 여러 주법.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await viewerPage(browser);
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 const result=await page.evaluate(async()=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=100;
   const range=(p,q)=>Array.from({length:q-p+1},(_,i)=>p+i-1),off=new Set([...range(9,12),...range(37,40),...range(61,68)]);
   const load=b=>a.importer.ScoreLoader.loadScoreFromBytes(b,cfg).tracks[0].staves[0].bars;
   const styles=[':4 5.3{h} 7.3 5.3{sl} 7.3',':8 5.4{pm} 5.4{pm} 7.4 7.4 :2 9.3{v}',':2 12.2{b (0 4)} 12.2',':4 (5.3 7.2){bd} (5.3 7.2){bu} r x.4',':4 5.3{d} :8 7.3 :2 9.2',':8 3.2{tu 3} 5.2{tu 3} 7.2{tu 3} :4 8.2 :2 -.2',':8 5.1{gr h} :4 7.1 7.1 7.1 7.1',':2 (3.1 4.2 5.3){bd fermata medium} r'];
   const answer=i=>i===43?'?':styles[i%styles.length];
   const bytes=TabGP.writeGp({title:'x',timeSig:[4,4],tuning:[40,45,50,55,59,64],instrument:'electric',bars:Array.from({length:size},(_,i)=>({beats:off.has(i)?[{units:16,notes:[],rest:true}]:
     [{units:8,notes:[{string:3,fret:i%12,pitch:55+i%12}],rest:false},{units:8,notes:[{string:2,fret:3,pitch:53}],rest:false}]}))});
   const canvas=document.createElement('canvas');canvas.width=900;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,900,280);g.fillStyle='black';
   for(let i=0;i<9;i++)g.fillRect(170+i*37,130,6,7+i);
   const tab={bars:Array.from({length:size},(_,i)=>({at:off.has(i)?{page:0,edge:700,raw:16,timed:1,n:1}:{page:0,top:110,gap:14,left:140+i*2,edge:510+i*2,raw:16,n:2,timed:2}}))};
   const orig=window.fetch,calls=[];let next=[...Array(size).keys()].filter(i=>!off.has(i)),first=true;
   const shown=()=>[...document.querySelectorAll('dialog.gpBrief .map span')].flatMap((x,i)=>x.className==='now'?[i]:[]);
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(b.whole){
       const ids=shown(),n=b.images.length;calls.push([b.whole,n]);
       if(calls.length>80)throw Error('endless');
       if(ids.some(i=>off.has(i)))throw Error('쉬는 마디를 AI 로 보냄');
       if(b.whole==='write'){
         reply.bars=ids.map(i=>first&&i===6?':4 (5.3':answer(i));
         while(reply.bars.length<n)reply.bars.unshift(':1 5.3');
         if(ids.includes(6)&&b.syntax)first=false;
       }else{reply.checked=b.images.map((_,i)=>i+1);reply.issues=[];}
     }
     return {ok:true,status:200,json:async()=>reply};
   };
   const run=UploadProof.verify({a,bytes,tab,app:'viewer',multi:true,jobTitle:'곡',part:'일렉기타 1',canvases:[canvas],current:()=>true}),d=document.querySelector('dialog.gpBrief');
   d.querySelector('[data-mode=smart]').click();
   const out=await Promise.race([run,new Promise(r=>setTimeout(()=>r(null),90000))]);
   if(!out)return {fail:d.innerText.slice(-1800),calls};
   const got=load(out),was=load(bytes),R=UploadProof.row;
   const want=a.importer.ScoreLoader.loadAlphaTex(' . '+Array.from({length:size},(_,i)=>off.has(i)||i===43?':1 r':answer(i)).join(' | '),cfg).tracks[0].staves[0].bars;
   const wrong=got.flatMap((b,i)=>JSON.stringify(R(b))===JSON.stringify(R(off.has(i)||i===43?was[i]:want[i]))?[]:[i+1]);
   return {calls,wrong,count:got.length,note:document.querySelector('.guitarContinue')?.innerText};
 });
 console.log(JSON.stringify(result,null,0));
 assert.ok(!result.fail);assert.equal(result.count,100);assert.deepEqual(result.wrong,[]);assert.match(result.note,/둔 마디 · 44/);
 console.log('100마디 곡 전체 시험 통과');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
