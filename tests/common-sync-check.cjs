// Offline common-clock regression: no browser, real audio, API, or shared server.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const s=fs.readFileSync(process.argv[2]||path.join(__dirname,'../viewer.html'),'utf8');
const section=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j)};
const one=name=>{const i=s.indexOf('function '+name+'('), j=s.indexOf('\n  }',i);assert.ok(i>=0&&j>i,name);return s.slice(i,j+4)};
const data=new Map([
 ['gpv.syncDone.v2.part',JSON.stringify([{part:{pts:[0,1]},done:1}])],
 ['gpv.syncDone.v2.common',JSON.stringify([{sync:{pts:[0,2],drumParts:{1:{pts:[0,1]}},partDone:{1:'x'},ok:1},done:1}])],
 ['gpv.syncUndo.song',JSON.stringify([{sync:{pts:[0,2],drumParts:{2:{pts:[0,1]}}}}])],
 ['unrelated','keep']
]);
const localStorage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
const c=vm.createContext({localStorage,console,S:{score:null},AUX:{sync:null},hasPartNotes:t=>!!t.notes});
vm.runInContext(section('  function cleanCommonSync(', '  const AUX =')+section('  function auxBarAt(', '  /* 앞부분')+section('  function syncCheckWith(', '  /* 악기마다 시작')+one('commonCandidateQuality')+'\n'+section('  function syncOdd(', '  /* 박자 미세조정'),c);
const eq=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
const repair=(p,e,h=0)=>c.commonBarRepair(p,e,h);
const even=[0,2,4,6,8,10,12];
eq(repair(even,even).changed,[]);
eq(repair([0,2,4,7,8,10,12],even).points,even);
eq(repair([0,2,4,7,8,10,12],even,3).changed,[]);
const mixed=[0,2,4,5.5,7.5,9.5,11.5];
eq(repair(mixed,mixed).changed,[]);
eq(repair([0,2,4,6.2,7.5,9.5,11.5],mixed).points,mixed);
eq(repair([0,2,4,6,9,12,15],even).changed,[]);
eq(repair([0,2,4,3,8,10,12],even).changed,[]);
c.cleanSyncHistory();
assert.equal(data.has('gpv.syncDone.v2.part'),false);
eq(JSON.parse(data.get('gpv.syncDone.v2.common')),[{sync:{pts:[0,2]},done:1}]);
eq(JSON.parse(data.get('gpv.syncUndo.song')),[{sync:{pts:[0,2]}}]);
assert.equal(data.get('unrelated'),'keep');
const score={tracks:[{name:'Drums',notes:true},{name:'Bass',notes:true}]};c.S.score=score;c.AUX.sync={refPart:'Bass'};
assert.equal(c.commonReferenceIndex(score),1);c.AUX.sync={};assert.equal(c.commonReferenceIndex(score),0);
const T={bars:[0,4,8,12,16,20],end:24,barSec:even.slice(0,-1),endSec:12,onsets:[0,1,2,4,5.5,7,8,9,11,12,13.5,15,16,17,18,20,21.5,23]};
const env=new Float32Array(1500);for(const t of T.onsets)env[Math.round(t*50)]=1;
const good={pts:even},falseComplete={pts:even.map(t=>t+.25),ok:123,keep:true};
const quality=y=>c.commonCandidateQuality(env,y,T,null);
assert.ok(quality(good));assert.ok(!quality(falseComplete)||quality(good).score>quality(falseComplete).score);
eq(quality({...good,ok:123,keep:true}),quality(good));
assert.equal(c.commonCandidateQuality(new Float32Array(1500),good,T,null),null);
assert.equal(c.commonCandidateQuality(env,{pts:even.map(t=>t+50)},T,null),null);
assert.match(s,/function drumMap\(\)\{return null;\}/);
assert.match(s,/function drumViewTick\(tick\)\{return tick;\}/);
assert.match(s,/function syncScopeIndex\(\)\{return -1;\}/);
assert.match(s,/async function auxOkLoad\(\)\{return null;\}/);
console.log('common sync: synthetic assertions passed; no real audio or server');
