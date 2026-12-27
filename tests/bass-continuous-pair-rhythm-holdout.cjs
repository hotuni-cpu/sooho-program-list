/* Offline synthetic regression of the actual 14px continuous-staff split-pair guard. --without-veto reproduces the rejected negative-control trial. */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage}=require('@napi-rs/canvas');
const ctx=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,structuredClone,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{},jpeg:async(c,q)=>{const img=await loadImage(c.toBuffer('image/jpeg',q));const out=createCanvas(c.width,c.height),x=out.getContext('2d');x.drawImage(img,0,0);if(x.getImageData(0,0,1,1).data[3]!==255)throw Error('JPEG decode incomplete');return out;}});
let newlyInstalledBlock;
ctx.window=ctx;ctx.globalThis=ctx;ctx.veto=!process.argv.includes('--without-veto');
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){
 let source=fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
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
     .replace(vAnchor,"v=opt.target&&(k===2||k===3)?((opt.targetValues?opt.targetValues[(m*2+k-2+(opt.offset||0))%opt.targetValues.length]:k===2?'10':'11')):opt.dense&&(k===2||k===3)?(opt.dense===1?'1':k===2?'4':opt.dense===3?'1':'0'):isX?'X':String(R()<.12?10+Math.floor(R()*3):Math.floor(R()*10)),yy=top+line*G;");
  const draw='const tw=x.measureText(v).width;',ink='x.fillText(v,nx,yy+G*.04);';
  if(b.split(draw).length!==2||b.split(ink).length!==2)throw Error('ghost fixture anchors');
  b=b.replace(draw,"const shown=opt.ghost&&(k===2||k===3)?(opt.ghost===1?'('+v+')':opt.ghost===2?v+')':'('+v):v;const tw=x.measureText(shown).width;").replace(ink,'x.fillText(shown,nx,yy+G*.04);');
  source=source.slice(0,i)+b;
 }

 if(f==='score-v4.js'){
   const begin='/* CONTINUOUS_BASS_PAIR14_BEGIN */',end='/* CONTINUOUS_BASS_PAIR14_END */',at=source.indexOf(begin),z=source.indexOf(end);
   if(at<0||z<at||source.split(begin).length!==2||source.split(end).length!==2)throw Error('installed rule missing');
   newlyInstalledBlock=source.slice(at,z+end.length);
   source=source.replace(newlyInstalledBlock,'if(!total||(G!==12&&bright/total<.8))continue;');
   const anchor='pairLead(g,w,h,m);smallFretPairs(g,gr,w,h,m);leadOne(g,w,h,m);';
   if(source.split(anchor).length!==2)throw Error('smallFretPairs stage anchor');
   source=source.replace(anchor,'pairLead(g,w,h,m);root.__prePair=structuredClone(m);root.__pairProbe=(c,side,flag)=>{const copy=structuredClone(root.__prePair),d=copy.digits.find(d=>d.x===(side?c.bx:c.ax)&&d.y===(side?c.by:c.y));if(!d)throw Error("probe target missing");d[flag]=true;const old=root.__trialCandidates;root.__trialCandidates=[];try{smallFretPairs(g,gr,w,h,copy);return !root.__trialCandidates.some(t=>t.ax===c.ax&&t.bx===c.bx&&t.y===c.y);}finally{root.__trialCandidates=old;}};smallFretPairs(g,gr,w,h,m);leadOne(g,w,h,m);');
 }
 if(f==='tabscan.js'){
   const anchor='const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;';
   if(source.split(anchor).length!==2)throw Error('settle trace anchor');
   source=source.replace(anchor,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge,top:b.sTop,gap:b.sG}));'+anchor);
 }
 vm.runInContext(source,ctx,{filename:f});
 if(f==='score-v4.js'){
   ctx.baseline=ctx.ScoreV4;
   const anchor='if(!total||(G!==12&&bright/total<.8))continue;';
   if(source.split(anchor).length!==2)throw Error('pair brightness anchor');
   if(!newlyInstalledBlock.includes('a.continuousStaffPair=true;')||!newlyInstalledBlock.includes('if(exteriorInk.some(z=>z.rows>=2&&z.ink>=3))continue;'))throw Error('installed guard changed');
   const rule=newlyInstalledBlock
     .replace('if(exteriorInk.some(z=>z.rows>=2&&z.ink>=3))continue;','if(root.veto&&exteriorInk.some(z=>z.rows>=2&&z.ink>=3))continue;')
     .replace('a.continuousStaffPair=true;', "a.continuousStaffPair=true;root.__trialCandidates.push({ax:a.x,bx:b.x,y:a.y,by:b.y,x:midX,label:'1'+b.label,exteriorInk});");
   source=source.replace(anchor,rule);vm.runInContext(source,ctx,{filename:'trial-continuous-pair.js'});ctx.trial=ctx.ScoreV4;ctx.ScoreV4=ctx.baseline;
 }
}
const result=vm.runInContext(`(async()=>{
 const plan=window.veto?[
   {name:'replay-parentheses',seed:27012501,n:3,keep:true,q:55,target:true,values:['4','1','11']},
   {name:'veto-new-continuous',seed:27017101,n:6,keep:true,q:55,target:true,values:['10','11','12']},
   {name:'veto-new-mixed',seed:27018201,n:4,keep:true,q:65,target:true,values:['16','18','10','11','14','19','12','15']},
   {name:'veto-new-clean',seed:27019301,n:2,keep:false,q:80,target:true,values:['10','11','12']},
   {name:'veto-new-dense',seed:27020401,n:3,keep:true,q:55,target:false},
   {name:'veto-new-parens',seed:27021501,n:3,keep:true,q:55,target:true,values:['4','1','11']}
 ]:[
   {name:'prior-mixed',seed:27001101,n:4,keep:true,q:55,target:true,values:['16','18','10','11','14','19']},
   {name:'new-continuous',seed:27008101,n:6,keep:true,q:55,target:true,values:['10','11','12']},
   {name:'new-mixed',seed:27009201,n:4,keep:true,q:65,target:true,values:['16','18','10','11','14','19','12','15']},
   {name:'new-clean',seed:27010301,n:3,keep:false,q:80,target:true,values:['10','11','12']},
   {name:'new-dense',seed:27011401,n:3,keep:true,q:55,target:false},
   {name:'new-parens',seed:27012501,n:3,keep:true,q:55,target:true,values:['4','1','11']}
 ];
 const sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
 const noteSig=e=>!e.notes.length?'rest':e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
 const truthSig=e=>!e.notes.length?'rest':e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
 const typ=e=>!e.notes.length?'rest':e.notes.some(n=>n.fromStem)?'fromStem':e.notes.some(n=>n.ghost)?'gap':'digit';
 const fields=['correct','total','exactBars','extra','unexpected','extraDigit','extraRest','extraFromStem','extraGap','missing','pitchOk','rawUnitsOk','settledUnitsOk','rawFull','allEvents','wrong16or18','note16or18','settledChanged','ms'];
 function inspect(engine,c,truth,ghost){
   window.__trialCandidates=[];window.__rawBars=[];const t=performance.now();const m=engine.analyze(c,{first:true});
   const tab=TabScan.toTab([structuredClone(m)],{}),ms=performance.now()-t,G=truth.gap;
   const res=Object.fromEntries(fields.map(k=>[k,0]));res.ms=ms;res.barCount=tab.bars.length;res.candidates=[];res.examples=[];res.extraEx=[];
   if(tab.bars.length!==truth.bars.length||window.__rawBars.length!==tab.bars.length)throw Error('bar count mismatch');
   const valid=m.digits.filter(d=>!d.reject&&!d.ignored&&!d.merged);
   for(let bi=0;bi<truth.bars.length;bi++){
     const T=truth.bars[bi],R=window.__rawBars[bi].events,O=tab.bars[bi].beats;
     if(R.length!==O.length)throw Error('event count mismatch during settle');
     const mt=new Map(),mr=new Set(),pairs=[];
     for(let ti=0;ti<T.length;ti++)for(let ri=0;ri<R.length;ri++){
       const d=Math.abs(T[ti].x-R[ri].x);if(d<=G*.85)pairs.push({ti,ri,d});
     }
     for(const {ti,ri} of pairs.sort((a,b)=>a.d-b.d||a.ti-b.ti||a.ri-b.ri)){
       if(!mt.has(ti)&&!mr.has(ri)){mt.set(ti,ri);mr.add(ri);}
     }
     res.total+=T.length;res.allEvents+=R.length;res.extra+=Math.max(0,R.length-T.length);
     if(R.reduce((a,e)=>a+e.units,0)===16)res.rawFull++;
     let exact=R.length===T.length;
     for(let ti=0;ti<T.length;ti++){
       const e=T[ti],ri=mt.get(ti),r=R[ri],o=O[ri];
       const want=truthSig(e),is16or18=e.notes.some(n=>['16','18'].includes(n.v));
       if(is16or18)res.note16or18++;
       if(ri===undefined){res.missing++;exact=false;if(is16or18)res.wrong16or18++;continue;}
       const pitchOk=noteSig(r)===want,rawOk=r.units===e.units,finalOk=o.units===e.units;
       if(pitchOk)res.pitchOk++;if(rawOk)res.rawUnitsOk++;if(finalOk)res.settledUnitsOk++;
       if(pitchOk&&finalOk)res.correct++;else exact=false;
       if(is16or18&&!pitchOk){res.wrong16or18++;res.examples.push({want,got:noteSig(r),stage:typ(r),nearDigits:valid.filter(d=>Math.abs(d.x-e.x)<=G*.85&&Math.abs(d.y-(truth.top+e.notes[0].line*G))<=G*.3).map(d=>({label:d.label,dx:Math.round(d.x-e.x),score:d.score,margin:d.margin}))});}
     }
     if(exact)res.exactBars++;
     for(let ri=0;ri<R.length;ri++){
       const r=R[ri];if(r.units!==O[ri].units)res.settledChanged++;
       if(mr.has(ri))continue;res.unexpected++;const k=typ(r);res['extra'+k[0].toUpperCase()+k.slice(1)]++;
       const n=T.slice().sort((a,b)=>Math.abs(a.x-r.x)-Math.abs(b.x-r.x))[0];
       if(res.extraEx.length<3)res.extraEx.push({kind:k,dx:Math.round(r.x-n.x),n:noteSig(r),near:truthSig(n),raw:r.units,out:O[ri].units});
     }
     for(const cand of window.__trialCandidates.filter(x=>x.x>window.__rawBars[bi].left&&x.x<=window.__rawBars[bi].right)){
       const vicinity=T.map((e,i)=>({e,i})).filter(({e})=>Math.abs(e.x-cand.x)<=G*.85&&e.notes.some(n=>Math.abs(truth.top+n.line*G-cand.y)<=G*.3));
       const ti=vicinity.length===1?vicinity[0].i:-1;
       const flags=['verified','ownerConfirmed','ai','gptAccepted','learned','taught','tied','ghost','paren'];
       const protectedChecks=flags.flatMap(f=>[0,1].map(side=>window.__pairProbe(cand,side,f)));
       const truthOk=ti>=0&&T[ti].notes.length===1&&T[ti].notes[0].v===cand.label&&!(ghost&&(T[ti].k===2||T[ti].k===3));
       if(ti<0){res.candidates.push({unexpected:true,label:cand.label,truthOk:false,protectedChecks});continue;}
       const e=T[ti],ri=mt.get(ti),r=R[ri],o=O[ri];
       const near=R.filter(q=>Math.abs(q.x-cand.x)<=G*.85).map(q=>({dx:Math.round(q.x-cand.x),kind:typ(q),v:noteSig(q),units:q.units}));
       const stems=m.staves[0].rhythm.stems.filter(s=>Math.abs(s.x-cand.x)<=G*1.3).map(s=>({dx:Math.round(s.x-cand.x),dir:s.dir,anchor:s.anchor!=null?Math.round(s.anchor-cand.x):null,far:s.far,near:s.near}));
       res.candidates.push({label:cand.label,exteriorInk:cand.exteriorInk,truthOk,rawOk:!!r&&noteSig(r)===truthSig(e),protectedChecks,target:truthSig(e),raw:r?noteSig(r):null,units:r?.units??null,out:o?.units??null,expected:e.units,otherExtra:R.length-T.length,rawSum:R.reduce((a,q)=>a+q.units,0),near,stems,ghost:!!ghost});
     }
   }
   return res;
 }
 const results=[];
 for(const p of plan){
   const out={name:p.name,images:p.n,base:{},trial:{},candidates:[],examples:[],extraExamples:[]};
   for(let k=0;k<p.n;k++){
     const ghost=(/parens|parentheses/.test(p.name))?k+1:0,dense=/dense/.test(p.name)?k+1:0;
     const q=SynthTab.makeBass(p.seed+k*4253,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:'Arial',keepDigitLine:p.keep,target:p.target,targetValues:p.values,offset:k,dense,ghost}),c=await jpeg(q.canvas,p.q);
     let b,a;if(k%2){a=inspect(trial,c,q.truth,ghost);b=inspect(baseline,c,q.truth,ghost);}else{b=inspect(baseline,c,q.truth,ghost);a=inspect(trial,c,q.truth,ghost);}
     for(const field of fields){out.base[field]=(out.base[field]||0)+b[field];out.trial[field]=(out.trial[field]||0)+a[field];}
     out.candidates.push(...a.candidates.map(x=>({...x,seed:p.seed+k*4253})));
     out.examples.push(...a.examples.slice(0,3));out.extraExamples.push(...a.extraEx);
   }out.base.ms=Math.round(out.base.ms);out.trial.ms=Math.round(out.trial.ms);results.push(out);
 }
 if(window.veto){
   const scope={name:'non-target-scope',images:8,same:0,candidateCount:0};
   for(let k=0;k<8;k++){
     const q=k<6?SynthTab.makeBass(27026001+k*4253,{gap:[12,16,20][Math.floor(k/2)],width:1400,restRate:.2,xRate:.1,keepDigitLine:!!(k%2),target:true,targetValues:['10','11','12']}):SynthTab.makeTab(27026001+k*4253,{gap:14});
     const c=await jpeg(q.canvas,70);
     window.__trialCandidates=[];window.__rawBars=[];const b=baseline.analyze(c,{first:true}),bt=TabScan.toTab([structuredClone(b)],{});
     window.__trialCandidates=[];window.__rawBars=[];const a=trial.analyze(c,{first:true}),at=TabScan.toTab([structuredClone(a)],{});
     scope.candidateCount+=window.__trialCandidates.length;
     if(JSON.stringify(b)===JSON.stringify(a)&&JSON.stringify(bt)===JSON.stringify(at))scope.same++;
   }
   results.push(scope);
   const relevant=results.filter(g=>g.candidates),accepted=relevant.flatMap(g=>g.candidates);
   if(scope.same!==scope.images||scope.candidateCount||!accepted.length||accepted.some(c=>!c.truthOk||!c.rawOk||c.protectedChecks.some(v=>!v))||
      relevant.some(g=>g.trial.correct<g.base.correct||g.trial.extra>g.base.extra||g.trial.exactBars<g.base.exactBars))throw Error('installed regression failed');
 }
 return results;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
