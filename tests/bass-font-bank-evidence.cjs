/* Offline synthetic diagnostic: alternate font-bank evidence for a V4 early concatenation.
 * node tests/bass-font-bank-evidence.cjs [--holdout]
 * Actual production blobs pinned; no real score, external assets, network or learning.
 * Existing engine output preserved; the alternative rank is a review experiment, NOT a correction.
 * Development reuses the prior 06:00 holdout; candidate thresholds fixed before new independent holdout.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage,GlobalFonts}=require('@napi-rs/canvas');
const crypto=require('node:crypto');
if(!GlobalFonts.has('Open Sans')||!GlobalFonts.has('Noto Sans')||!GlobalFonts.has('Inter'))throw Error('independent holdout font unavailable');
const hashes={'score-v3.js':'3a9488644a779c56343fda8c846ded23365dc4a2','score-v4.js':'8b84f6614f014e09eb604e4b0f3956dfd27006ad','tabscan.js':'69ea307ec62ead2b67ef7370f68c4dd29c43aa68','tabgp.js':'d4e48c387c4f5ae18395c97227d21da440ba0298','tests/synth.js':'1c3847761d089db7319a677b2edc7d6b54086b3b'};
const ctx=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,structuredClone,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{},jpeg:async(c,q)=>{const img=await loadImage(c.toBuffer('image/jpeg',q));const out=createCanvas(c.width,c.height),x=out.getContext('2d');x.drawImage(img,0,0);if(x.getImageData(0,0,1,1).data[3]!==255)throw Error('JPEG decode incomplete');return out;}});
ctx.window=ctx;ctx.globalThis=ctx;ctx.phase=process.argv.includes('--holdout')?'holdout':'development';
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){
 let source=fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
 const b=Buffer.from(source), actual=crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
 if(actual!==hashes[f])throw Error('baseline hash mismatch: '+f+' '+actual);
 if(f==='tests/synth.js'){
  const i=source.indexOf('function makeBass(');let b=source.slice(i);
  const font="x.font='bold '+Math.round(G*1.05)+'px Arial'",line='x.fillRect(nx-tw/2-1,yy-G*.5,tw+2,G)';
  if(!b.includes(font)||!b.includes(line))throw Error('fixture anchors missing');
  b=b.replace(font,"x.font='bold '+Math.round(G*1.05)+'px '+(opt.digitFont||'Arial')").replace(line,'if(!opt.keepDigitLine)'+line);
  // Deliberate neighboring separate notes, with their own two stems and independent truth.
  const xAnchor='const nx=mx+step*(k+.9);',rAnchor='const r=R();',lineAnchor='const line=1+Math.floor(R()*3),isX=',vAnchor="v=isX?'X':String(R()<.12?10+Math.floor(R()*3):Math.floor(R()*10)),yy=top+line*G;";
  for(const a of [xAnchor,rAnchor,lineAnchor,vAnchor])if(b.split(a).length!==2)throw Error('dense fixture anchor missing');
  b=b.replace(xAnchor,'const nx=opt.dense&&k===3?mx+step*(2+.9)+G*.8:mx+step*(k+.9);')
     .replace(rAnchor,'const r=(opt.dense||opt.target)&&(k===2||k===3)?.5:R();')
     .replace(lineAnchor,'const line=opt.dense&&(k===2||k===3)?2:1+Math.floor(R()*3),isX=')
     .replace(vAnchor,"v=opt.target&&(k===2||k===3)?((opt.targetValues?opt.targetValues[(m*2+k-2+(opt.offset||0))%opt.targetValues.length]:k===2?'10':'11')):opt.dense&&(k===2||k===3)?(opt.dense===1?'1':opt.dense>=4?(k===2?'1':opt.dense===4?'6':'8'):k===2?'4':opt.dense===3?'1':'0'):isX?'X':String(R()<.12?10+Math.floor(R()*3):Math.floor(R()*10)),yy=top+line*G;");
  const draw='const tw=x.measureText(v).width;',ink='x.fillText(v,nx,yy+G*.04);';
  if(b.split(draw).length!==2||b.split(ink).length!==2)throw Error('ghost fixture anchors');
  b=b.replace(draw,"const shown=opt.ghost&&(k===2||k===3)?(opt.ghost===1?'('+v+')':opt.ghost===2?v+')':'('+v):v;const tw=x.measureText(shown).width;").replace(ink,'x.fillText(shown,nx,yy+G*.04);');
  // Remove a short staff segment BETWEEN the two target digits before painting
  // them. This is a negative control for physical continuity, not a new answer.
  const breakAnchor="x.fillStyle='#111';x.fillText(shown,nx,yy+G*.04);";
  if(b.split(breakAnchor).length!==2)throw Error('broken fixture anchor');
  b=b.replace(breakAnchor,"if(opt.breakGap&&(k===2||k===3)&&v.length===2)x.fillRect(nx-1.5,yy-2,3,4);"+breakAnchor);
  source=source.slice(0,i)+b;
 }



 if(f==='score-v4.js'){
   vm.runInContext(source,ctx,{filename:'score-v4-uninstrumented.js'});ctx.originalV4=ctx.ScoreV4;
   const start=source.indexOf('let wholePairCache=null;'),end=source.indexOf('function wholeRank(',start);
   if(start<0||end<0)throw Error('font-bank anchors missing');
   const alternative=source.slice(start,end).replaceAll('wholePairCache','extraPairCache').replaceAll('wholePairBank','extraPairBank').replace("['Arial','DejaVu Sans','Liberation Serif']","['Open Sans','Noto Sans']");
   if(!alternative.includes("['Open Sans','Noto Sans']"))throw Error('font bank changed');
   source=source.slice(0,end)+alternative+source.slice(end);
   const anchor="a.label=String(v);a.box=";
   if(source.split(anchor).length!==2)throw Error('merge anchor changed');
   // Inspect already merged geometry without replacing a value or attaching any production metadata.
   source=source.replace(anchor,`if(G===14&&s.lines.length===4){
     const box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])].map(Math.round),mx=cx(box);
     const onLine=y=>s.lines.some(z=>y>=z.a-1&&y<=z.b+1);
     const dark=(x,y)=>pixels(g0,w,h,x,y)<150;
     const stems=s.rhythm.stems.filter(t=>t.x>=a.x-G*.12&&t.x<=b.x+G*.12);
     const real=stems.length===1&&stems[0].dir===-1&&!stems[0].inner&&!stems[0].recovered&&stems[0].anchor!=null&&stems[0].near<=s.top&&stems[0].far<s.top-G*.7&&Math.abs(stems[0].x-mx)<=G*.2&&Math.abs(stems[0].x-a.x)>=G*.16&&Math.abs(stems[0].x-b.x)>=G*.16;
     const gap=b.box[0]-a.box[2]-1;
     let off=0,light=0,lineTotal=0,lineDark=0;for(let y=Math.max(a.box[1],b.box[1]);y<=Math.min(a.box[3],b.box[3]);y++)for(let x=a.box[2]+1;x<b.box[0];x++){
       if(!onLine(y)){off++;if(pixels(g0,w,h,x,y)>=195)light++;}
       else if(y>=l.a&&y<=l.b){lineTotal++;if(dark(x,y))lineDark++;}
     }
     const side=[box[0]-2,box[0]-1,box[2]+1,box[2]+2].every(x=>dark(x,Math.round(l.y)));
     const clearExterior=[-1,1].every(dir=>{let rows=0,ink=0;for(let y=box[1]-Math.floor(G*.2);y<=box[3]+Math.floor(G*.2);y++){
       if(onLine(y))continue;let n=0;
       for(let dx=1;dx<=Math.round(G*.65);dx++)if(dark((dir<0?box[0]:box[2])+dir*dx,y))n++;
       if(n)rows++;ink+=n;
     }return rows<2||ink<3;});
     const protectedAny=[a,b].some(d=>d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.ghost||d.paren||d.tied||d.slideIn||d.slideInto||d.hopo||d.reject||d.ignored);
     const rest=(m.rests||[]).some(r=>r.box&&mx>=r.box[0]-G*.55&&mx<=r.box[2]+G*.55&&a.y>=r.box[1]-G*.55&&a.y<=r.box[3]+G*.55);
     const neighbor=(row[i-1]&&a.x-row[i-1].x<G*.95)||(row[i+2]&&row[i+2].x-b.x<G*.95);
     // A single actual detected staff row must bridge the entire gap AND
     // both exterior sides. Do not average dark and white rows together.
     const sideXs=[box[0]-2,box[0]-1,box[2]+1,box[2]+2],gapXs=[];
     for(let x=a.box[2]+1;x<b.box[0];x++)gapXs.push(x);
     const rowStats=[];
     for(let y=l.a;y<=l.b;y++){
       const sideValues=sideXs.map(x=>pixels(g0,w,h,x,y)),gapValues=gapXs.map(x=>pixels(g0,w,h,x,y)),all=sideValues.concat(gapValues);
       rowStats.push({y,sideMax:Math.max(...sideValues),gapMax:gapValues.length?Math.max(...gapValues):255,mean:all.reduce((a,b)=>a+b,0)/all.length});
     }
     const continuous=!!(lineTotal&&lineDark/lineTotal>=.8&&side);
     const rowSupport=gapXs.length>0&&rowStats.some(z=>z.sideMax<=185&&z.gapMax<=185&&z.mean<=148);
     const common=String(a.label)==='1'&&gap>=1&&real&&clearExterior&&!protectedAny&&!rest&&!neighbor&&off>0&&light/off>=.9&&b.margin<.035;
     // Only run the expensive rank when shared geometry AND one continuity
     // check has already passed. No output metadata or engine labels changed.
     let rank=null,rankMs=0,alt=null,altMs=0;
     if(common&&(continuous||rowSupport)){
     const p=E().crop(g0,w,h,box),bg=[];
     for(let y=box[1];y<=box[3];y++){const samples=[box[0]-3,box[0]-2,box[0]-1,box[2]+1,box[2]+2,box[2]+3].map(x=>1-pixels(g0,w,h,x,y)/255).sort((a,b)=>a-b);bg.push((samples[2]+samples[3])/2);}
     const rt=performance.now();rank=wholeRank(p,bg,b.box[0]-box[0]);rankMs=performance.now()-rt;
     // Separate alternative bank; retain all original geometry, score and margin gates.
     // Do not even rank when the existing candidate qualifies or has no eligible top-two.
     const target=q=>['10','13','16','18'].includes(q.label)&&q.label!==String(v);
     if(!(target(rank)&&rank.score>=.82&&rank.margin>=.025)&&rank.rank.slice(0,2).some(target)){
       const saved=wholePairCache,at=performance.now();
       try{wholePairCache=extraPairBank();alt=wholeRank(p,bg,b.box[0]-box[0]);}
       finally{wholePairCache=saved;altMs=performance.now()-at;}
     }
     }const margins=[a.margin,b.margin],scores=[a.score,b.score];
     root.__early.push({box,x:mx,y:a.y,label:String(v),a:String(a.label),b:String(b.label),aBox:a.box.slice(),bBox:b.box.slice(),scores,margins,gap,real,stemCount:stems.length,offRatio:off?light/off:0,continuous,rowSupport,rowStats,common,rankMs,altMs,alt,clearExterior,protectedAny,rest,neighbor:!!neighbor,rank});
   }a.label=String(v);a.box=`);
 }
 if(f==='tabscan.js'){
 const a='const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;';
 if(source.split(a).length!==2)throw Error('raw bar anchor');
 source=source.replace(a,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge}));'+a);
 }
 vm.runInContext(source,ctx,{filename:f});
}
const result=vm.runInContext(`(async()=>{
 const phase=window.phase;
 const vals=['10','16','18','13','18','16','10','18','16','10','13','10','16','18','11','12'];
 const broad=['10','11','12','13','14','15','16','17','18','19','20','21','22','23','24'];
 const plan=phase==='holdout'?[
 {name:'arial-continuous',seed:301800231,n:1,keep:true,q:55,font:'Arial',values:broad},
 {name:'open-continuous',seed:301800331,n:2,keep:true,q:50,font:'Open Sans',values:vals},
 {name:'noto-continuous',seed:301800431,n:2,keep:true,q:52,font:'Noto Sans',values:vals},
 {name:'inter-unseen-font',seed:301800531,n:1,keep:true,q:55,font:'Inter',values:broad},
 {name:'cleared-staff',seed:301800631,n:1,keep:false,q:85,font:'Open Sans',values:broad},
 {name:'broken-between',seed:301800731,n:1,keep:true,q:55,font:'Open Sans',values:vals,broken:true},
 {name:'dense-separate',seed:301800831,n:1,keep:true,q:55,font:'Arial',dense:true},
 {name:'paren',seed:301800931,n:1,keep:true,q:55,font:'Noto Sans',ghost:true,values:broad}
 ]:[
 // Previous 06:00 holdout is development only; never add to independent metrics.

 {name:'arial-continuous',seed:30600231,n:1,keep:true,q:55,font:'Arial',values:broad},
 {name:'open-continuous',seed:30600331,n:2,keep:true,q:55,font:'Open Sans',values:vals},
 {name:'noto-continuous',seed:30600431,n:2,keep:true,q:48,font:'Noto Sans',values:vals},
 {name:'cleared-staff',seed:30600531,n:1,keep:false,q:85,font:'Open Sans',values:broad},
 {name:'broken-between',seed:30600631,n:1,keep:true,q:55,font:'Open Sans',values:vals,broken:true},
 {name:'dense-separate',seed:30600731,n:1,keep:true,q:55,font:'Arial',dense:true},
 {name:'paren',seed:30600831,n:1,keep:true,q:55,font:'Noto Sans',ghost:true,values:broad}
 ];
 const same=(x,y,e,G,top)=>e.notes.length&&Math.abs(x-e.x)<=G*.85&&Math.abs(y-(top+e.notes[0].line*G))<=G*.12;
 const sig=e=>e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
 const truthSig=e=>e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
 const outputs=[];
 for(const p of plan){
  const out={name:p.name,images:p.n,truth:0,pitch:0,duration:0,combined:0,extra:0,missing:0,exactBars:0,traceSame:0,traceChecked:0,ms:0,early:[]};
  for(let k=0;k<p.n;k++){
   const opt={gap:14,width:1400,restRate:.22,xRate:.14,digitFont:p.font,keepDigitLine:p.keep,breakGap:p.broken,target:!p.dense,targetValues:p.values||vals,offset:k,dense:p.dense?(k+4):0,ghost:p.ghost?(k%3+1):0};
   const q=SynthTab.makeBass(p.seed+k*4253,opt),c=await jpeg(q.canvas,p.q),T=q.truth.bars.flat(),G=q.truth.gap,top=q.truth.top;
   window.__early=[];window.__rawBars=[];const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),tab=TabScan.toTab([structuredClone(m)],{});
   out.ms+=performance.now()-t;const raw=structuredClone(window.__rawBars);
   {const old=originalV4.analyze(c,{first:true}),oldTab=TabScan.toTab([structuredClone(old)],{});out.traceChecked++;if(JSON.stringify(old)!==JSON.stringify(m)||JSON.stringify(oldTab)!==JSON.stringify(tab))throw Error('trace changed '+p.name);out.traceSame++;}
   if(tab.bars.length!==q.truth.bars.length||raw.length!==tab.bars.length)throw Error('bar mismatch '+p.name);
   for(let bi=0;bi<q.truth.bars.length;bi++){
    const truth=q.truth.bars[bi],R=raw[bi].events,O=tab.bars[bi].beats;
    if(R.length!==O.length)throw Error('event count mismatch');
    const pairs=[],mt=new Map(),mr=new Set();
    for(let ti=0;ti<truth.length;ti++)for(let ri=0;ri<R.length;ri++){const d=Math.abs(truth[ti].x-R[ri].x);if(d<=G*.85)pairs.push({ti,ri,d});}
    for(const {ti,ri} of pairs.sort((a,b)=>a.d-b.d||a.ti-b.ti||a.ri-b.ri))if(!mt.has(ti)&&!mr.has(ri)){mt.set(ti,ri);mr.add(ri);}
    out.truth+=truth.length;out.extra+=R.length-mr.size;out.missing+=truth.length-mt.size;let exact=R.length===truth.length;
    for(let ti=0;ti<truth.length;ti++){
     const e=truth[ti],ri=mt.get(ti),r=R[ri],o=O[ri],ok=!!r&&sig(r)===truthSig(e),dur=!!o&&o.units===e.units;
     if(ok)out.pitch++;if(dur)out.duration++;if(ok&&dur)out.combined++;else exact=false;
    }if(exact)out.exactBars++;
   }
   for(const tr of window.__early){
    const near=T.filter(e=>same(tr.x,tr.y,e,G,top)),hitsA=T.filter(e=>same((tr.aBox[0]+tr.aBox[2])/2,tr.y,e,G,top)),hitsB=T.filter(e=>same((tr.bBox[0]+tr.bBox[2])/2,tr.y,e,G,top));
    const assoc=near.length===1&&hitsA.length===1&&hitsB.length===1&&near[0]===hitsA[0]&&near[0]===hitsB[0];
    const d=m.digits.find(d=>d.twoDigit&&d.box&&d.x===tr.x&&Math.abs(d.y-tr.y)<.5);
    const expected=assoc?near[0].notes[0].v:null;
    out.early.push({...tr,expected,unique:assoc,final:d?String(d.label):null,fixtureGhost:!!p.ghost&&assoc&&(near[0].k===2||near[0].k===3),fixtureBroken:!!p.broken&&assoc&&(near[0].k===2||near[0].k===3),finalProtected:!!(d&&(d.ghost||d.paren||d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.tied||d.slideIn||d.slideInto||d.hopo||d.reject||d.ignored))});
   }
  }
  // Use only evidence accessible from pixels / recognizer state; never truth or
  // fixture variant to select a candidate. Truth is used only to score afterward.
  const base=t=>t.common&&t.rank&&!t.finalProtected&&['10','13','16','18'].includes(t.rank.label)&&t.rank.label!==t.final&&t.final===t.label&&t.rank.score>=.82&&t.rank.margin>=.025;
  const evalRule=fn=>{
    const candidates=out.early.filter(t=>base(t)&&fn(t));
    const safe=candidates.filter(t=>t.unique&&t.rank.label===t.expected&&!t.fixtureGhost&&!t.fixtureBroken);
    return {proposals:candidates.length,correct:safe.length,unsafe:candidates.length-safe.length,
      wrongLabel:candidates.filter(t=>!t.unique||t.rank.label!==t.expected).length,
      ghost:candidates.filter(t=>t.fixtureGhost).length,broken:candidates.filter(t=>t.fixtureBroken).length,
      alreadyCorrect:candidates.filter(t=>t.unique&&t.final===t.expected).length};
  };
  out.old=evalRule(t=>t.continuous);out.union=evalRule(t=>t.continuous||t.rowSupport);
  out.newOnly=evalRule(t=>!t.continuous&&t.rowSupport);
  out.errors=out.early.filter(t=>t.unique&&t.final&&t.expected!==t.final&&/^1[0368]$/.test(t.expected)).length;
  const added=out.early.filter(t=>!base(t)&&t.common&&(t.continuous||t.rowSupport)&&t.alt&&!t.finalProtected&&t.final===t.label&&['10','13','16','18'].includes(t.alt.label)&&t.alt.label!==t.final&&t.alt.score>=.82&&t.alt.margin>=.025&&t.rank.rank.slice(0,2).some(x=>x.label===t.alt.label));
  const safe=added.filter(t=>t.unique&&t.alt.label===t.expected&&!t.fixtureGhost&&!t.fixtureBroken);
  out.added={proposals:added.length,correct:safe.length,unsafe:added.length-safe.length,wrongLabel:added.filter(t=>!t.unique||t.alt.label!==t.expected).length,ghost:added.filter(t=>t.fixtureGhost).length,broken:added.filter(t=>t.fixtureBroken).length,alreadyCorrect:added.filter(t=>t.unique&&t.final===t.expected).length};
  out.altCalls=out.early.filter(t=>t.alt).length;out.altMs=out.early.reduce((z,t)=>z+t.altMs,0);
  out.rankCalls=out.early.filter(t=>t.rank).length;out.rankMs=out.early.reduce((z,t)=>z+t.rankMs,0);
  outputs.push(out);
 }return outputs;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
