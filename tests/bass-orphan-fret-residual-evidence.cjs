/* Offline synthetic stage probe, review candidate only.
 * node tests/bass-orphan-fret-residual-evidence.cjs
 * Reuses pinned 18:00 probe; no change to score, timing, model or learning.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const prior=fs.readFileSync(path.join(__dirname,'bass-orphan-stem-review-evidence.cjs'),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
assert.equal(blob(prior),'c17a06248f56122d3853f6bcb2aae7604ef9333a');
const cut='(async()=>{\nconst out=await vm.runInContext(';
assert.equal(prior.split(cut).length,2);
const ctx=Function('require','__dirname',prior.split(cut)[0]+'\nreturn ctx;')(require,__dirname);
const helpers=prior.slice(prior.indexOf(' function eligible(o){'),prior.indexOf(' // Independent controlled model cases.'));
assert(helpers.startsWith(' function eligible')&&helpers.includes('function scan('));
(async()=>{
const source=(async function(){
 /*HELPERS*/
 // Freeze a deliberately conservative residual rule before running the cases.
 // A nearby fret-row mark, not a recognized digit: ignore staff-line pixels
 // and the central narrow shaft, require distributed contrast on both sides
 // of the staff row. No fret, string, duration or tie is inferred.
 function residual(c,o){
  const {G,st,top,lines}=o, cx=Math.round(st.x), radius=Math.floor(G*.72),
    outer=Math.ceil(G*1.35),height=Math.floor(G*.52);
  const rows=[];
  for(let i=0;i<lines;i++){
   const cy=Math.round(top+i*G);
   if(cx-outer<0||cx+outer>=c.width||cy-height<0||cy+height>=c.height)continue;
   const w=outer*2+1, h=2*height+1, a=c.getContext('2d').getImageData(cx-outer,cy-height,w,h).data;
   const gray=(x,y)=>{const j=((y+height)*w+x+outer)*4;return (a[j]+a[j+1]+a[j+2])/3;};
   let ink=0,wide=0,upper=0,lower=0;
   for(let y=-height;y<=height;y++){
    if(Math.abs(y)<=1)continue;
    const side=[];
    for(let x=radius+2;x<=outer;x++)side.push(gray(x,y),gray(-x,y));
    const bg=side.reduce((n,v)=>n+v,0)/side.length;
    if(bg<220)continue;
    const xs=[];
    for(let x=-radius;x<=radius;x++)if(Math.abs(x)>2&&gray(x,y)<=200&&bg-gray(x,y)>=48)xs.push(x);
    ink+=xs.length;
    if(xs.length>=2&&xs.at(-1)-xs[0]>=2){wide++;if(y<0)upper++;else lower++;}
   }
   rows.push({line:i,ink,wide,upper,lower,accepted:ink>=8&&wide>=3&&upper>=1&&lower>=1});
  }
  return {accepted:rows.some(r=>r.accepted),rows};
 }
 function diagnose(c,r){
  const t=performance.now();
  const candidates=r.probes.map(o=>({...o,residual:o.pixel?.accepted?residual(c,o):null}));
  return {candidates,residualMs:performance.now()-t};
 }
 // New model cases, with deliberately corrupted/absent digit metadata.
 // Expected labels reflect source-event construction, not OCR or AI proposals.
 const cases=[
  {name:'seven-bold',expect:true,glyph:'7',font:'bold 15px Noto Sans'},
  {name:'one-regular',expect:true,glyph:'1',font:'15px Liberation Sans'},
  {name:'twelve-shift',expect:true,glyph:'12',font:'bold 14px Open Sans',dx:2},
  {name:'four-low',expect:true,glyph:'4',font:'bold 15px Carlito',row:3},
  {name:'zero-top',expect:true,glyph:'0',font:'bold 15px DejaVu Sans',row:0},
  {name:'eight-jpeg',expect:true,glyph:'8',font:'bold 15px Liberation Serif',q:50},
  {name:'thirteen-light',expect:true,glyph:'13',font:'bold 15px Noto Sans',color:'#999'},
  {name:'erased-note',expect:true},
  {name:'full-print',expect:false},
  {name:'through-staff-line',expect:false,mark:'vertical'},
  {name:'dots',expect:false,mark:'dots'},
  {name:'smudge',expect:false,mark:'smudge'},
  {name:'diagonal',expect:false,mark:'slash'},
  {name:'digit-like-annotation',expect:false,glyph:'3',font:'bold 15px Noto Sans'},
  {name:'known-note',expect:false,glyph:'7',present:true},
  {name:'rest',expect:false,mark:'rest',rest:true},
  {name:'tie-gap',expect:false,previous:'5',gap:true},
  {name:'no-shaft',expect:false,empty:true}
 ];
 function fixture(p){
  const G=14,top=112,bottom=154,W=496,H=250;
  const c=makeFixtureCanvas(W,H),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);
  x.fillStyle='#111';
  const lines=Array.from({length:4},(_,i)=>({y:top+i*G})), edges=[40,456];
  for(const l of lines)x.fillRect(40,l.y,416,1);
  for(const q of edges)x.fillRect(q,top,1,bottom-top);
  const places=[102,150,212,264,320,380,428],target=212, y=top+(p.row??1)*G,digits=[],stems=[];
  for(const [i,sx] of places.entries()){
   const at=sx===target,far=Math.round(top-G*2.6),near=Math.round(top-G*.5);
   x.fillStyle='#111';x.fillRect(sx-5,far,11,3);
   if(!at||!p.empty)x.fillRect(sx,far,1,near-far+1);
   stems.push({x:sx,a:far,b:near,near,far,edge:top,dir:-1,...(at?{beam:true}:{anchor:sx})});
   const v=at?p.glyph:i===1?p.previous||'X':String((i+2)%10);
   const yy=at?y:top+G;
   if(v){x.font=at?(p.font||'bold 15px Arial'):'bold 15px Arial';x.textAlign='center';x.textBaseline='middle';x.fillStyle=at?p.color||'#111':'#111';x.fillText(v,sx+(at?p.dx||0:0),yy);}
   if(!at||p.present)digits.push({x:sx,y:yy,label:v,box:[sx-5,yy-6,sx+5,yy+6],score:.99,margin:.2,verified:true});
  }
  x.fillStyle='#111';
  if(p.mark==='vertical')x.fillRect(target-1,top-7,3,3*G+14);
  if(p.mark==='dots'){x.fillRect(target-5,y-5,2,2);x.fillRect(target+4,y+4,2,2);}
  if(p.mark==='smudge')x.fillRect(target+3,y+2,5,3);
  if(p.mark==='slash'){for(let j=-6;j<=6;j++)x.fillRect(target+Math.round(j*.6),y+j,2,1);}
  if(p.mark==='rest'){x.fillRect(target-1,y-5,3,5);x.fillRect(target-2,y,1,8);}
  const model={staves:[{gap:G,top,bot:bottom,x0:40,x1:456,lines,bars:edges,gaps:p.gap?[{x:target,line:1}]:[],rhythm:{stems,beams:[{l:102,r:428,y:Math.round(top-G*2.6),dir:-1}],flags:[],dotted:[]}}],digits,rests:p.rest?[{label:'erest',box:[target-4,y-6,target+4,y+6],score:.99}]:[],ornaments:[],ties:[]};
  return {c,model,target};
 }
 window.ScoreV3=originalV3;
 const controls=[];
 for(const p of cases){
  const f=fixture(p),c=p.q?await jpeg(f.c,p.q):f.c,r=scan(f.model,c,{timeSig:[4,4]}),d=diagnose(c,r);
  const hits=d.candidates.filter(o=>Math.abs(o.st.x-f.target)<2);
  controls.push({name:p.name,expected:p.expect,shaft:hits.some(o=>o.pixel?.accepted),residual:hits.some(o=>o.residual?.accepted),rows:hits.flatMap(o=>o.residual?.rows||[]),residualMs:d.residualMs});
 }
 // Replay previously observed counterfactual, and independent generated images.
 // In fresh images degrade only off-staff glyph ink in the second note of
 // specified X-index pairs; truth remains generator-defined.
 const plan=[
  {seed:10100007,font:'Carlito',ghost:2,q:60,replay:true},
  {seed:10200001,font:'Noto Sans',ghost:0,q:60,fade:.40},
  {seed:10200002,font:'Open Sans',ghost:1,q:60,fade:.60},
  {seed:10200003,font:'Liberation Sans',ghost:2,q:55,fade:.40},
  {seed:10200004,font:'DejaVu Sans',ghost:0,q:65,fade:.60}
 ];
 const images=[];
 for(const p of plan){
  const f=SynthTab.makeBass(p.seed,{gap:14,width:1400,restRate:.22,xRate:.15,digitFont:p.font,keepDigitLine:true,target:true,targetValues:p.replay?['1','4','7','8','9','12','13','0']:['X','7','X','12','X','4','X','8'],ghost:p.ghost});
  let faded=0;
  if(!p.replay){
   const cx=f.canvas.getContext('2d'),G=f.truth.gap;
   for(const e of f.truth.bars.flat().filter(e=>e.k===3&&!e.rest)){
    const x0=Math.round(e.x)-Math.ceil(G*.8), cy=Math.round(f.truth.top+e.notes[0].line*G),h=2*Math.floor(G*.52)+1,w=2*Math.ceil(G*.8)+1;
    const im=cx.getImageData(x0,cy-(h-1)/2,w,h);
    for(let y=0;y<h;y++)if(Math.abs(y-(h-1)/2)>1)for(let x=0;x<w;x++)for(let k=0;k<3;k++){const i=(y*w+x)*4+k;im.data[i]=Math.round(im.data[i]+(255-im.data[i])*p.fade);}
    cx.putImageData(im,x0,cy-(h-1)/2);faded++;
   }
  }
  const c=await jpeg(f.canvas,p.q);
  window.ScoreV3=experimentalV3;window.__extraX=[];
  const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),analyzeMs=performance.now()-t,r=scan(m,c),d=diagnose(c,r),G=f.truth.gap;
  const truth=f.truth.bars.flat();
  const probes=d.candidates.map(o=>{
   const hits=truth.filter(e=>Math.abs(e.x-o.st.x)<=G*.85);
   const e=hits.length===1?hits[0]:null;
   const events=r.events.filter(ev=>Math.abs(ev.x-o.st.x)<=G*.85);
   return {x:o.st.x,truthX:e?.x??null,shaft:!!o.pixel?.accepted,residual:!!o.residual?.accepted,rows:o.residual?.rows||[],truth:e?(e.rest?'rest':'note'):'ambiguous',target:e?.k===3,finalNote:events.some(ev=>ev.notes?.length),meter:r.tab.bars.find(b=>o.st.x>b.at?.left&&o.st.x<=b.at?.edge)?.at?.raw??null};
  });
  const targetNotes=truth.filter(e=>e.k===3&&!e.rest);
  const targetMissing=targetNotes.filter(e=>!r.events.some(ev=>ev.notes?.length&&Math.abs(ev.x-e.x)<=G*.85)).length;
  images.push({seed:p.seed,replay:!!p.replay,truth:truth.length,faded,targetNotes:targetNotes.length,targetMissing,analyzeMs,traceMs:r.traceMs,shaftMs:r.reviewMs,residualMs:d.residualMs,probes});
 }
 return {controls,images};
}).toString().replace('/*HELPERS*/',helpers);
const result=await vm.runInContext('('+source+')()',ctx);
const tally=k=>({tp:result.controls.filter(r=>r.expected&&r[k]).length,fn:result.controls.filter(r=>r.expected&&!r[k]).length,fp:result.controls.filter(r=>!r.expected&&r[k]).length,tn:result.controls.filter(r=>!r.expected&&!r[k]).length});
result.shaft=tally('shaft');result.residual=tally('residual');
assert.deepEqual(result.shaft,{tp:8,fn:0,fp:6,tn:4});
assert.deepEqual(result.residual,{tp:3,fn:5,fp:0,tn:10});
assert(result.controls.find(r=>r.name==='full-print').shaft);
assert(!result.controls.find(r=>r.name==='full-print').residual);
assert(!result.controls.find(r=>r.name==='erased-note').residual,'erased note cannot be inferred');
assert(result.images[0].probes.some(o=>o.shaft&&o.truth==='note'&&!o.finalNote),'frozen replay missing event changed');
assert(result.images.slice(1).every(r=>r.faded===4&&r.targetNotes===4));
const fresh=result.images.slice(1).flatMap(r=>r.probes.map(o=>({...o,seed:r.seed})));
assert.equal(fresh.length,4);
assert.equal(new Set(fresh.map(o=>o.seed+':'+o.truthX)).size,4);
assert(fresh.every(o=>o.shaft&&o.residual&&o.truth==='note'&&!o.finalNote));
assert.equal(fresh.filter(o=>o.target).length,1);
console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
