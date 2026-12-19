// Local canvas only. Run with an optional previous score-v4.js to compare the same images.
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const {createCanvas,Path2D}=require('@napi-rs/canvas');
const root=path.resolve(__dirname,'..');
const win={document:{createElement:()=>createCanvas(1,1),querySelector:()=>null},Path2D,
  localStorage:{getItem:()=>null,setItem(){}},location:{pathname:'/tests/engine-host.html'},
  fetch:async()=>{throw Error('offline');}};
function load(file){
  const src=fs.readFileSync(file,'utf8');
  const run=vm.compileFunction(src,['window','document','localStorage','Path2D','fetch','location','ScoreV3','ScoreV4','TabGP'],{filename:file});
  run(win,win.document,win.localStorage,Path2D,win.fetch,win.location,win.ScoreV3,win.ScoreV4,win.TabGP);
}
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js'])load(path.join(root,f));
win.ScoreV3.templates();
const current=win.ScoreV4;
let previous;
if(process.argv[2]){load(path.resolve(process.argv[2]));previous=win.ScoreV4;}
function measure(engine,sample,bass){
  win.ScoreV4=engine;
  const {canvas,truth}=sample, g=truth.gap, t=performance.now();
  const model=engine.analyze(canvas,{first:true}),ms=Math.round(performance.now()-t);
  if(bass){
    const rests=truth.bars.flat().filter(e=>e.rest&&e.units===2);
    const found=model.rests.filter(r=>r.label==='erest');
    const hit=(r,e)=>Math.abs((r.box[0]+r.box[2])/2-e.x)<g*.6;
    return {ms,total:rests.length,ok:rests.filter(e=>found.some(r=>hit(r,e))).length,
      extra:found.filter(r=>!rests.some(e=>hit(r,e))).length};
  }
  const {truth:total,ok,wrong,miss,extra}=win.SynthTab.score(model,truth);
  const joins=model.digits.filter(d=>d.chordPair);
  for(const d of joins){
    assert(d.guessed&&d.smallPair&&d.guitarPair&&!d.verified);
    assert(truth.digits.some(q=>q.v===d.label&&Math.abs(q.x-d.x)<g*.3&&Math.abs(q.y-d.y)<g*.15));
  }
  const thirteens=joins.filter(d=>d.label==='13').length;
  const tab=win.TabScan.toTab([model],{});
  let beats=0,correct=0;
  for(const [i,x0] of truth.bars.slice(0,-1).entries()){
    const cols=new Map();
    for(const q of truth.digits.filter(q=>q.x>x0&&q.x<truth.bars[i+1])){
      if(!cols.has(q.x))cols.set(q.x,[]);
      cols.get(q.x).push((5-q.string)+':'+q.v);
    }
    const seen=tab.bars[i]?.beats.filter(b=>b.notes.length).map(b=>b.notes.map(n=>n.string+':'+n.fret).sort().join('+'))||[];
    [...cols.values()].forEach((c,j)=>{beats++;if(c.sort().join('+')===seen[j])correct++;});
  }
  return {ms,total,ok,wrong,miss,extra,joins:joins.length,thirteens,beats,correct};
}
const rows=[
  ['diagnosis',47291,{gap:14,twoDigit:.55}],
  ['independent-a',74021,{gap:14,twoDigit:.5,maxChord:4}],
  ['independent-b',56331,{gap:14,width:1150,twoDigit:.42,maxChord:4}],
  ['bass-control',53719,{gap:13,measures:2,width:820,restRate:.42,xRate:.12}]
];
for(const [i,[id,seed,opt]] of rows.entries()){
  const bass=id==='bass-control',make=()=>bass?win.SynthTab.makeBass(seed,opt):win.SynthTab.makeTab(seed,opt);
  const sample=make(),out={};
  const order=previous?(i%2?['after','before']:['before','after']):['after'];
  for(const key of order)out[key]=measure(key==='after'?current:previous,sample,bass);
  const {before,after}=out;
  console.log(JSON.stringify({id,before,after}));
  if(before)assert(after.ok>=before.ok&&after.extra<=before.extra&&(bass||after.correct>=before.correct));
  if(!i)assert(after.ok>=48&&after.extra<=9&&after.thirteens>0);
  if(i===1||i===2)assert(after.ok>=[0,50,62][i]&&after.correct>=[0,16,21][i]&&after.joins>0);
  if(bass)assert(after.ok>=1&&after.extra===0);
}
