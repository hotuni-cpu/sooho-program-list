/* Offline synthetic-only follow-up: trace the fixed 2027-01-01 00:00 X gate.
 * Run: node tests/bass-mute-rhythm-stage-evidence.cjs
 * No engine patch, no real score, no network or learned labels.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto');
const prev=fs.readFileSync(path.join(__dirname,'bass-v3-mute-gate-evidence.cjs'),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
if(blob(prev)!=='738c7c5f3d73cd48960e1fd09711fe55dc82f4f8')throw Error('prior gate changed');
const split='(async()=>{\n const results=await vm.runInContext(';
if(prev.split(split).length!==2)throw Error('prior setup anchor changed');
const ctx=Function('require','__dirname',prev.split(split)[0]+'\nreturn ctx;')(require,__dirname);
const source=fs.readFileSync(path.join(__dirname,'../tabscan.js'),'utf8');
vm.runInContext(source,ctx,{filename:'tabscan-pinned.js'});
ctx.plainTabScan=ctx.TabScan;
let trace=source;
function insert(a,b){if(trace.split(a).length!==2)throw Error('trace anchor changed: '+a);trace=trace.replace(a,b);}
const stem='if (rh.stems.length >= 4 && stemLen) rh.stems.forEach(st => {';
insert(stem,'root.__stages.push({kind:"beforeStem",top:s.top,events:structuredClone(events),stems:structuredClone(rh.stems),stemLen});\n        '+stem);
const ns='const ns = prev.notes.filter(n => !n.dead && n.fret >= 0); if (!ns.length) return;';
insert(ns,'const ns = prev.notes.filter(n => !n.dead && n.fret >= 0); root.__stages.push({kind:"stemDecision",top:s.top,x:st.x,prevX:prev.x,prev:structuredClone(prev.notes),accepted:!!ns.length}); if (!ns.length) return;');
const end='events.sort((a, b) => a.x - b.x);\n        graces.forEach(gr =>';
insert(end,'root.__stages.push({kind:"afterStem",top:s.top,events:structuredClone(events)});\n        '+end);
const settle='const beats = settle(b.evs, barUnits);';
insert(settle,'const rawEvents=structuredClone(b.evs); '+settle+' root.__stages.push({kind:"bar",left:b.x0,right:b.edge,top:b.sTop,raw:rawEvents,beats:structuredClone(beats),barUnits});');
vm.runInContext(trace,ctx,{filename:'tabscan-stage-trace.js'});
(async()=>{
const output=await vm.runInContext(`(async()=>{
 const values=['1','4','7','8','9','12','13','0'];
 const plan=[
 {name:'reproduction-carlito',seed:10100007,font:'Carlito',ghost:2,q:60,repro:true},
 {name:'reproduction-liberation',seed:10100008,font:'Liberation Sans',ghost:0,q:60,repro:true},
 {name:'fresh-carlito-a',seed:10106001,font:'Carlito',ghost:2,q:60},
 {name:'fresh-carlito-b',seed:10106002,font:'Carlito',ghost:0,q:65},
 {name:'fresh-liberation',seed:10106003,font:'Liberation Sans',ghost:0,q:60},
 {name:'fresh-open-sans',seed:10106004,font:'Open Sans',ghost:1,q:65}
 ];
 const all=[];
 const runTab=m=>{
   window.__stages=[];const t=performance.now(),tab=TabScan.toTab([structuredClone(m)],{}),elapsed=performance.now()-t;
   const stages=structuredClone(window.__stages);
   const plain=plainTabScan.toTab([structuredClone(m)],{});
   if(JSON.stringify(plain)!==JSON.stringify(tab))throw Error('trace changed TabScan result');
   return {tab,stages,elapsed};
 };
 const sig=e=>e?.notes?.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+')??null;
 const compact=e=>e?{x:e.x,notes:sig(e),units:e.units,fromStem:e.notes.some(n=>n.fromStem),dead:e.notes.some(n=>n.dead),timed:e.timed}:null;
 for(const p of plan){
   const fixture=SynthTab.makeBass(p.seed,{gap:14,width:1400,restRate:.22,xRate:.15,digitFont:p.font,keepDigitLine:true,target:true,targetValues:values,ghost:p.ghost});
   const c=await jpeg(fixture.canvas,p.q),G=fixture.truth.gap;
   const run=engine=>{window.ScoreV3=engine;window.__extraX=[];const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),ms=performance.now()-t;return {m,ms,extra:structuredClone(window.__extraX),...runTab(m)};};
   let a,b;
   if(!p.repro&&p.seed%2===0){b=run(experimentalV3);a=run(originalV3);}else{a=run(originalV3);b=run(experimentalV3);}
   const measure=r=>{
     const staged=r.stages.filter(x=>x.kind==='bar');
     if(staged.length!==fixture.truth.bars.length||staged.some((x,i)=>x.raw.length!==r.tab.bars[i]?.beats.length))return {aligned:false};
     const out={aligned:true,truth:0,pitch:0,duration:0,combined:0,missing:0,extra:0,items:[]};
     const before=r.stages.filter(x=>x.kind==='beforeStem'),after=r.stages.filter(x=>x.kind==='afterStem'),dec=r.stages.filter(x=>x.kind==='stemDecision');
     const near=(xs,x)=>xs.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x)).find(v=>Math.abs(v.x-x)<=G*.85);
     for(let bi=0;bi<staged.length;bi++){
      const bar=staged[bi],truth=fixture.truth.bars[bi],pairs=[],mt=new Map(),mr=new Set();
      for(let i=0;i<truth.length;i++)for(let j=0;j<bar.raw.length;j++){const d=Math.abs(truth[i].x-bar.raw[j].x);if(d<=G*.85)pairs.push({i,j,d});}
      for(const {i,j} of pairs.sort((a,b)=>a.d-b.d||a.i-b.i||a.j-b.j))if(!mt.has(i)&&!mr.has(j)){mt.set(i,j);mr.add(j);}
      out.truth+=truth.length;out.missing+=truth.length-mt.size;out.extra+=bar.raw.length-mr.size;
      for(let i=0;i<truth.length;i++){
       const e=truth[i],j=mt.get(i),raw=bar.raw[j],settled=bar.beats[j],expected=e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
       const pitch=!!raw&&sig(raw)===expected,duration=!!settled&&settled.units===e.units;
       if(pitch)out.pitch++;if(duration)out.duration++;if(pitch&&duration)out.combined++;
       const bd=before.find(v=>v.top===bar.top),ad=after.find(v=>v.top===bar.top);
       const d=near(dec.filter(v=>v.top===bar.top),e.x);
       const prev=d?near(bd.events,d.prevX):null;
       const stems=bd.stems.filter(v=>Math.abs(v.x-e.x)<=G*.85).map(v=>({x:v.x,len:Math.abs(v.b-v.a)}));
       out.items.push({bar:bi+1,ordinal:i+1,truthX:e.x,expected,expectedUnits:e.units,pitch,duration,before:compact(near(bd.events,e.x)),after:compact(near(ad.events,e.x)),raw:compact(raw),settledUnits:settled?.units??null,stems,decision:d?{x:d.x,prevX:d.prevX,prev:sig({notes:d.prev}),prevDead:d.prev.some(n=>n.dead),accepted:d.accepted}:null,prev:compact(prev),review:r.tab.bars[bi].at.review||null});
      }
     }return out;
   };
   const old=measure(a),test=measure(b);
   const changes=old.aligned&&test.aligned?old.items.flatMap((v,i)=>{const n=test.items[i];return v.pitch!==n.pitch||v.duration!==n.duration||!!v.raw!==!!n.raw||v.settledUnits!==n.settledUnits?[{old:v,test:n}]:[]}):[];
   const summarize=m=>{const {items,...rest}=m;return rest;};
   all.push({name:p.name,repro:p.repro||false,gate:b.extra.length,old:summarize(old),test:summarize(test),changes,oldAnalyzeMs:a.ms,newAnalyzeMs:b.ms,oldTraceMs:a.elapsed,newTraceMs:b.elapsed});
 }
 return all;
})()`,ctx);
const assert=require('node:assert/strict');
const c=output[0].changes.find(v=>v.old.bar===2&&v.old.ordinal===3);
const rest=output[0].changes.find(v=>v.old.bar===2&&v.old.ordinal===5);
assert(c&&c.old.after.fromStem&&c.old.decision.accepted);
assert(c.test.stems.length===1&&c.test.decision.prevDead&&!c.test.decision.accepted&&c.test.raw===null);
assert(rest&&rest.old.raw.units===4&&rest.test.raw.units===4&&rest.old.settledUnits===2&&rest.test.settledUnits===4);
assert(!c.test.review.reasons.includes('meter-mismatch')&&c.test.review.reasons.includes('untimed'));
const fresh=output.filter(v=>!v.repro);
assert(fresh.every(v=>v.old.aligned&&v.test.aligned));
const totals=k=>Object.fromEntries(['truth','pitch','duration','combined','missing','extra'].map(q=>[q,fresh.reduce((n,v)=>n+v[k][q],0)]));
assert.deepEqual(totals('old'),{truth:124,pitch:81,duration:115,combined:76,missing:1,extra:1});
assert.deepEqual(totals('test'),{truth:124,pitch:88,duration:115,combined:83,missing:1,extra:1});
assert.equal(fresh.flatMap(v=>v.changes).filter(v=>v.old.after?.fromStem&&v.test.after?.dead&&v.test.pitch&&!v.old.pitch).length,7);
console.log(JSON.stringify({freshOld:totals('old'),freshTest:totals('test'),output},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
