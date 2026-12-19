/* 4-line 14px TAB: independent generated truth, never training data.
   Node + @napi-rs/canvas, no real network, no app. Optional previous V3/V4: compare against same samples. */
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const previous=process.argv.length===4;
function check(v3,v4){
  const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
  context.window=context;context.globalThis=context;
  for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js'])vm.runInContext(fs.readFileSync(f==='score-v3.js'&&v3?v3:f==='score-v4.js'&&v4?v4:path.resolve(__dirname,'..',f),'utf8'),context,{filename:f});
  return vm.runInContext(`(()=>{
    ScoreV3.templates();
    const out=[];
    for(const c of [{id:'diagnosis',seeds:[1709,2729],opt:{gap:14,restRate:.22,xRate:.16}},
     {id:'independent-rest-rich',seeds:[29173,36107,48271,50909],opt:{gap:14,restRate:.31,xRate:.11}},
     {id:'independent-note-rich',seeds:[61231,71777,85121,94109],opt:{gap:14,restRate:.05,xRate:.2}},
     {id:'13px-prior-diagnosis',seeds:[40319,75899],opt:{gap:13,restRate:.28,xRate:.12}}]){
      const a={id:c.id,correct:0,truth:0,extra:0,exactBars:0,bars:0,eighthTruth:0,eighthFound:0,eighthFalse:0,recovered:0,recoveredRight:0,recoveredReview:0,pairs:0,pairsRight:0,ms:0,images:c.seeds.length};
      const sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
      const got=e=>e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:'r'+e.units;
      for(const sd of c.seeds){
        const {canvas,truth}=SynthTab.makeBass(sd,c.opt),t=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),tab=TabScan.toTab([m],{});
        a.ms+=performance.now()-t;
        const all=truth.bars.flat(), eighth=all.filter(e=>e.rest&&e.units===2),rests=m.rests.filter(r=>r.label==='erest');
        const match=(r,e)=>Math.abs((r.box[0]+r.box[2])/2-e.x)<truth.gap*.6;
        a.eighthTruth+=eighth.length;a.eighthFound+=eighth.filter(e=>rests.some(r=>match(r,e))).length;
        a.eighthFalse+=rests.filter(r=>!eighth.some(e=>match(r,e))).length;
        for(const r of rests.filter(r=>r.recoveredEighth)){a.recovered++;if(eighth.some(e=>match(r,e)))a.recoveredRight++;const bi=truth.bars.findIndex(bar=>bar.some(e=>e.rest&&e.units===2&&match(r,e)));if(r.guess&&r.score<.83&&!r.verified&&tab.bars[bi]?.at?.review?.reasons.includes('inferred-rest'))a.recoveredReview++;}
        for(const d of m.digits.filter(d=>d.bassPair)){a.pairs++;if(all.some(e=>e.notes.some(n=>String(n.v)===d.label&&Math.abs(d.x-e.x)<truth.gap*.65&&Math.abs(d.y-(truth.top+n.line*truth.gap))<truth.gap*.25)))a.pairsRight++;}
        truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];a.bars++;a.truth+=bar.length;a.extra+=Math.max(0,b.length-bar.length);let n=0;for(let j=0;j<bar.length;j++)if(b[j]&&sig(bar[j])===got(b[j]))n++;a.correct+=n;if(n===bar.length&&b.length===bar.length)a.exactBars++;});
      }
      a.ms=Math.round(a.ms);out.push(a);
    }
    return out;
  })()`,context);
}
const base=previous?check(process.argv[2],process.argv[3]):null,after=check();
console.log(JSON.stringify({base,after},null,2));
for(const a of after){assert.equal(a.recovered,a.recoveredRight);assert.equal(a.recovered,a.recoveredReview);assert.equal(a.pairs,a.pairsRight);}
for(let i=0;i<after.length;i++){assert(after[i].correct>=[60,83,96,22][i],'beat regression '+after[i].id);assert(after[i].eighthFound>=[9,36,3,5][i],'rest recall regression '+after[i].id);assert.equal(after[i].eighthFalse,0);}
assert.equal(after[3].pairs,0);assert(after[3].eighthFound>=9 && after[3].correct>=35 && after[3].recovered>=4);
if(base)for(let i=0;i<after.length;i++){assert(after[i].correct>=base[i].correct,'beat regression '+after[i].id);assert(after[i].eighthFalse<=base[i].eighthFalse,'false-rest regression '+after[i].id);}
