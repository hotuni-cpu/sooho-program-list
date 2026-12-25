/* Fixed-seed synthetic holdout for a standalone fret 1 misread as 4.
   Synthetic truth only; never training data. */
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});context.window=context;context.globalThis=context;
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js'])vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..',f),'utf8'),context,{filename:f});
const plan=[
 {id:'gap14-independent',gap:14,seeds:Array.from({length:30},(_,i)=>7003001+i*4001),width:1400},
 {id:'gap12-control',gap:12,seeds:Array.from({length:8},(_,i)=>7304001+i*4003),width:1320},
 {id:'gap13-control',gap:13,seeds:Array.from({length:8},(_,i)=>7405001+i*4007),width:1360},
 {id:'gap16-control',gap:16,seeds:Array.from({length:8},(_,i)=>7506001+i*4013),width:1480},
 {id:'gap20-control',gap:20,seeds:Array.from({length:8},(_,i)=>7607001+i*4019),width:1700}
];
context.PLAN=plan;
const out=vm.runInContext(`(()=>{ScoreV3.templates();const out=[],sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units,got=e=>e&&e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:e?'r'+e.units:'missing';for(const c of PLAN){const a={id:c.id,images:c.seeds.length,correct:0,truth:0,exactBars:0,bars:0,oneTruth:0,oneFound:0,oneAsFour:0,fourTruth:0,fourFound:0,falseOneFromFour:0,guessedOne:0,ms:0};for(const seed of c.seeds){const q=SynthTab.makeBass(seed,{gap:c.gap,restRate:.22,xRate:.14,width:c.width}),t=performance.now(),m=ScoreV4.analyze(q.canvas,{first:true}),tab=TabScan.toTab([m],{});a.ms+=performance.now()-t;const all=q.truth.bars.flat();for(const e of all)for(const n of e.notes){const v=String(n.v);if(v!=='1'&&v!=='4')continue;const y=q.truth.top+n.line*q.truth.gap,d=m.digits.filter(d=>!d.reject&&!d.ignored&&Math.abs(d.x-e.x)<q.truth.gap*.65&&Math.abs(d.y-y)<q.truth.gap*.25).sort((x,z)=>Math.abs(x.x-e.x)-Math.abs(z.x-e.x))[0];if(v==='1'){a.oneTruth++;if(String(d?.label)==='1')a.oneFound++;if(String(d?.label)==='4')a.oneAsFour++;if(d?.not4)a.guessedOne++;}else{a.fourTruth++;if(String(d?.label)==='4')a.fourFound++;if(String(d?.label)==='1')a.falseOneFromFour++;}}
q.truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];let n=0;a.bars++;a.truth+=bar.length;for(let j=0;j<bar.length;j++)if(sig(bar[j])===got(b[j]))n++;a.correct+=n;if(n===bar.length&&b.length===bar.length)a.exactBars++;});}a.ms=Math.round(a.ms);out.push(a);}return out;})()`,context,{timeout:120000});
const stable=out.map(({ms,...x})=>x);
assert.equal(JSON.stringify(stable),JSON.stringify([
 {id:'gap14-independent',images:30,correct:910,truth:930,exactBars:101,bars:120,oneTruth:44,oneFound:44,oneAsFour:0,fourTruth:49,fourFound:49,falseOneFromFour:0,guessedOne:10},
 {id:'gap12-control',images:8,correct:248,truth:248,exactBars:32,bars:32,oneTruth:12,oneFound:12,oneAsFour:0,fourTruth:10,fourFound:10,falseOneFromFour:0,guessedOne:0},
 {id:'gap13-control',images:8,correct:248,truth:248,exactBars:32,bars:32,oneTruth:8,oneFound:8,oneAsFour:0,fourTruth:20,fourFound:20,falseOneFromFour:0,guessedOne:0},
 {id:'gap16-control',images:8,correct:248,truth:248,exactBars:32,bars:32,oneTruth:15,oneFound:15,oneAsFour:0,fourTruth:13,fourFound:13,falseOneFromFour:0,guessedOne:0},
 {id:'gap20-control',images:8,correct:248,truth:248,exactBars:32,bars:32,oneTruth:13,oneFound:13,oneAsFour:0,fourTruth:14,fourFound:14,falseOneFromFour:0,guessedOne:3}
]));
for(const x of stable){assert.equal(x.oneFound,x.oneTruth,x.id+' lost fret 1');assert.equal(x.oneAsFour,0,x.id+' kept a 1 as 4');assert.equal(x.fourFound,x.fourTruth,x.id+' changed a true 4');assert.equal(x.falseOneFromFour,0,x.id+' made a false 1');}
console.log(JSON.stringify(out,null,2));
