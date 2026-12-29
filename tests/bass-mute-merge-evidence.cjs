/* Offline synthetic diagnostic: X vs fused 11/14 in the V4 early concatenation.
 * node tests/bass-mute-merge-evidence.cjs [--holdout|--glyphs]
 * Actual production blobs pinned; no real score, external assets, network or learning.
 * Existing engine output preserved; the alternative rank is a review experiment, NOT a correction.
 * Development seeds and candidate thresholds fixed before independent holdout.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage,GlobalFonts}=require('@napi-rs/canvas');
const crypto=require('node:crypto');
if(!GlobalFonts.has('Open Sans')||!GlobalFonts.has('Noto Sans'))throw Error('independent holdout font unavailable');
const hashes={'score-v3.js':'3a9488644a779c56343fda8c846ded23365dc4a2','score-v4.js':'8b84f6614f014e09eb604e4b0f3956dfd27006ad','tabscan.js':'69ea307ec62ead2b67ef7370f68c4dd29c43aa68','tabgp.js':'d4e48c387c4f5ae18395c97227d21da440ba0298','tests/synth.js':'1c3847761d089db7319a677b2edc7d6b54086b3b'};
const ctx=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,structuredClone,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{},jpeg:async(c,q)=>{const img=await loadImage(c.toBuffer('image/jpeg',q));const out=createCanvas(c.width,c.height),x=out.getContext('2d');x.drawImage(img,0,0);if(x.getImageData(0,0,1,1).data[3]!==255)throw Error('JPEG decode incomplete');return out;}});
ctx.window=ctx;ctx.globalThis=ctx;ctx.phase=process.argv.includes('--glyphs')?'glyphs':process.argv.includes('--holdout')?'holdout':'development';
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
  b=b.replace(xAnchor,'const nx=opt.dense&&k===3?mx+step*(2+.9)+G*.52:mx+step*(k+.9);')
     .replace(rAnchor,'const r=(opt.dense||opt.target)&&(k===2||k===3)?.5:R();')
     .replace(lineAnchor,'const line=opt.dense&&(k===2||k===3)?2:1+Math.floor(R()*3),isX=')
     .replace(vAnchor,"v=opt.target&&(k===2||k===3)?((opt.targetValues?opt.targetValues[(m*2+k-2+(opt.offset||0))%opt.targetValues.length]:k===2?'10':'11')):opt.dense&&(k===2||k===3)?(opt.dense===1?'1':opt.dense>=4?(k===2?'1':opt.dense===4?'6':'8'):k===2?'4':opt.dense===3?'1':'0'):isX?'X':String(R()<.12?10+Math.floor(R()*3):Math.floor(R()*10)),yy=top+line*G;");
  const draw='const tw=x.measureText(v).width;',ink='x.fillText(v,nx,yy+G*.04);';
  if(b.split(draw).length!==2||b.split(ink).length!==2)throw Error('ghost fixture anchors');
  b=b.replace(draw,"const shown=opt.ghost&&(k===2||k===3)?(opt.ghost===1?'('+v+')':opt.ghost===2?v+')':'('+v):v;const tw=opt.compact&&/^(11|14)$/.test(v)?G*.74:x.measureText(shown).width;").replace(ink,'x.fillText(shown,nx,yy+G*.04,tw);');
  const stemAnchor='const sy=top-G*.5,ey=top-G*2.6;';
  if(b.split(stemAnchor).length!==2)throw Error('whole fixture anchor');
  b=b.replace(stemAnchor,"if(opt.whole){bar.push({x:nx,k,notes:[{line,v,out:null}],rest:null,units:16,alone:true});k+=8;continue;}"+stemAnchor)
    .replace("const r=(opt.dense||opt.target)&&(k===2||k===3)?.5:R();","const r=opt.whole?.5:(opt.dense||opt.target)&&(k===2||k===3)?.5:R();")
    .replace("v=opt.target&&(k===2||k===3)?","v=opt.whole?opt.targetValues[m%opt.targetValues.length]:opt.target&&(k===2||k===3)?")
    .replace("if(e.rest||e.k%2!==0)return;","if(opt.whole||e.rest||e.k%2!==0)return;");
  source=source.slice(0,i)+b;
 }



 if(f==='score-v4.js'){
   vm.runInContext(source,ctx,{filename:'score-v4-uninstrumented.js'});ctx.originalV4=ctx.ScoreV4;
   const bankAnchor='function wholeRank(p,bg,tailStart){';
   if(source.split(bankAnchor).length!==2)throw Error('rank anchor');
   source=source.replace(bankAnchor,`let muteBank=null;
function muteRank(p,bg,excluded){
 if(!muteBank){
  muteBank=[];
  const c=document.createElement('canvas');c.width=50;c.height=32;
  const x=c.getContext('2d',{willReadFrequently:true});
  for(const font of ['Arial','DejaVu Sans','Liberation Serif'])for(const size of [13,14,15,16,17])for(const weight of [400,700])for(const ox of [0,.5])for(const oy of [0,.5]){
   x.font=weight+' '+size+'px '+font;x.textBaseline='alphabetic';
   for(const label of ['X','x',...Array.from({length:25},(_,i)=>String(i))]){
    x.fillStyle='#fff';x.fillRect(0,0,50,32);x.fillStyle='#111';x.fillText(label,8+ox,22+oy);
    const g=x.getImageData(0,0,50,32).data;let l=50,r=-1,t=32,b=-1;
    for(let y=0;y<32;y++)for(let i=0;i<50;i++)if(g[(y*50+i)*4]<215){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y);}
    if(r<l)continue;
    const w=r-l+1,h=b-t+1,a=new Float32Array(w*h);
    for(let y=0;y<h;y++)for(let i=0;i<w;i++)a[y*w+i]=1-g[((y+t)*50+i+l)*4]/255;
    muteBank.push({label:label.toUpperCase(),w,h,a});
   }
  }
 }
 let best={};let energy=0,diag=0,arms=[0,0,0,0],armRows=[new Set(),new Set(),new Set(),new Set()];
 for(let y=0;y<p.h;y++){
  if(excluded[y])continue;
  const u=(y+.5)/p.h;
  for(let x=0;x<p.w;x++){
   const v=(x+.5)/p.w,a=Math.max(0,p.a[y*p.w+x]-bg[y]);
   energy+=a;if(Math.min(Math.abs(v-u),Math.abs(v-(1-u)))<=.20)diag+=a;
   if((u<=.32||u>=.68)&&(v<=.38||v>=.62)&&a>.35){const k=(u>=.68?2:0)+(v>=.62?1:0);arms[k]+=a;armRows[k].add(y);}
  }
 }
 for(const t of muteBank){
  if(Math.abs(t.w-p.w)>2||Math.abs(t.h-p.h)>2)continue;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   let ab=0,aa=0,bb=0,err=0,n=0;
   for(let y=Math.min(0,dy);y<Math.max(p.h,t.h+dy);y++){
    if(excluded[y])continue;
    const back=bg[y]||0,contrast=Math.max(0,1-back/(238/255));
    for(let x=Math.min(0,dx);x<Math.max(p.w,t.w+dx);x++){
     const a=x>=0&&x<p.w&&y>=0&&y<p.h?Math.max(0,p.a[y*p.w+x]-back):0;
     const i=x-dx,j=y-dy,b=i>=0&&i<t.w&&j>=0&&j<t.h?t.a[j*t.w+i]*contrast:0;
     ab+=a*b;aa+=a*a;bb+=b*b;err+=(a-b)**2;n++;
    }
   }
   if(aa<1||bb<1||!n)continue;
   const score=ab/Math.sqrt(aa*bb)-.10*Math.sqrt(err/n)-.018*(Math.abs(t.w-p.w)+Math.abs(t.h-p.h)+Math.abs(dx)+Math.abs(dy));
   best[t.label]=Math.max(best[t.label]??-1,score);
  }
 }
 const nd=Object.entries(best).filter(([k])=>k!=='X').sort((a,b)=>b[1]-a[1])[0]||[null,-1];
 return {x:best.X??-1,number:nd[0],numberScore:nd[1],margin:(best.X??-1)-nd[1],diag:energy?diag/energy:0,arms,armRows:armRows.map(s=>s.size),energy};
}
root.__muteRank=muteRank;
function wholeRank(p,bg,tailStart){`);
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
     const p=E().crop(g0,w,h,box),bg=[];
     for(let y=box[1];y<=box[3];y++){const samples=[box[0]-3,box[0]-2,box[0]-1,box[2]+1,box[2]+2,box[2]+3].map(x=>1-pixels(g0,w,h,x,y)/255).sort((a,b)=>a-b);bg.push((samples[2]+samples[3])/2);}
     const eligible=(v===11||v===14)&&gap<=0&&p.w<=G*.94&&p.h>=G*.45&&p.h<=G*.9&&!protectedAny&&!rest&&!neighbor&&clearExterior;
     const excluded=bg.map((back,y)=>box[1]+y>=l.a&&box[1]+y<=l.b||back>.40);
     const rank=eligible?muteRank(p,bg,excluded):null,margins=[a.margin,b.margin],scores=[a.score,b.score];
     root.__early.push({box,x:mx,y:a.y,label:String(v),a:String(a.label),b:String(b.label),aBox:a.box.slice(),bBox:b.box.slice(),scores,margins,gap,real,stemCount:stems.length,offRatio:off?light/off:0,continuous:!!(lineTotal&&lineDark/lineTotal>=.8&&side),clearExterior,protectedAny,rest,neighbor:!!neighbor,rank,eligible});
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
 // Raw-crop controls exercise the expensive matcher even when the merge geometry
 // rejects all genuine numerical pairs. They are not end-to-end engine samples.
 if(phase==='glyphs'){
  const results=[];
  for(const font of ['Open Sans','Noto Sans'])for(const label of ['X','11','14','1','4','7','8','12','18'])for(const width of [9,12]){
   const c=document.createElement('canvas');c.width=48;c.height=32;
   const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,48,32);
   x.fillStyle='#111';x.font='bold 15px '+font;x.textAlign='center';x.textBaseline='middle';
   x.fillText(label,24.35,16.35,width);
   const g=ScoreV3.gray(c);let l=48,r=-1,t=32,b=-1;
   for(let y=0;y<32;y++)for(let i=0;i<48;i++)if(g[y*48+i]<215){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y);}
   if(r<l)throw Error('blank control');
   // Add one continuous staff row, then JPEG-degrade. Crop obtained from isolated
   // ink bounds before the line: only a diagnostic of the rank itself.
   x.fillRect(0,16,48,1);const img=await jpeg(c,55),raw=ScoreV3.gray(img);
   const p=ScoreV3.crop(raw,48,32,[l,t,r,b]),bg=[],excluded=[];
   for(let y=t;y<=b;y++){
    const a=[l-3,l-2,l-1,r+1,r+2,r+3].map(i=>1-raw[y*48+i]/255).sort((a,b)=>a-b);
    const back=(a[2]+a[3])/2;bg.push(back);excluded.push(y===16||back>.40);
   }
   const rank=window.__muteRank(p,bg,excluded);
   const candidate=rank.x>=.86&&rank.margin>=.15&&rank.diag>=.78&&Math.min(...rank.armRows)>=1;
   results.push({label,font,width,rank,candidate});
  }
  return results;
 }

 const vals=['X','11','X','14','X','X','13','10','14','X','11','X','16','18','11','12'];
 const plan=phase==='holdout'?[
 {name:'arial-continuous',seed:30100131,n:1,keep:true,q:55,font:'Arial',values:vals},
 {name:'open-continuous',seed:30100231,n:1,keep:true,q:55,font:'Open Sans',values:vals},
 {name:'noto-continuous',seed:30100331,n:1,keep:true,q:55,font:'Noto Sans',values:vals},
 {name:'clean',seed:30100431,n:1,keep:false,q:85,font:'Open Sans',values:vals},
 {name:'dense-separate',seed:30100531,n:1,keep:true,q:55,font:'Arial',dense:true},
 {name:'paren',seed:30100631,n:1,keep:true,q:55,font:'Noto Sans',ghost:true,values:vals},
 {name:'whole',seed:30100731,n:1,keep:true,q:55,font:'Arial',whole:true,values:['11','14','X','11']},
 {name:'compact-numbers',seed:30100831,n:1,keep:true,q:55,font:'Open Sans',compact:true,values:['11','14']}
 ]:[
 {name:'dev-arial',seed:29606131,n:1,keep:true,q:55,font:'Arial',values:vals},
 {name:'dev-open',seed:29606231,n:1,keep:true,q:55,font:'Open Sans',values:vals},
 {name:'dev-noto',seed:29606331,n:1,keep:true,q:55,font:'Noto Sans',values:vals}
 ];
 const same=(x,y,e,G,top)=>e.notes.length&&Math.abs(x-e.x)<=G*.85&&Math.abs(y-(top+e.notes[0].line*G))<=G*.12;
 const sig=e=>e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
 const truthSig=e=>e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
 const outputs=[];
 for(const p of plan){
  const out={name:p.name,images:p.n,truthTotal:0,truth:0,pitch:0,duration:0,combined:0,extra:0,missing:0,exactBars:0,traceSame:0,traceChecked:0,ms:0,early:[]};
  for(let k=0;k<p.n;k++){
   const opt={gap:14,width:1400,whole:p.whole,compact:p.compact,restRate:.22,xRate:.22,digitFont:p.font,keepDigitLine:p.keep,target:!p.dense,targetValues:p.values||vals,offset:k,dense:p.dense?1:0,ghost:p.ghost?(k%3+1):0};
   const q=SynthTab.makeBass(p.seed+k*4253,opt),c=await jpeg(q.canvas,p.q),T=q.truth.bars.flat(),G=q.truth.gap,top=q.truth.top;
   window.__early=[];window.__rawBars=[];const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),tab=TabScan.toTab([structuredClone(m)],{});
   out.ms+=performance.now()-t;out.truthTotal+=T.length;const raw=structuredClone(window.__rawBars);
   if(k===0){const old=originalV4.analyze(c,{first:true}),oldTab=TabScan.toTab([structuredClone(old)],{});out.traceChecked++;if(JSON.stringify(old)!==JSON.stringify(m)||JSON.stringify(oldTab)!==JSON.stringify(tab))throw Error('trace changed '+p.name);out.traceSame++;}
   if(tab.bars.length!==q.truth.bars.length||raw.length!==tab.bars.length||raw.some((b,i)=>b.events.length!==tab.bars[i].beats.length))out.barMismatch=(out.barMismatch||0)+1;
   else for(let bi=0;bi<q.truth.bars.length;bi++){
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
    out.early.push({...tr,expected,unique:assoc,final:d?String(d.label):null,fixtureGhost:!!p.ghost&&assoc&&(near[0].k===2||near[0].k===3),fixtureWhole:!!p.whole,finalProtected:!!(d&&(d.ghost||d.paren||d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.tied||d.slideIn||d.slideInto||d.hopo||d.reject||d.ignored))});
   }
  }
  // Use only evidence accessible from pixels / recognizer state; never truth or
  // fixture variant to select a candidate. Truth is used only to score afterward.
  const guard=t=>t.eligible&&t.rank&&t.final===t.label&&!t.finalProtected;
  const proposed=out.early.filter(t=>guard(t)&&t.rank.x>=.86&&t.rank.margin>=.15&&t.rank.diag>=.78&&Math.min(...t.rank.armRows)>=1);
  out.review={rankCalls:out.early.filter(t=>t.eligible).length,proposals:proposed.length,correct:proposed.filter(t=>t.unique&&t.expected==='X'&&!t.fixtureGhost).length,
    wrong:proposed.filter(t=>!t.unique||t.expected!=='X'||t.fixtureGhost).length,remaining:out.early.filter(t=>t.unique&&t.expected==='X'&&t.final!==null&&t.final!=='X'&&!proposed.includes(t)).length};
  outputs.push(out);
 }return outputs;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
