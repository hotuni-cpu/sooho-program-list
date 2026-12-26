const assert=require('node:assert/strict');
require('../capture7-core.js');
const src=require('fs').readFileSync(require.resolve('../viewer.html'),'utf8');
const {drumPlacement,videoBarGrid}=Function(src.slice(src.indexOf('function videoNumbers('),src.indexOf('async function auxAttach('))+';return {drumPlacement,videoBarGrid}')();
const row={staffLeft:0,top:2,bot:22,gap:5,bars:[{right:50,sourceNumber:11},{right:100}]};
function frame(x,t){
  const data=new Uint8ClampedArray(100*24*4);
  for(let y=0;y<24;y++)data[4*(y*100+x)+1]=255;
  return {data,w:100,h:24,captureTime:t};
}
const c=Cap7.sceneClock(frame(0,0),[frame(40,2),frame(60,3)],[],row);
assert.deepEqual(c.marks,[[1,2.5]]);
assert.equal(c.first,11);
const grid=Array.from({length:13},(_,i)=>i*2);
const T={barSec:grid.slice(0,10),endSec:20,bpm:120,notes:[]};
const x=new Float32Array(24000);
for(let i=0;i<10;i++)for(let j=0;j<2;j++){
  const t=i*2+j+.1*((i*i+3*j+i*j)%7);
  T.notes.push({t});x[Math.round((t+2.04)*1000)]=1;
}
assert.deepEqual(drumPlacement(T,grid,x,1000,false).off,Array(10).fill(1));
assert.equal(drumPlacement(T,grid,x,1000,true),null);
assert.equal(drumPlacement(T,grid,new Float32Array(24000),1000,false),null);
const V={dur:24,rows:[{first:1,count:5,marks:[[1,4],[3,8]]},{first:6,count:5,marks:[[1,14],[4,20]]}]};
const fit=videoBarGrid(V,T,T,x,1000);
assert.ok(Math.abs(fit.off-2.04)<.02);
assert.equal(fit.pts.length,11);
V.rows[1].first=7;
assert.equal(videoBarGrid(V,T,T,x,1000),null);
console.log('PASS cursor crossing, printed bars, drum offset, visual priority, silence and conflicting OCR');

const sourceBarNumbers=Function('auxBarTimes','auxBarAt',src.slice(src.indexOf('function sourceBarNumbers('),src.indexOf('const drumDisplays='))+';return sourceBarNumbers')(()=>({}), (sync,T,k)=>sync.pts[k]);
const score={tracks:[{name:'drum'}],masterBars:Array(78)};
const ref=Array.from({length:79},(_,i)=>2+i*3);
const y={pts:ref,partClocks:{0:{name:'drum',pts:ref.map(t=>t+30.01)}}};
const saved=JSON.stringify(y);
assert.equal(sourceBarNumbers(score,y,0)[7],17);
assert.equal(JSON.stringify(y),saved);
y.partClocks[0].pts=ref;
assert.equal(sourceBarNumbers(score,y,0),null);
console.log('PASS original bar 18, unchanged clocks, no duplicate shift');
