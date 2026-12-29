// Guard against reinstating the eight periodic checks in the viewer and Android app.
const fs = require('node:fs'), assert = require('node:assert/strict');
const read = file => fs.readFileSync(file,'utf8');
const mic = read('android/app/src/main/java/kr/sooho/app/MicService.java');
const viewer = read('viewer.html');
const study = read('music-study.js'), proof = read('proof-learning.js');
assert.doesNotMatch(mic,/wantRun|wantLoop|updLoop|Thread\.sleep|ss\.setSoTimeout|sooho-want|sooho-upd/);
assert.match(mic,/ss\.accept\(\)/);
assert.match(mic,/idleStop = \(\) -> \{ if \(client == null\) stopNow\(\); \}/);
assert.doesNotMatch(viewer,/sooho-want|this\.want\(|go\(n \+ 1\), 250/);
assert.match(viewer,/addEventListener\('sooho-converter-ready'.*once:true/);
const sync = viewer.slice(viewer.indexOf('const algoSync='),viewer.indexOf('const algoStoreSet='));
assert.ok(sync.includes('function pull()'));
assert.doesNotMatch(sync,/setTimeout|setInterval|wake\(\d+|wake\(delay/);
assert.doesNotMatch(study,/wake\(\d+|setTimeout\(\(\)=>tryReview|failed\?delay|keys\(\)\.length\)wake/);
assert.doesNotMatch(proof,/wake\(\d+|catch\(\(\)=>wake/);
for(const code of [study,proof])assert.match(code,/['"]online['"]/);
console.log('PASS eight repeating checks removed');

const activity = read('android/app/src/main/java/kr/sooho/app/MainActivity.java');
assert.doesNotMatch(activity,/prepareYellowMic|yellowMicStarted/);
assert.match(activity,/BIND_AUTO_CREATE/);
assert.match(activity,/unbindService/);
assert.match(mic,/one\.accept\(\)/);
assert.match(mic,/finally \{ finished\.run\(\); \}/);
assert.doesNotMatch(viewer+read('index.html'),/47615\/upd/);
for (const file of ['viewer.html','tuner.js','download11.html','score4.html'])
  assert.match(read(file),/SoohoLocal\/1.*prompt\('sooho-local'/);
console.log('PASS on-demand app bridge');
