// 몇 초마다 되묻는 방식과 어림잡아 기다리는 방식이 다시 들어오지 않게 지킨다.
// (2026-12-29 20:30 수호: 「몇초마다 응답대기 하는 방식이 싫어」)
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const between=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,'구간 없음: '+a);return s.slice(i,j);};
const viewer=read('viewer.html'),drum=read('drum-score.js');
// 드럼 AI 정밀 제작: 시간을 세어 되풀이하지 않는다. 오류는 「다시 시도」 단추로 넘긴다.
const smart=between(drum,'async function smartDrums(','\nasync function compareDrums(');
assert.doesNotMatch(smart,/pause\(|setTimeout|setInterval|초 후 재시도/);
assert.match(smart,/「다시 시도」/);
assert.doesNotMatch(read('upload-proof.js'),/pause:ms=>/);
// 신호를 받는 곳
assert.match(between(viewer,'function resumeDocPosition(','\n  }\n'),/addEventListener\('sooho-doc-open'/);
assert.match(viewer,/dispatchEvent\(new Event\('sooho-doc-open'\)\)/);
assert.match(between(viewer,'function shoptOnLoad(','\n  }\n'),/whenScoreReady\(/);
assert.match(between(viewer,'function scheduleFillOption(','\n  }\n'),/partChanges\.addEventListener\('change'/);
const fresh=between(viewer,'function audioFreshAfter(','\n  function songForget(');
assert.match(fresh,/addEventListener\('sooho-score-ready'/);
assert.doesNotMatch(fresh,/setTimeout/);
assert.equal(viewer.split('.finally(recDone)').length-1,3,'녹음 저장 끝 신호');
assert.match(viewer,/busy\('녹음을 마무리하는 중…'\); await recClosed\(\);/);
// 노란 앱: 음원 끝에서 0.02초마다 깨어나지 않는다.
assert.doesNotMatch(read('android/app/src/main/java/kr/sooho/app/NativePlayer.java'),/Thread\.sleep/);
for(const f of fs.readdirSync(path.join(__dirname,'..')).filter(f=>/^[\w-]+\.(js|html)$/.test(f)&&f!=='alphatab-sooho.js'))
  assert.doesNotMatch(read(f),/\bsetInterval\s*\(/,f+' 반복 타이머');
console.log('PASS 이벤트 방식 유지');
