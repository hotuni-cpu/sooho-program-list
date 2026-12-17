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
 const added=vm.runInContext(`ScoreLearn.styleHarvest([{digits:[{label:'17',z:Array(320).fill(1),box:[29,37,39,43],score:.91,margin:.1,smallPair:true,guessed:true}]}],'synthetic only').added`,context);
 assert.equal(added,0,'unconfirmed pair must not become a learned style');
 console.log('pair safety: one central stem only; separate stems, bar, verified, parentheses, ink, no stem preserved; no automatic style harvest');
}

let result=vm.runInContext(`(()=>{const ret=[];ScoreV3.templates();for(const opt of [{gap:10,twoDigit:.5},{gap:10,twoDigit:.15},{gap:14,twoDigit:.5}]){let a={opt,truth:0,ok:0,wrong:0,miss:0,extra:0,pairs:0,correctPair:0,ms:0,downOK:0,downTotal:0};for(const sd of [30011,67813,11137]){let {canvas,truth}=SynthTab.makeTab(sd,opt),t=performance.now(),m=ScoreV4.analyze(canvas,{first:true});a.ms+=performance.now()-t;let r=SynthTab.score(m,truth);for(const k of ['truth','ok','wrong','miss','extra'])a[k]+=r[k];for(const d of m.digits.filter(d=>d.smallPair)){a.pairs++;if(truth.digits.some(q=>q.v===d.label&&Math.abs(q.x-d.x)<truth.gap*.8&&Math.abs(q.y-d.y)<truth.gap*.45))a.correctPair++;}
const tab=TabScan.toTab([m],{}),cols={};truth.digits.forEach(d=>{const k=Math.round(d.x);(cols[k]=cols[k]||[]).push(d);});const ms=[];Object.keys(cols).map(Number).sort((x,y)=>x-y).forEach(x=>{const i=truth.bars.findIndex(bx=>bx>x)-1;(ms[i]=ms[i]||[]).push(cols[x].map(d=>(5-d.string)+':'+d.v).sort().join('+'));});const got=tab.bars.map(b=>b.beats.filter(bt=>bt.notes.length).map(bt=>bt.notes.map(n=>n.string+':'+n.fret).sort().join('+')));ms.forEach((bar,i)=>bar.forEach((v,j)=>{a.downTotal++;if(got[i]?.[j]===v)a.downOK++;}));}a.ms=Math.round(a.ms);ret.push(a);}return ret;})()`,context);console.log(JSON.stringify(result,null,2));
if(!process.argv[2]){assert(result[0].pairs>0);assert(result[0].ok>94);assert(result[0].downOK>36);assert(result[0].correctPair===result[0].pairs);assert(result[1].correctPair===result[1].pairs);assert.equal(result[2].pairs,0);}
