/* Offline source-position event trace. Only VM copies are modified; no original or real score. */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage}=require('@napi-rs/canvas');
const ctx=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,structuredClone,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{},jpeg:async(c,q)=>{const img=await loadImage(c.toBuffer('image/jpeg',q));const out=createCanvas(c.width,c.height),x=out.getContext('2d');x.drawImage(img,0,0);if(x.getImageData(0,0,1,1).data[3]!==255)throw Error('JPEG decode incomplete');return out;}});
ctx.window=ctx;ctx.globalThis=ctx;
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
  if(at>=0){if(z<at)throw Error('installed rule marker');source=source.replace(source.slice(at,z+end.length),'if(!total||(G!==12&&bright/total<.8))continue;');}
  const anchor='oneNot4(gr,w,h,m);parenMarks(g,gr,w,h,m);pairLead(g,w,h,m);';
  if(source.split(anchor).length!==2)throw Error('stage anchor');
  source=source.replace(anchor,'oneNot4(gr,w,h,m);root.__parenBefore=structuredClone(m.digits);root.__preModel=structuredClone(m);root.__probe=(c,side,flag)=>{const copy=structuredClone(root.__preModel),d=copy.digits.find(d=>d.x===(side?c.bx:c.ax)&&d.y===(side?c.by:c.y));if(!d)throw Error("probe target missing");d[flag]=true;const old=root.__trialCandidates;root.__trialCandidates=[];try{parenMarks(g,gr,w,h,copy);return !root.__trialCandidates.some(t=>t.ax===c.ax&&t.bx===c.bx&&t.y===c.y);}finally{root.__trialCandidates=old;}};parenMarks(g,gr,w,h,m);root.__parenAfter=structuredClone(m.digits);pairLead(g,w,h,m);');
 }
 if(f==='tabscan.js'){
   const anchor='const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;';
   if(source.split(anchor).length!==2)throw Error('settle trace anchor');
   source=source.replace(anchor,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge,top:b.sTop,gap:b.sG}));'+anchor);
 }
 vm.runInContext(source,ctx,{filename:f});
 if(f==='score-v4.js'){
   ctx.baseline=ctx.ScoreV4;
   const a="else if(!narrowPairOne(gr,w,h,a,G))return false;";
   if(source.split(a).length!==2)throw Error('trial anchor');
   // Candidate only: atomic merge after full geometry, shape, gap and negative checks. Never install this source.
   const spine=`else if(!narrowPairOne(gr,w,h,a,G)){
     if(String(a.label)!=='4'||!Number.isFinite(a.score)||!Number.isFinite(a.margin)||a.score<.70||a.score>=.78||a.margin<.035||a.margin>=.08)return false;
     const oneSpine=d=>{const [x0,y0,x1,y1]=d.box.map(Math.round),H=y1-y0+1,W=x1-x0+1;
       if(W>G*.4||H<8||W/H>.6)return false;
       const skip=y=>y===y0||onLine(y);let rows=0;
       for(let y=y0;y<=y1;y++)if(!skip(y))rows++;
       if(rows<4)return false;
       for(let x=x0;x<x1;x++){let both=0,lower=0;
         for(let y=y0;y<=y1;y++){if(skip(y))continue;if(gr[y*w+x]<150&&gr[y*w+x+1]<150)both++;
          if(y>=y0+Math.ceil(H*.4))for(let xx=x0;xx<=x1;xx++)if(xx!==x&&xx!==x+1&&gr[y*w+xx]<150)lower++;}
         if(both>=rows*.8&&lower<=1)return true;
       }return false;};
     if(!oneSpine(a)||!oneSpine(b))return false;
     fallback=true;
   }`;

   const guard="if(String(a.label)==='1'){if(a.score<.83||a.margin<.045)return false;}";
   if(source.split(guard).length!==2)throw Error('guard anchor missing');
   source=source.replace(guard,'let fallback=false;'+guard).replace(a,spine);
   const end='const stem=stems[0];return stem.dir===-1&&!stem.inner&&!stem.recovered&&stem.anchor!=null&&stem.near<=s.top&&stem.far<s.top-G*.7;';
   if(source.split(end).length!==2)throw Error('stem anchor missing');
   const merge=`const stem=stems[0];
     if(!(stem.dir===-1&&!stem.inner&&!stem.recovered&&stem.anchor!=null&&stem.near<=s.top&&stem.far<s.top-G*.7))return false;
     if(!fallback)return true;
     if(!one(b)||bend(b)>=-.07||[a,b].some(d=>d.ghost||d.paren||d.tied||d.pairLead||d.merged||d.twoDigit))return false;
     const ai=ds.indexOf(a);
     if((ds[ai-1]&&a.x-ds[ai-1].x<G*.95)||(ds[ai+2]&&ds[ai+2].x-b.x<G*.95))return false;
     if(s.bars.some(x=>x>=a.box[0]-1&&x<=b.box[2]+1))return false;
     if((m.rests||[]).some(r=>r.box&&midX>=r.box[0]-G*.55&&midX<=r.box[2]+G*.55&&a.y>=r.box[1]-G*.55&&a.y<=r.box[3]+G*.55))return false;
     let off=0,light=0,line=0,dark=0;
     for(let y=Math.ceil(Math.max(a.box[1],b.box[1]));y<=Math.floor(Math.min(a.box[3],b.box[3]));y++)
       for(let x=Math.ceil(a.box[2]+1);x<=Math.floor(b.box[0]-1);x++){
         const p=pixels(gr,w,h,x,y);
         if(y>=l.a&&y<=l.b){line++;if(p<195)dark++;}
         else if(!onLine(y)){off++;if(p>=195)light++;}
       }
     if(!line||!off||dark/line<=.8||light/off<.9)return false;
     for(const d of [a,b]){let ink=0,rows=0;for(let y=Math.ceil(l.a);y<=Math.floor(l.b);y++)
       for(let x=Math.ceil(d.box[0]);x<=Math.floor(d.box[2]);x++){rows++;if(pixels(gr,w,h,x,y)<180)ink++;}
       if(!rows||ink/rows<.8)return false;}
     root.__trialCandidates.push({ax:a.x,bx:b.x,y:a.y,by:b.y,x:midX});
     a.was=a.label;a.label='11';a.box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])];a.x=midX;
     a.score=Math.min(a.score,b.score);a.margin=Math.min(a.margin,b.margin);a.twoDigit=true;a.smallPair=true;a.bassPair=true;a.guessed=true;a.leadingOnePair=true;a.bassLeadingOne=true;
     try{const p=E().crop(g,w,h,a.box);a.z=E().feature(p.a,p.w,p.h);}catch(e){}
     b.reject=true;b.ignored=true;b.merged=true;b.smallPairTail=true;return true;`;
   source=source.replace(end,merge);
   vm.runInContext(source,ctx,{filename:'trial-score-v4.js'});ctx.trial=ctx.ScoreV4;ctx.ScoreV4=ctx.baseline;
 }
}

const result=vm.runInContext(`(async()=>{
 const plan=[
   {name:'replay-a',seed:13070001,n:4,keep:true,q:55,target:true},
   {name:'replay-b',seed:16309001,n:4,keep:true,q:55,target:true},
   {name:'fresh-mixed',seed:27001101,n:4,keep:true,q:55,target:true,values:['16','18','10','11','14','19']},
   {name:'fresh-clean',seed:27002201,n:2,keep:false,q:80,target:true,values:['16','18','10','11','14','19']},
   {name:'fresh-dense',seed:27003301,n:3,keep:true,q:55,target:false},
   {name:'fresh-parens',seed:27004401,n:3,keep:true,q:55,target:true,values:['4','1','11']}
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
       const ti=T.findIndex(e=>Math.abs(e.x-cand.x)<=G*.45&&e.notes.some(n=>n.v==='11'&&Math.abs(truth.top+n.line*G-cand.y)<=G*.3));
       if(ti<0){res.candidates.push({unexpected:true});continue;}
       const e=T[ti],ri=mt.get(ti),r=R[ri],o=O[ri];
       const near=R.filter(q=>Math.abs(q.x-cand.x)<=G*.85).map(q=>({dx:Math.round(q.x-cand.x),kind:typ(q),v:noteSig(q),units:q.units}));
       const stems=m.staves[0].rhythm.stems.filter(s=>Math.abs(s.x-cand.x)<=G*1.3).map(s=>({dx:Math.round(s.x-cand.x),dir:s.dir,anchor:s.anchor!=null?Math.round(s.anchor-cand.x):null,far:s.far,near:s.near}));
       res.candidates.push({target:truthSig(e),raw:r?noteSig(r):null,units:r?.units??null,out:o?.units??null,expected:e.units,otherExtra:R.length-T.length,rawSum:R.reduce((a,q)=>a+q.units,0),near,stems,ghost:!!ghost});
     }
   }
   return res;
 }
 const results=[];
 for(const p of plan){
   const out={name:p.name,images:p.n,base:{},trial:{},candidates:[],examples:[],extraExamples:[]};
   for(let k=0;k<p.n;k++){
     const ghost=p.name==='fresh-parens'?k+1:0,dense=p.name==='fresh-dense'?k+1:0;
     const q=SynthTab.makeBass(p.seed+k*4253,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:'Arial',keepDigitLine:p.keep,target:p.target,targetValues:p.values,offset:k,dense,ghost}),c=await jpeg(q.canvas,p.q);
     let b,a;if(k%2){a=inspect(trial,c,q.truth,ghost);b=inspect(baseline,c,q.truth,ghost);}else{b=inspect(baseline,c,q.truth,ghost);a=inspect(trial,c,q.truth,ghost);}
     for(const field of fields){out.base[field]=(out.base[field]||0)+b[field];out.trial[field]=(out.trial[field]||0)+a[field];}
     out.candidates.push(...a.candidates.map(x=>({...x,seed:p.seed+k*4253})));
     out.examples.push(...a.examples.slice(0,3));out.extraExamples.push(...a.extraEx);
   }out.base.ms=Math.round(out.base.ms);out.trial.ms=Math.round(out.trial.ms);results.push(out);
 }
 return results;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
