// 악보마다 재생 구간을 따로 갖는다. 원본과 분리 음원은 그대로 보존한다.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const v=fs.readFileSync(path.join(__dirname,'../viewer.html'),'utf8');
function section(a,b){let i=v.indexOf(a),j=v.indexOf(b,i);assert(i>=0&&j>i,a);return v.slice(i,j)}
const sync={pts:[0,1,2],skips:[[1,3]]};
const S={score:{__playClock:{inT:sync.pts,outT:sync.pts,skips:sync.skips}}};
const api=new Function('S','syncCopy',section('  const skipsOf =','  async function syncStem')+
 section('  function stpPlan()', '  const stpAe =')+section('  function stemPlaybackView','  async function stpLoad')+
 section('  function scoreAudioEdit','  function writePartGrid')+
 ';return {stpMap,skipCut,skipAdd,stemPlaybackView,scoreAudioEdit,readAudioEdit}')(S,structuredClone);
assert.equal(api.stpMap(1)[0],3);
assert.equal(api.stpMap(1,true)[0],1);
const samples=Int16Array.from({length:28},(_,i)=>i+1);
const original=new Blob([Int16Array.from(Array.from(samples).flatMap(x=>[x,-x]))]);
(async()=>{
 const cuts=api.skipAdd(sync,2,3);
 assert.deepEqual(cuts,[[1,3],[4,5]]);
 const data=api.scoreAudioEdit({...sync,skips:cuts},2);
 assert(!api.readAudioEdit(data,3));
 assert(!api.readAudioEdit({...data,skips:[[3,1]]},2));
 const expected=[1,2,3,4,13,14,15,16,21,22,23,24,25,26,27,28];
 for(const edit of [data,api.readAudioEdit(JSON.parse(JSON.stringify(data)),2)]){
   const view=api.stemPlaybackView(original,4,edit.skips);
   for(let i=0;i<3;i++){
     const stereo=new Int16Array(await view.arrayBuffer());
     assert.deepEqual(Array.from(stereo),expected.flatMap(x=>[x,-x]));
     assert.deepEqual(Array.from(api.skipCut(Float32Array.from(samples),4,edit)),expected);
   }
 }
 assert.equal(api.stemPlaybackView(original,4,[]),original);
 assert.equal(original.size,112);
 assert.equal(api.stemPlaybackView(original,4,[[0,1],[5,1e9]]).size,64);
 console.log('audio-edit-replay OK');
})().catch(e=>{console.error(e);process.exitCode=1});
