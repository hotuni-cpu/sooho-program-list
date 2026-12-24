/* Isolated synthetic OCR diagnostic only; no production code mutation or network.\n   Candidate label checks use fixture coordinates, not an end-to-end accuracy test.\n   Fixed seeds and aggregate counts are reproducible; fonts/timing depend on host. */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
context.window=context;context.globalThis=context;
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){
 let source=fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
 if(f==='tests/synth.js'){
  const at=source.indexOf('function makeBass(');
  let b=source.slice(at);
  if(!b.includes("x.font='bold '+Math.round(G*1.05)+'px Arial'")||!b.includes('x.fillRect(nx-tw/2-1,yy-G*.5,tw+2,G)'))throw Error('fixture anchors missing');
  b=b.replace("x.font='bold '+Math.round(G*1.05)+'px Arial'","x.font='bold '+Math.round(G*1.05)+'px '+(opt.digitFont||'Arial')").replace('x.fillRect(nx-tw/2-1,yy-G*.5,tw+2,G)','if(!opt.keepDigitLine)x.fillRect(nx-tw/2-1,yy-G*.5,tw+2,G)');
  source=source.slice(0,at)+b;
 }
 vm.runInContext(source,context,{filename:f});
}
const out=vm.runInContext(`(()=>{
 const ts=ScoreV3.templates().filter(t=>/^\\d$/.test(t.label));
 function holes(p){const W=p.w,H=p.h,ink=Array.from(p.a,a=>a>=.42),seen=new Uint8Array(W*H); let rings=[];
 function flood(start){let q=[start],xs=0,ys=0,n=0,edge=false;seen[start]=1;while(q.length){let i=q.pop(),x=i%W,y=Math.floor(i/W);xs+=x;ys+=y;n++;if(!x||x===W-1||!y||y===H-1)edge=true;for(const j of [x>0?i-1:-1,x<W-1?i+1:-1,y>0?i-W:-1,y<H-1?i+W:-1])if(j>=0&&!ink[j]&&!seen[j]){seen[j]=1;q.push(j);}}return {n,y:ys/n/(H-1),edge};}
 for(let i=0;i<ink.length;i++)if(!ink[i]&&!seen[i]){let r=flood(i);if(!r.edge&&r.n>=2)rings.push(r);}
 return rings;
 }
 const plan=[['Arial',false],['Times New Roman',false],['Arial',true],['Times New Roman',true]];
 const results=[];
 for(let j=0;j<plan.length;j++){
 const [font,keep]=plan[j];const a={font,keep,images:6,truth:0,correct:0,missing:0,truth0:0,truth9:0,wrong9as0:0,wrong0as68:0,rawFixed9:0,rawHarm0:0,rawHarmOther:0,rawHarmDouble:0,guardFixed9:0,guardHarm0:0,guardHarmOther:0,guardHarmDouble:0,guardOtherChanges:0,zeroFixed:0,zeroHarmCorrect:0,zeroHarmDouble:0,zeroOtherChanges:0,rawChanges:0,baseMs:0,candidateMs:0,errors:{},classes:{}};
 for(let k=0;k<6;k++){
  const q=SynthTab.makeBass(9217001+(j*6+k)*4051,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:font,keepDigitLine:keep});
  let t=performance.now(),m=ScoreV4.analyze(q.canvas,{first:true}),tab=TabScan.toTab([m],{});a.baseMs+=performance.now()-t;
  t=performance.now();const gr=ScoreV3.gray(q.canvas),w=q.canvas.width,h=q.canvas.height;
  for(const e of q.truth.bars.flat())for(const n of e.notes){
    const v=String(n.v),cy=q.truth.top+n.line*q.truth.gap;
    const d=m.digits.filter(d=>!d.reject&&!d.ignored&&Math.abs(d.x-e.x)<q.truth.gap*.65&&Math.abs(d.y-cy)<q.truth.gap*.25).sort((x,z)=>Math.abs(x.x-e.x)-Math.abs(z.x-e.x))[0];
    const old=d?String(d.label):'missing';
    a.truth++;if(v===old)a.correct++;if(!d)a.missing++;if(v==='0')a.truth0++;if(v==='9')a.truth9++;
    if(v!==old){let key=v+'>'+old;a.errors[key]=(a.errors[key]||0)+1;}if(v==='9'&&old==='0')a.wrong9as0++;if(v==='0'&&['6','8'].includes(old))a.wrong0as68++;
    if(!d||!d.box)continue;
    const b=d.box.slice();b[0]--;b[2]++;
    let p=ScoreV3.crop(gr,w,h,b);
    if(old==='0'){
       const cl=ScoreV3.classify(p,ts).label;
       if(cl==='9'){
         a.rawChanges++;
         if(v==='9')a.rawFixed9++;else if(v==='0')a.rawHarm0++;else if(v.length===2)a.rawHarmDouble++;else a.rawHarmOther++;
         const ring=holes(p);
         if(ring.some(r=>r.y<.48)&&!ring.some(r=>r.y>=.48)){
            if(v==='9')a.guardFixed9++;else if(v==='0')a.guardHarm0++;else if(v.length===2)a.guardHarmDouble++;else a.guardHarmOther++;
         }
       }
    }
    if(keep&&['6','8'].includes(old)){
      let r=Math.round(cy-b[1]);
      if(r<1||r>p.h-2)continue;
      // Only if a continuous horizontal row actually crosses both sides of the crop.
      let n=0;for(let x=0;x<p.w;x++)if(p.a[r*p.w+x]>.42)n++;
      if(n<p.w*.9)continue;
      let v2=new Float32Array(p.a);
      for(let x=0;x<p.w;x++)v2[r*p.w+x]=Math.min(p.a[(r-1)*p.w+x],p.a[(r+1)*p.w+x]);
      const cl=ScoreV3.classify({a:v2,w:p.w,h:p.h},ts).label;
      if(cl==='0'){
        if(v==='0')a.zeroFixed++;else if(v===old)a.zeroHarmCorrect++;else if(v.length===2)a.zeroHarmDouble++;else a.zeroOtherChanges++;
      }
    }
  }
  a.candidateMs+=performance.now()-t;
 }
 a.baseMs=Math.round(a.baseMs);a.candidateMs=Math.round(a.candidateMs);
 results.push(a);}
 return results;})()`,context,{timeout:45000});
console.log(JSON.stringify(out,null,2));
