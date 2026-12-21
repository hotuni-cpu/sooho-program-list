/* Fresh fixed-seed holdout for 12px rest fragments that can be mistaken for a fret pair.
   Synthetic truth only; never training data. Optional previous V3/V4 compare the same pages. */
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const previous=process.argv.length===4;
function check(v3,v4){
 const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
 context.window=context;context.globalThis=context;
 for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js'])vm.runInContext(fs.readFileSync(f==='score-v3.js'&&v3?v3:f==='score-v4.js'&&v4?v4:path.resolve(__dirname,'..',f),'utf8'),context,{filename:f});
 return vm.runInContext(`(()=>{ScoreV3.templates();const out=[];for(const c of [
  {id:'unseen-12-rest',seeds:[2114011,2144053,2174099,2204141,2234177,2264219,2294261,2324297,2354339,2384381,2414423,2444467],opt:{gap:12,restRate:.32,xRate:.14,width:1310}},
  {id:'unseen-12-no-rest',seeds:[2474511,2504557,2534593,2564639],opt:{gap:12,restRate:0,xRate:.15,width:1220,noQrest:true}},
  {id:'unseen-12-qrest',seeds:[2594681,2624723,2654767,2684809],opt:{gap:12,restRate:0,xRate:.14,width:1260}},
  {id:'unseen-13-control',seeds:[2714851,2744893],opt:{gap:13,restRate:.32,xRate:.14,width:1360}},
  {id:'unseen-14-control',seeds:[2774939,2804981],opt:{gap:14,restRate:.3,xRate:.14,width:1400}},
  {id:'unseen-20-control',seeds:[2835023,2865067],opt:{gap:20,restRate:.3,xRate:.14,width:1700}}
 ]){const a={id:c.id,correct:0,truth:0,extra:0,exactBars:0,bars:0,eighthTruth:0,eighthFound:0,eighthFalse:0,recovered:0,recoveredRight:0,recoveredReview:0,pairFragments:0,pairs:0,pairsRight:0,ms:0,images:c.seeds.length},sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units,got=e=>e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:'r'+e.units;
  for(const sd of c.seeds){const {canvas,truth}=SynthTab.makeBass(sd,c.opt),t=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),tab=TabScan.toTab([m],{});a.ms+=performance.now()-t;const all=truth.bars.flat(),eighth=all.filter(e=>e.rest&&e.units===2),rests=m.rests.filter(r=>r.label==='erest'),match=(r,e)=>Math.abs((r.box[0]+r.box[2])/2-e.x)<truth.gap*.6;a.eighthTruth+=eighth.length;a.eighthFound+=eighth.filter(e=>rests.some(r=>match(r,e))).length;a.eighthFalse+=rests.filter(r=>!eighth.some(e=>match(r,e))).length;
   for(const r of rests.filter(r=>r.recoveredEighth)){a.recovered++;if(eighth.some(e=>match(r,e)))a.recoveredRight++;if(r.recoveredPairFragments)a.pairFragments++;const bi=truth.bars.findIndex(bar=>bar.some(e=>e.rest&&e.units===2&&match(r,e)));if(r.guess&&r.score<.83&&!r.verified&&tab.bars[bi]?.at?.review?.reasons.includes('inferred-rest'))a.recoveredReview++;}
   for(const d of m.digits.filter(d=>d.bassPair)){a.pairs++;if(all.some(e=>e.notes.some(n=>String(n.v)===d.label&&Math.abs(d.x-e.x)<truth.gap*.65&&Math.abs(d.y-(truth.top+n.line*truth.gap))<truth.gap*.25)))a.pairsRight++;}
   truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];a.bars++;a.truth+=bar.length;a.extra+=Math.max(0,b.length-bar.length);let n=0;for(let j=0;j<bar.length;j++)if(b[j]&&sig(bar[j])===got(b[j]))n++;a.correct+=n;if(n===bar.length&&b.length===bar.length)a.exactBars++;});}
  a.ms=Math.round(a.ms);out.push(a);}return out;})()`,context);
}
const base=previous?check(process.argv[2],process.argv[3]):null,after=check();console.log(JSON.stringify({base,after},null,2));
for(const a of after){assert.equal(a.recovered,a.recoveredRight);assert.equal(a.recovered,a.recoveredReview);assert.equal(a.pairs,a.pairsRight);assert.equal(a.eighthFalse,0);}
const [rest,noRest,qRest]=after;assert.equal(rest.extra,0);assert.equal(noRest.eighthTruth,0);assert.equal(qRest.eighthTruth,0);assert.equal(noRest.recovered,0);assert.equal(qRest.recovered,0);assert.equal(noRest.extra,0);assert.equal(qRest.extra,0);
if(base){assert(rest.eighthFound>=base[0].eighthFound);assert(rest.correct>=base[0].correct);for(let i=0;i<after.length;i++){assert(after[i].extra<=base[i].extra);assert(after[i].eighthFalse<=base[i].eighthFalse);}}
const loader=fs.readFileSync(path.resolve(__dirname,'../tabscan.js'),'utf8');
assert(loader.includes("score-v4.js?v=8ae0d054574f"));
for(const file of ['viewer.html','capture7.html','mp3tab.html'])
 assert(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8').includes('tabscan.js?v=3f3f8ff093a0'),file+' cache key');

