const assert=require('node:assert/strict');
const html=require('fs').readFileSync(__dirname+'/../viewer.html','utf8');
const i=html.indexOf('const stamp = (d = new Date())');
assert(i>0);
const {stamp,recordingLabel}=Function(html.slice(i,html.indexOf('const songName',i))+'return {stamp,recordingLabel}')();
const stamp1=stamp(new Date(2026,11,31,23,6,8));
assert.equal(stamp1,'2026-12-31 23∶06∶08');
assert.equal(stamp(new Date(2027,0,1,0,0,1)),'2027-01-01 00∶00∶01');
for(const time of [stamp1,'2026-12-31 23-06-08']){
 for(const ext of ['wav','webm','ogg','m4a','mp3'])
  assert.equal(recordingLabel('녹음 '+time+' 12-34-56.'+ext),'2026-12-31 23:06:08 12-34-56');
}
console.log('recording-name OK');
