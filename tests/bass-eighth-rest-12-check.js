/* 4-line 12px TAB: independent generated truth, never training data.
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
    for(const c of [
     {id:'diagnosis-12',seeds:[165701,64091],opt:{gap:12,restRate:.3,xRate:.14,width:1260}},
     {id:'independent-12-rest',seeds:[601421,637271,684337,719333],opt:{gap:12,restRate:.32,xRate:.14,width:1310}},
     {id:'independent-12-no-rest',seeds:[758939,791189],opt:{gap:12,restRate:0,xRate:.15,width:1220,noQrest:true}},
     {id:'independent-12-qrest',seeds:[833909,877421],opt:{gap:12,restRate:0,xRate:.14,width:1260}},
     {id:'13px-control',seeds:[64091,82937],opt:{gap:13,restRate:.32,xRate:.14,width:1360}},
     {id:'14px-control',seeds:[190271],opt:{gap:14,restRate:.3,xRate:.14,width:1400}},
     {id:'20px-control',seeds:[205019],opt:{gap:20,restRate:.3,xRate:.14,width:1700}}]){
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
assert.equal(after[0].eighthTruth,18);assert(after[0].eighthFound>=15&&after[0].correct>=53&&after[0].pairs>=1);assert.equal(after[0].extra,0);
assert.equal(after[1].eighthTruth,39);assert(after[1].eighthFound>=21&&after[1].correct>=76&&after[1].recovered>=21&&after[1].pairs>=1);assert.equal(after[1].extra,0);
for(const a of after.slice(0,4))assert.equal(a.eighthFalse,0);
assert.equal(after[2].recovered,0);assert.equal(after[2].correct,64);assert.equal(after[2].extra,0);assert(after[2].pairs>=2);assert.equal(after[3].recovered,0);
if(base){
 assert(after[1].eighthFound>base[1].eighthFound,'no independent gain');
 for(let i=0;i<after.length;i++){assert(after[i].correct>=base[i].correct,'beat regression '+after[i].id);assert(after[i].extra<=base[i].extra,'extra beat regression '+after[i].id);assert(after[i].eighthFalse<=base[i].eighthFalse,'false rest regression '+after[i].id);}
 for(let i=4;i<after.length;i++)for(const k of ['correct','truth','extra','exactBars','eighthTruth','eighthFound','eighthFalse','recovered','pairs'])assert.equal(after[i][k],base[i][k],'changed control '+after[i].id);
}
