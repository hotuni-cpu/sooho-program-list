// 음원 연결 창의 실제 HTML 생성과 조절 이벤트만 분리해 시험한다. 재생·공유·저장 없음.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const read = p => fs.readFileSync(__dirname + '/../' + p, 'utf8');
const src = read('viewer.html');
function part(start,end) {
  const i=src.indexOf(start), j=src.indexOf(end,i+start.length);
  assert(i>=0 && j>i,start);
  return src.slice(i,j);
}
const noop=()=>{}, handlers={}, box={};
const pad={querySelector:s=>s==='#frontSync input'?{addEventListener:noop}:s==='#astraSyncOn'?{}:null,setAttribute:noop,addEventListener(k,f){(handlers[k] ||= []).push(f);}};
let css;
const document={
  createElement:n=>n==='aside'?pad:{}, head:{appendChild:s=>{css=s.textContent;}},
  body:{appendChild:noop}, addEventListener:noop, querySelector:()=>null,querySelectorAll:()=>[],
  getElementById:id=>id==='auxStem'?box:null
};
const window={};
vm.runInNewContext(read('stems.js'),{window});
const engine=window.StemEngine;
engine.setMix=noop;
const AUX={name:'test',stem:{key:'mock'},mix:engine.presetMix('all')};
const S={tracks:Array.from({length:4},()=>({volume:1,mute:false}))};
const volNo=v=>String(Math.round(v/20)),volSnap=v=>Math.round(Math.max(0,Math.min(200,v))/20)*20;
const ctx=vm.createContext({
  volNo,volSnap,
  window,document,AUX,S,STEM:()=>engine,el:{rngAudio:{value:'50'}},setTimeout:noop,
  frontControls:noop,drawerSwipe:noop,bassMuteSync:noop,stemForTrack:noop,guestParts:()=>[],allPartsOn:()=>true,
  stemInstTracks:n=>{const i=['vocals','guitar','bass','drums'].indexOf(n);return i<0?[]:[i];},
  rememberMix:noop,rememberGuest:noop,onTrackSoundChanged:noop,renderMixerSoon:noop,stemRemix:noop, RM_NAME:{}
});
vm.runInContext([
  part('  function stemInstState(', '  // 파트 하나만 보는 중'),
  part('  function guitarMissing(', '  /* 원곡과 악보 길이 견주기 — 1단계'),
  part('  function stemAct(', '  // 지금 마디 한 개의 길이'),
  part('  function auxPanel(show)', '  function auxPanelFill()'),
  'auxPanel(false);stemPanel();'
].join('\n'),ctx);
function rows() {
  const list=[...box.innerHTML.matchAll(/<div class="r sr"><span class="t">([^<]+)<\/span>(.*?)<\/div>/g)];
  assert.deepEqual(list.map(m=>m[1]),['보컬','기타','베이스','건반','그 외','드럼']);
  for(const [,name,html] of list){
    const n=engine.SOURCES.find(n=>engine.SHORT[n]===name);
    assert(html.includes('data-s="'+n+'"'));
    assert(html.includes('data-a="mute-'+n+'"'));
    assert.equal(html.includes('data-a="inst-'+n+'"'),!['other','piano'].includes(n));
    assert(html.includes(['other','piano'].includes(n)?'악보에 없음':'data-i="'+n+'"'));
  }
}
const click=b=>handlers.click.forEach(f=>f({target:{closest:()=>b}}));
const mute=a=>click({dataset:{a},closest:()=>null});
function volume(key,value){
  const input={dataset:{[key]:'bass'},value,closest:()=>({querySelector:()=>({})})};
  for(const k of ['input','change']) handlers[k].forEach(f=>f({target:{closest:s=>s==='input[data-'+key+']'?input:null}}));
}
rows();
assert.match(css,/#auxPad \.r\.sr\{flex-wrap:nowrap/);
assert.doesNotMatch(css,/\.r\.sr\{flex-wrap:wrap/);
assert.doesNotMatch(box.innerHTML+css,/stem-side|data-side|scoreSide/);
assert.match(box.innerHTML,/<span class="sa">음원<\/span><span class="si">악보 악기<\/span>/);
assert.match(css,/repeat\(2,minmax\(0,1fr\)\)/);
assert.match(css,/\.pm-wrap \{ display:contents/);
assert.match(css,/\.pm-wrap input \{ display:none/);
assert.doesNotMatch(css,/\.(sa|si)\s*\{[^}]*display:\s*none/);
function checkBass(audioMuted,scoreMuted){
  ctx.stemPanel(); rows();
  for (const [prefix,off] of [['mute',audioMuted],['inst',scoreMuted]]){
    const match=box.innerHTML.match(new RegExp('data-a="'+prefix+'-bass"[^>]*aria-pressed="(true|false)"[^>]*>([^<]+)'));
    assert.equal(match[1],String(off));
    assert.equal(match[2],off?'켜기':'끄기');
  }
  assert.equal(AUX.mix.m.bass,audioMuted);
  assert.equal(S.tracks[2].mute,scoreMuted);
  assert.equal(AUX.mix.g.bass,1.05);
  assert.equal(S.tracks[2].volume,.95);
}
volume('s',105); volume('i',95); checkBass(false,false);
mute('mute-bass'); checkBass(true,false);
mute('inst-bass'); checkBass(true,true);
mute('mute-bass'); checkBass(false,true);
mute('inst-bass'); checkBass(false,false);
mute('inst-guitar'); assert(!AUX.mix.m.guitar); assert(S.tracks[1].mute);
assert.match(box.innerHTML,/data-all="1"/);assert.match(box.innerHTML,/data-allsyn="1"/);
assert.match(box.innerHTML,/data-grp="1"/);
console.log('PASS six rows, both controls, four independent mute combinations, volumes and redraw');

assert.match(css,/button\[data-a\]\[aria-pressed="false"\] \{ background:#b52c2c/);
assert.match(css,/button\[data-a\]\[aria-pressed="true"\] \{ background:transparent/);
volume('i',0);mute('inst-bass');assert.equal(S.tracks[2].volume,1);
volume('s',0);mute('mute-bass');assert.equal(AUX.mix.g.bass,1);
S.sound='audio';S.vol={synth:0};
ctx.writeMaster=(k,off)=>{assert.equal(k,'synth');assert(!off);S.vol.synth=1};
ctx.setSoundKeep=mode=>S.sound=mode;
assert(ctx.stemInstState('bass').off);
mute('inst-bass');assert.equal(S.sound,'mix');assert.equal(S.vol.synth,1);
assert(!ctx.stemInstState('bass').off);
AUX.stem.peaks={other:[42]};ctx.stemPanel();
assert.match(box.innerHTML,/기타가 따로 분리되지/);
AUX.stem.peaks.guitar=[22];ctx.stemPanel();assert.doesNotMatch(box.innerHTML,/기타가 따로 분리되지/);
