// node tests/tab-mute.cjs · 가상 6선 타브의 세로 뮤트, 다음 빗금과 짧은 기둥.
const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync(require.resolve('../tabscan.js'),'utf8');
const host={};
Function('window',src.replace('root.TabScan = {','root.TabScan = {strumDigits,printedCross,strumRhythm,'))(host);
const {strumDigits,printedCross,strumRhythm}=host.TabScan;
const g=20,lines=Array.from({length:6},(_,i)=>({y:i*g}));
const x=250;
const ds=lines.slice(1).map(l=>({x,y:l.y,label:'4'}));
const crosses=ds.map(({x,y})=>({mask:true,cx:x,cy:y,box:[x-9,y-11,x+9,y+11],cls:{key:'13,'+'14,'.repeat(12)+'18'}}));
assert.ok(crosses.every(h=>printedCross(h,g)));
assert.ok(!printedCross({...crosses[0],mask:false},g));
strumDigits(ds,crosses.slice(1),{lines},g);
assert.ok(ds.every(d=>d.label==='4'));
strumDigits(ds,crosses,{lines},g);
assert.ok(ds.every(d=>d.label==='X'));
// 8분 세 번, 16분 네 번, 8분 두 번, 16분 두 번. 실제 X는 여섯 번째 한 열이다.
const xs=[30,80,130,180,210,x,280,310,350,400,430];
const beats=xs.map((x,i)=>({src:{x},units:1,notes:(i===5?ds:lines).map((l,j)=>({
  string:i===5?4-j:5-j,fret:i===5?0:3,dead:i===5,pitch:55
}))}));
beats.splice(4,0,{units:2,notes:[],rest:true});
const glyphs=crosses.concat(xs.filter((_,i)=>i!==0&&i!==5).map(x=>({
  cx:x+10,cy:40,box:[x-1,25,x+22,55],cls:{key:'13,14,14,14,14,18'}
})));
const v={glyphs,lines:xs.map((x,i)=>[x,i===0?117:52,x,134]),staffBeams:
  [[30,80],[130,210],[180,210],[250,310],[250,280],[350,430],[400,430]].map(([x,r])=>({x,r,y:134,z:134,h:9}))};
const bar={beats,at:{page:0,left:0,edge:460,gap:g,top:0}};
const run=()=>strumRhythm({tuning:Array(6),bars:[bar]},[{_vec:v}],16);
const beam=v.staffBeams.pop();
run();assert.equal(bar.beats,beats,'빔이 불완전하면 박자를 강제로 맞추지 않는다');
v.staffBeams.push(beam);run();
assert.deepEqual(bar.beats.map(e=>e.units),[2,2,2,1,1,1,1,2,2,1,1]);
assert.deepEqual(bar.beats.flatMap((e,i)=>e.notes.some(n=>n.dead)?[i]:[]),[5]);
console.log('PASS · 뮤트 1열과 빗금 복원, 짧은 기둥, 불완전한 박자 보호');
