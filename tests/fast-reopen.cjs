// 같은 악보를 껐다 켤 때: 앞부분만 읽고 재생, 다 읽으면 다시 읽지 않기 (2026-12-30 11:19~11:27 수호)
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{MessageChannel}=require('worker_threads');
const root=path.join(__dirname,'..'),V=fs.readFileSync(root+'/viewer.html','utf8');
(async()=>{
  // 1) 소리 일꾼: 조각으로 받은 소리와 통째로 받은 소리가 표본까지 같다
  let Proc;const src=fs.readFileSync(root+'/sstretch.js','utf8'),a=src.indexOf('  function stemWorklet() {'),b=src.indexOf("registerProcessor('sooho-stem', Proc);");
  new Function('AudioWorkletProcessor','registerProcessor','SStretchModule','sampleRate',src.slice(a,b)+"registerProcessor('x',Proc);} stemWorklet();")
    (class{constructor(){this.port={postMessage(){}}}},(n,P)=>Proc=P,()=>new Promise(()=>{}),44100);
  const N=5000,CH=1024,L=Int16Array.from({length:N},(_,i)=>(i*37)%20000-9000),R=Int16Array.from({length:N},(_,i)=>(i*91)%18000-8000),I=new Int16Array(N*2);
  for(let i=0;i<N;i++){I[i*2]=L[i];I[i*2+1]=R[i];}
  const one=new Proc(),two=new Proc();one.msg({stem:'drums',L,R});two.msg({stem:'drums',frames:N,chunk:CH,serial:1});
  for(const [i,j] of [[2,5],[0,2]])two.msg({part:'drums',i,serial:1,buf:I.slice(i*CH*2,j*CH*2).buffer});
  two.msg({part:'drums',i:0,serial:9,buf:new ArrayBuffer(CH*4)});   // 앞 곡에서 늦게 온 조각은 버린다
  for(const p of [one,two]){p.g={drums:.7};p.gNow={drums:.2};p.kick={start:900,end:1500,fade:100,gain:2};}
  for(const at of [-50,0,900,1000,2040,4990]){
    const o=[0,1,2,3].map(()=>new Float32Array(128));
    for(const p of [one,two])p.gNow={drums:.2};
    one.mix(at,128,o[0],o[1],0,true);two.mix(at,128,o[2],o[3],0,true);
    assert.deepEqual(o[0],o[2]);assert.deepEqual(o[1],o[3]);
  }
  // 2) 읽는 차례
  const s=V.indexOf('  const PCMS={'),e=V.indexOf('  const stpFrame=',s);
  const PCMS=new Function('soundChanged','clamp',V.slice(s,e)+';return PCMS;')(()=>{},(x,l,h)=>Math.max(l,Math.min(h,x)));
  const {port1,port2}=new MessageChannel(),got=[];
  port2.on('message',d=>{if(d.ack)port2.postMessage({got:d.ack,serial:d.serial});else if(d.part)got.push(d.i);});
  const node={port:{postMessage:(m,t)=>port1.postMessage(m,t),start(){},addEventListener:(_,f)=>port1.on('message',f.w=x=>f({data:x})),removeEventListener:(_,f)=>port1.off('message',f.w)}};
  const real=new Blob([new Int16Array(PCMS.CH*2*40)]);let reads=0,at=0,alive=true;
  const blob={size:real.size,slice:(x,y)=>{reads++;return real.slice(x,y);}};
  let hop=true;const first=()=>{if(hop){hop=false;at=PCMS.CH*30;}return null;};   // 앞부분을 읽자마자 30번째 조각으로 옮긴다
  assert.equal(await PCMS.add({node,id:'a',blob,pos:()=>at,alive:()=>alive,first}),true);
  while(PCMS.going)await new Promise(r=>setImmediate(r));
  assert.equal(got[0],0);assert.equal(got[1],30,'옮긴 자리를 먼저 읽는다');
  assert.ok(PCMS.covers(node));const done=reads;
  for(at of [0,PCMS.CH*20,PCMS.CH*39])assert.ok(PCMS.covers(node));
  await new Promise(r=>setTimeout(r,30));assert.equal(reads,done,'다 읽은 뒤에는 다시 읽지 않는다');
  // 3) 다른 악보로 바꾸면 멈춘다
  at=0;const p=PCMS.add({node,id:'a',blob,pos:()=>0,alive:()=>alive});alive=false;assert.equal(await p,false);
  assert.ok(reads<=done+1);
  // 4) 전에 저장한 모양도 그대로 되살린다
  const lr=await PCMS.toLR({pcm:PCMS.fromLR({L,R})});assert.deepEqual(lr.L,L);assert.deepEqual(lr.R,R);
  port1.close();
  console.log('PASS 껐다 켤 때 앞부분 먼저 읽기');
})().catch(e=>{console.error(e);process.exit(1)});
