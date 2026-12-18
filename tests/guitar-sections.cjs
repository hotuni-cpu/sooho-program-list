// node tests/guitar-sections.cjs — 그림 PDF와 한 단씩 차례로 나오는 기타 영상
const assert=require('node:assert/strict');
const fs=require('node:fs');
require('../tabscan.js');
require('../capture7-core.js');
function page(labels) {
  const w=820,h=labels.length*220,frame=Cap7.newFrame(w,h);
  const ctx={
    getImageData(x,y,width,height){return {data:frame.data.slice((y*w+x)*4,(y*w+x+width*height)*4)};},
    putImageData(){},fillRect(){},save(){},restore(){}
  };
  const line=(x,y,width,height,v=0)=>{
    for(let b=y;b<y+height;b++)for(let a=x;a<x+width;a++)frame.data.fill(v,(b*w+a)*4,(b*w+a)*4+3);
  };
  labels.forEach((label,i)=>{
    const y=220*i+50;
    for(let j=0;j<6;j++)line(60,y+j*20,740,1,222);
    line(60,y-20,2,160);
    for(const x of [260,440,620,798])line(x,y,2,101);
    line(370,y,2,148); // 박자 기둥
    if(label){
      line(39,y+15,13,3);
      if(label===2)line(39,y+20,12,4);
      for(let j=0;j<6;j++)line(35,y+30+10*j,14,8);
    }
  });
  return Object.assign(frame,{getContext:()=>ctx,width:w,height:h});
}
async function batch(label,guitar,state){
  const f=page([label]);
  return Cap7.run({width:f.w,height:f.h,duration:2,grab:async(t,r,w,h)=>
    w===f.w&&h===f.h?f:Cap7.newFrame(w,h)},{mode:'page',region:{x:0,y:0,w:f.w,h:f.h},guitar,guitarState:state});
}
(async()=>{
  for(const n of [1,2]){
    const result=await TabScan.guitarPages([page([1,0]),page([0,2]),page([0,0])],n);
    const rows=result.flatMap(c=>c._guitarRows);
    assert.deepEqual(rows.map(r=>r.first),[1,5,9]);
    assert.deepEqual(rows.map(r=>r.label),[n,0,0]);
    assert.ok(rows.every(r=>r.bars.length===3));
    const state={};
    for(const label of [1,0,2,0]){
      const r=await batch(label,n,state);
      assert.equal(r.systems.length,state.active===n?1:0);
      if(label)assert.equal(state.active,label);
    }
  }
  assert.equal(await TabScan.guitarPages([page([1,2])],0,async()=>null),null);
  const html=fs.readFileSync(require.resolve('../viewer.html'),'utf8');
  const same=Function('return '+html.slice(html.indexOf('function samePartGrid('),html.indexOf('    function partMap(')))();
  const make=n=>({masterBars:Array.from({length:n},()=>({timeSignatureNumerator:4,timeSignatureDenominator:4}))});
  const base=make(96),other=make(96);
  assert.ok(same(base,other));assert.ok(!same(base,make(95)));
  other.masterBars[3].timeSignatureNumerator=3;assert.ok(!same(base,other));
  console.log('PASS 기타 구간, 마디선 보존, 파트 선택 취소, 영상 구간 연결과 박자표 비교');
})().catch(e=>{console.error(e);process.exitCode=1;});
