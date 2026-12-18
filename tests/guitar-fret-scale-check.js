/* Offline synthetic guitar TAB scale comparison; no training, network, or real scores.
   node tests/guitar-fret-scale-check.js [previous-score-v4.js] */
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path'),{createCanvas,Path2D}=require('@napi-rs/canvas');
function check(previous){
 const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
 context.window=context;context.globalThis=context;
 for(const f of ['learn.js','aihelp.js','score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){let source=fs.readFileSync(f==='score-v4.js'&&previous?previous:path.resolve(__dirname,'..',f),'utf8');if(f==='score-v4.js'&&!previous)source=source.replace('root.ScoreV4={','root.ScoreV4={smallFretPairs,');vm.runInContext(source,context,{filename:f});}
 if(!previous){
  const cases=vm.runInContext(`(()=>{const w=160,h=190;return [{},{two:true},{bars:[50]},{ink:true},{flag:{verified:true}},{flag:{ghost:true}},{flag:{paren:true}},{stem:{dir:-1}},{stem:{inner:true}},{stem:{recovered:true}},{stem:{anchor:null}},{stem:{near:100}},{stem:{far:121}},{gap:15},{gap:17}].map(o=>{const G=o.gap||16,top=32,bot=top+5*G,y=top+2*G,g=new Uint8Array(w*h).fill(255);if(o.ink)for(let x=47;x<=50;x++)g[y*w+x]=0;const a={label:'1',x:44,y,box:[42,y-5,46,y+5],score:.9,margin:.1},b={label:'3',x:55,y,box:[51,y-5,59,y+5],score:.91,margin:.1,...o.flag},stem={x:50,anchor:44,dir:1,near:bot+6,far:bot+34,...o.stem};const m={digits:[a,b],staves:[{gap:G,top,bot,bars:o.bars||[],lines:Array.from({length:6},(_,i)=>({y:top+i*G,a:top+i*G,b:top+i*G})),rhythm:{stems:o.two?[{...stem,x:44},{...stem,x:55}]:[stem]}}]};ScoreV4.smallFretPairs(g,g,w,h,m);return {labels:m.digits.map(d=>d.label).join(','),guess:a.guessed&&!a.verified&&a.guitarPair&&a.smallPair};});})()`,context);
  assert.equal(cases[0].labels,'13');assert.equal(cases[0].guess,true);for(const c of cases.slice(1))assert.equal(c.labels,'1,3');
  const added=vm.runInContext(`ScoreLearn.styleHarvest([{digits:[{label:'13',z:Array(320).fill(1),box:[42,59,59,69],score:.9,margin:.1,smallPair:true,guitarPair:true,guessed:true}]}],'synthetic only').added`,context);assert.equal(added,0,'unconfirmed pair must not become a learned style');
 } 
 return vm.runInContext(`(()=>{
  ScoreV3.templates();const out=[];
  for(const c of [{id:'diagnosis',seed:81307,gap:16,twoDigit:.55},{id:'independent-1',seed:63097,gap:16,twoDigit:.55},{id:'independent-2',seed:90421,gap:16,twoDigit:.35},{id:'single-control',seed:53917,gap:16,twoDigit:.001},{id:'unchanged-14',seed:72931,gap:14,twoDigit:.55},{id:'unchanged-13',seed:60859,gap:13,twoDigit:.55}]){
   const {canvas,truth}=SynthTab.makeTab(c.seed,c),start=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),ms=Math.round(performance.now()-start),sc=SynthTab.score(m,truth);
   const ds=m.digits.filter(d=>!d.reject&&!d.ignored);
   const matches=(q,d)=>Math.abs(q.x-d.x)<c.gap*.8&&Math.abs(q.y-d.y)<c.gap*.45;
   const th=truth.digits.filter(q=>q.v==='13'),found13=th.filter(q=>{const dd=ds.filter(d=>matches(q,d));return dd.length===1&&dd[0].label==='13';}).length;
   const pairs=ds.filter(d=>d.guitarPair),right=pairs.filter(d=>truth.digits.some(q=>matches(q,d)&&q.v===d.label));
   const tab=TabScan.toTab([m],{}),cols={},bars=[];truth.digits.forEach(d=>{const k=Math.round(d.x);(cols[k]||=[]).push(d);});Object.keys(cols).map(Number).sort((a,b)=>a-b).forEach(x=>{const bi=truth.bars.findIndex(bx=>bx>x)-1;(bars[bi]||=[]).push(cols[x].map(d=>(5-d.string)+':'+d.v).sort().join('+'));});const got=tab.bars.map(b=>b.beats.filter(bt=>bt.notes.length).map(bt=>bt.notes.map(n=>n.string+':'+n.fret).sort().join('+')));let beat=0,beatTotal=0;bars.forEach((bar,i)=>bar.forEach((v,j)=>{beatTotal++;if(got[i]?.[j]===v)beat++;}));
   out.push({beat,beatTotal,id:c.id,gap:c.gap,n:sc.truth,ok:sc.ok,wrong:sc.wrong,miss:sc.miss,extra:sc.extra,truth13:th.length,found13,pairs:pairs.length,right:right.length,review:pairs.filter(d=>d.guessed&&!d.verified).length,ms});
  }return out;
 })()`,context);
}
const base=process.argv[2]?check(process.argv[2]):null,after=check();console.log(JSON.stringify({base,after},null,2));

for(const [i,a] of after.entries()){assert.equal(a.pairs,a.right,'false merge '+a.id);assert.equal(a.pairs,a.review,'unconfirmed merge not in review '+a.id);assert(a.ok>=[60,50,57,59,40,53][i]);assert(a.found13>=[6,2,3,0,2,3][i]);assert(a.beat>=[31,31,31,32,13,32][i]);if(base){assert(a.ok>=base[i].ok&&a.extra<=base[i].extra&&a.miss<=base[i].miss&&a.beat>=base[i].beat,'regression '+a.id);}}
assert.equal(after[3].pairs,0);assert.equal(after[5].pairs,0);
