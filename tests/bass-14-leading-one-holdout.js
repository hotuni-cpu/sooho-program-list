/* Fresh fixed-seed holdout for 14px bass two-digit frets whose narrow 1 is read as 4.
   Synthetic truth only; never training data. */
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});context.window=context;context.globalThis=context;
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js'])vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..',f),'utf8'),context,{filename:f});
const out=vm.runInContext(`(()=>{ScoreV3.templates();const out=[];for(const c of [
 {id:'unseen-14-mixed',seeds:[5201731,5231773,5261817,5291859,5321901,5351947,5381989,5412031,5442073,5472119,5502161,5532203],opt:{gap:14,restRate:.3,xRate:.14,width:1400}},
 {id:'unseen-14-no-rest',seeds:[5562249,5592291,5622333,5652377],opt:{gap:14,restRate:0,xRate:.15,width:1400,noQrest:true}},
 {id:'unseen-14-qrest',seeds:[5682419,5712461,5742503,5772549],opt:{gap:14,restRate:0,xRate:.14,width:1400}},
 {id:'unseen-13-control',seeds:[5802591,5832633],opt:{gap:13,restRate:.3,xRate:.14,width:1360}},
 {id:'unseen-20-control',seeds:[5862677,5892719],opt:{gap:20,restRate:.3,xRate:.14,width:1700}}
]){const a={id:c.id,correct:0,truth:0,extra:0,exactBars:0,bars:0,twoDigitTruth:0,twoDigitFound:0,pairs:0,pairsRight:0,leadOne:0,leadOneRight:0,ms:0,images:c.seeds.length},sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units,got=e=>e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:'r'+e.units;
 for(const sd of c.seeds){const {canvas,truth}=SynthTab.makeBass(sd,c.opt),t=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),tab=TabScan.toTab([m],{});a.ms+=performance.now()-t;const all=truth.bars.flat(),two=all.filter(e=>e.notes.some(n=>/^1[0-2]$/.test(String(n.v))));a.twoDigitTruth+=two.length;for(const e of two)if(m.digits.some(d=>String(d.label)===String(e.notes[0].v)&&Math.abs(d.x-e.x)<truth.gap*.65&&Math.abs(d.y-(truth.top+e.notes[0].line*truth.gap))<truth.gap*.25))a.twoDigitFound++;
  for(const d of m.digits.filter(d=>d.bassPair)){a.pairs++;if(all.some(e=>e.notes.some(n=>String(n.v)===d.label&&Math.abs(d.x-e.x)<truth.gap*.65&&Math.abs(d.y-(truth.top+n.line*truth.gap))<truth.gap*.25)))a.pairsRight++;if(d.bassLeadingOne){a.leadOne++;if(all.some(e=>e.notes.some(n=>String(n.v)===d.label&&Math.abs(d.x-e.x)<truth.gap*.65&&Math.abs(d.y-(truth.top+n.line*truth.gap))<truth.gap*.25)))a.leadOneRight++;}}
  truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];a.bars++;a.truth+=bar.length;a.extra+=Math.max(0,b.length-bar.length);let n=0;for(let j=0;j<bar.length;j++)if(b[j]&&sig(bar[j])===got(b[j]))n++;a.correct+=n;if(n===bar.length&&b.length===bar.length)a.exactBars++;});}
 a.ms=Math.round(a.ms);out.push(a);}return out;})()`,context);
console.log(JSON.stringify(out,null,2));
for(const a of out){assert.equal(a.pairs,a.pairsRight);assert.equal(a.leadOne,a.leadOneRight);}
const loader=fs.readFileSync(path.resolve(__dirname,'..','tabscan.js'),'utf8');
assert(loader.includes('score-v4.js?v=e68b680e9ee3'));
for(const file of ['viewer.html','capture7.html','mp3tab.html'])assert(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8').includes('tabscan.js?v=c7c9890d3adb'),file+' cache key');
const stable=out.map(({ms,...x})=>x);
assert.equal(JSON.stringify(stable),JSON.stringify([
 {id:'unseen-14-mixed',correct:355,truth:372,extra:0,exactBars:34,bars:48,twoDigitTruth:26,twoDigitFound:21,pairs:14,pairsRight:14,leadOne:6,leadOneRight:6,images:12},
 {id:'unseen-14-no-rest',correct:119,truth:128,extra:0,exactBars:8,bars:16,twoDigitTruth:11,twoDigitFound:9,pairs:8,pairsRight:8,leadOne:2,leadOneRight:2,images:4},
 {id:'unseen-14-qrest',correct:116,truth:124,extra:0,exactBars:8,bars:16,twoDigitTruth:11,twoDigitFound:10,pairs:8,pairsRight:8,leadOne:1,leadOneRight:1,images:4},
 {id:'unseen-13-control',correct:62,truth:62,extra:0,exactBars:8,bars:8,twoDigitTruth:4,twoDigitFound:4,pairs:0,pairsRight:0,leadOne:0,leadOneRight:0,images:2},
 {id:'unseen-20-control',correct:58,truth:62,extra:0,exactBars:4,bars:8,twoDigitTruth:3,twoDigitFound:3,pairs:0,pairsRight:0,leadOne:0,leadOneRight:0,images:2}
]));
