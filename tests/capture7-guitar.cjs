// node tests/capture7-guitar.cjs
const assert = require('node:assert/strict');
require('../drum-score.js');
require('../capture7-core.js');
function sheet({count=3, connected=true, cut=0, vocal=true}={}) {
  const f=Cap7.newFrame(720,90+count*100-cut);
  function line(x,y,w,h){
    for(let i=y;i<y+h && i<f.h;i++) for(let j=x;j<x+w;j++){
      const p=(i*f.w+j)*4; f.data[p]=f.data[p+1]=f.data[p+2]=0;
    }
  }
  if(vocal) for(let k=0;k<5;k++) line(20,15+7*k,680,1);
  if(connected) line(20,vocal?15:90,2,90+(count-1)*100+50-(vocal?15:90));
  for(let t=0;t<count;t++){
    const y=90+t*100;
    for(let k=0;k<6;k++) line(20,y+10*k,680,1);
    for(let x=20;x<710;x+=170) line(x,y,1,51);
    line(80+t*100,y+13,7,14);
    line(86+t*100,y+26,2,44);
    line(86+t*100,y+69,30,3);
  }
  return f;
}
async function run(f,guitar,mode='page'){
  const region={x:0,y:0,w:f.w,h:f.h};
  const src={width:f.w,height:f.h,duration:2,grab:async(t,r,w,h)=>{
    if(w===f.w && h===f.h) return f;
    return Cap7.newFrame(w,h);
  }};
  return Cap7.run(src,{mode,region,guitar});
}
function check(row,part){
  assert.equal(row.lines,6);
  const ink=(x)=>Array.from({length:row.h},(_,y)=>row.data[(y*row.w+x)*4]<100).filter(Boolean).length;
  for(let t=1;t<=3;t++) assert.equal(ink(82+(t-1)*100)>10,t===part);
  assert.ok(ink(86+(part-1)*100)>50,'박자 기둥 유지');
}
(async()=>{
  for(const part of [1,2]){
    for(const connected of [true,false]){
      const r=await run(sheet({connected}),part);
      assert.equal(r.systems.length,1);
      assert.equal(r.systems[0].t,0);
      check(r.systems[0],part);
    }
    const flow=await run(sheet(),part,'flow');
    assert.ok(flow.systems.length);
    assert.ok(flow.systems.every(s=>s.lines===6 && s.guitar===part));
    assert.ok(flow.strips.every(s=>s.guitar===part));
  }
  const clipped=sheet({count:2,cut:75});
  check((await run(clipped,1)).systems[0],1);
  assert.equal((await run(clipped,2)).systems.length,0);
  assert.equal((await run(sheet({count:1}),2)).systems.length,0);
  assert.equal((await run(sheet(),0)).systems[0].lines,23);
  const plain=sheet({count:1,vocal:false});
  check((await run(plain,1)).systems[0],1);
  console.log('PASS · 보컬+기타 3개, 세로선 연결/분리, 시간, 흐름형, 잘린 기타 2 제외, 원본, 단일 타브');
})().catch(e=>{ console.error(e);process.exitCode=1; });
