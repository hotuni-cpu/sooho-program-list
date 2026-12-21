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
  simDrop(document.body,['a.wav']);
  return AUX.busy&&score===S.score;
 });
 assert.ok(result);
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
 console.log('PASS audio, invalid files, click, photos, video');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
