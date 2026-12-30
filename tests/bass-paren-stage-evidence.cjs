/* Offline stage trace for 14px four-line TAB, no real score or external service.
 * node tests/bass-paren-stage-evidence.cjs
 * Existing recognizer outputs are unchanged. Old fixtures are reproduction only;
 * new seeds and bracket/plain controls are separate synthetic holdout sheets.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto');
const file=path.join(__dirname,'bass-mute-merge-evidence.cjs');
const previous=fs.readFileSync(file,'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
if(blob(previous)!=='02f60269ca4881df4c0ffde4d4cd3aae7dd77a5a')throw Error('prior fixture changed');
const split='const result=vm.runInContext(';
if(previous.split(split).length!==2)throw Error('prior setup anchor changed');
const ctx=Function('require','__dirname',previous.split(split)[0]+'\nreturn ctx;')(require,__dirname);
let source=fs.readFileSync(path.join(__dirname,'../score-v4.js'),'utf8');
const stages=[
 ['base','tempo:null};for(let s of m.staves){let G=s.gap;'],
 ['preFix','fixDigits(g,w,h,m,gr);',true],
 ['fix','fixDigits(g,w,h,m,gr);'],
 ['preParen','parenMarks(g,gr,w,h,m);',true],
 ['paren','parenMarks(g,gr,w,h,m);'],
 ['pair','pairLead(g,w,h,m);'],
 ['smallPair','smallFretPairs(g,gr,w,h,m);'],
 ['final',"if(!m.staves.length)m.warnings.push('No supported 4/6-line TAB staff');return m;"]
];
for(const [tag,anchor,before] of stages){
 if(source.split(anchor).length!==2)throw Error('stage anchor changed '+tag);
 const code='root.__snapshot("'+tag+'",m);';
 source=source.replace(anchor,tag==='final'?anchor.replace('return m;',code+'return m;'):tag==='base'?anchor.replace('for(let s',code+'for(let s'):before?code+anchor:anchor+code);
}
ctx.__snapshot=(tag,m)=>{ctx.__stages[tag]=m.digits.map(d=>({label:String(d.label),x:d.x,y:d.y,box:d.box?.slice(),reject:!!d.reject,ignored:!!d.ignored,ghost:!!d.ghost,paren:!!d.paren,twoDigit:!!d.twoDigit,score:d.score,margin:d.margin}));};
vm.runInContext(source,ctx,{filename:'score-v4-stage-trace.js'});
(async()=>{
 const result=await vm.runInContext(`(async()=>{
 const vals=['X','11','X','14','X','X','13','10','14','X','11','X','16','18','11','12'];
 const balanced=['X','11','13','14','12','X','14','13','11','X','12','13','X','14','11','12'];
 const plan=[
  {name:'previous-brackets',old:true,seed:30100631,font:'Noto Sans',q:55,keep:true,ghost:1,values:vals},
  {name:'holdout-both',seed:31126061,font:'Noto Sans',q:55,keep:true,ghost:1},
  {name:'holdout-right',seed:31126062,font:'Open Sans',q:55,keep:true,ghost:2},
  {name:'holdout-left',seed:31126063,font:'Open Sans',q:65,keep:true,ghost:3},
  {name:'holdout-plain',seed:31126064,font:'Noto Sans',q:55,keep:true,ghost:0},
  {name:'holdout-clean-brackets',seed:31126065,font:'Arial',q:85,keep:false,ghost:1}
 ];
 const out=[];
 for(const p of plan){
  const q=SynthTab.makeBass(p.seed,{gap:14,width:1400,restRate:.22,xRate:.22,digitFont:p.font,keepDigitLine:p.keep,target:true,targetValues:p.values||balanced,ghost:p.ghost});
  const c=await jpeg(q.canvas,p.q),G=q.truth.gap,top=q.truth.top;
  window.__stages={};
  const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),traceMs=performance.now()-t;
  const t2=performance.now(),old=originalV4.analyze(c,{first:true}),baselineMs=performance.now()-t2;
  if(JSON.stringify(old)!==JSON.stringify(m))throw Error('trace changed output '+p.name);
  const truth=q.truth.bars.flat().filter(e=>e.notes.length===1),items=[];
  for(const e of truth.filter(e=>e.k===2||e.k===3)){
   const n=e.notes[0],y=top+n.line*G;
   const byStage={};
   for(const [tag,digits] of Object.entries(window.__stages)){
    // Unique association to a truth note, same line; do not assign neighbors twice.
    const near=digits.filter(d=>Math.abs(d.x-e.x)<=G*.85&&Math.abs(d.y-y)<=G*.15&&truth.filter(f=>Math.abs(d.x-f.x)<=G*.85&&Math.abs(d.y-(top+f.notes[0].line*G))<=G*.15).length===1);
    const active=near.filter(d=>!d.reject&&!d.ignored).sort((a,b)=>a.x-b.x);
    byStage[tag]={labels:active.map(d=>d.label),ghost:active.some(d=>d.ghost||d.paren),all:near};
   }
   items.push({expected:n.v,stages:byStage});
  }
  const counts={target:items.length,truthX:0,truth13:0,finalExact:0,finalCorrect11or14:0,correct11or14AtFix:0,correct11or14GhostAtFix:0,finalWrongX:0,finalXto11or14:0,xNumericAtFix:0,xAbsentPreFix:0,xWrongProtected:0,final13to12:0,thirteenNo3PreFix:0,thirteen12AtFix:0};
  for(const r of items){
   const s=r.stages,l=s.final.labels,exact=l.length===1&&l[0]===r.expected;
   if(r.expected==='X')counts.truthX++;if(r.expected==='13')counts.truth13++;
   if(exact){counts.finalExact++;if(['11','14'].includes(r.expected)){counts.finalCorrect11or14++;if(s.fix.labels.length===1&&s.fix.labels[0]===r.expected){counts.correct11or14AtFix++;if(s.fix.ghost)counts.correct11or14GhostAtFix++;}}}
   if(r.expected==='X'&&!exact){counts.finalWrongX++;if(!s.preFix.labels.includes('X'))counts.xAbsentPreFix++;
    if(l.length===1&&['11','14'].includes(l[0])){counts.finalXto11or14++;if(s.fix.labels.includes(l[0]))counts.xNumericAtFix++;if(s.final.ghost)counts.xWrongProtected++;}
   }
   if(r.expected==='13'&&l.length===1&&l[0]==='12'){counts.final13to12++;if(!s.preFix.labels.some(x=>x==='3'||x==='13'))counts.thirteenNo3PreFix++;if(s.fix.labels.includes('12'))counts.thirteen12AtFix++;}
  }
  out.push({name:p.name,old:!!p.old,ghost:p.ghost,baselineMs,traceMs,unchanged:true,counts,items});
 }
 return out;
})()`,ctx);
 const brief=result.map(({items,...r})=>r);
 console.log(JSON.stringify({summary:brief,wrong:result.flatMap(r=>r.items.filter(e=>e.expected==='X'||e.expected==='13').filter(e=>e.stages.final.labels.join('+')!==e.expected).map(e=>({group:r.name,expected:e.expected,stages:Object.fromEntries(Object.entries(e.stages).map(([k,v])=>[k,{labels:v.labels,ghost:v.ghost}]))})))},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
