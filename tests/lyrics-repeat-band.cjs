const assert=require('node:assert/strict'),s=require('fs').readFileSync('viewer.html','utf8');
const W=[[[3,'a'],[7,'b']],[[18,'x'],[19,'x'],[21,'x']],[[20.99,'x']],[[22,'end']]];
const mono=new Float32Array(24000).fill(.2);mono.fill(0,12500,14600);
const lySttAudio=async()=>({mono,sr:1000,vocal:true});
let calls=0,saved=0;
const window={AlignEngine:{align:async(a,sr,jobs)=>{
  calls++;assert.equal(jobs.length,1);
  return {lines:[[3,5,8,9,10].map((t,w)=>({t,w,conf:.2}))]};
}}};
eval(s.slice(s.indexOf('  function lyricRepeatBand('),s.indexOf('  function lyricConsensus(')));
(async()=>{
 const band=lyricRepeatBand(W);
 const stream={valid:()=>true,saveRow:n=>saved=n};
 await lyricRepairBand(W,band,stream,()=>{});
 assert.equal(calls,1);assert.equal(saved,5);
 assert.deepEqual(W.flat().map(w=>w[0]),[3,5,8,9,10,14.6,22]);
 assert.equal(lyricRepeatBand(W),null);
 assert.deepEqual(lyricRepeatBand(W,1),band);
 const old=JSON.stringify(W);
 mono.fill(0);
 await assert.rejects(lyricRepairBand(W,band,stream,()=>{}));
 assert.equal(JSON.stringify(W),old);
 console.log('PASS one pass, repeat onset, time ordering, retry and silent input');
})();
