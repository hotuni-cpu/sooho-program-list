/* Read-only synthetic regression trace. No production source mutation, audio or network. */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage}=require('@napi-rs/canvas');
const ctx=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,structuredClone,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>({ok:false,json:async()=>null}),navigator:{},jpeg:async(c,q)=>{const img=await loadImage(c.toBuffer('image/jpeg',q));const out=createCanvas(c.width,c.height),x=out.getContext('2d');x.drawImage(img,0,0);if(x.getImageData(0,0,1,1).data[3]!==255)throw Error('JPEG decode incomplete');return out;}});
ctx.window=ctx;ctx.globalThis=ctx;
for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){
 let source=fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
 if(f==='tests/synth.js'){
  const i=source.indexOf('function makeBass(');let b=source.slice(i);
  const font="x.font='bold '+Math.round(G*1.05)+'px Arial'",line='x.fillRect(nx-tw/2-1,yy-G*.5,tw+2,G)';
  if(!b.includes(font)||!b.includes(line))throw Error('fixture anchors missing');
  source=source.slice(0,i)+b.replace(font,"x.font='bold '+Math.round(G*1.05)+'px '+(opt.digitFont||'Arial')").replace(line,'if(!opt.keepDigitLine)'+line);
 }
 if(f==='tabscan.js'){
  const replacements=[
    ['return { x: c.x, notes, units, timed, dot: dotFlag','return { __studyOrigin:"digit", x: c.x, notes, units, timed, dot: dotFlag'],
    ['e = { x, notes: [], units: su.units','e = { __studyOrigin:"gap", x, notes: [], units: su.units'],
    ['events.push({ x: (r.box[0] + r.box[2]) / 2, notes: []','events.push({ __studyOrigin:"rest", x: (r.box[0] + r.box[2]) / 2, notes: []'],
    ['events.push({ x: st.x, notes: ns.map','events.push({ __studyOrigin:"stem-tie", x: st.x, notes: ns.map'],
    ['const beats = settle(b.evs, barUnits);','root.__studyTrace.push(b.evs.map(e=>({x:e.x,origin:e.__studyOrigin||"other",units:e.units,notes:e.notes.map(n=>({string:n.string,fret:n.fret,dead:!!n.dead,fromStem:!!n.fromStem,ghost:!!n.ghost,tied:!!n.tied}))}))); const beats = settle(b.evs, barUnits);']
  ];
  for(const [a,b] of replacements){if(source.split(a).length!==2)throw Error('trace anchor missing/ambiguous');source=source.replace(a,b);}
 }
 vm.runInContext(source,ctx,{filename:f});
}
const result=vm.runInContext(`(async()=>{
 const plans=[['DejaVu Sans',false,55,4],['Arial',true,55,8]],rows=[],summary=[];
 for(const [font,keep,quality,start] of plans){
  let a={font,keep,quality,images:4,truth:0,output:0,extraNet:0,matched:0,missed:0,unmatched:0,origins:{},positions:{},prePostCountMismatch:0,ms:0};
  for(let k=0;k<4;k++){
   const q=SynthTab.makeBass(9619001+(start+k)*4073,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:font,keepDigitLine:keep}),c=await jpeg(q.canvas,quality);
   let t=performance.now();const m=ScoreV4.analyze(c,{first:true});rootTrace();const tab=TabScan.toTab([structuredClone(m)],{});a.ms+=performance.now()-t;
   const trace=window.__studyTrace;
   if(trace.length!==q.truth.bars.length||tab.bars.length!==q.truth.bars.length)throw Error('bar count mismatch');
   for(let i=0;i<trace.length;i++){
    const es=trace[i],truth=q.truth.bars[i],G=q.truth.gap; a.truth+=truth.length;a.output+=es.length;a.extraNet+=Math.max(0,es.length-truth.length);
    if(es.length!==tab.bars[i].beats.length)a.prePostCountMismatch++;
    const pairs=[];es.forEach((e,j)=>truth.forEach((n,l)=>{const dx=Math.abs(e.x-n.x);if(dx<=G*.85)pairs.push({j,l,dx});}));
    pairs.sort((x,y)=>x.dx-y.dx);const matchedE=new Set(),matchedT=new Set();
    for(const p of pairs)if(!matchedE.has(p.j)&&!matchedT.has(p.l)){matchedE.add(p.j);matchedT.add(p.l);}
    a.matched+=matchedE.size;a.missed+=truth.length-matchedT.size;a.unmatched+=es.length-matchedE.size;
    es.forEach((e,j)=>{if(matchedE.has(j))return;
     const n=truth.slice().sort((x,y)=>Math.abs(x.x-e.x)-Math.abs(y.x-e.x))[0],d=Math.abs(n.x-e.x),pos=d<=G*.85?'near-truth': 'between-truth';
     a.origins[e.origin]=(a.origins[e.origin]||0)+1;a.positions[pos]=(a.positions[pos]||0)+1;
     const ds=m.digits.filter(x=>Math.abs(x.x-e.x)<G*.55).map(x=>({l:x.label,x:Math.round(x.x-e.x),y:Math.round(x.y-q.truth.top),w:x.box?x.box[2]-x.box[0]+1:null,h:x.box?x.box[3]-x.box[1]+1:null,score:Math.round((x.score||0)*100),margin:Math.round((x.margin||0)*100),flags:['reject','ignored','merged','pairLead','verified','pixelStem','guess','not4','thin','narrow1'].filter(k=>x[k])}));
     const st=m.staves.flatMap(s=>s.rhythm?.stems||[]).filter(x=>Math.abs(x.x-e.x)<G).map(x=>({dx:Math.round(x.x-e.x),len:Math.round(Math.abs(x.b-x.a)),dir:x.dir,anchor:x.anchor!=null,inner:!!x.inner,recovered:!!x.recovered}));
     const rs=m.rests.filter(r=>Math.abs((r.box[0]+r.box[2])/2-e.x)<G*.8).map(r=>({label:r.label,dx:Math.round((r.box[0]+r.box[2])/2-e.x),score:Math.round((r.score||0)*100)}));
     const nextNear=es.filter((o,k)=>k!==j&&Math.abs(o.x-e.x)<G*1.6).map(o=>({origin:o.origin,dx:Math.round(o.x-e.x),notes:o.notes.map(n=>({s:n.string,f:n.fret}))}));
     rows.push({font,origin:e.origin,pos,dx:Math.round(e.x-n.x),nearest:n.rest?'rest':n.notes[0]?.v,notes:e.notes,ds,st,rs,nextNear});
    });
   }
  }a.ms=Math.round(a.ms);summary.push(a);
 }
 return {summary,diagnostic:rows};
 function rootTrace(){window.__studyTrace=[];}
})()`,ctx,{timeout:45000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
