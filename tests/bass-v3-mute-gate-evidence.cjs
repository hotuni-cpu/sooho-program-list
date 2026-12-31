/* Offline counterfactual only: V3 X acceptance near-miss on 14px four-line TAB.
 * node tests/bass-v3-mute-gate-evidence.cjs
 * Thresholds fixed from the 2026-12-31 18:00 diagnostic, before new samples.
 * No production changes, raw score files, learned truth, AI calls or live services.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto');
const {GlobalFonts}=require('@napi-rs/canvas');
for(const f of ['Inter','Liberation Sans','Noto Sans','Open Sans','Liberation Serif','DejaVu Sans','Noto Serif','Carlito','Lato'])
 if(!GlobalFonts.has(f))throw Error('fixture font unavailable: '+f);
const prev=fs.readFileSync(path.join(__dirname,'bass-mute-merge-evidence.cjs'),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
if(blob(prev)!=='02f60269ca4881df4c0ffde4d4cd3aae7dd77a5a')throw Error('prior fixture changed');
const split='const result=vm.runInContext(';
if(prev.split(split).length!==2)throw Error('prior setup anchor changed');
const ctx=Function('require','__dirname',prev.split(split)[0]+'\nreturn ctx;')(require,__dirname);
ctx.originalV3=ctx.ScoreV3;
ctx.ScoreV4=ctx.originalV4;
const source=fs.readFileSync(path.join(__dirname,'../score-v3.js'),'utf8');
const anchor='if(xh.score>=.80&&xh.score>hit.score+.04)';
if(source.split(anchor).length!==2)throw Error('V3 X gate anchor changed');
const candidate=source.replace(anchor,`const extraX=s.lines.length===4&&G>=13.8&&G<=14.2&&xh.score>=.77&&xh.score<.80&&xh.score-hit.score>=.10;
if(extraX)root.__extraX.push({x:(box[0]+box[2])/2,y:cy,box:box.slice(),score:xh.score,numeric:hit.label,numericScore:hit.score});
if((xh.score>=.80&&xh.score>hit.score+.04)||extraX)`);
vm.runInContext(candidate,ctx,{filename:'score-v3-counterfactual.js'});
ctx.experimentalV3=ctx.ScoreV3;
(async()=>{
 const results=await vm.runInContext(`(async()=>{
 const prior=['X','13','11','14','X','12','3','13'];
 const values=['X','11','14','X','16','18','3','13'];
 const controls=['1','4','7','8','9','12','13','0'];
 const plan=[
  {name:'repro-inter',old:true,seed:31121801,font:'Inter',q:60,keep:true,ghost:1,values:prior},
  {name:'repro-liberation',old:true,seed:31121804,font:'Liberation Sans',q:65,keep:true,ghost:0,values:prior},
  {name:'holdout-both-noto',seed:10100001,font:'Noto Sans',q:50,keep:true,ghost:1},
  {name:'holdout-left-open',seed:10100002,font:'Open Sans',q:60,keep:true,ghost:3},
  {name:'holdout-right-serif',seed:10100003,font:'Liberation Serif',q:65,keep:true,ghost:2},
  {name:'holdout-plain-dejavu',seed:10100004,font:'DejaVu Sans',q:55,keep:true,ghost:0},
  {name:'holdout-clean-noto-serif',seed:10100005,font:'Noto Serif',q:85,keep:false,ghost:0},
  {name:'holdout-clean-both-lato',seed:10100006,font:'Lato',q:85,keep:false,ghost:1},
  {name:'holdout-numeric-carlito',seed:10100007,font:'Carlito',q:60,keep:true,ghost:2,values:controls},
  {name:'holdout-numeric-liberation',seed:10100008,font:'Liberation Sans',q:60,keep:true,ghost:0,values:controls},
  {name:'holdout-dense-1-1',seed:10100009,font:'Noto Sans',q:65,keep:true,ghost:0,dense:1},
  {name:'holdout-different-gap',seed:10100010,font:'Open Sans',q:65,keep:true,ghost:0,gap:16}
 ];
 const all=[];
 for(const p of plan){
  const q=SynthTab.makeBass(p.seed,{gap:p.gap||14,width:1400,restRate:.22,xRate:.15,digitFont:p.font,keepDigitLine:p.keep,target:!p.dense,targetValues:p.values||values,ghost:p.ghost,dense:p.dense||0});
  // The two reproduction sheets must use the original generator options.
  const fixture=p.old?SynthTab.makeBass(p.seed,{gap:14,width:1400,restRate:.22,xRate:.22,digitFont:p.font,keepDigitLine:p.keep,target:true,targetValues:p.values,ghost:p.ghost}):q;
  const c=await jpeg(fixture.canvas,p.q),G=fixture.truth.gap,top=fixture.truth.top,T=fixture.truth.bars.flat(),notes=T.filter(e=>e.notes.length===1);
  const run=engine=>{
   window.ScoreV3=engine;window.__rawBars=[];window.__extraX=[];
   const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),tab=TabScan.toTab([structuredClone(m)],{});
   return {m,tab,raw:structuredClone(window.__rawBars),extra:structuredClone(window.__extraX),ms:performance.now()-t};
  };
  // Alternate order for new sheets; initial reproduction timings are excluded.
  let a,b;
  if(!p.old&&p.seed%2===0){b=run(experimentalV3);a=run(originalV3);}else{a=run(originalV3);b=run(experimentalV3);}
  const matches=(x,y,e)=>Math.abs(x-e.x)<=G*.85&&Math.abs(y-(top+e.notes[0].line*G))<=G*.15;
  const associated=(x,y)=>notes.filter(e=>matches(x,y,e));
  const labels=(m,e)=>m.digits.filter(d=>!d.reject&&!d.ignored&&associated(d.x,d.y).length===1&&matches(d.x,d.y,e)).sort((a,b)=>a.x-b.x).map(d=>String(d.label));
  const items=notes.map(e=>({expected:e.notes[0].v,target:e.k===2||e.k===3,old:labels(a.m,e),test:labels(b.m,e)}));
  const unassociated=m=>m.digits.filter(d=>!d.reject&&!d.ignored&&associated(d.x,d.y).length!==1).map(d=>[String(d.label),d.x,d.y]).sort((a,b)=>a[2]-b[2]||a[1]-b[1]||a[0].localeCompare(b[0]));
  const extras=b.extra.map(d=>{const hits=associated(d.x,d.y);return {expected:hits.length===1?hits[0].notes[0].v:null,target:hits.length===1&&(hits[0].k===2||hits[0].k===3),score:d.score,numericScore:d.numericScore,numeric:d.numeric};});
  const sig=e=>e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
  const truthSig=e=>e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
  const metric=r=>{
   const out={barCount:r.tab.bars.length,expectedBars:fixture.truth.bars.length,aligned:false,truth:0,pitch:0,duration:0,combined:0,extra:0,missing:0,exactBars:0,trace:[]};
   if(r.tab.bars.length!==fixture.truth.bars.length||r.raw.length!==r.tab.bars.length||r.raw.some((bar,i)=>bar.events.length!==r.tab.bars[i].beats.length))return out;
   out.aligned=true;
   for(let bi=0;bi<fixture.truth.bars.length;bi++){
    const truth=fixture.truth.bars[bi],R=r.raw[bi].events,O=r.tab.bars[bi].beats;
    const pairs=[],mt=new Map(),mr=new Set();
    for(let ti=0;ti<truth.length;ti++)for(let ri=0;ri<R.length;ri++){const d=Math.abs(truth[ti].x-R[ri].x);if(d<=G*.85)pairs.push({ti,ri,d});}
    for(const {ti,ri} of pairs.sort((a,b)=>a.d-b.d||a.ti-b.ti||a.ri-b.ri))if(!mt.has(ti)&&!mr.has(ri)){mt.set(ti,ri);mr.add(ri);}
    out.truth+=truth.length;out.extra+=R.length-mr.size;out.missing+=truth.length-mt.size;let exact=R.length===truth.length;
    for(let ti=0;ti<truth.length;ti++){
     const e=truth[ti],ri=mt.get(ti),r=R[ri],o=O[ri],ok=!!r&&sig(r)===truthSig(e)&&(!e.rest||!r.notes.length),dur=!!o&&o.units===e.units;
     if(ok)out.pitch++;if(dur)out.duration++;if(ok&&dur)out.combined++;else exact=false;
     out.trace.push({bar:bi+1,ordinal:ti+1,kind:e.rest||'note',expected:truthSig(e),expectedUnits:e.units,
      ok,dur,matched:!!r,observed:r?sig(r):null,units:o?.units??null,offset:r?Math.round((r.x-e.x)*100)/100:null});
    }if(exact)out.exactBars++;
   }return out;
  };
  const rawOld=metric(a),rawTest=metric(b);
  const eventChanges=rawOld.aligned&&rawTest.aligned?rawOld.trace.flatMap((e,i)=>{const q=rawTest.trace[i];return JSON.stringify(e)===JSON.stringify(q)?[]:[{bar:e.bar,ordinal:e.ordinal,kind:e.kind,expected:e.expected,expectedUnits:e.expectedUnits,old:e,test:q}];}):[];
  delete rawOld.trace;delete rawTest.trace;
  const modelSame=JSON.stringify(a.m)===JSON.stringify(b.m),tabSame=JSON.stringify(a.tab)===JSON.stringify(b.tab);
  if(!extras.length&&(!modelSame||!tabSame))throw Error('untriggered branch changed '+p.name);
  if(p.gap&&(!modelSame||!tabSame||extras.length))throw Error('out-of-scope staff changed '+p.name);
  all.push({name:p.name,old:!!p.old,dense:!!p.dense,gap:G,items,extras,baseMs:a.ms,testMs:b.ms,modelSame,tabSame,
   unassociatedOld:unassociated(a.m).length,unassociatedTest:unassociated(b.m).length,unassociatedSame:JSON.stringify(unassociated(a.m))===JSON.stringify(unassociated(b.m)),
   rawOld,rawTest,eventChanges});
 }
 return all;
})()`,ctx);
 const exact=(i,k)=>i[k].length===1&&i[k][0]===i.expected;
 const sum=gs=>{
  const all=gs.flatMap(g=>g.items), target=all.filter(i=>i.target), x=target.filter(i=>i.expected==='X'), numeric=target.filter(i=>i.expected!=='X'), extras=gs.flatMap(g=>g.extras);
  const tally=is=>({n:is.length,old:is.filter(i=>exact(i,'old')).length,test:is.filter(i=>exact(i,'test')).length,
   improved:is.filter(i=>!exact(i,'old')&&exact(i,'test')).length,regressed:is.filter(i=>exact(i,'old')&&!exact(i,'test')).length,
   changed:is.filter(i=>JSON.stringify(i.old)!==JSON.stringify(i.test)).length});
  const comparable=gs.filter(g=>g.rawOld.aligned&&g.rawTest.aligned);
  const metrics=k=>Object.fromEntries(['truth','pitch','duration','combined','extra','missing','exactBars'].map(n=>[n,comparable.reduce((a,g)=>a+g[k][n],0)]));
  return {sheets:gs.length,all:tally(all),target:tally(target),targetX:tally(x),targetNumeric:tally(numeric),extraGate:extras.length,
   extraGateTruthX:extras.filter(e=>e.expected==='X').length,extraGateNumeric:extras.filter(e=>e.expected!==null&&e.expected!=='X').length,extraGateUnassociated:extras.filter(e=>e.expected===null).length,
   modelSame:gs.filter(g=>g.modelSame).length,tabSame:gs.filter(g=>g.tabSame).length,unassociatedChanged:gs.filter(g=>!g.unassociatedSame).length,
   unassociatedOld:gs.reduce((a,g)=>a+g.unassociatedOld,0),unassociatedTest:gs.reduce((a,g)=>a+g.unassociatedTest,0),
   comparableSheets:comparable.length,rawOld:metrics('rawOld'),rawTest:metrics('rawTest'),
   baseMs:gs.reduce((a,g)=>a+g.baseMs,0),testMs:gs.reduce((a,g)=>a+g.testMs,0)};
 };
 const independent=results.filter(g=>!g.old&&!g.dense&&g.gap===14), controls=results.filter(g=>!g.old&&(g.dense||g.gap!==14));
 console.log(JSON.stringify({reproduction:sum(results.filter(g=>g.old)),independent:sum(independent),controls:sum(controls),
  groups:results.map(g=>({name:g.name,...sum([g]),rawOld:g.rawOld,rawTest:g.rawTest,extras:g.extras,
   eventChanges:g.eventChanges.filter(e=>e.old.dur!==e.test.dur||e.old.ok!==e.test.ok||e.old.matched!==e.test.matched||e.old.units!==e.test.units),
   changed:g.items.filter(i=>JSON.stringify(i.old)!==JSON.stringify(i.test))}))},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
