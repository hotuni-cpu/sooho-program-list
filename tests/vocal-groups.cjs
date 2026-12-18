// node tests/vocal-groups.cjs — 직접 만든 PDF 연산만 쓴다.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.resolve(__dirname,'../tabscan.js'),'utf8');
const OPS={constructPath:91,fill:22,moveTo:13,lineTo:14,curveTo:15,closePath:18};
const host={pdfjsLib:{OPS}};
Function('window',src.replace('root.TabScan = {','root.TabScan = {vecRead,melodyVectorStaff,'))(host);
(async()=>{
  const {vecRead,melodyVectorStaff}=host.TabScan;
  const ops=[13,14,14,14,18], box=y=>[38,y,132,y,132,y+10,38,y+10];
  const pg={getOperatorList:async()=>({fnArray:[91,22],argsArray:[[[...ops,...ops],[...box(115),...box(100)]],null]})};
  const v=await vecRead(pg,{transform:[1,0,0,1,0,0]},{cls:[]});
  assert.deepEqual(v.staffBeams.map(b=>b.y),[120,105]);
  const main={key:'13,15,18'}, harmony={key:'13,15,15,18'};
  for (const x of [40,70,100,130]) {
    v.lines.push([x,63,x,120]);
    v.glyphs.push({cx:x+11,cy:60,cls:main,box:[x-2,50,x+24,70]},
      {cx:x+10,cy:80,cls:harmony,box:[x-2,71,x+21,89]});
  }
  const events=[40,100,130].map(x=>({x,head:'fill',step:6,units:.5}));
  const q={top:40,bot:120,g:20,bars:[{events}]}, shapes={open:new Set(),rests:new Map()};
  const read=(unit=4,ev=events)=>melodyVectorStaff({_vec:v},q,shapes).restore(ev,16,170,unit);
  assert.deepEqual(read().map(e=>[e.step,e.units]),Array(4).fill([6,1]));
  assert.equal(read(16),events);
  const good=read();
  assert.equal(read(4,good),good);
  const protectedNotes=events.map(e=>({...e,tieEnd:true}));
  assert.equal(read(4,protectedNotes),protectedNotes);
  v.lines.splice(1,1);
  assert.equal(read(),events);
  v.staffBeams=[];
  assert.equal(read(),events);
  console.log('묶인 빔 분리, 화음 구분, 빠진 음, 박자 합과 기둥 검증 통과');
})().catch(e=>{console.error(e);process.exitCode=1});
