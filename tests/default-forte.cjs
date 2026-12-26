const assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../viewer.html'),'utf8');
const apply=Function('AT',src.slice(src.indexOf('function hideUniformForte('),src.indexOf('function loadScore(score, fileName'))+';return hideUniformForte')({model:{DynamicValue:{F:5}}});
function check(values,hidden,expected){
  const beats=values.map(dynamics=>({dynamics,notes:[{}]}));
  const score={stylesheet:{hideDynamics:hidden},tracks:[{staves:[{bars:[{voices:[{beats}]}]}]}]};
  apply(score);
  assert.equal(score.stylesheet.hideDynamics,expected);
  assert.deepEqual(beats.map(b=>b.dynamics),values);
}
check([5,5,5],false,true);
check([5,3,5],false,false);
check([3,3],false,false);
check([5,3],true,true);
check([],false,false);
console.log('PASS default forte, explicit changes and unchanged playback values');
