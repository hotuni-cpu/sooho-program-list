const assert=require('node:assert/strict'),s=require('fs').readFileSync('viewer.html','utf8');
eval(s.slice(s.indexOf('  function lyricRepeatGroups('),s.indexOf('  function lyricRepeatBand(')));
for(const token of ['다시','Hello','encore','星'])for(const n of [2,3,5,8])for(const period of [.23,.5,1.05]){
  const sr=16000, mono=new Float32Array(sr*12);
  const words=Array.from({length:n},(_,i)=>[1+i*period-.08, i%2?token.toLowerCase()+',':token]);
  const W=[[[.3,'before'],words[0]],words.slice(1),[[11,'after']]];
  const audio={mono,sr,vocal:true};
  assert.equal(lyricApplyAttacks(lyricRepeatGroups(W),audio),0);
  words.forEach((w,i)=>{const start=Math.round(sr*(1+i*period));for(let j=0;j<sr*.13;j++)mono[start+j]=.07*Math.sin(j*.12);});
  assert.equal(lyricApplyAttacks(lyricRepeatGroups(W),audio),n);
  words.forEach(([t],i)=>assert.ok(Math.abs(t-1-i*period)<.025));
  assert.equal(lyricApplyAttacks(lyricRepeatGroups(W),audio),0);
  assert.equal(W[0][0][0],.3);assert.equal(W[2][0][0],11);
}
assert.equal(lyricRepeatGroups([[[1,'hey'],[8,'hey']]]).length,0);
assert.equal(lyricRepeatGroups([[[1,'a'],[2,'b']]]).length,0);
console.log('PASS 48 repeat patterns, line breaks, punctuation, silence, stable retry and nonrepeats');
