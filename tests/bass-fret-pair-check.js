/* Offline independent synthetic bass TAB holdout. Existing @napi-rs/canvas required; no network.
   node tests/bass-fret-pair-check.js [previous score-v4.js for comparison] */
const assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm'),path=require('path'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const storage=new Map(),context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
context.window=context;context.globalThis=context;
for(const f of ['learn.js','aihelp.js','score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){
 let source=fs.readFileSync(f==='score-v4.js'&&process.argv[2]?process.argv[2]:path.resolve(__dirname,'..',f),'utf8');
 if(f==='score-v4.js'&&!process.argv[2])source=source.replace('root.ScoreV4={','root.ScoreV4={smallFretPairs,');
 vm.runInContext(source,context,{filename:f});
}
if(!process.argv[2]){
 const cases=vm.runInContext(`(()=>{
 const w=160,h=160,gr=new Uint8Array(w*h).fill(255);
 function check(opt={}){
 const a={label:'1',x:44,y:64,box:[42,59,46,69],score:.91,margin:.1},b={label:'2',x:55,y:64,box:[51,59,59,69],score:.92,margin:.12,...opt.flag};
 const raw=gr.slice();if(opt.ink)for(let x=47;x<=50;x++)raw[64*w+x]=40;
 const stem={x:50,anchor:44,dir:-1,near:24,far:8};
 const s={gap:opt.gap||16,top:32,bot:80,lines:Array.from({length:opt.lineCount||4},(_,i)=>({y:32+i*16,a:32+i*16,b:32+i*16})),bars:opt.bars||[],rhythm:{stems:opt.stems||[{...stem,...opt.stem}]}};
 const m={digits:[a,b],staves:[s]};ScoreV4.smallFretPairs(raw,raw,w,h,m);return {labels:m.digits.map(d=>d.label).join(','),guess:m.digits[0].guessed,score:m.digits[0].score,bassPair:m.digits[0].bassPair,verified:m.digits[0].verified};}
 return [{}, {stems:[{x:44,anchor:44,dir:-1},{x:55,anchor:55,dir:-1}]},{bars:[49]},{flag:{verified:true}},{flag:{paren:true}},{ink:true},{stems:[]},{stem:{dir:1}},{stem:{inner:true}},{stem:{recovered:true}},{stem:{anchor:null}},{lineCount:6},{gap:14},{gap:20}].map(check);
 })()`,context);
 assert.equal(cases[0].labels,'12');assert.equal(cases[0].guess,true);assert.equal(cases[0].bassPair,true);assert.equal(cases[0].score,.91);assert.notEqual(cases[0].verified,true);
 for(const r of cases.slice(1))assert.equal(r.labels,'1,2');
 console.log('Bass pair guard: distinct stems, bar, confirmed, paren, source ink, no stem, wrong direction, inner/recovered/unanchored stem, 6-line TAB and outside validated scale preserved.');
}
const results=vm.runInContext(`(()=>{
 ScoreV3.templates();
 const out=[];
 const cases=[{id:'holdout',seeds:[931,1723,3079,5119],opt:{}},{id:'different-gap',seeds:[1709,2729],opt:{gap:14,restRate:.22,xRate:.16}},{id:'larger',seeds:[4481,7883],opt:{gap:20,restRate:.18,xRate:.18}},{id:'new-check-15',seeds:[10103,16001],opt:{gap:15,restRate:.19,xRate:.1}},{id:'new-check-17',seeds:[11213,21701],opt:{gap:17,restRate:.18,xRate:.15}},{id:'new-check-18',seeds:[16103,28607],opt:{gap:18,restRate:.12,xRate:.20}}];
 const sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
 const got=e=>e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:'r'+e.units;
 for(const c of cases){const a={id:c.id,truth:0,correct:0,exactBars:0,bars:0,meter:0,missing:0,extra:0,pairs:0,correctPairs:0,tempo:0,ms:0,images:c.seeds.length};for(const sd of c.seeds){
   const {canvas,truth}=SynthTab.makeBass(sd,c.opt),t=performance.now();const model=ScoreV4.analyze(canvas,{first:true}),tab=TabScan.toTab([model],{});a.ms+=performance.now()-t;if(tab.bpm===truth.tempo)a.tempo++;
   for(const d of model.digits.filter(d=>d.bassPair)){a.pairs++;if(truth.bars.flat().some(e=>e.notes.some(n=>String(n.v)===d.label&&Math.abs(d.x-e.x)<truth.gap*.65&&Math.abs(d.y-(truth.top+n.line*truth.gap))<truth.gap*.25)))a.correctPairs++;}
   truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];a.bars++;a.truth+=bar.length;a.extra+=Math.max(0,b.length-bar.length);a.missing+=Math.max(0,bar.length-b.length);let ok=0;
    for(let j=0;j<bar.length;j++)if(b[j]&&sig(bar[j])===got(b[j]))ok++;
    a.correct+=ok;if(ok===bar.length&&b.length===bar.length)a.exactBars++;if(b.reduce((s,e)=>s+e.units,0)===bar.reduce((s,e)=>s+e.units,0))a.meter++;
   });a.extra+=tab.bars.slice(truth.bars.length).reduce((s,b)=>s+b.beats.length,0);
  }a.ms=Math.round(a.ms);out.push(a);}return out;
})()`,context);
console.log(JSON.stringify(results,null,2));
if(!process.argv[2]){
  // The exact independent truth belongs to SynthTab, not the engine's output.
  // Stable local canvas/font fixture: never accept a loss on a control group.
  const previous=[76,52,38,62,59,62];
  for(let i=0;i<results.length;i++){const a=results[i];assert.equal(a.correctPairs,a.pairs,'all new joins must match generated truth');assert(a.correct>=previous[i],'accuracy regressed: '+a.id);}
  assert(results[0].pairs>0);assert.equal(results[0].correct,results[0].truth);
  assert.equal(results[0].exactBars,results[0].bars);assert.equal(results[0].extra,0);
  assert.equal(results[1].pairs,0);assert.equal(results[2].pairs,0);
}
