const assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');
const store = new Map();
function boot() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../learn.js'),'utf8'), {
    window, btoa, atob, localStorage:{ getItem:k=>store.get(k), setItem:(k,v)=>store.set(k,v) }
  });
  return window.ScoreLearn;
}
let L=boot();
const z=new Float32Array(384);z[0]=1;
L.add(z,1,'7');
assert.equal(L.match(z,1),null);
L.add(z,1,'3',false,'ai');
L=boot();
assert.equal(L.match(z,1).label,'3');
assert.equal(L.tabFeedback.review({}),0);
const sample=x=>({x,y:5,label:'3',score:.98,margin:.2,z});
function trial(other) {
  const faint={...sample(30),score:.7,margin:.01,z:Float32Array.from([.9,Math.sqrt(.19),...Array(382).fill(0)])};
  const model={digits:[sample(10),other,faint],staves:[{top:0,bot:10,x0:0,x1:100,bars:[50]}]};
  L.styleHarvest([model],'scan');
  L.styleApply([model],'scan',d=>d.score>.9);
  return !!faint.neighbor;
}
assert(trial(sample(20)));
for(const other of [sample(10),sample(60),{...sample(20),taught:true},{...sample(20),ownerConfirmed:true},{...sample(20),neighbor:true},{...sample(20),label:'8'}])assert(!trial(other));
console.log('PASS independent recognition and isolation');
