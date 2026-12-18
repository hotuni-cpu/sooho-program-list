const assert=require('node:assert/strict');
require('../capture7-core.js');
const play=(bars,manual='')=>Cap7.repeatPlan([{bars}],manual).order.map(i=>i+1);
assert.deepEqual(play([{}, {start:true}, {}, {end:true}, {}]),[1,2,3,4,2,3,4,5]);
assert.deepEqual(play([{}, {end:true}, {}, {end:true}]),[1,2,1,2,3,4,3,4]);
assert.deepEqual(play([{start:true},{},{ending:1},{end:true},{ending:2},{}]),[1,2,3,4,1,2,5,6]);
assert.deepEqual(play([{start:true},{start:true},{end:true},{end:true}]),[1,2,3,2,3,4,1,2,3,2,3,4]);
assert.deepEqual(play([{}, {}, {}, {}],'2-3×3/3'),[1,2,3,2,3,2,4]);
assert.deepEqual(play([{}, {end:3}]),[1,2,1,2,1,2]);
assert.throws(()=>play([{}, {}, {}, {}],'1-3,2-4'));
assert.throws(()=>play([{}, {}],'1-3'));
assert.throws(()=>play([{}, {}],'2-1'));
assert.throws(()=>play([{start:true},{ending:1,end:true},{}]));
assert.deepEqual(play([{start:true},{start:true},{ending:1,end:true},{ending:2},{end:true}]),[1,2,3,2,4,5,1,2,3,2,4,5]);
assert.deepEqual(Cap7.repeatPlan([{bars:[{},{start:true}]},{bars:[{end:true},{}]}]).order,[0,1,2,1,2,3]);
for(const n of [4,5,6])for(const dots of [true,false]){
 const f=Cap7.newFrame(800,140);
 function black(x,y,w,h){for(let j=y;j<y+h;j++)for(let k=x;k<x+w;k++)f.data.fill(0,4*(j*f.w+k),4*(j*f.w+k)+3);}
 for(let i=0;i<n;i++)black(20,52+10*i,761,1);
 for(let i=0;i<=4;i++)black(20+190*i,52,1,10*(n-1)+1);
 black(203,52,4,10*(n-1)+1);black(594,52,4,10*(n-1)+1);
 const cy=52+5*(n-1),d=n===5?5:10;
 if(dots)for(const y of [cy-d,cy+d])for(const x of [218,582])black(x-2,y-2,4,4);
 const r=Cap7.repeatRow(f);
 assert.equal(r.bars.length,4);
 assert.deepEqual(play(r.bars),dots?[1,2,3,2,3,4]:[1,2,3,4]);
}
console.log('PASS drum and TAB repeats, plain double bar, nested repeats, alternate endings, implicit start, range checks');
