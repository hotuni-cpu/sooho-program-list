// node tests/melody-sync-check.js — 외부 음원이나 실제 사용자 파일 없이 마디 대응과 가사 자리 검사
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const src = fs.readFileSync(path.join(__dirname, '..', 'viewer.html'), 'utf8');
function section(a,b) {
  const i = src.indexOf(a), j = src.indexOf(b,i);
  assert(i >= 0 && j > i, a);
  return src.slice(i,j);
}
const {partMap,clockBars,notationLyrics,vocalAttack,applyPhraseBreaks,displayNarrations} = Function(
  "const LY_MARK='\\u2061', LY_END='\\u2062', SOLFA_GAP='\\u2060\\u2063가', SOLFA_MARK='\\u2060';\n" +
  section('function partMap(', 'const PART_RX =') + section('function lyricUnits(', 'function melodyStaff(') +
  'return {partMap,clockBars,notationLyrics,vocalAttack,applyPhraseBreaks,displayNarrations}'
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
b[2].notes[0].isDead=true;
assert.deepEqual(words(),['-가나다라마바사','아-자-'], '보컬 X에 배정된 음절 유지');
assert(vocalAttack(b[2]));
for (const flag of ['slideType','slideInType','slideOutType','isTieDestination']) {
  assert(!vocalAttack({notes:[{isDead:true,[flag]:1}]}));
}
assert(!vocalAttack({notes:[{isDead:true},{isDead:true}]}));
assert(!vocalAttack({notes:[{isDead:true}],graceType:1}));
delete b[2].notes[0].isDead;
b[0] = beat(0,66,true);
assert.deepEqual(words(),['-가나다라마바사','-아자-']);
assert.equal(JSON.stringify(clock),copy);
base.masterBars[1].isRepeatStart = true;
assert.equal(words()[1],'----');
base.masterBars[1].isRepeatStart = false;
b[0] = beat(0);
assert.equal(words()[1],'----');
console.log('마디 대응, 앞부분 생략, 박자 변경, 붙임줄, 쉼표, 반복과 가사 시각 보존 통과');
// 시간표의 한글 낱말이 마디선을 넘을 때 보컬 음절과 재발음하지 않는 음을 대조한다.
const phrase = [[null,null,63,65,67],[67,64,67,64,67,64,67],[67,64,67,64,67,64,67,65],[65,null,null]];
const lengths = [[8,2,2,2,2],[2,2,2,2,2,4,2],[2,2,2,2,2,2,2,2],[4,4,8]];
const voice = phrase.map((p,bi)=>{
  let ticks=0;
  const beats=p.map((v,i)=>{
    const b={playbackStart:ticks,playbackDuration:lengths[bi][i]*240,isRest:v===null,notes:v===null?[]:[{realValue:v}]};
    ticks+=b.playbackDuration;
    return b;
  });
  return {voices:[{beats}]};
});
const timings={v:1,n:4,rows:[
  [0,10,12,'가'],[0,12,20,'나다라마'],[1,6,8,'바'],[1,8,10,'사'],[1,10,14,'아'],[1,14,18,'자'],
  [2,2,6,'차'],[2,6,18,'카'],[3,15,26,'타파하가나']
].map(([bi,at,end,w])=>({bi,at:at*240,end:end*240,w,pass:0,sg:end*240}))};
const old=JSON.stringify(timings);
function shown() {
  const mapping=notationLyrics(score(4),{staves:[{bars:voice}]},clockBars(timings),true);
  return voice.map(b=>b.voices[0].beats.map(note=>mapping.get(note)?.split('\u2062').at(-1)||'-').join(''));
}
const expected=['--가나다','-라마바사아자','-차카타파하가나','---'];
assert.deepEqual(shown(),expected);
for (const bar of voice.slice(1)) bar.voices[0].beats[0].notes[0].isTieDestination=true;
assert.deepEqual(shown(),expected);
assert.equal(JSON.stringify(timings),old);
console.log('네 마디의 시간표 보존, 마디 사이 음절과 붙임줄 대조 통과');

// 첫 박에 앞 구절이 끝나고 쉼표 뒤에 새 구절이 시작된다. 끝 단어는 다음 마디로 이어진다.
const make = data => ({voices:[{beats:data.map(([at,len,pitch])=>({
  playbackStart:at*240, playbackDuration:len*240, isRest:!pitch,
  notes:pitch ? [{realValue:pitch}] : []
}))}]});
const split = {staves:[{bars:[
  make([[0,8,60],[8,8,62]]),
  make([[0,4,63],[4,2,64],[6,2,65],[8,2,65],[10,2,67],[12,4,69]]),
  make([[0,4,70],[4,4],[8,4,72],[12,4,74]]),
  make([[0,2,76],[2,2,77],[4,2,78],[6,2,79],[8,8]])
]}]};
const rows=[
  {bi:0,at:0,end:3840,w:'가나다'},
  {bi:1,at:0,end:4800,w:'라마바사아'},
  {bi:2,at:1920,end:2880,w:'자',start:true},
  {bi:2,at:2880,end:5760,w:'차카타파하'}
];
const small=score(4);
function splitWords() {
  const notes=notationLyrics(small,split,clockBars({rows}),true);
  return split.staves[0].bars.map(b=>b.voices[0].beats.map(n=>notes.get(n)?.split('\u2062').at(-1)||'-').join(''));
}
assert.deepEqual(splitWords(),['가나','다라마-바사','아-자차','카타파하-']);
small.masterBars[3].isRepeatStart=true;
assert.equal(splitWords()[3],'-----');
small.masterBars[3].isRepeatStart=false;
rows[3].end-=1;
assert.equal(splitWords()[3],'-----');
rows[3].end+=1;
rows[1].end=3840;
assert.equal(splitWords()[2].startsWith('아'),false);
console.log('구절 끝, 쉼표, 뒤 구절의 마디선과 반복 경계 통과');

// 보컬과 공용 악보를 다시 만들면 예전 PDF 검토 표시만 갱신한다.
const store = new Map();
const writeChecks = Function('localStorage','recHash','songKey',
  section('function writePdfChecks(', 'S.partFiles = async')+'return writePdfChecks'
)({getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},k=>k,k=>k);
const key='gpv.fitGreen.test';
writeChecks('test',[2,4]);
assert.deepEqual(JSON.parse(store.get(key)).green,[2,4]);
writeChecks('test',[]);
assert.deepEqual(JSON.parse(store.get(key)).green,[]);
assert.equal(JSON.parse(store.get(key)).todo,0);
for (const changes of [{from:'audio'},{redo:1},{chg:[1]}]) {
  const old=JSON.stringify({green:[2],todo:1,from:'pdf-parts',...changes});
  store.set(key,old);
  writeChecks('test',[]);
  assert.equal(store.get(key),old);
}
console.log('PDF 재인식 때 남은 검토 표시 정리 및 음원 보정 이력 보존 통과');

// 쉼표로 구분된 두 마디에 걸친 다섯 음절. 원래 시각과 두 번째 절은 유지한다.
{
  const left = make([[0,8],[8,2],[10,2,72],[12,2,72],[14,2,72]]);
  const right = make([[0,2,69],[2,6,69],[8,8]]);
  const before = make([[0,4,71],[4,4],[8,8]]);
  const after = make([[0,2],[2,2,72],[4,2,71],[6,2,69],[8,8]]);
  const voice = {staves:[{bars:[before,left,right,after]}]};
  const s=score(4), first=left.voices[0].beats, last=right.voices[0].beats;
  const oldNotes = JSON.stringify([first,last].map(arr=>arr.map(b=>[b.playbackStart,b.playbackDuration,b.notes])));
  first[2].__ly=['여행','둘째 절'];
  first[3].__ly=['갈까요'];
  const clock=s.__wordClock={n:4,rows:[
    {bi:0,at:0,end:960,w:'앞'},
    {bi:1,at:2400,end:3360,w:'여행'},
    {bi:1,at:3360,end:5040,w:'갈까요'},
    {bi:3,at:480,end:960,w:'뒤'}
  ]};
  const kept=JSON.stringify(clock);
  s.masterBars[2].isRepeatStart=true;
  assert(!applyPhraseBreaks(s,voice,''));
  s.masterBars[2].isRepeatStart=false;
  last[1].notes[0].isTieDestination=true;
  assert(!applyPhraseBreaks(s,voice,''));
  delete last[1].notes[0].isTieDestination;
  const partial = JSON.parse(JSON.stringify(voice));
  const old = partial.staves[0].bars[1].voices[0].beats;
  old[2].__ly = ['행'];
  assert(!applyPhraseBreaks(score(4),partial,'다른 곡.gp'));
  assert(applyPhraseBreaks(score(4),partial,'퇴사할게여.gp'));
  assert.deepEqual(old.slice(2).map(b=>b.__ly[0]),['여','행','갈']);
  assert(applyPhraseBreaks(s,voice,''));
  const labels=notationLyrics(s,voice,clockBars(clock),true);
  const read=b=>labels.get(b)?.split('\u2062').at(-1)||'-';
  assert.deepEqual(first.map(read),['-','-','여','행','갈']);
  assert.deepEqual(last.map(read),['까','요','-']);
  assert.equal(read(before.voices[0].beats[0]),'앞');
  assert.equal(read(after.voices[0].beats[1]),'뒤');
  assert.deepEqual(first[2].__ly,['여','둘째 절']);
  assert.equal(JSON.stringify(clock),kept);
  assert.equal(JSON.stringify([first,last].map(arr=>arr.map(b=>[b.playbackStart,b.playbackDuration,b.notes]))),oldNotes);
  assert.deepEqual([...first,...last].map(b=>b.__ly?.[0]||'-'),['-','-','여','행','갈','까','요','-']);
}
console.log('마디선을 넘는 다섯 음절, 이웃 구절, 2절과 자막 시각 보존 통과');

// 실제 예전 변환 모양. 대사가 다음 마디 첫 음까지 밀려도 대사는 한 번만 표시한다.
{
  const sc=score(3), track={staves:[{bars:[
    make([[0,4,71],[4,4],[8,8]]),
    make([[0,8],[8,2],[10,2,72],[12,2,72],[14,2,72]]),
    make([[0,2,69],[2,6,69],[8,8]])
  ]}]};
  const bs=track.staves[0].bars.map(bar=>bar.voices[0].beats);
  const rows=['나나이거또거짓말','하네 여','행','갈까요'].map((w,k)=>({bi:[0,1,1,2][k],at:[480,0,2880,0][k],end:3600,w}));
  sc.__wordClock={n:3,rows};
  const clock=JSON.stringify(sc.__wordClock);
  const sung=bs.flat().filter(vocalAttack);
  sung.forEach((b,i)=>b.__ly=[['나나이거또거짓말','하네','여','행','갈까','요'][i]]);
  assert(applyPhraseBreaks(sc,track,'퇴사할게여.gp'));
  const map=notationLyrics(sc,track,clockBars(sc.__wordClock),true);
  assert.deepEqual(sung.map(b=>map.get(b)?.split('\u2062').at(-1)||'-'),['-','여','행','갈','까','요']);
  const notes=bs.flat().map(b=>b.__ly);
  assert(!notes.some(row=>row?.length>1));
  displayNarrations(sc,track);
  displayNarrations(sc,track);
  const printed=bs.flat().flatMap(b=>b.lyrics||[]).filter(t=>t.includes('거짓말'));
  assert.equal(printed.length,1);
  assert.equal(printed[0].split('\u2062').at(-1),'(너 너 이거 또 거짓말하네 음)');
  assert.deepEqual(bs.flat().map(b=>b.__ly),notes);
  assert(!sc.masterBars.some(m=>m.repeatCount || m.isRepeatStart || m.isRepeatEnd || m.alternateEndings));
  assert.equal(JSON.stringify(sc.__wordClock),clock);
}
{
  const gp=fs.readFileSync(path.join(__dirname,'..','tabgp.js'),'utf8');
  const start=gp.indexOf('function narrationText(');
  assert(start>=0);
  const parse=Function(gp.slice(start,gp.indexOf('  root.TabGP =',start))+'return narrationText;')();
  const {splitNarrations,narrationBars,lyTokens}=Function(
    section('function splitNarrations(','  /* 보컬 줄기(악기별로 나누기)에서 10ms')+
    'return {splitNarrations,narrationBars,lyTokens};'
  )();
  const es=[0,1,2].map(index=>({index,start:index*1000,end:(index+1)*1000}));
  assert.equal(parse('나레이션: (안녕하세요)'),'(안녕하세요)');
  assert.equal(parse('（안녕하세요）'),'(안녕하세요)');
  assert.equal(parse('너를 (다시) 봐'),'');
  for(const line of ['(C#7)','(x2)','(1절)','(기타 솔로)','(후렴 반복)']) assert.equal(parse(line),'');
  const got=splitNarrations('가나\n2마디 내레이션: 잘 지냈어\n여/행/갈/까/요',parse);
  assert.deepEqual(lyTokens(got.lyrics),['가','나','여','행','갈','까','요']);
  assert.deepEqual([...narrationBars(got.spoken,es,t=>t,[],0)],[[1,'(잘 지냈어)']]);
  const timed=splitNarrations('[00:02.00] (너도 잘 지내)',parse);
  assert.deepEqual([...narrationBars(timed.spoken,es,t=>t,[],0)],[[2,'(너도 잘 지내)']]);
  const plain=splitNarrations('하나\n[Narr.] 반가워',parse);
  assert.deepEqual([...narrationBars(plain.spoken,es,t=>t,[{bi:0},{bi:1}],0)],[[1,'(반가워)']]);
}
console.log('나레이션 분리, 가사 위치, 중복·새 절·반복 방지와 마디·시각 입력 통과');
