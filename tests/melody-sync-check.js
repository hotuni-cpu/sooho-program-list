// node tests/melody-sync-check.js — 외부 음원이나 실제 사용자 파일 없이 마디 대응과 가사 자리 검사
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const src = fs.readFileSync(path.join(__dirname, '..', 'viewer.html'), 'utf8');
function section(a,b) {
  const i = src.indexOf(a), j = src.indexOf(b,i);
  assert(i >= 0 && j > i, a);
  return src.slice(i,j);
}
const {partMap,clockBars,notationLyrics} = Function(
  "const LY_MARK='\\u2061', LY_END='\\u2062', SOLFA_MARK='\\u2060';\n" +
  section('function partMap(', 'const PART_RX =') + section('function lyricUnits(', 'function melodyStaff(') +
  'return {partMap,clockBars,notationLyrics}'
)();
const score = n => ({masterBars:Array.from({length:n},() => ({
  timeSignatureNumerator:4, timeSignatureDenominator:4, calculateDuration:()=>3840
}))});
const range = n => Array.from({length:n},(_,i)=>i);
const base = score(24), source = score(24), p = range(25).map(i=>2*i);
for (const delay of [-1.35,1.35]) {
  const q = p.map((s,j)=>j>=6 && j<16 ? s+delay : s);
  const {map,best} = partMap(p,q,base,source);
  assert.deepEqual(map,range(24));
  assert.deepEqual(best,map);
  const intro = partMap(p,q.slice(1),base,score(23));
  assert.deepEqual(intro.map,range(24).slice(1));
  assert.deepEqual(intro.best,[-1,...range(23)]);
  const odd = score(24);
  odd.masterBars[11].timeSignatureNumerator = 3;
  assert(partMap(p,q,base,odd).map.includes(-1), '박자표가 다르면 자동으로 메우지 않음');
}
const cut = range(24).map(i=>p[i+(i>=6 ? 1 : 0)]);
assert.deepEqual(partMap(p,cut,base,score(23)).map,range(24).filter(i=>i!==6));
const beat = (i,v,tie=false)=>({playbackStart:480*i, playbackDuration:480, isRest:!v,
  notes:v ? [{realValue:v,isTieDestination:tie}] : []});
const a = [beat(0),...range(7).map(i=>beat(i+1,60+i))];
const b = [beat(0,67),beat(1,68),beat(2,69),beat(6)];
const track = {staves:[{bars:[a,b].map(beats=>({voices:[{beats}]}))}]};
const clock = {rows:[{bi:0,at:480,end:3360,w:'가나다라마바'}, {bi:0,at:3360,end:5000,w:'사아자'}]};
const copy = JSON.stringify(clock);
function words() {
  const pos = notationLyrics(base,track,clockBars(clock),true);
  return [a,b].map(list=>list.map(n=>pos.get(n)?.split('\u2062').at(-1) || '-').join(''));
}
assert.deepEqual(words(),['-가나다라마바사','아-자-']);
b[0] = beat(0,66,true);
assert.deepEqual(words(),['-가나다라마바사','-아자-']);
assert.equal(JSON.stringify(clock),copy);
base.masterBars[1].isRepeatStart = true;
assert.equal(words()[1],'----');
base.masterBars[1].isRepeatStart = false;
b[0] = beat(0);
assert.equal(words()[1],'----');
console.log('마디 대응, 앞부분 생략, 박자 변경, 붙임줄, 쉼표, 반복과 가사 시각 보존 통과');
