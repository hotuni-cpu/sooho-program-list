// node tests/vocal-phrasing.cjs — 합성 PDF로 붙임줄, 반복음, 꾸밈음을 구분한다.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../tabscan.js'),'utf8');
const OPS={constructPath:91,fill:22,moveTo:13,lineTo:14,curveTo:15,closePath:18};
const host={pdfjsLib:{OPS}};
Function('window',src.replace('root.TabScan = {','root.TabScan = {vecRead,melodyVectorStaff,'))(host);
const {vecRead,melodyVectorStaff}=host.TabScan;
const head={key:'13,'+'15,'.repeat(16)+'18'};
const shape=(cls,cx,cy,w,h)=>({cls,cx,cy,box:[cx-w/2,cy-h/2,cx+w/2,cy+h/2]});
const shapes={open:new Set(),rests:new Map()};
async function read(path,{different=false,grace=false,flag=false,dy=0}={}) {
  const page={getOperatorList:async()=>({fnArray:[91,22],argsArray:[path,null]})};
  const v=await vecRead(page,{transform:[1,0,0,1,0,dy]},{cls:[]});
  const events=[];
  for (const x of [40,68,112,168]) {
    const y=different && x===68?70:60;
    v.lines.push([x,y+3,x,120]);
    v.glyphs.push(shape(head,x+11,y,25,20));
    events.push({x,head:'fill',step:(120-y)/10,units:1});
  }
  v.staffBeams=[120,105].map(y=>({x:40,r:168,h:10,y,z:y}));
  if (grace) v.glyphs.push(shape(head,145,50,12.5,10));
  if (flag) v.glyphs.push(shape({key:'13,15,15,15,18'},157,29,11,35));
  const q={g:20,top:40,bot:120,bars:[{events}]};
  return melodyVectorStaff({_vec:v},q,shapes).restore(events,16,205,4);
}
(async()=>{
  const pts=[60,44,61,39,63,35,65,34,67,35,69,39,70,44,67,39,65,38,63,39];
  const polygon=[[13,...Array(9).fill(14),18],pts];
  const bezier=[[13,14,15,14,15,18],[60,44,60,43,62,31,68,31,70,43,70,44,66,35,64,35,60,44]];
  const square=[[13,14,14,14,18],[60,44,60,34,70,34,70,44]];
  for (const path of [polygon,bezier]) {
    const result=await read(path);
    assert.deepEqual(result.map(e=>!!e.tieEnd),[false,true,false,false]);
    assert.equal(result[0].tieStart,true);
    assert.equal(result.reduce((n,e)=>n+e.units,0),4);
    assert(!(await read(path,{different:true})).some(e=>e.tieEnd));
    assert(!(await read(path,{dy:42})).some(e=>e.tieEnd));
  }
  assert(!(await read(square)).some(e=>e.tieEnd));
  assert.equal((await read(square,{grace:true}))[3].graceStep,undefined);
  assert.equal((await read(square,{flag:true}))[3].graceStep,undefined);
  const gr=await read(square,{grace:true,flag:true});
  assert.equal(gr[3].graceStep,7);
  assert.deepEqual(gr.map(e=>e.units),[1,1,1,1]);
  console.log('보컬 붙임줄·반복음·다른 음높이·앞꾸밈음 확인');
})().catch(e=>{console.error(e);process.exitCode=1;});
