/* Offline test-only low-margin tail digits; TARGET=1 replays prior concentrated fixtures, REPLAY=1 replays older random fixtures, default uses new mixed true 10/11/14/16/18/19 controls. No production mutation or network. */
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
     .replace(rAnchor,'const r=(opt.dense||opt.target||opt.mixed)&&(k===2||k===3)?.5:R();')
     .replace(lineAnchor,'const line=opt.dense&&(k===2||k===3)?2:1+Math.floor(R()*3),isX=')
     .replace(vAnchor,"v=opt.mixed&&(k===2||k===3)?['10','11','14','16','18','19'][(m*2+k-2+opt.mixedOffset)%6]:opt.target&&(k===2||k===3)?(k===2?'10':'11'):opt.dense&&(k===2||k===3)?(opt.dense===1?'1':k===2?'4':'0'):isX?'X':String(R()<.12?10+Math.floor(R()*3):Math.floor(R()*10)),yy=top+line*G;");
  source=source.slice(0,i)+b;
 }
 vm.runInContext(source,ctx,{filename:f});
}
ctx.studyOld=process.env.REPLAY==="1";ctx.studyDense=process.env.DENSE==="1";ctx.studyTarget=process.env.TARGET==="1";ctx.studyMixed=!ctx.studyOld&&!ctx.studyDense&&!ctx.studyTarget;
const result=vm.runInContext(`(async()=>{
 const prot=d=>d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught||d.paren||d.ghost||d.tied||d.pairLead||d.merged||d.twoDigit;
 function oneSpine(d,gray,w,h,l,G){
   const [x0,y0,x1,y1]=d.box,H=y1-y0+1,W=x1-x0+1;
   if(W>G*.4||H<8||W/H>.6)return false;
   const pix=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&gray[y*w+x]<150;
   const skip=y=>y===y0||(y>=l.a-1&&y<=l.b+1);
   let rows=0;for(let y=y0;y<=y1;y++)if(!skip(y))rows++;
   if(rows<4)return false;
   for(let x=x0;x<x1;x++){
     let both=0,lower=0,wide=0;
     for(let y=y0;y<=y1;y++){if(skip(y))continue;if(pix(x,y)&&pix(x+1,y))both++;
       if(y>=y0+Math.ceil(H*.4)){let outside=0;for(let xx=x0;xx<=x1;xx++)if(xx!==x&&xx!==x+1&&pix(xx,y))outside++;lower+=outside;if(outside>1)wide++;}}
     if(both>=rows*.8&&lower<=1&&wide===0)return true;
   }
   return false;
 }
 // Isolated geometry hypothesis: the staff band can hide the waist of a true 8.
 // This is deliberately measured on true 18/16/19 controls; it is not production logic.
 function hollowTail(d,gray,w,h,l,G){
   const [x0,y0,x1,y1]=d.box,W=x1-x0+1,H=y1-y0+1;
   if(W<G*.45||W>G*.7||H<8||H>G||W/H>.9)return false;
   const dark=(x,y)=>gray[y*w+x]<150;
   let upper=0,lower=0,lowerRows=0;
   for(let y=y0;y<=y1;y++){
     if(y>=l.a-1&&y<=l.b+1)continue;
     let left=false,right=false,white=0;const mid=(x0+x1)/2;
     for(let x=x0;x<=x1;x++){if(x<=x0+1&&dark(x,y))left=true;if(x>=x1-2&&dark(x,y))right=true;if(Math.abs(x-mid)<=1.1&&!dark(x,y))white++;}
     if(y<l.a-1&&left&&right&&white>=2)upper++;
     if(y>l.b+1){lowerRows++;if(left&&right&&white>=2)lower++;}
   }
   return upper>=1&&lower>=3&&lower>=lowerRows*.75;
 }
 function candidates(m,gray,w,h,refined=false,tailTrial=false){
   const out=[];
   for(const s of m.staves){
    const G=s.gap;if(s.lines.length!==4||Math.abs(G-14)>.25)continue;
    for(const l of s.lines){
     const row=m.digits.filter(d=>d.box&&!d.reject&&!d.ignored&&!d.merged&&Math.abs(d.y-l.y)<G*.2).sort((a,b)=>a.x-b.x);
     for(let i=0;i<row.length-1;i++){
      const a=row[i],b=row[i+1];
      if(prot(a)||prot(b)||![a.score,b.score,a.margin,b.margin].every(Number.isFinite))continue;
      const normal=String(a.label)==='1'&&['0','1','2'].includes(String(b.label))&&a.score>=.83&&b.score>=.78&&a.margin>=.045&&b.margin>=.035;
      const bothOne=refined&&String(a.label)==='1'&&String(b.label)==='1'&&a.score>=.83&&a.margin>=.045&&b.score>=.73&&b.margin>=0&&oneSpine(a,gray,w,h,l,G)&&oneSpine(b,gray,w,h,l,G);
      const leadFour=refined&&String(a.label)==='4'&&String(b.label)==='0'&&a.score>=.70&&a.score<.78&&a.margin>=.035&&a.margin<=.085&&b.score>=.88&&b.margin>=.035&&oneSpine(a,gray,w,h,l,G);
      const tailFour=tailTrial&&String(a.label)==='1'&&String(b.label)==='4'&&a.score>=.83&&a.margin>=.045&&b.score>=.70&&b.score<.78&&b.margin>=.035&&b.margin<=.085&&oneSpine(a,gray,w,h,l,G)&&oneSpine(b,gray,w,h,l,G);
      const tailZero=tailTrial&&String(a.label)==='1'&&['0','8'].includes(String(b.label))&&a.score>=.83&&a.margin>=.045&&b.score>=.83&&b.margin>=0&&b.margin<.035&&oneSpine(a,gray,w,h,l,G)&&hollowTail(b,gray,w,h,l,G);
      if(!normal&&!bothOne&&!leadFour&&!tailFour&&!tailZero)continue;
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
      const side=[a.box[0]-2,a.box[0]-1,b.box[2]+1,b.box[2]+2].map(x=>p(x,Math.round(l.y)));
      const strictContinuous=bright/total<.2&&side.every(v=>v<150);
      const relaxedContinuous=(bothOne||tailFour||tailZero)&&bright/total<.2&&side.every(v=>v<180)&&Math.min(...side.slice(0,2))<150&&Math.min(...side.slice(2))<150;
      const continuous=strictContinuous||relaxedContinuous;
      if(bright/total<.8&&!continuous)continue; if(tailZero&&!continuous)continue;
      out.push({i:m.digits.indexOf(a),j:m.digits.indexOf(b),x:mid,label:'1'+(tailFour?'1':tailZero?'0':b.label),continuous,kind:tailFour?'tail-four':tailZero?'tail-zero':normal&&(bright/total>=.8||strictContinuous)?'prior':leadFour?'leading-four':'one-spine'});i++;
     }
    }
   }
   return out;
 }
 const sig=e=>e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units;
 const got=e=>e&&e.notes.length?e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+e.units:e?'r'+e.units:'missing';
 function compare(tab,truth){const r={beatCorrect:0,beatTotal:0,exactBars:0,bars:truth.bars.length,extraBeats:0,extraBars:Math.max(0,tab.bars.length-truth.bars.length)};
 truth.bars.forEach((bar,i)=>{let b=tab.bars[i]?.beats||[],n=0;r.beatTotal+=bar.length;for(let j=0;j<bar.length;j++)if(sig(bar[j])===got(b[j]))n++;r.beatCorrect+=n;if(n===bar.length&&b.length===bar.length)r.exactBars++;r.extraBeats+=Math.max(0,b.length-bar.length);});return r;}
 const plan=studyTarget?[['Arial',true,55],['Arial',false,80]]:studyDense?[['Arial',false,80],['Arial',true,55]]:studyOld?[['DejaVu Sans',false,55],['Arial',true,55],['Arial',false,80]]:[['Arial',true,55],['Liberation Sans',true,65],['Arial',false,80]],results=[];
 for(let z=0;z<plan.length;z++){
  const [font,keep,quality]=plan[z],r={font,keep,quality,images:4,proposals:0,truePair:0,wrongPair:0,wrongLabel:0,continuousCorrect:0,kind:{},controlCounts:{},densePairs:0,denseFalseJoins:0,newProtectedChecks:0,newProtectedFailed:0,protectedChecks:0,protectedFailed:0,baseMs:0,candidateMs:0,base:{},prior:{},candidate:{},tailTrial:{}};
  for(let k=0;k<4;k++){
   const q=SynthTab.makeBass(studyOld?9823001+(z*4+k)*4091:studyTarget?13070001+(z*4+k)*4253:studyDense?11849001+(z*4+k)*4241:14723001+(z*4+k)*4261,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:font,keepDigitLine:keep,dense:studyDense?1+k%2:0,target:studyTarget,mixed:studyMixed,mixedOffset:k%3}),c=await jpeg(q.canvas,quality);
   if(studyMixed)for(const bar of q.truth.bars)for(const e of bar)if(e.k===2||e.k===3){let v=e.notes[0]?.v;if(v)r.controlCounts[v]=(r.controlCounts[v]||0)+1;}
   if(studyDense)r.densePairs+=q.truth.bars.filter(b=>b.some(e=>e.k===2)&&b.some(e=>e.k===3)).length;
   let t=performance.now(),m=ScoreV4.analyze(c,{first:true});let base=TabScan.toTab([structuredClone(m)],{});r.baseMs+=performance.now()-t;
   t=performance.now();const gray=ScoreV3.gray(c),w=c.width,h=c.height,oldPs=candidates(m,gray,w,h),priorPs=candidates(m,gray,w,h,true),ps=candidates(m,gray,w,h,true,true); const apply=ps=>{const copy=structuredClone(m);
   for(const p of ps){const a=copy.digits[p.i],b=copy.digits[p.j];a.was=a.label;a.label=p.label;a.box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])];a.x=p.x;a.score=Math.min(a.score,b.score);a.margin=Math.min(a.margin,b.margin);a.twoDigit=true;a.smallPair=true;a.bassPair=true;a.guessed=true;b.reject=true;b.ignored=true;b.merged=true;}
   return TabScan.toTab([copy],{});};const prior=apply(oldPs),beforeTail=apply(priorPs),after=apply(ps);r.candidateMs+=performance.now()-t;
   for(const [name,tab] of [['base',base],['prior',prior],['candidate',beforeTail],['tailTrial',after]]){const a=compare(tab,q.truth);for(const f of Object.keys(a))r[name][f]=(r[name][f]||0)+a[f];}
   for(const p of ps){
    const a=m.digits[p.i],b=m.digits[p.j];r.proposals++;r.kind[p.kind]??={proposals:0,correct:0,wrongPair:0,wrongLabel:0};r.kind[p.kind].proposals++;
    if(studyDense){for(const bar of q.truth.bars){const a2=bar.find(e=>e.k===2),b2=bar.find(e=>e.k===3);if(a2&&b2&&Math.abs(p.x-(a2.x+b2.x)/2)<q.truth.gap*.5)r.denseFalseJoins++;}}
    const nearby=q.truth.bars.flat().flatMap(e=>e.notes.map(n=>({x:e.x,v:String(n.v),y:q.truth.top+n.line*q.truth.gap}))).filter(n=>Math.abs(n.x-a.x)<=q.truth.gap*.85&&Math.abs(n.x-b.x)<=q.truth.gap*.85&&Math.abs(n.y-a.y)<=q.truth.gap*.25);
    if(nearby.length!==1||nearby[0].v.length!==2){r.wrongPair++;r.kind[p.kind].wrongPair++;}else if(nearby[0].v!==p.label){r.wrongLabel++;r.kind[p.kind].wrongLabel++;}else{r.truePair++;r.kind[p.kind].correct++;if(p.continuous)r.continuousCorrect++;}
    for(const i of [p.i,p.j])for(const key of ['verified','ownerConfirmed','ai','gptAccepted','learned','taught']){
      const d=m.digits[i],old=d[key];d[key]=true;r.protectedChecks++;if(candidates(m,gray,w,h,true,true).some(c=>c.i===p.i&&c.j===p.j)){r.protectedFailed++;if(p.kind!=='prior')r.newProtectedFailed++;}if(p.kind!=='prior')r.newProtectedChecks++;if(old===undefined)delete d[key];else d[key]=old;
    }
   }
  }r.baseMs=Math.round(r.baseMs);r.candidateMs=Math.round(r.candidateMs);results.push(r);
 }
 return results;
})()`,ctx,{timeout:60000});
result.then(r=>{console.log(JSON.stringify(r,null,2));if(r.some(x=>x.wrongPair||x.wrongLabel||x.protectedFailed||x.denseFalseJoins||x.tailTrial.extraBars>x.base.extraBars))process.exitCode=1;}).catch(e=>{console.error(e);process.exitCode=1;});
