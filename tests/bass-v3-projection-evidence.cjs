/* Offline read-only V3 candidate trace on synthetic four-line TAB.
 * node tests/bass-v3-projection-evidence.cjs
 * No original score, real service, learning, or threshold changes.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto');
const {GlobalFonts}=require('@napi-rs/canvas');
for(const font of ['Inter','Carlito','Lato','Liberation Sans','Open Sans','Noto Sans'])
 if(!GlobalFonts.has(font))throw Error('fixture font unavailable: '+font);
const prev=fs.readFileSync(path.join(__dirname,'bass-mute-merge-evidence.cjs'),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
if(blob(prev)!=='02f60269ca4881df4c0ffde4d4cd3aae7dd77a5a')throw Error('prior fixture changed');
const split='const result=vm.runInContext(';
if(prev.split(split).length!==2)throw Error('prior setup anchor changed');
const ctx=Function('require','__dirname',prev.split(split)[0]+'\nreturn ctx;')(require,__dirname);
const base=ctx.ScoreV3;
ctx.untracedV3=base;
let source=fs.readFileSync(path.join(__dirname,'../score-v3.js'),'utf8');
function replace(a,b){
 if(source.split(a).length!==2)throw Error('V3 anchor changed: '+a);
 source=source.replace(a,b);
}
// Every continue in the candidate path gets an explicit reason. Record the original
// upper projection interval before any trimming, and the actual classified crop.
replace('for(let a of top){let aw=', 'for(let a of top){let diag={y:cy,run:a.slice(),gap:G,pars:pars.map(p=>({...p}))};root.__v3runs.push(diag);let aw=');
replace('if(aw<2||aw>G*.9&&!pars.some(q=>q.x0>=a[0]&&q.x1<=a[1]))continue;', 'if(aw<2||aw>G*.9&&!pars.some(q=>q.x0>=a[0]&&q.x1<=a[1])){diag.end=aw<2?"narrow":"wide";continue;}');
replace('if(pr&&pr.x0===a[0]&&pr.x1===a[1])continue;', 'if(pr&&pr.x0===a[0]&&pr.x1===a[1]){diag.end="paren-only";continue;}');
replace('if(a[1]<a[0])continue;aw=a[1]-a[0]+1;if(aw<2||aw>G*.9)continue;', 'if(a[1]<a[0]){diag.end="empty-trim";continue;}aw=a[1]-a[0]+1;if(aw<2||aw>G*.9){diag.end="trim-width";continue;}');
replace('if(!bs.length)continue;if(result.some(q=>q.y===cy&&a[0]>=q.box[0]&&a[1]<=q.box[2]))continue;', 'diag.trim=a.slice();diag.bottom=bs.map(b=>b.slice());if(!bs.length){diag.end="no-bottom";continue;}if(result.some(q=>q.y===cy&&a[0]>=q.box[0]&&a[1]<=q.box[2])){diag.end="duplicate";continue;}');
replace('if(hh<G*.38||hh>G*.99||Math.abs((t+b)/2-cy)>G*.23)continue;', 'if(hh<G*.38||hh>G*.99||Math.abs((t+b)/2-cy)>G*.23){diag.end="height";diag.height=hh;continue;}');
replace('let xh=classify(p,xt,crosses);if(xh.score>=.80', 'let xh=classify(p,xt,crosses);diag.box=box.slice();diag.crosses=crosses;diag.numeric=hit.label;diag.numberScore=hit.score;diag.xScore=xh.score;diag.numberMargin=hit.margin;diag.end="low-score";if(xh.score>=.80');
replace('if(wide?.some(([l,r])=>l<=a[0] && a[1]<=r) && (hit.score<.78 || br-bl+1<G*.38 || hh<G*.6))continue;', 'diag.chosen=hit.label;diag.chosenScore=hit.score;if(wide?.some(([l,r])=>l<=a[0] && a[1]<=r) && (hit.score<.78 || br-bl+1<G*.38 || hh<G*.6)){diag.end="photo-wide";continue;}');
replace('if(hit.score>=.69)result.push(n);', 'if(hit.score>=.69){diag.end="accepted";result.push(n);}');
replace("if(tot&&ink/tot>=.5&&beyond===0)result.push({...n,label:'1',score:.8,margin:.1,thin:true});", "if(tot&&ink/tot>=.5&&beyond===0){diag.end='thin-1';result.push({...n,label:'1',score:.8,margin:.1,thin:true});}");
replace('dd=dd.filter(d=>!rr.some(r=>overlaps(d.box,r.box,1)));d.push(...dd);','root.__v3preRest.push(...dd.map(q=>({label:q.label,x:q.x,y:q.y,box:q.box.slice()})));dd=dd.filter(d=>!rr.some(r=>overlaps(d.box,r.box,1)));root.__v3postRest.push(...dd.map(q=>({label:q.label,x:q.x,y:q.y,box:q.box.slice()})));d.push(...dd);');
vm.runInContext(source,ctx,{filename:'score-v3-readonly-trace.js'});
ctx.tracedV3=ctx.ScoreV3;
ctx.ScoreV4=ctx.originalV4;
(async()=>{
 const result=await vm.runInContext(`(async()=>{
 const vals=['X','11','X','14','X','X','13','10','14','X','11','X','16','18','11','12'];
 const balanced=['X','13','11','14','X','12','3','13'];
 const plan=[
  {name:'reproduction',old:true,seed:30100631,font:'Noto Sans',q:55,keep:true,ghost:1,values:vals},
  {name:'both-inter',seed:31121801,font:'Inter',q:60,keep:true,ghost:1},
  {name:'left-carlito',seed:31121802,font:'Carlito',q:65,keep:true,ghost:3},
  {name:'right-lato',seed:31121803,font:'Lato',q:60,keep:true,ghost:2},
  {name:'plain-liberation',seed:31121804,font:'Liberation Sans',q:65,keep:true,ghost:0},
  {name:'clean-both-carlito',seed:31121805,font:'Carlito',q:85,keep:false,ghost:1},
  {name:'clean-plain-inter',seed:31121806,font:'Inter',q:85,keep:false,ghost:0}
 ];
 const results=[];
 for(const p of plan){
  const q=SynthTab.makeBass(p.seed,{gap:14,width:1400,restRate:.22,xRate:.22,digitFont:p.font,keepDigitLine:p.keep,target:true,targetValues:p.values||balanced,ghost:p.ghost});
  const c=await jpeg(q.canvas,p.q),G=q.truth.gap,top=q.truth.top;
  window.ScoreV3=untracedV3;
  let t=performance.now(),old=ScoreV4.analyze(c,{first:true}),baselineMs=performance.now()-t;
  window.ScoreV3=tracedV3;
  window.__v3runs=[];window.__v3preRest=[];window.__v3postRest=[];
  t=performance.now();
  const m=ScoreV4.analyze(c,{first:true}),traceMs=performance.now()-t;
  if(JSON.stringify(old)!==JSON.stringify(m))throw Error('trace changed output '+p.name);
  const truth=q.truth.bars.flat().filter(e=>e.notes.length===1);
  const match=(x,y,e)=>Math.abs(x-e.x)<=G*.85&&Math.abs(y-(top+e.notes[0].line*G))<=G*.15;
  const assoc=(x,y,e)=>match(x,y,e)&&truth.filter(f=>match(x,y,f)).length===1;
  const names=(ds,e)=>ds.filter(d=>!d.reject&&!d.ignored&&assoc(d.x,d.y,e)).sort((a,b)=>a.x-b.x).map(d=>String(d.label));
  const items=[];
  for(const e of truth.filter(e=>e.k===2||e.k===3)){
   const candidates=window.__v3runs.filter(r=>assoc((r.run[0]+r.run[1])/2,r.y,e));
   const expected=e.notes[0].v;
   const beforeRest=names(window.__v3preRest,e),afterRest=names(window.__v3postRest,e),final=names(m.digits,e);
   const exact=final.length===1&&final[0]===expected;
   items.push({expected,beforeRest,afterRest,final,exact,candidates});
  }
  results.push({name:p.name,old:!!p.old,ghost:p.ghost,baselineMs,traceMs,unchanged:true,items});
 }
 return results;
})()`,ctx);
 // Count target notes, not crops. An X score is evidence only for that crop.
 const summarize=groups=>{
  const items=groups.flatMap(g=>g.items), X=items.filter(i=>i.expected==='X'), wrongX=X.filter(i=>!i.exact), misses=wrongX.filter(i=>!i.afterRest.includes('X'));
  const num=items.filter(i=>i.expected!=='X'), th=items.filter(i=>i.expected==='13'), w12=th.filter(i=>i.final.join('+')==='12');
  const seenX=i=>i.candidates.some(c=>c.chosen==='X'), hadClass=i=>i.candidates.some(c=>c.box);
  const low=i=>i.candidates.some(c=>c.xScore>=.70&&c.xScore>c.numberScore);
  const no3=i=>!i.beforeRest.includes('3')&&!i.beforeRest.includes('13');
  return {sheets:groups.length,targets:items.length,exact:items.filter(i=>i.exact).length,x:X.length,xExact:X.filter(i=>i.exact).length,
   xWrong:wrongX.length,xMissingPostRest:misses.length,xMissingPreRest:misses.filter(i=>!i.beforeRest.includes('X')).length,
   xNoClass:misses.filter(i=>!hadClass(i)).length,xClassButNoX:misses.filter(i=>hadClass(i)&&!seenX(i)).length,
   xClassChoseX:misses.filter(seenX).length,xMissMultipleRuns:misses.filter(i=>i.candidates.length>1).length,
   xMissWide:misses.filter(i=>i.candidates.some(c=>c.end==='wide'||c.end==='trim-width')).length,
   relaxedXOnMiss:misses.filter(low).length,relaxedXOnNumeric:num.filter(low).length,numeric:num.length,
   numericExact:num.filter(i=>i.exact).length,thirteen:th.length,thirteenTo12:w12.length,
   thirteenTo12No3PreRest:w12.filter(no3).length,thirteenTo12Class3:w12.filter(i=>i.candidates.some(c=>c.numeric==='3')).length,
   baselineMs:groups.reduce((s,g)=>s+g.baselineMs,0),traceMs:groups.reduce((s,g)=>s+g.traceMs,0)};
 };
 console.log(JSON.stringify({reproduction:summarize(result.filter(g=>g.old)),holdout:summarize(result.filter(g=>!g.old)),
  groups:result.map(g=>({name:g.name,...summarize([g]),items:g.items.map(i=>({...i,candidates:i.candidates.map(c=>({run:c.run,trim:c.trim,end:c.end,box:c.box,numeric:c.numeric,chosen:c.chosen,numberScore:c.numberScore,xScore:c.xScore,crosses:c.crosses}))}))}))},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
