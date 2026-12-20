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
const noop=()=>{}, handlers={}, box={dataset:{},querySelectorAll:()=>buttons};
const buttons=['audio','score'].map(side=>({
  dataset:{side}, closest:s=>s==='#auxStem'?box:true,
  setAttribute(k,v){this[k]=v;}
}));
const pad={setAttribute:noop,addEventListener(k,f){(handlers[k] ||= []).push(f);}};
let css;
const document={
  createElement:n=>n==='aside'?pad:{}, head:{appendChild:s=>{css=s.textContent;}},
  body:{appendChild:noop}, addEventListener:noop, querySelectorAll:()=>[],
  getElementById:id=>id==='auxStem'?box:null
};
const window={};
vm.runInNewContext(read('stems.js'),{window});
const engine=window.StemEngine;
engine.setMix=noop;
const AUX={name:'test',stem:{key:'mock'},mix:engine.presetMix('all')};
const S={tracks:Array.from({length:4},()=>({volume:1,mute:false}))};
const ctx=vm.createContext({
  window,document,AUX,S,STEM:()=>engine,el:{rngAudio:{value:'50'}},setTimeout:noop,
  drawerSwipe:noop,bassMuteSync:noop,stemForTrack:noop,guestParts:()=>[],allPartsOn:()=>true,
  stemInstTracks:n=>{const i=['vocals','guitar','bass','drums'].indexOf(n);return i<0?[]:[i];},
  rememberMix:noop,rememberGuest:noop,onTrackSoundChanged:noop,renderMixerSoon:noop,stemRemix:noop, RM_NAME:{}
});
vm.runInContext([
  part('  function stemInstState(', '  // 파트 하나만 보는 중'),
  part('  function stemInstHtml(', '  /* 원곡과 악보 길이 견주기 — 1단계'),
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
assert.match(css,/@container stem \(min-width:600px\)/);
assert.match(css,/#auxStem\[data-side="score"\] \.sa/);
assert.match(css,/#auxStem:not\(\[data-side="score"\]\) \.si/);
volume('s',105); mute('mute-bass'); click(buttons[1]);
assert.equal(box.dataset.side,'score');
assert.equal(buttons[1]['aria-pressed'],'true');
volume('i',95); mute('inst-guitar'); ctx.stemPanel(); rows();
assert.match(box.innerHTML,/data-side="score" aria-pressed="true"/);
click(buttons[0]); ctx.stemPanel(); rows();
assert.equal(box.dataset.side,'audio');
assert.equal(AUX.mix.g.bass,1.05); assert(AUX.mix.m.bass); assert(!AUX.mix.m.guitar);
assert.equal(S.tracks[2].volume,.95); assert(!S.tracks[2].mute); assert(S.tracks[1].mute);
console.log('PASS six instrument rows, source switching, independent volumes and mutes, redraw and CSS rules');
