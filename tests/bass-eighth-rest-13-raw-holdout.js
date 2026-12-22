/* Fresh fixed-seed holdout for 13px rests weakened by staff-line removal.
   Synthetic truth only; never training data. */
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
context.window=context;context.globalThis=context;
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js'])vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..',f),'utf8'),context,{filename:f});
const out=vm.runInContext(`(()=>{ScoreV3.templates();const out=[];for(const c of [
 {id:'unseen-13-rest',seeds:[3000011,3030053,3060097,3090139,3120173,3150217,3180259,3210301,3240347,3270389,3300431,3330473],opt:{gap:13,restRate:.32,xRate:.14,width:1360}},
 {id:'unseen-13-no-rest',seeds:[3360517,3390559,3420601,3450643],opt:{gap:13,restRate:0,xRate:.15,width:1240,noQrest:true}},
 {id:'unseen-13-qrest',seeds:[3480689,3510731,3540773,3570817],opt:{gap:13,restRate:0,xRate:.14,width:1280}},
 {id:'unseen-12-control',seeds:[3600859,3630901],opt:{gap:12,restRate:.32,xRate:.14,width:1310}},
 {id:'unseen-14-control',seeds:[3660943,3690989],opt:{gap:14,restRate:.3,xRate:.14,width:1400}},
 {id:'unseen-20-control',seeds:[3721031,3751073],opt:{gap:20,restRate:.3,xRate:.14,width:1700}}
]){const a={id:c.id,correct:0,truth:0,extra:0,exactBars:0,bars:0,eighthTruth:0,eighthFound:0,eighthFalse:0,recovered:0,recoveredRight:0,recoveredReview:0,rawRecovery:0,ms:0,images:c.seeds.length},sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units,got=e=>e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:'r'+e.units;
 for(const sd of c.seeds){const {canvas,truth}=SynthTab.makeBass(sd,c.opt),t=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),tab=TabScan.toTab([m],{});a.ms+=performance.now()-t;const all=truth.bars.flat(),eighth=all.filter(e=>e.rest&&e.units===2),rests=m.rests.filter(r=>r.label==='erest'),match=(r,e)=>Math.abs((r.box[0]+r.box[2])/2-e.x)<truth.gap*.6;a.eighthTruth+=eighth.length;a.eighthFound+=eighth.filter(e=>rests.some(r=>match(r,e))).length;a.eighthFalse+=rests.filter(r=>!eighth.some(e=>match(r,e))).length;
  for(const r of rests.filter(r=>r.recoveredEighth)){a.recovered++;if(eighth.some(e=>match(r,e)))a.recoveredRight++;if(r.recoveredRaw13)a.rawRecovery++;const bi=truth.bars.findIndex(bar=>bar.some(e=>e.rest&&e.units===2&&match(r,e)));if(r.guess&&r.score<.83&&!r.verified&&tab.bars[bi]?.at?.review?.reasons.includes('inferred-rest'))a.recoveredReview++;}
  truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];a.bars++;a.truth+=bar.length;a.extra+=Math.max(0,b.length-bar.length);let n=0;for(let j=0;j<bar.length;j++)if(b[j]&&sig(bar[j])===got(b[j]))n++;a.correct+=n;if(n===bar.length&&b.length===bar.length)a.exactBars++;});}
 a.ms=Math.round(a.ms);out.push(a);}return out;})()`,context);
console.log(JSON.stringify(out,null,2));
for(const a of out){assert.equal(a.recovered,a.recoveredRight);assert.equal(a.recovered,a.recoveredReview);assert.equal(a.eighthFalse,0);}
const [rest,noRest,qRest]=out;assert.equal(rest.extra,0);assert.equal(noRest.eighthTruth,0);assert.equal(qRest.eighthTruth,0);assert.equal(noRest.recovered,0);assert.equal(qRest.recovered,0);assert.equal(noRest.extra,0);assert.equal(qRest.extra,0);
const loader=fs.readFileSync(path.resolve(__dirname,'../tabscan.js'),'utf8');
assert(loader.includes('score-v3.js?v=7d6979b1a59a'));assert(loader.includes('score-v4.js?v=8db138fadab8'));
for(const file of ['viewer.html','capture7.html','mp3tab.html'])assert(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8').includes('tabscan.js?v=63e2adad32a4'),file+' cache key');
