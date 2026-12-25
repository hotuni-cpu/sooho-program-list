const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await viewerPage(browser);
 const result=await page.evaluate(async()=>{
  const N=588800,L=N*2+333,src=new Float32Array(L).fill(.1);
  const audio={left:src,right:src,sr:44100,dur:L/44100},E=window.StemEngine;
  const base=await E.save({name:'fixture.mp3',size:21,dur:audio.dur},{guitar:[src,src]});
  const bytes=new Uint8Array(21),engine={...E,decode:async()=>audio};
  let calls=0,chosen,fail=false,prepare=1,told='';
  const native=window.fetch;
  window.fetch=async(url,o)=>{
    if(!String(url).endsWith('/guitar-stems'))return native(url,o);
    if(o.body.byteLength!==N*8)throw Error('block size');
    if(o.headers['X-Sooho-Drum']!=='guitar-v2')throw Error('engine version');
    if(!fail&&prepare-->0)return new Response(JSON.stringify({wait:'모델 받는 중 40%'}),{status:202});
    calls++;
    if(fail)return new Response('{}',{status:503});
    const out=new Float32Array(N*12);
    for(let i=0;i<12;i++)out.fill((i+1)/100,i*N,(i+1)*N);
    return new Response(out);
  };
  const open=existing=>SoohoStemCompare.open({engine,existing,bytes,name:base.name,current:()=>true,select:m=>{chosen=m;}});
  const q=id=>document.querySelector('.soohoGuitar [data-id='+id+']');
  const click=id=>q(id).onclick();
  await open(base);
  fail=true;await click('test');
  if(!q('new').disabled)throw Error('accepted failed preview');
  fail=false;const first=click('test');
  await new Promise(ok=>setTimeout(ok,900));told=document.querySelector('.soohoGuitar [role=status]').textContent;await first;
  if(q('new').disabled)throw Error('preview failed');
  await click('full');
  if(q('useNew').disabled)throw Error(document.querySelector('.soohoGuitar [role=status]').textContent);
  click('useNew');
  const alt=chosen;
  await open(alt); click('useOld');
  const old=await E.stemFloat(base.key,'guitar'),g=await E.stemFloat(alt.key,'guitar'),bass=await E.stemFloat(alt.key,'bass');
  const abort=new AbortController();abort.abort();
  let cancelled=false;
  try{await SoohoStemCompare.split(audio,abort.signal,()=>{});}catch(e){cancelled=e.name==='AbortError';}
  return {calls,told,cancelled,back:chosen.key===base.key,distinct:alt.key!==base.key,ok:g[0].length===L&&
    g[0].every(x=>Math.abs(x-.09)<.0001)&&Math.abs(g[1][L-1]-.1)<.0001&&Math.abs(bass[0][0]-.01)<.0001&&Math.abs(old[0][0]-.1)<.0001};
 });
 assert.deepEqual(result,{calls:5,told:'모델 받는 중 40%',cancelled:true,back:true,distinct:true,ok:true});
 console.log('PASS preview, error, cancel, overlap, stereo stem order, A/B restore');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
