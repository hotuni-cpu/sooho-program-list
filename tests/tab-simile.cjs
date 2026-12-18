// node tests/tab-simile.cjs — 직접 그린 반복 기호로 검사한다.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.resolve(__dirname,'../tabscan.js'),'utf8'),host={};
Function('window',src.replace('root.TabScan = {','root.TabScan = {expandSimiles,'))(host);
function sign(cx,n,cy=40){
  const ops=[],co=[];
  for(let j=0;j<n;j++){
    const x=3*j;
    ops.push(13,14,14,14,14,18);
    co.push(x,0,x+2,0,x-8,10,x-10,10,x,0);
  }
  for(const [x,y] of [[-9,2],[2,8]]){
    ops.push(13,15,15,15,15,18);co.push(x-1,y);
    for(const [a,b] of [[0,-1],[1,0],[0,1],[-1,0]])co.push(x+a,y+b,x+a,y+b,x+a,y+b);
  }
  return {cx,cy,box:[cx-25,cy-18,cx+25,cy+18],cls:{key:ops.join(','),co}};
}
function read(signs,change=()=>{}){
  const bars=Array.from({length:7},(_,i)=>({
    at:{left:i*200,edge:(i+1)*200,gap:20,top:0,page:0},
    beats:i<2?[{units:4,notes:[{fret:i+2,dead:!i,string:1}],src:{x:30}},{units:12,rest:true,notes:[]}]:
      [{units:16,notes:[],rest:true}]
  }));
  change(bars);
  const tab={bars,report:{}};
  host.TabScan.expandSimiles(tab,[{_vec:{glyphs:signs}}],16);
  return bars;
}
const bars=read([sign(600,2),sign(1000,2),sign(1300,1)]);
assert.deepEqual(bars.map(b=>b.simileOf),[undefined,undefined,1,2,3,4,6]);
assert.deepEqual(bars.map(b=>b.beats[0].notes[0].fret),[2,3,2,3,2,3,3]);
assert.equal(bars[2].beats[0].src,undefined);
assert.equal(bars[4].beats[0].notes[0].dead,true);
bars[2].beats[0].notes[0].fret=14;
assert.equal(bars[0].beats[0].notes[0].fret,2);
assert.equal(bars[4].beats[0].notes[0].fret,2);
for(const list of [[],[sign(600,2,160)],[sign(600,1)],[sign(200,2)],[{...sign(600,2),mask:true}]]){
  assert(!read(list).some(b=>b.simileOf));
}
assert(!read([sign(600,2)],bars=>bars[3].beats[0].notes.push({fret:7})).some(b=>b.simileOf));
assert(!read([sign(600,2)],bars=>bars[1].beats[0].units=2).some(b=>b.simileOf));
console.log('한·두 마디 반복, 연속 반복, 독립 편집, 다른 단과 쉼표·기존 음표 보호 통과');
