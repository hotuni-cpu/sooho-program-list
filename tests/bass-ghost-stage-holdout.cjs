/* Offline synthetic regression; trial modifies the loaded engine source in memory only. */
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
     .replace(vAnchor,"v=opt.target&&(k===2||k===3)?(k===2?'10':'11'):opt.dense&&(k===2||k===3)?(opt.dense===1?'1':k===2?'4':'0'):isX?'X':String(R()<.12?10+Math.floor(R()*3):Math.floor(R()*10)),yy=top+line*G;");
  const draw='const tw=x.measureText(v).width;',ink='x.fillText(v,nx,yy+G*.04);';
  if(b.split(draw).length!==2||b.split(ink).length!==2)throw Error('ghost fixture anchors');
  b=b.replace(draw,"const shown=opt.ghost&&(k===2||k===3)?(opt.ghost===1?'('+v+')':opt.ghost===2?v+')':'('+v):v;const tw=x.measureText(shown).width;").replace(ink,'x.fillText(shown,nx,yy+G*.04);');
  source=source.slice(0,i)+b;
 }
 if(f==='score-v4.js'){
  const anchor='oneNot4(gr,w,h,m);parenMarks(g,gr,w,h,m);pairLead(g,w,h,m);';
  if(source.split(anchor).length!==2)throw Error('stage anchor');
  source=source.replace(anchor,'oneNot4(gr,w,h,m);root.__parenBefore=structuredClone(m.digits);parenMarks(g,gr,w,h,m);root.__parenAfter=structuredClone(m.digits);pairLead(g,w,h,m);');
 }
 vm.runInContext(source,ctx,{filename:f});
 if(f==='score-v4.js'){
   ctx.baseline=ctx.ScoreV4;
   const a="else if(!narrowPairOne(gr,w,h,a,G))return false;";
   if(source.split(a).length!==2)throw Error('trial anchor');
   // Only widen existing stage guard; do not relabel either digit here.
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
     root.__trialCandidates.push({x:a.x,y:a.y,bx:b.x});
   }`;
   source=source.replace(a,spine).replace('if(bassEleven())continue;','if(bassEleven()){if(root.__trialCandidates.length){const t=root.__trialCandidates[root.__trialCandidates.length-1];if(t.x===run[0].x&&t.bx===run[1].x)t.deferred=true;}continue;}');
   vm.runInContext(source,ctx,{filename:'trial-score-v4.js'});ctx.trial=ctx.ScoreV4;ctx.ScoreV4=ctx.baseline;
 }
}
const result=vm.runInContext(`(async()=>{
 const plan=[
   {name:'replay',seed:13070001,n:4,keep:true,q:55,ghost:0},
   {name:'fresh',seed:16309001,n:4,keep:true,q:55,ghost:0},
   {name:'fresh-clean',seed:16408001,n:2,keep:false,q:80,ghost:0},
   {name:'full-parens',seed:16705001,n:3,keep:true,q:55,ghost:1},
   {name:'closing-paren',seed:16807001,n:3,keep:true,q:55,ghost:2},
   {name:'opening-paren',seed:16909001,n:3,keep:true,q:55,ghost:3}
 ],results=[];
 const sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
 const got=e=>e&&e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:e?'r'+e.units:'missing';
 const marks=(ds,e,y,G)=>ds.filter(d=>d.box&&Math.abs(d.x-e.x)<=G*1.15&&Math.abs(d.y-y)<=G*.3).map(d=>[String(d.label),!!d.ghost,!!d.reject,d.paren||'']);
 function inspect(engine,c,truth){
   window.__trialCandidates=[];const t=performance.now(),m=engine.analyze(c,{first:true}),after=window.__parenAfter,before=window.__parenBefore,tab=TabScan.toTab([structuredClone(m)],{});const ms=performance.now()-t;
   let correct=0,total=0,extra=0;const targets=[];
   for(let bi=0;bi<truth.bars.length;bi++){const bar=truth.bars[bi],out=tab.bars[bi]?.beats||[];extra+=Math.max(0,out.length-bar.length);
     for(let j=0;j<bar.length;j++){const e=bar[j];total++;if(sig(e)===got(out[j]))correct++;
       if(e.k===2||e.k===3){const y=truth.top+e.notes[0].line*truth.gap;targets.push({v:e.notes[0].v,pre:marks(before,e,y,truth.gap),post:marks(after,e,y,truth.gap),final:marks(m.digits,e,y,truth.gap),def:window.__trialCandidates.filter(d=>d.deferred&&Math.abs(d.x-e.x)<truth.gap&&Math.abs(d.y-y)<truth.gap*.3).length});}
     }
   }
   return {correct,total,extra,ms,targets,deferred:window.__trialCandidates.filter(d=>d.deferred).length};
 }
 for(const p of plan){const r={name:p.name,images:p.n,targets:0,deferred:0,targetDeferred:0,changed:0,ghostLost:0,ghostAdded:0,baseCorrect:0,trialCorrect:0,total:0,baseExtra:0,trialExtra:0,baseMs:0,trialMs:0,details:[]};
  for(let k=0;k<p.n;k++){
   const q=SynthTab.makeBass(p.seed+k*4253,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:'Arial',keepDigitLine:p.keep,target:true,ghost:p.ghost}),c=await jpeg(q.canvas,p.q);
   const b=inspect(baseline,c,q.truth),a=inspect(trial,c,q.truth);
   r.baseCorrect+=b.correct;r.trialCorrect+=a.correct;r.total+=b.total;r.baseExtra+=b.extra;r.trialExtra+=a.extra;r.baseMs+=b.ms;r.trialMs+=a.ms;r.deferred+=a.deferred;
   for(let i=0;i<b.targets.length;i++){
    const x=b.targets[i],y=a.targets[i];r.targets++;r.targetDeferred+=y.def;
    const bg=x.post.some(d=>d[1]),ag=y.post.some(d=>d[1]);if(bg&&!ag)r.ghostLost++;if(!bg&&ag)r.ghostAdded++;
    if(JSON.stringify(x.post)!==JSON.stringify(y.post)){r.changed++;r.details.push({v:x.v,pre:x.pre,base:x.post,trial:y.post,final:y.final});}
   }
  }r.baseMs=Math.round(r.baseMs);r.trialMs=Math.round(r.trialMs);results.push(r);
 }
 return results;
})()`,ctx,{timeout:120000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
