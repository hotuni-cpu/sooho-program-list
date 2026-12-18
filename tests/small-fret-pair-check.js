/* Offline independent synthetic TAB holdout. Existing @napi-rs/canvas required; no network.
   node tests/small-fret-pair-check.js [previous score-v4.js for comparison] */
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
 const w=100,h=100,gr=new Uint8Array(w*h).fill(255),make=(stem,bars=[],flag={},dark=false)=>{
 const a={label:'1',x:30,y:40,box:[29,37,31,43],score:.91,margin:.1},b={label:'7',x:37,y:40,box:[35,37,39,43],score:.92,margin:.12,...flag};
 const raw=gr.slice();if(dark)for(let x=32;x<=34;x++)raw[40*w+x]=40;
 return {raw,m:{digits:[a,b],staves:[{gap:10,lines:[{y:40,a:40,b:40}],bars,rhythm:{stems:stem.map(x=>({x}))}}]}};};
 const opts=[[[34]],[[30,37]],[[34],[33]],[[34],[],{verified:true}],[[34],[],{paren:true}],[[34],[],{},true],[[]]];
 return opts.map(opt=>{const {raw,m}=make(...opt);ScoreV4.smallFretPairs(raw,raw,w,h,m);return {labels:m.digits.map(d=>d.label).join(','),guess:m.digits[0].guessed,score:m.digits[0].score,verified:m.digits[0].verified};});
 })()`,context);
 assert.equal(cases[0].labels,'17');assert.equal(cases[0].guess,true);assert.equal(cases[0].score,.91);assert.notEqual(cases[0].verified,true);
 for(const c of cases.slice(1))assert.equal(c.labels,'1,7');
 const guitarCases=vm.runInContext(`(()=>{
  const w=140,h=160;
  return [{},{bars:[35]},{ink:true},{two:true},{stem:{inner:true}},{stem:{dir:-1}},{stem:{anchor:null}},{stem:{recovered:true}},{stem:{near:88}},{stem:{far:101}},{flag:{verified:true}},{flag:{ghost:true}},{flag:{paren:true}},{flag:{score:.5}},{flag:{margin:.01}},{gap:13},{gap:15}].map(opt=>{
   const g=new Uint8Array(w*h).fill(255);
   if(opt.ink)for(let x=33;x<37;x++)g[52*w+x]=0;
   const a={label:'1',x:30.5,y:52,box:[29,47,32,56],score:.87,margin:.1},b={label:'7',x:40,y:52,box:[37,47,43,56],score:.90,margin:.12,...opt.flag};
   const stem={x:36,dir:1,near:102,far:132,anchor:30.5,...opt.stem};
   const s={gap:opt.gap||14,top:24,bot:94,bars:opt.bars||[],lines:Array.from({length:6},(_,i)=>({y:24+i*14,a:24+i*14,b:24+i*14})),rhythm:{stems:opt.two?[{...stem,x:31},{...stem,x:40}]:[stem]}};
   const m={digits:[a,b],staves:[s]};ScoreV4.smallFretPairs(g,g,w,h,m);
   return {labels:m.digits.map(d=>d.label).join(','),review:a.guitarPair&&a.smallPair&&a.guessed&&!a.verified,score:a.score};
  });
 })()`,context);
 assert.equal(guitarCases[0].labels,'17');assert.equal(guitarCases[0].review,true);assert.equal(guitarCases[0].score,.87);
 for(const c of guitarCases.slice(1))assert.equal(c.labels,'1,7');
 // A discarded column may be used only with independent evidence on another string.
 const savedCases=vm.runInContext(`(()=>{
   const w=140,h=160;
   return [{},{missing:true},{ref:{x:33}},{ref:{score:.7}},{ref:{margin:.03}},
     {ref:{guessed:true}},{ref:{ai:true}},{ref:{gptAccepted:true}},{ref:{ignored:true}},
     {ref:{ghost:true}},{ref:{paren:true}},{ref:{label:'X'}},{ref:{y:52}},{ref:{y:71}},
     {two:true},{ink:true},{bars:[34]},{verified:true},{up:true},{recovered:true}].map(opt=>{
       const g=new Uint8Array(w*h).fill(255);
       if(opt.ink)g[52*w+34]=0;
       const a={label:'1',x:30.5,y:52,box:[29,47,32,56],score:.87,margin:.1};
       const b={label:'3',x:40,y:52,box:[37,47,43,56],score:.84,margin:.038,verified:opt.verified};
       const ref={label:'6',x:35.5,y:66,box:[32,61,39,70],score:.90,margin:.1,...opt.ref};
       const stroke={x:36,dir:opt.up?-1:1,near:102,far:132,len:31,beam:true,recovered:opt.recovered};
       const s={gap:14,top:24,bot:94,bars:opt.bars||[],lines:Array.from({length:6},(_,i)=>({y:24+i*14,a:24+i*14,b:24+i*14})),
         rhythm:{stems:[],pairStems:opt.two?[stroke,{...stroke,x:40}]:[stroke]}};
       const m={digits:opt.missing?[a,b]:[a,b,ref],staves:[s]};
       ScoreV4.smallFretPairs(g,g,w,h,m);
       ScoreV4.smallFretPairs(g,g,w,h,m);
       return [a.label,s.rhythm.stems.length,!!(a.guessed&&a.chordPair&&a.smallPair&&!a.verified),'pairStems' in s];
     });
 })()`,context);
 assert.deepEqual(Array.from(savedCases[0]),['13',1,true,false]);
 for(const c of savedCases.slice(1))assert.deepEqual(Array.from(c),['1',0,false,false]);
 const added=vm.runInContext(`ScoreLearn.styleHarvest([{digits:[{label:'17',z:Array(320).fill(1),box:[29,37,39,43],score:.91,margin:.1,smallPair:true,guessed:true}]}],'synthetic only').added`,context);
 assert.equal(added,0,'unconfirmed pair must not become a learned style');
 console.log('pair safety: one central stem only; separate stems, bar, verified, parentheses, ink, no stem preserved; no automatic style harvest');
}

const result=vm.runInContext(`(()=>{
 const ret=[], original=[30011,67813,11137];
 ScoreV3.templates();
 const cases=[
  [{gap:10,twoDigit:.5}, original],
  [{gap:10,twoDigit:.15}, original],
  [{gap:14,twoDigit:.5}, original],
  [{gap:14,twoDigit:.15,width:1430}, [79217,91807,43333]],
  [{gap:14,twoDigit:.55,width:1160,maxChord:2}, [21727,35023,73939]],
  [{gap:14,twoDigit:.001,maxFret:17}, [66601,80929,81839]]
 ];
 for(const [opt,seeds] of cases){
  const a={opt,truth:0,ok:0,wrong:0,miss:0,extra:0,pairs:0,correctPair:0,ms:0,downOK:0,downTotal:0};
  for(const sd of seeds){
   const {canvas,truth}=SynthTab.makeTab(sd,opt),t=performance.now(),m=ScoreV4.analyze(canvas,{first:true});
   a.ms+=performance.now()-t;
   const r=SynthTab.score(m,truth);
   for(const k of ['truth','ok','wrong','miss','extra'])a[k]+=r[k];
   for(const d of m.digits.filter(d=>d.smallPair)){
    a.pairs++;
    if(truth.digits.some(q=>q.v===d.label&&Math.abs(q.x-d.x)<truth.gap*.8&&Math.abs(q.y-d.y)<truth.gap*.45))a.correctPair++;
   }
   const tab=TabScan.toTab([m],{}),cols={},ms=[];
   truth.digits.forEach(d=>{const k=Math.round(d.x);(cols[k]=cols[k]||[]).push(d);});
   Object.keys(cols).map(Number).sort((x,y)=>x-y).forEach(x=>{
    const i=truth.bars.findIndex(bx=>bx>x)-1;
    (ms[i]=ms[i]||[]).push(cols[x].map(d=>(5-d.string)+':'+d.v).sort().join('+'));
   });
   const got=tab.bars.map(b=>b.beats.filter(bt=>bt.notes.length).map(bt=>bt.notes.map(n=>n.string+':'+n.fret).sort().join('+')));
   ms.forEach((bar,i)=>bar.forEach((v,j)=>{a.downTotal++;if(got[i]?.[j]===v)a.downOK++;}));
  }
  a.ms=Math.round(a.ms);ret.push(a);
 }
 return ret;
})()`,context);
console.log(JSON.stringify(result,null,2));
if(!process.argv[2]){
 // Fixed canvas and font fixtures. Require both fret and chord-at-beat accuracy.
 const floors=[[108,55,5],[124,71,2],[117,35,31],[147,64,15],[89,31,43],[161,75,3]];
 result.forEach((r,i)=>{
  const [notes,beats,extras]=floors[i];
  assert.equal(r.correctPair,r.pairs,'incorrect join in group '+i);
  assert(r.ok>=notes&&r.downOK>=beats&&r.extra<=extras,'regression in group '+i);
 });
 assert(result[0].pairs>0&&result[2].pairs>0);
 assert.equal(result[5].pairs,0,'unexpected join in single-digit control');
}
