const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(b,false,page=>page.route('**/score4.html*',r=>r.fulfill({contentType:'text/html',body:require('fs').readFileSync('score4.html','utf8').replace('  Score4.addVideo=addVideo4;',"  window.realRun=Score4.run; Score4.run=async(get,models,title,registered,part)=>{const first=document.querySelector('#list .entry strong')?.textContent;window.last4=[(await get()).name,part,first];}; Score4.addVideo=addVideo4;")})));
 p.setDefaultTimeout(6000);
 p.on('pageerror',e=>console.error(e.message));
 const result=await p.evaluate(()=>{
  const {AUX,S}=viewerTest;
  const score=S.score;
  const wav=new ArrayBuffer(44100*4+44),v=new DataView(wav);
  function txt(i,t){for(const c of t)v.setUint8(i++,c.charCodeAt(0));}
  txt(0,'RIFF');txt(8,'WAVEfmt ');txt(36,'data');
  for(const [k,n] of [[4,wav.byteLength-8],[16,16],[24,44100],[28,88200],[40,wav.byteLength-44]])v.setUint32(k,n,true);
  for(const [k,n] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,n,true);
  for(let i=44;i<wav.byteLength;i+=2)v.setInt16(i,5000*Math.sin(i/30),true);
  window.simDrop=(el,files)=>{
   const dt=new DataTransfer();
   for(const f of files)dt.items.add(new File([wav],f));
   for(const t of ['dragenter','dragover','drop'])el.dispatchEvent(new DragEvent(t,{dataTransfer:dt,bubbles:true,cancelable:true}));
  };
  simDrop(document.body,['a.wav','b.wav']);
  if(AUX.busy||S.score!==score)throw Error('mixed files');
  S.isSample=false;S.fileName='t.gp';
  simDrop(document.body,['a.wav']);
  return !!document.querySelector('#viewAsk')&&score===S.score;
 });
 assert.ok(result);
 await p.getByRole('button',{name:'현재 악보에 연결',exact:true}).click({timeout:3000});
 await p.waitForSelector('#auxDrop',{timeout:10000});
 assert.ok(await p.evaluate(()=>{
   const el=document.querySelector('#auxDrop'),aux=viewerTest.AUX;
   simDrop(el,['abc.pdf']);
   return aux.name==='a.wav'&&document.querySelector('#drop').hidden;
 }));
 const [picker]=await Promise.all([p.waitForEvent('filechooser',{timeout:3000}),p.click('#auxDrop',{timeout:3000})]);
 assert.equal(await picker.element().getAttribute('id'),'auxInput');
 await p.evaluate(()=>{viewerTest.AUX.pad.hidden=true;document.getElementById('btnSheetUp').click();});
 await p.waitForSelector('.sheetDrop',{timeout:3000});
 assert.deepEqual(await p.evaluate(()=>{
   const z=document.querySelector('.sheetDrop'),input=document.querySelector('#sheetYoutube input');
   window.dropLink=(el,type,text)=>{
     const dt=new DataTransfer();dt.setData(type,text);
     el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
     return input.value;
   };
   return [dropLink(z,'text/uri-list','# link\r\nhttps://youtu.be/abcdefghijk'),
     dropLink(input,'text/plain','https://www.youtube.com/watch?v=abcdefghijk'),
     dropLink(z,'text/html','<a href="https://youtu.be/abcdefghijk">video</a>'),
     dropLink(z,'text/uri-list','https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg'),
     dropLink(z,'text/plain','https://youtube.com.invalid/watch?v=abcdefghijk')];
 }),['https://youtu.be/abcdefghijk','https://www.youtube.com/watch?v=abcdefghijk','https://youtu.be/abcdefghijk','https://youtu.be/abcdefghijk','']);
 const files=await p.evaluate(()=>{
   const z=document.querySelector('.sheetDrop');
   simDrop(z,['one.pdf','two.gp']);
   const rejected=z.hasAttribute('data-error');
   simDrop(z,['one.png','two.jpg']);
   return rejected&&z.textContent.includes('외 1장');
 });
 assert.ok(files);
 await p.evaluate(()=>simDrop(document.querySelector('.sheetDrop'),['cover.mp4']));

 const sent=async(name,part='')=>{
   await p.waitForFunction(([n,r])=>{
     const f=document.querySelector('#score4Window[open] iframe');
     return f?.contentWindow.last4?.[0]===n&&f.contentWindow.last4[1]===r&&f.contentWindow.last4[2]===n;
   },[name,part]);
   assert.deepEqual(await p.evaluate(()=>{const f=document.querySelector('#score4Window iframe');return [f.score4.isNew(),viewerTest.AUX.name,!!document.querySelector('#coverVideo')]}),[false,'a.wav',false]);
   await p.evaluate(()=>document.querySelector('#score4Window iframe').score4.close());
 };
 await sent('cover.mp4');
 await p.evaluate(()=>simDrop(document.body,['song_기타3.MP4']));
 await sent('song_기타3.MP4');
 await p.setInputFiles('#auxInput',{name:'song_Bass.mp4',mimeType:'audio/mp4',buffer:Buffer.from('mock')});
 await sent('song_Bass.mp4');
 await p.evaluate(()=>simDrop(document.body,['기타1+2.mp4']));
 await p.waitForFunction(()=>document.querySelector('#score4Window[open] iframe')?.contentWindow.last4?.[0]==='기타1+2.mp4');
 const multi=await p.locator('#score4Window iframe').elementHandle().then(h=>h.contentFrame());
 assert.equal(await p.locator('#viewAsk').count(),0);
 const seen=await multi.evaluate(async()=>{
   const bridge=frameElement.score4,{AT,S}=parent.viewerTest;
   window.appliedTest=[];
   bridge.apply=async ids=>{appliedTest.push(ids);return true;};
   const record=JSON.parse(localStorage.getItem('sooho11.history.v1'))[0];
   const listed=!document.querySelector('#history4').hidden&&record.kind==='mp4'&&record.file===bridge.localVideo.name&&last4[2]===record.file;
   const gp=new Blob([new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex(':4 3.3 3.3 3.3 3.3',S.api.settings),S.api.settings)]);
   const meta={id:'duo',ai:'astra',label:'test',folder:'test'};
   let locked=false;
   Score4AI.send=async(file,o)=>{
     await o.registered(meta.id);
     for(const part of ['일렉기타 1','일렉기타 2']){
       await o.receive([{part,gp,title:'Test'}],meta);
       locked=document.querySelector('#results4 .finish4').disabled;
     }
   };
   await realRun(()=>bridge.localVideo,['astra'],'duo');
   return [listed,record.size===bridge.localVideo.size,locked,appliedTest.length,document.querySelector('#results4 .finish4').textContent];
 });
 assert.deepEqual(seen,[true,true,true,0,'최종 적용 (2)']);
 await multi.locator('#results4 .finish4').first().click();
 await p.waitForFunction(()=>!document.querySelector('#score4Window[open]'));
 assert.deepEqual(await multi.evaluate(()=>appliedTest.map(row=>row.sort())),[['duo-astra:일렉기타 1','duo-astra:일렉기타 2']]);
 console.log('MP4 목록 등록 후 AI 작업 추가와 두 파트 최종 확인 통과');
 await p.evaluate(()=>simDrop(document.querySelector('#btnSheetUp'),['sound.MP3']));
 await p.waitForFunction(()=>viewerTest.AUX.name==='sound.MP3');
 assert.equal(await p.locator('#viewAsk,#score4Window[open]').count(),0);
 await p.evaluate(()=>viewerTest.AUX.pad.hidden=true);
 console.log('MP3 음원 연결, MP4 4번 자동 연결 통과');
 await p.waitForFunction(()=>!viewerTest.AUX.busy&&!viewerTest.AUX.sep,null,{timeout:15000});
 await p.evaluate(()=>dropLink(document.body,'text/uri-list','https://youtu.be/abcdefghijk'));
 await p.waitForFunction(()=>document.querySelector('#score4Window[open] iframe')?.contentDocument?.querySelector('#url')?.value==='https://youtu.be/abcdefghijk');
 assert.equal(await p.locator('#viewAsk').count(),0);
 await p.evaluate(()=>document.querySelector('#score4Window iframe').score4.close());
 await p.click('#btnSheetUp');
 await p.locator('#viewAsk').getByRole('button',{name:'베이스',exact:true}).evaluate(el=>dropLink(el,'text/uri-list','https://www.youtube.com/watch?v=abcdefghijk&t=3'));
 const f=await p.locator('#score4Window iframe').elementHandle().then(h=>h.contentFrame());
 await f.waitForFunction(()=>window.Score4&&document.querySelector('#url').value.includes('abcdefghijk'));
 assert.deepEqual(await f.evaluate(()=>{const c=frameElement.score4;return [c.requestedPart,c.videoURL,!!document.querySelector('dialog[open] h3')]}),['베이스','https://youtu.be/abcdefghijk',false]);
 const result4=await f.evaluate(async()=>{
   const bridge=frameElement.score4, {AT,S}=parent.viewerTest;
   const applied=[];
   bridge.autoState=()=> 'ready';
   bridge.apply=async(ids,target,part)=>{applied.push(part);return true;};
   const score=AT.importer.ScoreLoader.loadAlphaTex(':4 3.3 3.3 3.3 3.3',S.api.settings);
   const gp=new Blob([new AT.exporter.Gp7Exporter().export(score,S.api.settings)]);
   const pdf=new Blob(['%PDF-test']);
   Score4AI.send=async(file,o)=>{
     await o.registered('fixture');
     await o.receive(['드럼','베이스'].map(part=>({part,gp,pdf,title:'Test'})),{id:'fixture',ai:'astra',label:'AI',folder:'test'});
   };
   await realRun(()=>new File(['fixture'],'fixture.mp4'),['astra'],'Test',null,bridge.requestedPart);
   const rows=await CoverFiles.recent();
   return [applied,rows.filter(i=>i.request==='fixture'&&i.pdf?.size&&i.gp?.size).length];
 });
 assert.deepEqual(result4,[['베이스'],2]);
 console.log('PASS audio, files, links, thumbnails and direct part drop');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
