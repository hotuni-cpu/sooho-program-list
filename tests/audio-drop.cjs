const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch();
 try{
 const p=await viewerPage(b);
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
  S.isSample=false;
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
 await p.locator('#viewAsk').getByRole('button',{name:'드럼',exact:true}).click();
 await p.waitForSelector('#coverVideo',{timeout:3000});
 assert.equal(await p.evaluate(()=>document.querySelector('#coverVideo iframe').soohoCover.quick.file.name),'cover.mp4');
 await p.evaluate(()=>{document.querySelector('#coverVideo iframe').soohoCover.close(true);});
 await p.waitForSelector('#coverVideo',{state:'detached',timeout:4000});
 await p.click('#btnSheetUp');
 await p.locator('#viewAsk').getByRole('button',{name:'베이스',exact:true}).evaluate(el=>dropLink(el,'text/uri-list','https://www.youtube.com/watch?v=abcdefghijk&t=3'));
 await p.waitForSelector('#coverVideo',{timeout:4000});
 assert.deepEqual(await p.evaluate(()=>{const c=document.querySelector('#coverVideo iframe').soohoCover;return [c.part,c.quick.youtube]}),['베이스','https://youtu.be/abcdefghijk']);
 console.log('PASS audio, files, links, thumbnails and direct part drop');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
