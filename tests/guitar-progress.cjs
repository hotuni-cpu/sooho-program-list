// 진행 창: 단계·전체 %·남은 시간이 실제 진행을 따라가는지, 진행 중 단추 자리와 창 높이가 바뀌지 않는지 확인한다.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const [name,w,h] of [['pc',1250,980],['phone',390,844]]){
 const page=await viewerPage(browser);await page.setViewportSize({width:w,height:h});
 await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
 await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
 await page.exposeFunction('shot',async n=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'-'+n+'.png'});});
 const rows=await page.evaluate(async()=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=100;
   const tex=Array.from({length:size},(_,i)=>':1 '+(i%9+1)+'.3');
   const bytes=new a.exporter.Gp7Exporter().export(a.importer.ScoreLoader.loadAlphaTex(' . '+tex.join(' | '),cfg),cfg);
   const canvas=document.createElement('canvas');canvas.width=900;canvas.height=280;
   const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,900,280);g.fillStyle='black';
   for(let i=0;i<9;i++)g.fillRect(170+i*37,130,6,7+i);
   const tab={bars:Array.from({length:size},(_,i)=>({at:{page:0,top:110,gap:14,left:140+i*2,edge:510+i*2,raw:16,n:1,timed:1,...(i%2?{}:{review:{reasons:['untimed']}})}}))};
   const rows=[],orig=window.fetch;let k=0;
   window.fetch=async(url,opt)=>{
     if(!url.startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body);
     const reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-2.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3'};
     if(b.whole){
       await new Promise(r=>setTimeout(r,1150));
       const d=document.querySelector('dialog.gpBrief'),q=s=>d.querySelector(s),box=s=>Math.round(q(s).getBoundingClientRect().top-d.getBoundingClientRect().top+(d.scrollTop||0));
       rows.push({step:[...d.querySelectorAll('.steps li')].findIndex(x=>x.className==='on')+1,pct:parseInt(q('.overall b').textContent),left:q('.overall span').textContent,
         held:[...d.querySelectorAll('.map .hold')].map(x=>+x.textContent),text:q('.current').textContent,clock:q('.clock').textContent,signal:q('.signal').textContent,meters:q('.meters').innerText.replace(/\s+/g,' '),
         height:d.scrollHeight,stop:box('button'),map:box('.map'),feed:box('.feed'),over:q('.current').scrollHeight>q('.current').clientHeight+1,wide:d.scrollWidth>d.clientWidth});
       await shot(++k);
       if(b.whole==='write')reply.bars=b.repair.map(x=>x[1]);
       else{reply.checked=b.images.map((_,i)=>i+1);reply.issues=k===6?[[3,'fret'],[5,'rhythm']]:[];}
       if(b.refine)reply.bars=[':1 11.3',':1 12.3'];
     }
     return {ok:true,status:200,json:async()=>reply};
   };
   const run=UploadProof.verify({a,bytes,tab,app:'viewer',jobTitle:'진행 창',part:'일렉기타 1',canvases:[canvas],current:()=>true});
   document.querySelector('dialog.gpBrief [data-mode=smart]').click();
   if(!await run)throw Error('not done');
   return rows;
 });
 for(const x of rows)console.log(name,JSON.stringify(x));
 assert.deepEqual([...new Set(rows.map(x=>x.step))].sort(),[1,3,4]);
 rows.forEach((x,i)=>{assert.ok(!i||x.pct>=rows[i-1].pct,'%가 뒤로 감');assert.match(x.left,/^남은 약 \d+(초|분)$/);assert.ok(!x.over&&!x.wide,'글이 잘림');});
 for(const k of ['map','feed','stop'])assert.equal(new Set(rows.map(x=>x[k])).size,1,k+' 자리가 움직임');
 assert.deepEqual(rows.find(x=>x.step===3).held,[],'견주기 전 마디를 고칠 마디로 표시');
 assert.deepEqual(rows.filter(x=>x.step===3)[1].held,[5,9]);
 assert.ok(rows[0].pct<15&&rows.at(-1).pct>80);
 await page.close();
 }
 console.log('진행 창 시험 통과');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
