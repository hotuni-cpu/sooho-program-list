/* Offline diagnostic: run existing synthetic OCR fixtures through JPEG and compare
   an isolated post-analysis label candidate, not a production rule or training data.
   No file/audio output or network calls. Times and available fonts vary by host. */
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
 vm.runInContext(source,ctx,{filename:f});
}
const result=vm.runInContext(`(async()=>{
 const ts=ScoreV3.templates().filter(t=>/^\\d$/.test(t.label));
 function rings(p){const W=p.w,H=p.h,ink=Array.from(p.a,a=>a>=.42),seen=new Uint8Array(W*H),out=[];
 for(let i=0;i<ink.length;i++)if(!ink[i]&&!seen[i]){let q=[i],n=0,ys=0,edge=false;seen[i]=1;
  while(q.length){const k=q.pop(),x=k%W,y=Math.floor(k/W);n++;ys+=y;if(!x||x===W-1||!y||y===H-1)edge=true;for(const j of [x? k-1:-1,x<W-1?k+1:-1,y?k-W:-1,y<H-1?k+W:-1])if(j>=0&&!ink[j]&&!seen[j]){seen[j]=1;q.push(j);}}
  if(!edge&&n>=2)out.push(ys/n/(H-1));}return out;}
 const protectedDigit=d=>d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.pairLead||d.merged||d.tied;
 function candidate(d,m,g,w,h,strict){
   if(String(d.label)!=='0'||d.reject||d.ignored||protectedDigit(d)||!d.box)return false;
   const s=m.staves.find(s=>s.lines.length===4&&Math.abs(s.gap-14)<.25&&d.y>=s.top-.1&&d.y<=s.bot+.1);if(!s)return false;
   if(m.digits.some(o=>o!==d&&!o.reject&&!o.ignored&&Math.abs(o.y-d.y)<s.gap*.25&&Math.abs(o.x-d.x)<s.gap*.8))return false;
   if(strict&&(!(d.margin<.12)||!(d.score<.9)))return false;
   const b=d.box.slice();if(b[0]<=0||b[2]>=w-1||b[3]<=b[1]+1)return false;b[0]--;b[2]++;
   if(b[2]-b[0]+1>s.gap*.85)return false;
   const p=ScoreV3.crop(g,w,h,b);if(ScoreV3.classify(p,ts).label!=='9')return false;
   const r=rings(p);return r.some(y=>y<.48)&&!r.some(y=>y>=.48);
 }
 const signature=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
 const got=e=>e&&e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:e?'r'+e.units:'missing';
 function compare(tab,truth){let a={beatCorrect:0,beatTotal:0,exactBars:0,bars:truth.bars.length,extraBeats:0,extraBars:Math.max(0,tab.bars.length-truth.bars.length)};
 truth.bars.forEach((bar,i)=>{const b=tab.bars[i]?.beats||[];let n=0;a.beatTotal+=bar.length;for(let j=0;j<bar.length;j++)if(signature(bar[j])===got(b[j]))n++;a.beatCorrect+=n;if(n===bar.length&&b.length===bar.length)a.exactBars++;a.extraBeats+=Math.max(0,b.length-bar.length);});return a;}
 const plan=[['Georgia',false,80],['DejaVu Sans',false,55],['Arial',true,55]];
 const results=[];
 for(let j=0;j<plan.length;j++){
 const [font,keep,quality]=plan[j],a={font,keep,quality,images:4,truth:0,truth0:0,truth9:0,baseCorrect:0,wrong9as0:0,looseFixed:0,looseHarm:0,looseOther:0,looseDouble:0,strictFixed:0,strictHarm:0,strictOther:0,strictDouble:0,looseProposals:0,strictProposals:0,looseUnmatched:0,strictUnmatched:0,protectedChecks:0,protectedFailed:0,baseMs:0,looseMs:0,strictMs:0,base:{},loose:{},strict:{}};
 for(let k=0;k<4;k++){
  const q=SynthTab.makeBass(9619001+(j*4+k)*4073,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:font,keepDigitLine:keep}),c=await jpeg(q.canvas,quality);
  let t=performance.now(),m=ScoreV4.analyze(c,{first:true});const baseTab=TabScan.toTab([structuredClone(m)],{});a.baseMs+=performance.now()-t;
  let g=ScoreV3.gray(c),w=c.width,h=c.height;const changes={};
  for(const mode of ['loose','strict']){
    t=performance.now();const copy=structuredClone(m),indices=[];
    for(let i=0;i<m.digits.length;i++)if(candidate(m.digits[i],m,g,w,h,mode==='strict')){indices.push(i);copy.digits[i].label='9';}
    const tab=TabScan.toTab([copy],{});a[mode+'Ms']+=performance.now()-t;changes[mode]=new Set(indices);a[mode+'Proposals']+=indices.length;
    const summary=compare(tab,q.truth);for(const x of Object.keys(summary))a[mode][x]=(a[mode][x]||0)+summary[x];
  }
  const baseSummary=compare(baseTab,q.truth);for(const x of Object.keys(baseSummary))a.base[x]=(a.base[x]||0)+baseSummary[x];
  const matched=new Set();
  for(const e of q.truth.bars.flat())for(const n of e.notes){
   const v=String(n.v),cy=q.truth.top+n.line*q.truth.gap;
   const d=m.digits.filter(d=>!d.reject&&!d.ignored&&!d.merged&&Math.abs(d.x-e.x)<q.truth.gap*.65&&Math.abs(d.y-cy)<q.truth.gap*.25).sort((x,z)=>Math.abs(x.x-e.x)-Math.abs(z.x-e.x))[0],old=d?String(d.label):'missing',i=m.digits.indexOf(d);
   a.truth++;if(v===old)a.baseCorrect++;if(v==='0')a.truth0++;if(v==='9')a.truth9++;if(v==='9'&&old==='0')a.wrong9as0++;if(i>=0)matched.add(i);
   for(const mode of ['loose','strict'])if(changes[mode].has(i)){
    if(v==='9')a[mode+'Fixed']++;else if(v==='0')a[mode+'Harm']++;else if(v.length===2)a[mode+'Double']++;else a[mode+'Other']++;
   }
  }
  for(const mode of ['loose','strict'])a[mode+'Unmatched']+=[...changes[mode]].filter(i=>!matched.has(i)).length;
  for(const i of changes.loose)for(const key of ['verified','ownerConfirmed','ai','gptAccepted','learned','taught','pairLead','merged']){
    const d={...m.digits[i]},testM={...m,digits:m.digits.map((o,j)=>j===i?d:o)};if(!candidate(d,testM,g,w,h,false))throw Error('protection control failed');d[key]=true;a.protectedChecks++;if(candidate(d,testM,g,w,h,false))a.protectedFailed++;
  }
 }
 for(const key of ['baseMs','looseMs','strictMs'])a[key]=Math.round(a[key]);results.push(a);}
 return results;})()`,ctx,{timeout:45000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
