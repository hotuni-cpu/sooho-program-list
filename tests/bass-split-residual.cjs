/* Offline test-only split-fret candidate on existing synthetic fixtures. No production mutation or network. */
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
 const prot=d=>d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.paren||d.ghost||d.tied||d.pairLead||d.merged||d.twoDigit;
 function candidates(m,gray,w,h){
   const out=[];
   for(const s of m.staves){
    const G=s.gap;if(s.lines.length!==4||Math.abs(G-14)>.25)continue;
    for(const l of s.lines){
     const row=m.digits.filter(d=>d.box&&!d.reject&&!d.ignored&&!d.merged&&Math.abs(d.y-l.y)<G*.2).sort((a,b)=>a.x-b.x);
     for(let i=0;i<row.length-1;i++){
      const a=row[i],b=row[i+1];
      if(prot(a)||prot(b)||String(a.label)!=='1'||!['0','1','2'].includes(String(b.label))||a.score<.83||b.score<.78||a.margin<.045||b.margin<.035||![a.score,b.score,a.margin,b.margin].every(Number.isFinite))continue;
      const gap=b.box[0]-a.box[2]-1,dx=b.x-a.x,ha=a.box[3]-a.box[1]+1,hb=b.box[3]-b.box[1]+1,wa=a.box[2]-a.box[0]+1,mid=(a.box[0]+b.box[2])/2;
      if(gap<1||gap>G*.4||dx<G*.55||dx>G*.95||wa>G*.7||wa/ha>.8||Math.min(ha,hb)<G*.5||Math.abs(ha-hb)>G*.25||Math.abs((a.box[1]+a.box[3]-b.box[1]-b.box[3])/2)>G*.15||b.box[2]-a.box[0]+1>G*1.6)continue;
      if((row[i-1]&&a.x-row[i-1].x<G*.95)||(row[i+2]&&row[i+2].x-b.x<G*.95))continue;
      if(s.bars.some(x=>x>=a.box[0]-1&&x<=b.box[2]+1))continue;
      const stems=s.rhythm.stems.filter(t=>t.x>=a.x-G*.12&&t.x<=b.x+G*.12);
      if(stems.length!==1)continue;
      const st=stems[0];if(Math.abs(st.x-mid)>G*.2||Math.abs(st.x-a.x)<G*.16||Math.abs(st.x-b.x)<G*.16||st.dir!==-1||st.inner||st.recovered||st.anchor==null||!(st.near<=s.top&&st.far<s.top-G*.7))continue;
      if(m.rests.some(r=>Math.abs((r.box[0]+r.box[2])/2-st.x)<G*.55))continue;
      const p=(x,y)=>x>=0&&x<w&&y>=0&&y<h?gray[y*w+x]:255;
      let total=0,bright=0,off=0,offLight=0;
      for(let y=Math.ceil(l.a);y<=Math.floor(l.b);y++)for(let x=a.box[2]+1;x<b.box[0];x++){total++;if(p(x,y)>=195)bright++;}
      for(let y=Math.max(a.box[1],b.box[1]);y<=Math.min(a.box[3],b.box[3]);y++){if(y>=l.a-1&&y<=l.b+1)continue;for(let x=a.box[2]+1;x<b.box[0];x++){off++;if(p(x,y)>=195)offLight++;}}
      if(!total||!off||offLight/off<.9)continue;
      const continuous=bright/total<.2&&[a.box[0]-2,a.box[0]-1,b.box[2]+1,b.box[2]+2].every(x=>p(x,Math.round(l.y))<150);
      if(bright/total<.8&&!continuous)continue;
      out.push({i:m.digits.indexOf(a),j:m.digits.indexOf(b),x:mid,label:'1'+b.label,continuous});i++;
     }
    }
   }
   return out;
 }
 const sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
 const got=e=>e&&e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:e?'r'+e.units:'missing';
 function compare(tab,truth){const r={beatCorrect:0,beatTotal:0,exactBars:0,bars:truth.bars.length,extraBeats:0,extraBars:Math.max(0,tab.bars.length-truth.bars.length)};
 truth.bars.forEach((bar,i)=>{let b=tab.bars[i]?.beats||[],n=0;r.beatTotal+=bar.length;for(let j=0;j<bar.length;j++)if(sig(bar[j])===got(b[j]))n++;r.beatCorrect+=n;if(n===bar.length&&b.length===bar.length)r.exactBars++;r.extraBeats+=Math.max(0,b.length-bar.length);});return r;}
 const residual=[]; const plan=[['DejaVu Sans',false,55],['Arial',true,55],['Arial',false,80]],results=[];
 for(let z=0;z<plan.length;z++){
  const [font,keep,quality]=plan[z],r={font,keep,quality,images:4,proposals:0,truePair:0,wrongPair:0,wrongLabel:0,continuousCorrect:0,protectedChecks:0,protectedFailed:0,baseMs:0,candidateMs:0,base:{},candidate:{}};
  for(let k=0;k<4;k++){
   const q=SynthTab.makeBass(9823001+(z*4+k)*4091,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:font,keepDigitLine:keep}),c=await jpeg(q.canvas,quality);
   let t=performance.now(),m=ScoreV4.analyze(c,{first:true});let base=TabScan.toTab([structuredClone(m)],{});r.baseMs+=performance.now()-t;
   t=performance.now();const gray=ScoreV3.gray(c),w=c.width,h=c.height,ps=candidates(m,gray,w,h),copy=structuredClone(m);
   for(const p of ps){const a=copy.digits[p.i],b=copy.digits[p.j];a.was=a.label;a.label=p.label;a.box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])];a.x=p.x;a.score=Math.min(a.score,b.score);a.margin=Math.min(a.margin,b.margin);a.twoDigit=true;a.smallPair=true;a.bassPair=true;a.guessed=true;b.reject=true;b.ignored=true;b.merged=true;}
   const after=TabScan.toTab([copy],{});r.candidateMs+=performance.now()-t;
   const active=copy.digits.filter(d=>d.box&&!d.reject&&!d.ignored&&!d.merged);
   for(const [bi,bar] of q.truth.bars.entries())for(const e of bar){
    if(e.rest||e.notes.length!==1)continue;
    const n=e.notes[0];if(String(n.v).length!==2)continue;
    const y=q.truth.top+n.line*q.truth.gap;
    const ds=active.filter(d=>Math.abs(d.x-e.x)<=q.truth.gap*.9&&Math.abs(d.y-y)<=q.truth.gap*.3).sort((a,b)=>a.x-b.x);
    if(ds.length===1&&String(ds[0].label)===String(n.v))continue;
    const st=m.staves.flatMap(s=>s.rhythm.stems).filter(t=>Math.abs(t.x-e.x)<q.truth.gap*.9);
    const a=ds[0],b=ds[1],staff=m.staves.find(s=>y>=s.top-1&&y<=s.bot+1),l=staff?.lines.find(l=>Math.abs(l.y-y)<2);
    let geometry={};
    if(a&&b&&l){const pp=(x,y)=>gray[y*w+x];let tot=0,br=0,off=0,ol=0;for(let y=Math.ceil(l.a);y<=Math.floor(l.b);y++)for(let x=a.box[2]+1;x<b.box[0];x++){tot++;if(pp(x,y)>=195)br++;}for(let y=Math.max(a.box[1],b.box[1]);y<=Math.min(a.box[3],b.box[3]);y++){if(y>=l.a-1&&y<=l.b+1)continue;for(let x=a.box[2]+1;x<b.box[0];x++){off++;if(pp(x,y)>=195)ol++;}}
    geometry={dx:b.x-a.x,w:b.box[2]-a.box[0]+1,dy:(a.box[1]+a.box[3]-b.box[1]-b.box[3])/2,line:[l.a,l.b,l.y],bright:br/tot,off:ol/off,ink:[a.box[0]-2,a.box[0]-1,b.box[2]+1,b.box[2]+2].map(x=>pp(x,Math.round(l.y))),stem:st[0],mid:(a.box[0]+b.box[2])/2,raw:[a,b].map(d=>({box:d.box,center:d.y}))};}

    residual.push({geometry,font,keep,quality,k,bi,want:n.v,ds:ds.map(d=>({l:d.label,dx:Math.round(d.x-e.x),w:d.box[2]-d.box[0]+1,h:d.box[3]-d.box[1]+1,score:+d.score.toFixed(3),margin:+d.margin.toFixed(3),flags:Object.keys(d).filter(k=>d[k]===true),pixels:Array.from({length:d.box[3]-d.box[1]+1},(_,iy)=>Array.from({length:d.box[2]-d.box[0]+1},(_,ix)=>gray[(d.box[1]+iy)*w+d.box[0]+ix]<150?'#':'.').join(''))})),st:st.map(t=>({dx:Math.round(t.x-e.x),dir:t.dir,anchor:t.anchor!=null,inner:!!t.inner,recovered:!!t.recovered})),gap:ds.length===2?ds[1].box[0]-ds[0].box[2]-1:null,extra:Math.max(0,(after.bars[bi]?.beats.length||0)-bar.length)});
   }

   for(const [name,tab] of [['base',base],['candidate',after]]){const a=compare(tab,q.truth);for(const f of Object.keys(a))r[name][f]=(r[name][f]||0)+a[f];}
   for(const p of ps){
    const a=m.digits[p.i],b=m.digits[p.j];r.proposals++;
    const nearby=q.truth.bars.flat().flatMap(e=>e.notes.map(n=>({x:e.x,v:String(n.v),y:q.truth.top+n.line*q.truth.gap}))).filter(n=>Math.abs(n.x-a.x)<=q.truth.gap*.85&&Math.abs(n.x-b.x)<=q.truth.gap*.85&&Math.abs(n.y-a.y)<=q.truth.gap*.25);
    if(nearby.length!==1||nearby[0].v.length!==2)r.wrongPair++;else if(nearby[0].v!==p.label)r.wrongLabel++;else{r.truePair++;if(p.continuous)r.continuousCorrect++;}
    for(const i of [p.i,p.j])for(const key of ['verified','ownerConfirmed','ai','gptAccepted','learned','taught']){
      const d=m.digits[i],old=d[key];d[key]=true;r.protectedChecks++;if(candidates(m,gray,w,h).some(c=>c.i===p.i&&c.j===p.j))r.protectedFailed++;if(old===undefined)delete d[key];else d[key]=old;
    }
   }
  }r.baseMs=Math.round(r.baseMs);r.candidateMs=Math.round(r.candidateMs);results.push(r);
 }
 return {results,residual};
})()`,ctx,{timeout:45000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
