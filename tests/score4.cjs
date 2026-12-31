// Synthetic binary fixtures only. All browser requests intercepted by viewerPage.
const {chromium,viewerPage}=require('./viewer-browser.js');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const parts=['일렉기타 1','일렉기타 2','베이스'];
const makeGP=(part,i,title)=>execFileSync(process.execPath,['pc-helper/pdf-gp.cjs'],{input:JSON.stringify({
  title,part,bpm:120,artist:'',tuning:i===2?[43,38,33,28]:[64,59,55,50,45,40],bars:[[4,4,[1,0,[1,i+1,0]]]]
})}).toString('base64');
const gps=parts.map((part,i)=>makeGP(part,i,'연습'));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const errors=[];
 const p=await viewerPage(browser,false,async p=>{
   p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/score4.html*',r=>r.fulfill({path:'score4.html'}));
 });
 p.setDefaultTimeout(7000);
 if(!await p.locator('#openScore4').isVisible())await p.click('#btnOpen');
 await p.locator('#openScore4').click();
 const f=await p.locator('#score4Window iframe').elementHandle().then(h=>h.contentFrame());
 await f.waitForFunction(()=>window.Score4);
 const formats=()=>f.evaluate(()=>Score4.outputs());
 assert.deepEqual(await formats(),['pdf','gp']);
 await f.click('#formats4 input[value=gp]');
 await f.evaluate(()=>location.reload());
 await f.waitForFunction(()=>window.Score4);
 assert.deepEqual(await formats(),['pdf']);
 await f.click('#formats4 input[value=pdf]');
 assert.deepEqual(await formats(),['pdf']);
 await f.click('#formats4 input[value=gp]');
 await f.click('#formats4 input[value=pdf]');
 assert.deepEqual(await formats(),['gp']);
 await f.click('#formats4 input[value=pdf]');
 assert(!await f.locator('#history4').isVisible());
 await f.locator('#fold4').click();
 assert(await f.locator('#history4').isVisible());
 await f.locator('#fold4').click();
 const fixture=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=960x540','-frames:v','1','-f','image2pipe','-c:v','mjpeg','pipe:1']).toString('base64');
 let outdated=true;
 const calls=[];let second=false,release;const finished=new Promise(resolve=>release=resolve);
 await p.route('http://127.0.0.1:47863/score4-*',async route=>{
   const req=route.request(),op=req.url().split('score4-').pop();
   if(req.method()==='OPTIONS')return route.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST'}});
   if(op==='result'&&req.postDataJSON().openVideo){
     assert.equal(req.postDataJSON().id,'a');
     return route.fulfill({json:{opened:true},headers:{'Access-Control-Allow-Origin':'*'}});
   }
   if(op==='result'&&req.postDataJSON().snapshots){
     assert(['a','b'].includes(req.postDataJSON().id));
     return route.fulfill({json:{frames:[1,2,3].map(time=>({time,jpeg:fixture}))},headers:{'Access-Control-Allow-Origin':'*'}});
   }
   calls.push(op);
   if(op==='run'){
     assert.equal(req.postDataBuffer().toString(),'original video');
     assert.equal(req.headers()['x-sooho-drum'],'key:claude,astra:mp4:'+(second?'later:'+encodeURIComponent('연습'):'original:'));
   }
   if(second&&op==='result'&&req.postDataJSON().ai==='claude'){assert.equal(req.postDataJSON().revision,0);await finished;}
   const json=op==='open'?{key:'key',version:outdated?4:6}:op==='run'?{id:second?'b':'a'}:req.postDataJSON().ai==='claude'&&!second?{error:'오프라인'}:
     {folder:'AI',parts:parts.map((part,i)=>({part,gp:gps[i],pdf:Buffer.from('%PDF-test').toString('base64')}))};
   await route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*'}});
 });
 assert.equal(await f.locator('#models4 input:checked').count(),2);
 const before=await p.evaluate(()=>viewerTest.S.fileName);
 await f.locator('#local4').setInputFiles({name:'original.mp4',mimeType:'video/mp4',buffer:Buffer.from('original video')});
 await f.locator('.part4').last().waitFor();
 assert.equal(await f.locator('.part4').count(),3);
 assert.deepEqual(calls.filter(x=>x!=='open'),['run','result','result']);
 assert.match(await f.locator('#state4').textContent(),/오프라인/);
 assert.equal(await f.getByText('영상 스냅샷',{exact:true}).count(),0);
 await f.locator('#queue4 .stills4[data-failed]').first().waitFor();
 outdated=false;
 await f.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await f.locator('#queue4 .stills4 img').first().waitFor();
 await f.waitForFunction(()=>document.querySelectorAll('.stills4 img').length>=6&&[...document.querySelectorAll('.stills4 img')].every(i=>i.naturalWidth===960&&i.clientWidth>0));
 await f.locator('.group4 summary img').first().click();
 assert.equal(await f.locator('.group4 img').count(),3);
 for(const area of ['#queue4','.group4']){
   await f.locator(area+' .movie4 button').first().click();
   await f.locator(area+' .movie4 span').filter({hasText:'PC 플레이어로 열었습니다.'}).first().waitFor();
 }
 await f.locator('.group4 summary img.large4').click();
 for(const name of ['PDF 저장','GP 저장','✓ 선택됨'])assert.equal(await f.getByRole('button',{name,exact:true}).count(),3);
 assert.equal(await p.evaluate(()=>viewerTest.S.fileName),before);
 assert.equal(await f.locator('.apply4[aria-pressed=true]').count(),3);
 assert.equal(await p.evaluate(()=>viewerTest.S.fileName),before);
 await f.locator('.save4').click();
 await f.getByText('저장만 하고 끝내기').click();
 assert.equal(await p.evaluate(()=>viewerTest.S.fileName),before);
 assert.equal(await f.evaluate(async()=>(await CoverFiles.recent()).filter(x=>x.source===4).length),3);
 await f.evaluate(()=>{
   window.saved=[];
   window.showDirectoryPicker=async()=>({name:'test',getFileHandle:async(name,opt)=>{
     if(!opt)throw new DOMException('','NotFoundError');
     return {createWritable:async()=>({write:async file=>saved.push(file.name),close:async()=>{}})};
   }});
 });
 await f.locator('.save4').click();
 await f.getByText('따로 받기',{exact:true}).click();
 await f.waitForFunction(()=>saved.length===6);
 assert.equal(new Set(await f.evaluate(()=>saved)).size,6);
 await f.locator('.finish4').click();
 await f.waitForFunction(()=>document.querySelector('#state4').textContent.includes('먼저'));
 assert.equal(await p.evaluate(()=>viewerTest.S.fileName),before);
 await f.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 for(const id of ['home4','return4']){
   const rect=await f.locator('#'+id).evaluate(e=>e.getBoundingClientRect().top);
   assert(rect>=0&&rect<60);
 }
 await f.locator('#return4').click();
 await p.evaluate(gp=>viewerTest.openFiles([new File([Uint8Array.from(atob(gp),c=>c.charCodeAt(0))],'연습.gp')]),makeGP(parts[0],0,'다른 제목 - 가수'));
 await p.waitForFunction(()=>viewerTest.S.fileName==='연습.gp'&&viewerTest.S.layoutReady&&!viewerTest.S.readingScore);
 if(!await p.locator('#openScore4').isVisible())await p.click('#btnOpen');
 await p.locator('#openScore4').click();
 const g=await p.locator('#score4Window iframe').elementHandle().then(h=>h.contentFrame());
 await g.locator('.finish4').waitFor();
 assert.equal(await g.locator('[aria-pressed=true].apply4').count(),3);
 assert.equal(await p.evaluate(()=>viewerTest.S.score.tracks.length),1);
 await g.locator('.finish4').click();
 await p.locator('#score4Window').waitFor({state:'hidden'});
 assert.match(await p.locator('#appliedNotice4').textContent(),/적용 완료 · 일렉기타 1, 일렉기타 2, 베이스/);
 assert.equal(await p.evaluate(()=>viewerTest.S.score.title),'다른 제목 - 가수');
 assert.deepEqual(await p.evaluate(()=>viewerTest.S.score.tracks.map(t=>t.name)),parts);
 assert.deepEqual(await p.evaluate(()=>viewerTest.S.gpOriginal.rec.files.map(t=>t.part)),parts);
 second=true;
 if(!await p.locator('#openScore4').isVisible())await p.click('#btnOpen');
 await p.locator('#openScore4').click();
 const later=await p.locator('#score4Window iframe').elementHandle().then(h=>h.contentFrame());
 const downloads=[];
 await p.route('http://127.0.0.1:47322/**',async r=>{
   const req=r.request(),path=new URL(req.url()).pathname;
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, POST'};
   if(req.method()==='OPTIONS')return r.fulfill({headers});
   downloads.push(path);
   if(path==='/dl'){
     assert.equal(req.postDataJSON().source,4);
     assert.match(await later.locator('#queue4 .thumb img').first().getAttribute('src'),/testonly004/);
   }
   if(path==='/score4-source'){
     assert.equal(req.postDataJSON().job,'test4');
     return r.fulfill({contentType:'video/mp4',headers,body:'original video'});
   }
   return r.fulfill({headers,json:path==='/dl'?{id:'test4'}:path==='/status'?{state:'done',file:'later.mp4'}:{}});
 });
 await p.route('https://i.ytimg.com/**',r=>r.fulfill({contentType:'image/jpeg',body:Buffer.from(fixture,'base64')}));
 await later.locator('#url').fill('https://youtu.be/testonly004');
 await later.locator('#addJob4').click();
 await later.locator('#arrival4').waitFor();
 assert.match(await later.locator('#arrival4').textContent(),/아스트라/);
 assert(downloads.includes('/score4-source'));
 await later.locator('#return4').click();
 release();
 if(!await p.locator('#openScore4').isVisible())await p.click('#btnOpen');
 await p.locator('#openScore4').filter({hasText:'새 악보 도착'}).waitFor();
 if(!await p.locator('#openScore4').isVisible())await p.click('#btnOpen');
 await p.locator('#openScore4').click();
 assert.match(await later.locator('#arrival4').textContent(),/클로드/);
 assert.equal(await later.locator('.group4[open]').count()>=2,true);
 assert.equal(await later.locator('.group4').count(),3);
 assert.deepEqual(await later.locator('.rank4').allTextContents(),['1','2','3']);
 assert.equal(await later.locator('.group4').last().locator('.apply4').first().textContent(),'다시 적용 선택');
 await later.locator('#return4').click();
 await p.evaluate(async()=>{
   const rows=await CoverFiles.recent();
   window.lateRows=rows.filter(r=>r.request==='b'&&r.ai==='claude');
   await CoverFiles.putBatch(lateRows.map(r=>({...r,pdf:null})));
 });
 const [standalone]=await Promise.all([p.waitForEvent('popup'),p.evaluate(()=>{window.open('about:blank');})]);
 standalone.setDefaultTimeout(6500);
 await standalone.route('**/score4.html*',r=>r.fulfill({path:'score4.html'}));
 await standalone.goto('http://127.0.0.1:47777/score4.html');
 await standalone.locator('#target4').filter({hasText:'연습.gp'}).waitFor();
 assert.equal(await standalone.locator('#viewer4').getAttribute('href'),'viewer.html');
 for(const width of [360,1200]){
   await standalone.setViewportSize({width,height:540});
   await standalone.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
   for(const id of ['home4','viewer4','return4']){
     const r=await standalone.locator('#'+id).boundingBox();
     assert(r&&r.y>=0&&r.y<32&&r.height===28&&r.x>=0&&r.x+r.width<=width);
     assert.equal(await standalone.locator('nav').evaluate(n=>n.offsetHeight),32);
   }
 }
 const toggles=standalone.locator('.group4').first().locator('.apply4');
 for(let i=0;i<await toggles.count();i++){
   if((await toggles.nth(i).getAttribute('aria-pressed')==='true')!==(i===0))await toggles.nth(i).click();
 }
 standalone.once('dialog',d=>d.dismiss());
 await standalone.locator('.finish4').first().click();
 assert.equal(await standalone.locator('.apply4').first().getAttribute('aria-pressed'),'true');
 standalone.once('dialog',d=>d.accept());
 await standalone.locator('.finish4').first().click();
 await standalone.locator('#state4').filter({hasText:'적용했습니다'}).waitFor();
 assert(!await p.evaluate(()=>viewerTest.S.gpOriginal.rec.files.some(f=>f.part==='일렉기타 1')));
 await standalone.evaluate(async()=>{
   const rows=await CoverFiles.recent();
   const other=rows.find(r=>r.request==='b'&&r.ai==='astra'&&r.part==='일렉기타 1');
   await CoverFiles.putBatch([{...other,pdf:new File(['%PDF-wrong'],'wrong.pdf',{type:'application/pdf'})}]);
 });
 await p.waitForTimeout(400);
 assert(!await p.evaluate(()=>viewerTest.S.gpOriginal.rec.files.some(f=>f.name==='wrong.pdf')));
 await standalone.evaluate(async()=>{
   const row=(await CoverFiles.recent()).find(r=>r.request==='b'&&r.ai==='claude'&&r.part==='일렉기타 1');
   await CoverFiles.putBatch([{...row,pdf:new File(['%PDF-right'],'right.pdf',{type:'application/pdf'})}]);
 });
 await p.waitForFunction(()=>viewerTest.S.gpOriginal.rec.files.some(f=>f.name==='right.pdf'));
 await p.evaluate(()=>{viewerTest.AUX.sync={lockedTracks:[2]};});
 const bass=standalone.locator('.group4').first().locator('.part4').filter({hasText:/^베이스/}).first();
 await bass.locator('select.destination4').selectOption('일렉기타 3');
 standalone.once('dialog',d=>d.accept());
 await standalone.locator('.finish4').first().click();


 await p.waitForFunction(()=>viewerTest.S.score.tracks.some(t=>t.name==='일렉기타 3'));
 assert.deepEqual(await p.evaluate(()=>viewerTest.S.score.tracks.map(t=>t.name)),[...parts,'일렉기타 3']);
 await standalone.locator('.applied4').filter({hasText:'적용 완료 · 일렉기타 3'}).first().waitFor();
 await standalone.close();
 assert.deepEqual(errors,[]);
 console.log('PASS 4 opens from 1, collapsible downloads, unchanged before Apply, 3 PDF + 3 GP, target required, batch application');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
