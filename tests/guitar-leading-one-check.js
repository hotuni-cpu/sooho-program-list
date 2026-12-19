/* Offline 14px guitar leading 1 vs 4 comparison; no training, network, or real scores.
   node tests/guitar-leading-one-check.js [previous-score-v4.js] */
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path'),{createCanvas,Path2D}=require('@napi-rs/canvas');
function check(previous){
 const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
 context.window=context;context.globalThis=context;
 for(const f of ['learn.js','aihelp.js','score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){let source=fs.readFileSync(f==='score-v4.js'&&previous?previous:path.resolve(__dirname,'..',f),'utf8');if(f==='score-v4.js'&&!previous)source=source.replace('root.ScoreV4={','root.ScoreV4={smallFretPairs,');vm.runInContext(source,context,{filename:f});}
 if(!previous){
  const cases=vm.runInContext(`(()=>{
    const w=160,h=190;
    return [{},{cross:true},{noFlag:true},{noSpine:true},{two:true},{bar:true},{ink:true},{verified:true},{ghost:true},{paren:true},{ai:true},{owner:true},{tailAI:true},{weakTail:true},{noAnchor:true},{recovered:true},{wrongDir:true},{gap:16},{gap:15},{high:true},{noStem:true}].map(o=>{
      const G=o.gap||14,top=32,bot=top+5*G,y=top+2*G,g=new Uint8Array(w*h).fill(255);
      const a={label:'4',x:44,y,box:[42,y-3,46,y+5],score:o.high?.85:.731,margin:.063,verified:o.verified,ghost:o.ghost,paren:o.paren,ai:o.ai,ownerConfirmed:o.owner};
      const b={label:'3',x:53,y,box:[50,y-4,56,y+5],score:o.weakTail?.7:.835,margin:.038,ai:o.tailAI};
      for(let yy=y-3;yy<=y+5;yy++)if(!o.noSpine||yy<y)for(let xx=44;xx<=45;xx++)g[yy*w+xx]=0;
      if(!o.noFlag)g[(y-3)*w+43]=0;
      if(o.cross)for(let xx=42;xx<=46;xx++)g[(y+2)*w+xx]=0;
      if(o.ink)for(let xx=47;xx<50;xx++)g[y*w+xx]=0;
      const stem={x:49,anchor:o.noAnchor?null:44,dir:o.wrongDir?-1:1,near:bot+6,far:bot+31,recovered:o.recovered};
      const m={digits:[a,b],staves:[{gap:G,top,bot,bars:o.bar?[49]:[],lines:Array.from({length:6},(_,i)=>({y:top+i*G,a:top+i*G,b:top+i*G})),rhythm:{stems:o.noStem?[]:o.two?[{...stem,x:44},{...stem,x:53}]:[stem]}}]};
      ScoreV4.smallFretPairs(g,g,w,h,m);
      return {labels:m.digits.map(d=>d.label).join(','),guess:a.guessed&&!a.verified&&a.guitarPair&&a.smallPair&&a.leadingOnePair,score:a.score};
    });
  })()`,context);
  assert.equal(cases[0].labels,'13');assert.equal(cases[0].guess,true);assert.equal(cases[0].score,.731);
  for(const c of cases.slice(1))assert.equal(c.labels,'4,3');
  const added=vm.runInContext(`ScoreLearn.styleHarvest([{digits:[{label:'13',z:Array(320).fill(1),box:[42,59,59,69],score:.731,margin:.038,smallPair:true,guitarPair:true,leadingOnePair:true,guessed:true}]}],'synthetic only').added`,context);assert.equal(added,0,'unconfirmed pair must not become a learned style');
  console.log('20 rejection guards and no auto learning: passed');
 }
 return vm.runInContext(`(()=>{
  ScoreV3.templates();const out=[];
  for(const c of [{id:'diagnosis',seed:72931,gap:14,twoDigit:.55},
   {id:'holdout-1',seed:81421,gap:14,twoDigit:.55},
   {id:'holdout-2',seed:95213,gap:14,twoDigit:.45,width:1280},
   {id:'holdout-3',seed:122873,gap:14,twoDigit:.45,width:1150,maxChord:4},
   {id:'single-control',seed:155921,gap:14,twoDigit:.001},
   {id:'size-control',seed:53917,gap:16,twoDigit:.001}]){
   const {canvas,truth}=SynthTab.makeTab(c.seed,c),start=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),ms=Math.round(performance.now()-start),sc=SynthTab.score(m,truth);
   const ds=m.digits.filter(d=>!d.reject&&!d.ignored);
   const matches=(q,d)=>Math.abs(q.x-d.x)<c.gap*.8&&Math.abs(q.y-d.y)<c.gap*.45;
   const th=truth.digits.filter(q=>q.v==='13'),found13=th.filter(q=>{const dd=ds.filter(d=>matches(q,d));return dd.length===1&&dd[0].label==='13';}).length;
   const pairs=ds.filter(d=>d.leadingOnePair),right=pairs.filter(d=>truth.digits.some(q=>matches(q,d)&&q.v===d.label));
   const tab=TabScan.toTab([m],{}),cols={},bars=[];truth.digits.forEach(d=>{const k=Math.round(d.x);(cols[k]||=[]).push(d);});Object.keys(cols).map(Number).sort((a,b)=>a-b).forEach(x=>{const bi=truth.bars.findIndex(bx=>bx>x)-1;(bars[bi]||=[]).push(cols[x].map(d=>(5-d.string)+':'+d.v).sort().join('+'));});const got=tab.bars.map(b=>b.beats.filter(bt=>bt.notes.length).map(bt=>bt.notes.map(n=>n.string+':'+n.fret).sort().join('+')));let beat=0,beatTotal=0;bars.forEach((bar,i)=>bar.forEach((v,j)=>{beatTotal++;if(got[i]?.[j]===v)beat++;}));
   out.push({beat,beatTotal,id:c.id,gap:c.gap,n:sc.truth,ok:sc.ok,wrong:sc.wrong,miss:sc.miss,extra:sc.extra,truth13:th.length,found13,pairs:pairs.length,right:right.length,review:pairs.filter(d=>d.guessed&&!d.verified).length,ms});
  }return out;
 })()`,context);
}
const base=process.argv[2]?check(process.argv[2]):null,after=check();console.log(JSON.stringify({base,after},null,2));

for(const [i,a] of after.entries()){
 assert.equal(a.pairs,a.right,'false recovered leading digit '+a.id);
 assert.equal(a.pairs,a.review,'unconfirmed pair not marked for review '+a.id);
 assert(a.ok>=[48,52,50,62,53,59][i]);assert(a.extra<=[5,4,3,6,1,0][i]);assert(a.beat>=[21,15,26,22,27,32][i]);
 if(base){assert(a.ok>=base[i].ok&&a.extra<=base[i].extra&&a.miss<=base[i].miss&&a.beat>=base[i].beat,'regression '+a.id);}
}
assert(after[0].pairs>0);
assert(after.slice(1,4).reduce((n,a)=>n+a.pairs,0)>0);
assert.equal(after[4].pairs,0);assert.equal(after[5].pairs,0);
