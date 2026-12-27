const assert=require('node:assert/strict');
const s=require('fs').readFileSync('viewer.html','utf8');
const part=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
const {targets,windows,consensus}=new Function(
  part('  function lyReadW(', '  /*')+
  part('  function lyricReviewTargets(', '  async function lyAutoFix(')+
  part('  function lyricWindows(', '  async function lyWordFix(')+
  'return {targets:lyricReviewTargets,windows:lyricWindows,consensus:lyricConsensus}')();
const W=[[[1,'a'],[2,'b']],[[4,'c'],[4,'d']],[[15,'e']]];
assert.deepEqual([...targets(W,'[00:01] a <00:02>x\n\n[00:15] e')],[0,1]);
const plan=windows(W,1,30,true);
assert(plan.jobs.every(j=>j.t1>14&&j.t1<=15));
const trial=[{w:0,t:4,conf:.3},{w:1,t:12,conf:.3}];
assert.deepEqual(consensus(W,plan,[trial,trial],1),[{i:1,times:[4,12]}]);
assert.deepEqual(consensus(W,plan,[trial,trial.slice(1)],1),[]);
console.log('PASS changed words, restored phrases, sustained vocals and missing evidence');
