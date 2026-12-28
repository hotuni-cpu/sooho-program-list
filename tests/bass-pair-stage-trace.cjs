/* Offline synthetic diagnostic: first rejection in V4 14px bass split-fret geometry.
 * node tests/bass-pair-stage-trace.cjs [--holdout]
 * Uses fixed synthetic truth, no real score, external assets, network or learning.
 * Trace only: existing guard order and production results are preserved.
 * A two-digit label in a wide box is not evidence that both glyphs were correctly read.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage,GlobalFonts}=require('@napi-rs/canvas');
const crypto=require('node:crypto');
if(!GlobalFonts.has('Open Sans')||!GlobalFonts.has('Noto Sans'))throw Error('independent holdout font unavailable');
const hashes={'score-v3.js':'3a9488644a779c56343fda8c846ded23365dc4a2','score-v4.js':'8b84f6614f014e09eb604e4b0f3956dfd27006ad','tabscan.js':'d6e58a93b02ec49062abac2a9f9536de3f3f8dbd','tabgp.js':'d4e48c387c4f5ae18395c97227d21da440ba0298','tests/synth.js':'1c3847761d089db7319a677b2edc7d6b54086b3b'};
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
  source=source.slice(0,i)+b;
 }



 if(f==='score-v4.js'){
   vm.runInContext(source,ctx,{filename:'score-v4-uninstrumented.js'});ctx.originalV4=ctx.ScoreV4;
   const begin=source.indexOf('function smallFretPairs('),end=source.indexOf('/* 숨은 앞자리',begin);
   if(begin<0||end<0)throw Error('pair function anchors missing');
   let b=source.slice(begin,end);
   // Trace the *first* guard which rejected this pair. No conditions changed.
   const mark=(anchor,label)=>{
      if(b.split(anchor).length!==2)throw Error('pair guard anchor missing '+label);
      b=b.replace(anchor,anchor.replace(/continue;$/, '{trace('+JSON.stringify(label)+');continue;}'));
   };
   const top='const a=row[i],b=row[i+1];';
   if(b.split(top).length!==2)throw Error('pair loop missing');
   b=b.replace(top,top+`const trace=(stage,extra={})=>{if(G===14&&s.lines.length===4)root.__pairStages.push({stage,ax:a.x,bx:b.x,ay:a.y,by:b.y,a:String(a.label),b:String(b.label),as:a.score,bs:b.score,am:a.margin,bm:b.margin,abox:a.box.slice(),bbox:b.box.slice(),protected:[a,b].some(d=>d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.ghost||d.paren||d.tied),...extra});};`);
   mark("if(a.verified||b.verified||a.paren||b.paren||a.ghost||b.ghost||!/^\\d$/.test(String(b.label)))continue;","protection-or-tail-label");
   mark("if(String(a.label)!=='1'&&!lead4)continue;","lead-label-or-spine");
   mark("if(gap<2||gap>G*.4||dx>G*.95||bw(a.box)>G*(G===12 ? .45 : .4)||bw(a.box)>ha*.6||Math.min(ha,hb)<G*.5||Math.abs(ha-hb)>G*.25||Math.abs((a.box[1]+a.box[3]-b.box[1]-b.box[3])/2)>G*.15||b.box[2]-a.box[0]+1>G*1.35)continue;","geometry");
   mark("if((!lead4&&a.score<.78)||a.margin<.035||(!tail4&&b.score<.78)||(!tailTrial&&b.margin<.035))continue;","fragment-confidence");
   mark("if(s.bars.some(x=>x>=a.box[0]-1&&x<=b.box[2]+1))continue;","barline");
   mark("if((row[i-1]&&a.x-row[i-1].x<G*.95)||(row[i+2]&&row[i+2].x-b.x<G*.95))continue;","neighbor");
   mark("if(stems.length!==1||Math.abs(stems[0].x-midX)>G*.2||Math.abs(stems[0].x-a.x)<G*.16||Math.abs(stems[0].x-b.x)<G*.16)continue;","central-stem");
   mark("if(bass&&(stems[0].dir!==-1||stems[0].inner||stems[0].recovered||stems[0].anchor==null||!(stems[0].near<=s.top&&stems[0].far<s.top-G*.7)))continue;","stem-authenticity");
   mark("if(!total)continue;","no-gap-pixels");
   const continuous="||bright/total>=.2)continue;";
   mark(continuous,"continuous-preconditions");
   mark("if((m.rests||[]).some(r=>r.box&&midX>=r.box[0]-G*.55&&midX<=r.box[2]+G*.55&&a.y>=r.box[1]-G*.55&&a.y<=r.box[3]+G*.55))continue;","rest-overlap");
   mark("if(!oneSpine(a)||(String(b.label)==='1'&&!oneSpine(b)))continue;","continuous-spine");
   mark("if(!off||light/off<.9)continue;","continuous-gap");
   mark("if(!side.every(v=>v<150))continue;","staff-continuity");
   mark("if(exteriorInk.some(z=>z.rows>=2&&z.ink>=3))continue;","exterior-ink");
   const rank="if(!['10','13','16','18'].includes(hit.label)||hit.score<.86||hit.margin<.035||(hit.label!=='1'+b.label&&b.margin>=.045))continue;";
   if(b.split(rank).length!==2)throw Error('whole score anchor');
   b=b.replace(rank,rank.replace(/continue;$/, "{trace('whole-rank',{rank:hit.rank,score:hit.score,margin:hit.margin});continue;}"));
   mark("}else if(tailTrial&&b.margin<.035){continue;","blank-gap-tail-confidence");
   const accepted='a.was=a.label;if(lead4)';
   if(b.split(accepted).length!==2)throw Error('accept anchor');
   b=b.replace(accepted,"trace('accepted',{final:wholePairLabel||('1'+String(tail4?'1':b.label))});"+accepted);
   source=source.slice(0,begin)+b+source.slice(end);
   const stage='pairLead(g,w,h,m);smallFretPairs(g,gr,w,h,m);leadOne(g,w,h,m);';
   if(source.split(stage).length!==2)throw Error('pre-pair source anchor');
   source=source.replace(stage,'root.__stages.push(["before-pairLead",structuredClone(m.digits)]);pairLead(g,w,h,m);root.__prePair=structuredClone(m);root.__stages.push(["before-smallFretPairs",structuredClone(m.digits)]);smallFretPairs(g,gr,w,h,m);leadOne(g,w,h,m);');
   const initial='texts:[],warnings:[],tempo:null};for(let s of m.staves)';
   const fix='fixDigits(g,w,h,m,gr);';
   if(source.split(initial).length!==2||source.split(fix).length!==2)throw Error('upstream stage anchors');
   source=source.replace(initial,'texts:[],warnings:[],tempo:null};root.__stages=[["V3-initial",structuredClone(m.digits)]];for(let s of m.staves)')
                .replace(fix,'root.__stages.push(["before-fixDigits",structuredClone(m.digits)]);'+fix+'root.__stages.push(["after-fixDigits",structuredClone(m.digits)]);');
 }
 if(f==='tabscan.js'){
 const a='const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;';
 if(source.split(a).length!==2)throw Error('raw bar anchor');
 source=source.replace(a,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge}));'+a);
 }
 vm.runInContext(source,ctx,{filename:f});
}
const result=vm.runInContext(`(async()=>{
 const vals=['10','16','18','13','18','16','10','18','16','10','13','10','16','18','11','12'];
 const plan=window.phase==='holdout'?[
 {name:'arial-continuous',seed:29606131,n:3,keep:true,q:55,font:'Arial'},
 {name:'open-sans-continuous',seed:29606231,n:3,keep:true,q:55,font:'Open Sans'},
 {name:'noto-sans-continuous',seed:29606331,n:3,keep:true,q:55,font:'Noto Sans'},
 {name:'open-sans-clear',seed:29606431,n:2,keep:false,q:80,font:'Open Sans'},
 {name:'noto-sans-clear',seed:29606531,n:2,keep:false,q:80,font:'Noto Sans'},
 {name:'dense-separate',seed:29606631,n:3,keep:true,q:55,font:'Arial',dense:true},
 {name:'parens-protected',seed:29606731,n:2,keep:true,q:55,font:'Arial',ghost:true}
 ]:[
 {name:'prior-Arial',seed:29640203,n:2,keep:true,q:55,font:'Arial'},
 {name:'prior-Open-Sans',seed:29662403,n:1,keep:true,q:65,font:'Open Sans',ghost:true},
 {name:'prior-Noto-Sans',seed:29673503,n:1,keep:true,q:55,font:'Noto Sans',ghost:true}
 ];
 const add=(m,k,n=1)=>{m[k]=(m[k]||0)+n;};
 const sameNote=(d,e,G,top)=>Math.abs(d.x-e.x)<=G*.85&&Math.abs(d.y-(top+e.notes[0].line*G))<=G*.12;
 const sig=e=>e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
 const truthSig=e=>e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
 const results=[];
 for(const p of plan){
  const out={name:p.name,images:p.n,truth:0,pitch:0,combined:0,rawDuration:0,finalDuration:0,exactBars:0,extra:0,missing:0,targets:0,targetCorrect:0,modelPairStages:{},remainingPairStages:{},wideWrongOrigin:{},wideWrongSources:{},falseSeparateStages:{},pairExamples:[],traceSame:0,traceChecked:0,ms:0};
  for(let k=0;k<p.n;k++){
   const opts={gap:14,width:1400,restRate:.22,xRate:.14,digitFont:p.font,keepDigitLine:p.keep,target:!p.dense,targetValues:vals,offset:k,dense:p.dense?(k+1):0,ghost:p.ghost?(k%3+1):0};
   const q=SynthTab.makeBass(p.seed+k*4253,opts),c=await jpeg(q.canvas,p.q),T=q.truth.bars.flat(),G=q.truth.gap,top=q.truth.top;
   window.__pairStages=[];window.__rawBars=[];const start=performance.now(),m=ScoreV4.analyze(c,{first:true});const tab=TabScan.toTab([structuredClone(m)],{});out.ms+=performance.now()-start;
   const rawTrace=structuredClone(window.__rawBars);
   if(k===0){const raw=originalV4.analyze(c,{first:true}),rt=TabScan.toTab([structuredClone(raw)],{});out.traceChecked++;if(JSON.stringify(raw)!==JSON.stringify(m)||JSON.stringify(rt)!==JSON.stringify(tab))throw Error('diagnostic modified model/tab '+p.name);out.traceSame++;}
   if(tab.bars.length!==q.truth.bars.length)throw Error('bar count mismatch');
   // Output positions are provided by TabScan beats' source metadata; use the raw bar trace instead of guessing.
   const raw=rawTrace;
   for(let bi=0;bi<q.truth.bars.length;bi++){
    const truth=q.truth.bars[bi],R=raw[bi].events,O=tab.bars[bi].beats;
    if(R.length!==O.length)throw Error('event count mismatch');
    const pairs=[],mt=new Map(),mr=new Set();
    for(let ti=0;ti<truth.length;ti++)for(let ri=0;ri<R.length;ri++){const d=Math.abs(truth[ti].x-R[ri].x);if(d<=G*.85)pairs.push({ti,ri,d});}
    for(const {ti,ri} of pairs.sort((a,b)=>a.d-b.d||a.ti-b.ti||a.ri-b.ri))if(!mt.has(ti)&&!mr.has(ri)){mt.set(ti,ri);mr.add(ri);}
    out.truth+=truth.length;out.extra+=R.length-mr.size;out.missing+=truth.length-mt.size;
    let exact=R.length===truth.length;
    for(let ti=0;ti<truth.length;ti++){
     const e=truth[ti],ri=mt.get(ti),r=R[ri],o=O[ri],ok=!!r&&sig(r)===truthSig(e),duration=!!o&&o.units===e.units;
     if(ok)out.pitch++;if(r&&r.units===e.units)out.rawDuration++;if(duration)out.finalDuration++;if(ok&&duration)out.combined++;else exact=false;
     if(!e.notes.length||!/^1[0368]$/.test(e.notes[0].v))continue;
     out.targets++;if(ok)out.targetCorrect++;
     const before=window.__prePair.digits.filter(d=>!d.reject&&!d.ignored&&d.box&&sameNote(d,e,G,top)).sort((a,b)=>a.x-b.x);
     const nearby=window.__pairStages.filter(t=>sameNote({x:t.ax,y:t.ay},e,G,top)&&sameNote({x:t.bx,y:t.by},e,G,top));
     // Only associate uniquely: if another printed note is within the association window of either fragment, label ambiguous.
     let tag,trace=null;
     if(nearby.length===1&&before.length===2){
      const t=nearby[0];const collision=T.some(z=>z!==e&&z.notes.length&&(sameNote({x:t.ax,y:t.ay},z,G,top)||sameNote({x:t.bx,y:t.by},z,G,top)));
      if(collision)tag='association-ambiguous';else{tag=t.stage;trace=t;}
     }else if(before.length===0)tag='no-fragment';
     else if(before.length===1){const d=before[0],correct=String(d.label)===e.notes[0].v;tag='one-fragment-'+(correct?'correct':(/^1[0-9]$/.test(String(d.label))&&d.box[2]-d.box[0]+1>=G*.85?'wide-wrong':'narrow-or-other-wrong'));}
     else if(before.length>2||nearby.length>1)tag='multiple-fragments';
     else tag='pair-not-visited';
     add(out.modelPairStages,tag);if(!ok){add(out.remainingPairStages,tag);
     if(tag==='one-fragment-wide-wrong'){
      let origin='unresolved';
      const sequence=window.__stages.map(([name,ds])=>{
       const x=ds.filter(d=>!d.reject&&!d.ignored&&!d.merged&&d.box&&sameNote(d,e,G,top));
       return {name,found:x.length===1&&String(x[0].label)===String(before[0].label)&&x[0].box[2]-x[0].box[0]+1>=G*.85};
      });
      for(let i=sequence.length-1;i>=0&&sequence[i].found;i--)origin=sequence[i].name;
      add(out.wideWrongOrigin,origin);
      const prior=window.__stages.find(([name])=>name==='before-fixDigits')[1].filter(d=>!d.reject&&!d.ignored&&!d.merged&&d.box&&sameNote(d,e,G,top)).sort((a,b)=>a.x-b.x);
      const merged=window.__stages.find(([name])=>name==='after-fixDigits')[1].filter(d=>!d.reject&&!d.ignored&&!d.merged&&d.box&&sameNote(d,e,G,top));
      const concat=prior.length===2&&prior.every(d=>/^\\d$/.test(String(d.label)))&&merged.length===1&&merged[0].twoDigit&&prior.map(d=>String(d.label)).join('')===String(merged[0].label)&&String(merged[0].label)===String(before[0].label);
      add(out.wideWrongSources,concat?'two-fragment-concat':'other-or-unresolved');
     
     }if(out.pairExamples.length<12)out.pairExamples.push({expected:e.notes[0].v,tag,got:r?sig(r):null,fragments:before.map(d=>({label:String(d.label),score:d.score,margin:d.margin,box:d.box.map(Math.round)})),trace});}
    }
    if(exact)out.exactBars++;
   }
   if(p.dense){
    for(const t of window.__pairStages){
      const match=(x,y)=>T.filter(e=>e.notes.length&&sameNote({x,y},e,G,top)).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x));
      const a=match(t.ax,t.ay),b=match(t.bx,t.by);
      if(a.length&&b.length&&a[0]!==b[0]&&Math.abs(t.ax-t.bx)<=G*.95)add(out.falseSeparateStages,t.stage);
    }
   }
  }
  if(Object.values(out.modelPairStages).reduce((a,b)=>a+b,0)!==out.targets||Object.values(out.remainingPairStages).reduce((a,b)=>a+b,0)!==out.targets-out.targetCorrect)throw Error('classification accounting');
  results.push(out);
 }
 return results;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
