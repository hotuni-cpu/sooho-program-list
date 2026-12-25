const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage();
 const origin='http://127.0.0.1:47777';
 const html=fs.readFileSync('capture7.html','utf8')
  .replace('var S = { vw:0','var S = window.testState = { vw:0')
  .replace('function directMode(){','window.selectRadio=setRadio;window.joinTest={doStitch,applyOpts,optsNow,detectStaves};function directMode(){')
  .replace('function layout(o){','function layout(o){window.layouts++;')
  .replace('var count = pages.length;', 'window.printRatio=pages[0].items[0].h/pages[0].items[0].im.height;var count = pages.length;')
  .replace('window.__cap7 = S;',`window.__cap7 = S;window.checkRows=runEngrave;
   window.resetJoin=clearAfterCapture;
   window.blankEnhancement=()=>{enhanceLine=src=>{
     const c=mk(src.width*2,src.height*2),x=c.getContext('2d');
     x.fillStyle='white';x.fillRect(0,0,c.width,c.height);return c;
   }};
   window.holdJoin=()=>{const normal=checkJoins;checkJoins=()=>new Promise(resolve=>{
     checkJoins=normal;window.releaseCheck=()=>resolve(1);
   });};
   aiUpAll=async list=>list.map(src=>{const c=mk(src.width*2,src.height*2);c.getContext('2d').fillRect(0,0,c.width,c.height);return c;});`)
  .replace('async function aiUpAll(list){','async function aiUpAll(list){window.up++;return [];');
 page.on('pageerror',e=>console.error(e.message));
 await page.routeWebSocket('**/*',s=>s.close());
 await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin===origin && u.pathname==='/capture7.html')return r.fulfill({contentType:'text/html',body:html});
   if(u.origin===origin && u.pathname==='/capture7-core.js')return r.fulfill({path:'capture7-core.js'});
   return r.abort();
 });
 await page.goto(origin+'/capture7.html');
 assert.equal(await page.locator('#stitchBtn + #joinedGp').isVisible(),true);
 assert.equal(await page.locator('#joinedGp').isDisabled(),true);
 const result=await page.evaluate(async()=>{
   window.layouts=window.up=0;
   const S=testState;
   S.requestedPart=+document.querySelector('input[name=guitar]:checked').value;
   S.systems=Array.from({length:12},(_,i)=>{
     const src=document.createElement('canvas');src.width=1100;src.height=135;
     const ctx=src.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1100,135);
     ctx.fillStyle='black';for(let j=0;j<6;j++)ctx.fillRect(0,30+j*10,1100,1);
     ctx.fillText(String(i),30,50);
     return {src,on:i!==5,g:10,flow:false};
   });
   selectRadio('bars','raw');selectRadio('draw','cap');
   const btn=document.getElementById('finishBtn');btn.disabled=false;
   const t=performance.now();btn.click();
   while(btn.disabled && performance.now()-t<5000)await new Promise(requestAnimationFrame);
   const chosen=S.systems.filter(x=>x.on);
   return {ms:Math.round(performance.now()-t),layouts,up,pages:S.pages.length,
    pdf:!document.getElementById('pdf').disabled,
    same:S.lines?.length===11 && S.lines.every((x,i)=>x.src===chosen[i].src)};
 });
 console.log(result);
 assert.ok(result.pages>0 && result.pdf && result.same);
 assert.equal(result.layouts,1);assert.equal(result.up,0);
 await page.addScriptTag({path:'score-v3.js'});
 const layouts=await page.evaluate(()=>{
   const {detectStaves}=joinTest;
   const choice=()=>document.querySelector('input[name=staves]:checked').value;
   detectStaves([{lines:11}]);
   const pair=choice();
   detectStaves([{src:testState.systems[0].src}]);
   const single=choice();
   detectStaves([{lines:11}]);
   document.querySelector('input[name=staves][value="1"]').click();
   detectStaves([{lines:11}]);
   return [pair,single,choice()];
 });
 assert.deepEqual(layouts,['2','1','1']);
 const joins=await page.evaluate(()=>{
   const S=testState,{doStitch,applyOpts,optsNow}=joinTest;
   function frame(start,labels,dy=0){
     const src=document.createElement('canvas');src.width=840;src.height=240;
     const x=src.getContext('2d');x.fillStyle='white';x.fillRect(0,0,840,240);
     x.translate(0,dy);
     x.fillStyle='#aaa';
     for(let k=0;k<5;k++)x.fillRect(0,65+10*k,840,1);
     for(let k=0;k<6;k++)x.fillRect(0,145+13*k,840,1);
     for(let i=0;i<6;i++){
       const u=28+i*140,n=start+i;
       x.fillStyle='#111';x.fillRect(u,65,2,41);x.fillRect(u,145,2,66);
       x.font='12px Arial';x.fillText(String(labels+i),u-3,61);
       x.font='bold 16px Arial';x.fillText(['Em','C','G','B7','D'][n%5],u+20,21);
       for(let j=0;j<3;j++){
         x.fillRect(u+22+j*31,70+(n+j)%5*7,10,7);
         x.fillText(String((n+j)%9),u+22+j*31,164+j*13);
       }
     }
     return {src,on:true,g:10,flow:false};
   }
   function run(list){
     S.systems=list;doStitch();
     return [S.stitchInfo.joins,S.stitchInfo.dupes||0,S.strips.map(f=>f.w),optsNow().stitch];
   }
   const a=frame(3,3),b=frame(6,6,2),c=frame(9,9);
   applyOpts({stitch:'off'});
   const auto=run([a,b,c]),same=run([a,a]),repeated=run([a,frame(3,4)]);
   const unknown=frame(3,3);
   unknown.src.getContext('2d').clearRect(0,40,840,24);
   const unnumbered=run([unknown,unknown]);
   selectRadio('stitch','off');const manual=run([a,b]);
   return {auto,same,repeated,manual,unnumbered};
 });
 console.log(joins);
 assert.deepEqual(joins.auto,[2,0,[1680],'auto']);
 assert.deepEqual(joins.same,[0,1,[840],'auto']);
 assert.deepEqual(joins.repeated,[0,0,[840,840],'auto']);
 assert.deepEqual(joins.unnumbered,[0,0,[840,840],'auto']);
 assert.deepEqual(joins.manual,[0,0,[840,840],'off']);
 const preview=await page.evaluate(async()=>{
   const S=testState,btn=document.getElementById('stitchBtn'),c=document.createElement('canvas');
   c.width=1200;c.height=496;
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1200,496);
   ctx.fillStyle='black';ctx.fillRect(0,100,1200,1);
   S.systems=[{src:c,on:false,g:12}];resetJoin();const empty=btn.disabled;
   S.systems[0].on=true;resetJoin();selectRadio('stitch','auto');holdJoin();btn.click();
   for(let i=0;i<100&&!window.releaseCheck;i++)await new Promise(r=>setTimeout(r,10));
   const first=S.longs[0],ready=!btn.disabled;
   btn.click();
   for(let i=0;i<100&&btn.disabled;i++)await new Promise(r=>setTimeout(r,10));
   const second=S.longs[0];releaseCheck();await new Promise(r=>setTimeout(r,70));
   return [empty,ready,first!==second,S.longs[0]===second,!btn.disabled,second.offsetWidth,second.offsetHeight,
     second.getContext('2d').getImageData(10,100,1,1).data[0]];
 });
 assert.deepEqual(preview,[true,true,true,true,true,1200,496,0]);
 console.log('PASS native preview and restart during pending check');
 const layouts7=await page.evaluate(async()=>{
   const S=testState,c=document.createElement('canvas');c.width=1200;c.height=230;
   const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';
   for(const [top,n] of [[40,5],[130,6]]){
     for(let i=0;i<n;i++)x.fillRect(100,top+i*10,1081,1);
     for(let j=0;j<=9;j++)x.fillRect(100+j*120,top,2,(n-1)*10+1);
   }
   S.systems=[{src:c,on:true,g:10}];joinTest.doStitch();
   document.getElementById('aiUp').checked=true;
   const rows=[];
   for(const mode of ['4','6','raw']){
     if(mode==='raw')blankEnhancement();
     document.querySelector('input[name=bars][value="'+mode+'"]').click();
     await checkRows(true);
     const previews=[...document.querySelectorAll('#lineList img')];
     if(previews.length!==Math.min(2,S.lines.length))throw Error('missing preview');
     for(const pic of previews){
       const c=document.createElement('canvas');c.width=pic.naturalWidth;c.height=pic.naturalHeight;
       const ctx=c.getContext('2d');ctx.drawImage(pic,0,0);
       const data=ctx.getImageData(0,0,c.width,c.height).data;
       let dark=0,light=0;
       for(let k=0;k<data.length;k+=4)if(data[k+3]>128){if(data[k]<160)dark++;if(data[k]>220)light++;}
       if(dark<100||light<100)throw Error('empty preview '+mode);
     }
     if(mode==='raw'&&!document.getElementById('engrInfo').textContent.includes('복원'))throw Error('missing recovery');
     const img=S.lines[0].src;
     rows.push([joinTest.optsNow().bars,S.lines.length,img.getContext('2d').getImageData(8,8,1,1).data[0]]);
   }
   return rows;
 });
 assert.deepEqual(layouts7,[['4',3,255],['6',2,255],['raw',1,255]]);
 console.log('PASS paired rows, left margin, final single bar, white and black image fallback, decoded ink');
 const dense=await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=1940;c.height=230;
   const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';
   for(const [top,n] of [[40,5],[130,6]]){
     for(let i=0;i<n;i++)x.fillRect(10,top+i*10,1921,1);
     let pos=10;
     for(let i=0;i<=12;i++){
       x.fillRect(pos,top,2,(n-1)*10+1);
       pos+=i>=4&&i<8?240:120;
     }
   }
   const f={w:c.width,h:c.height,g:10,data:x.getImageData(0,0,c.width,c.height).data};
   return [true,false].map(balance=>{
     const rows=Cap7.engrave([f],{perLine:4,balance,tidy:false,justify:true}).lines;
     return [rows.map(r=>r.bars),new Set(rows.map(r=>r.w)).size];
   });
 });
 assert.deepEqual(dense,[[[4,2,2,4],1],[[4,4,4],2]]);
 console.log('PASS dense bars reflow and fixed count option');
 const leading=await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=1062;c.height=230;
   const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';
   for(const [top,n] of [[40,5],[130,6]]){
     for(let i=0;i<n;i++)x.fillRect(100,top+i*10,961,1);
     for(let i=0;i<=8;i++)x.fillRect(100+i*120,top,2,(n-1)*10+1);
   }
   x.fillRect(100,40,2,141);x.fillRect(80,95,4,24);x.fillRect(112,26,7,10);
   const strip=()=>Cap7.stitch([{w:c.width,h:c.height,g:10,data:x.getImageData(0,0,c.width,c.height).data}],{trimInstrument:true}).strips[0];
   const f=strip(),lines=Cap7.engrave([f],{perLine:4,header:false,keyEnd:32,firstClefOnly:true,justify:false,tidy:false}).lines;
   x.fillRect(20,40,80,1);
   return [f.w,strip().w,lines.map(l=>[l.bars,l.data[(30*l.w+14)*4],l.data[(100*l.w)*4]])];
 });
 assert.deepEqual(leading,[962,1062,[[4,0,0],[4,255,48]]]);
 console.log('PASS trim only empty instrument margin, preserve first clef and left connector');
 const sizes=await page.evaluate(async()=>{
   const sel=document.getElementById('staffSize'),S=testState;
   const out=[sel.value];
   document.querySelector('input[name=bars][value="4"]').click();
   for(const v of ['7.6','6','5.5']){
     sel.value=v;sel.dispatchEvent(new Event('change'));
     await checkRows(true);
     const row=Cap7.repeatRow({w:S.lines[0].rsrc.width,h:S.lines[0].rsrc.height,
       data:S.lines[0].rsrc.getContext('2d').getImageData(0,0,S.lines[0].rsrc.width,S.lines[0].rsrc.height).data});
     const mm=row.gap*4*window.printRatio*210/1654*1462/1606; // 종이 폭을 꽉 채워 고른 크기보다 10% 크게
     out.push(joinTest.optsNow().staffSize,row.bars.length===4 && Math.abs(mm-Number(v))<.1);
   }
   return out;
 });
 assert.deepEqual(sizes,['6','7.6',true,'6',true,'5.5',true]);
 console.log('PASS normal default, print size selection and notation');
 const directGP=await page.evaluate(async()=>{
   const S=testState,btn=document.getElementById('joinedGp'),msg=document.getElementById('joinedGpMsg');
   const original=[S.lines,S.pages,S.rec],saved=[];
   window.TabGP={INSTRUMENTS:{acoustic:{family:'guitar',name:'Guitar'}},
     writeGp:tab=>new Uint8Array([tab.bars.length]),save:async(b,name)=>saved.push([b[0],name.endsWith('.gp')]),savedText:()=>'ok'};
   const tab={bars:Array.from({length:9},()=>({beats:[{notes:[{string:1,fret:3}]}]})),tuning:[40,45,50,55,59,64]};
   window.TabScan={recognize:async()=>({tab,models:[]})};
   window.alphaTab={};window.UploadProof={verify:async({bytes})=>bytes};
   Cap7.alignPairedRhythm=()=>{};
   const wait=async()=>{for(let i=0;i<150&&btn.disabled;i++)await new Promise(r=>setTimeout(r,10));};
   btn.click();btn.click();await wait();
   const success=msg.textContent.includes('9마디')&&original.every((v,i)=>v===[S.lines,S.pages,S.rec][i]);
   TabScan.recognize=async()=>{throw Error('test error');};
   btn.click();await wait();
   const retry=!btn.disabled && msg.textContent.includes('test error');
   TabScan.recognize=async()=>{joinTest.doStitch();return {tab,models:[]};};
   btn.click();await wait();
   return [saved,success,retry,!btn.disabled];
 });
 assert.deepEqual(directGP,[[[9,true]],true,true,true]);
 console.log('PASS joined GP direct save, preserve edits, retry and stale result guard');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
