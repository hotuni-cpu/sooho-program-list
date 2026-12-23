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
assert(loader.includes('score-v4.js?v=60537a2df95b'));
for(const file of ['viewer.html','capture7.html','mp3tab.html'])assert(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8').includes('tabscan.js?v=3837f9a2c921'),file+' cache key');
const stable=out.map(({ms,...x})=>x);
assert.equal(JSON.stringify(stable),JSON.stringify([
 {id:'unseen-14-mixed',correct:366,truth:372,extra:0,exactBars:42,bars:48,twoDigitTruth:26,twoDigitFound:26,pairs:19,pairsRight:19,leadOne:0,leadOneRight:0,images:12},
 {id:'unseen-14-no-rest',correct:124,truth:128,extra:0,exactBars:13,bars:16,twoDigitTruth:11,twoDigitFound:11,pairs:10,pairsRight:10,leadOne:0,leadOneRight:0,images:4},
 {id:'unseen-14-qrest',correct:119,truth:124,extra:0,exactBars:11,bars:16,twoDigitTruth:11,twoDigitFound:11,pairs:9,pairsRight:9,leadOne:0,leadOneRight:0,images:4},
 {id:'unseen-13-control',correct:62,truth:62,extra:0,exactBars:8,bars:8,twoDigitTruth:4,twoDigitFound:4,pairs:0,pairsRight:0,leadOne:0,leadOneRight:0,images:2},
 {id:'unseen-20-control',correct:62,truth:62,extra:0,exactBars:8,bars:8,twoDigitTruth:3,twoDigitFound:3,pairs:0,pairsRight:0,leadOne:0,leadOneRight:0,images:2}
]));
// Negative control: a real closing parenthesis beside fret 1 must not become fret 11.
context.drawParen=text=>{const q=context.SynthTab.makeBass(998877,{gap:14,restRate:0,xRate:0,width:1400,noQrest:true}),e=q.truth.bars[0].find(x=>x.notes.length),n=e.notes[0],y=q.truth.top+n.line*q.truth.gap,x=e.x,c=q.canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(x-18,y-8,36,17);c.fillStyle='#111';c.fillRect(x-18,y,36,1);c.font='bold 15px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y+.5);return {canvas:q.canvas,x,y};};
for(const text of ['1)','(1)','(1)']){context.parenCase=context.drawParen(text);const labels=vm.runInContext(`ScoreV4.analyze(parenCase.canvas,{first:true}).digits.filter(d=>!d.reject&&!d.ignored&&Math.abs(d.x-parenCase.x)<25&&Math.abs(d.y-parenCase.y)<8).map(d=>String(d.label))`,context);assert(!labels.includes('11'),text+' must remain parenthesized');}

