/* Offline trace of extra digit events and duration settlement (synthetic TAB only).
 * Run: node tests/bass-extra-digit-trace.cjs [--holdout]
 * No learning, external assets, or network. The diagnostic hooks
 * observe the actual V4 recognition and TabScan conversion without modifying events.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage,GlobalFonts}=require('@napi-rs/canvas');
const crypto=require('node:crypto');
if(!GlobalFonts.has('Open Sans')||!GlobalFonts.has('Noto Sans'))throw Error('independent holdout font unavailable');
const hashes={'score-v3.js':'3a9488644a779c56343fda8c846ded23365dc4a2','score-v4.js':'8b84f6614f014e09eb604e4b0f3956dfd27006ad','tabscan.js':'a88035d1222741560065ceb5556788399915b2d2','tabgp.js':'d4e48c387c4f5ae18395c97227d21da440ba0298','tests/synth.js':'1c3847761d089db7319a677b2edc7d6b54086b3b'};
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


 if(f==='tabscan.js'){
   // Reverse only the two review-only blocks and verify the exact previous blob.
   const baseline=source.replace(/^      \/\* REVIEW_SHARED_BASS_STEM_PROTECT_BEGIN[\s\S]*?\/\* REVIEW_SHARED_BASS_STEM_PROTECT_END \*\/\n/m,'').replace("engine: '4.4.135'","engine: '4.4.134'").replace(/^          \/\* REVIEW_SHARED_BASS_STEM_BEGIN[\s\S]*?\/\* REVIEW_SHARED_BASS_STEM_END \*\/\n/m,'')
     .replace(/^      \/\* REVIEW_SHARED_BASS_STEM_BAR_BEGIN[\s\S]*?\/\* REVIEW_SHARED_BASS_STEM_BAR_END \*\/\n/m,'');
   const buf=Buffer.from(baseline),hash=crypto.createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');
   if(hash!=='0f91befe982b2d5b819646b7944901795e8a82b5')throw Error('previous TabScan blob mismatch');
   const a='const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;';
   if(source.split(a).length!==2)throw Error('settle trace anchor');
   source=source.replace(a,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge,top:b.sTop,gap:b.sG}));'+a);
   const cols='const events = cols.map(c => {';
   if(source.split(cols).length!==2)throw Error('column trace anchor');
   source=source.replace(cols,'root.__columns.push(...cols.map(c=>({x:c.x,ds:c.ds.map(d=>({...d,eligible:!!(E3&&E3.eligible&&E3.eligible(d))}))})));'+cols);
   vm.runInContext(baseline.replace(a,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge,top:b.sTop,gap:b.sG}));'+a)
     .replace(cols,'root.__columns.push(...cols.map(c=>({x:c.x,ds:c.ds.map(d=>({...d,eligible:!!(E3&&E3.eligible&&E3.eligible(d))}))})));'+cols),ctx,{filename:'tabscan-baseline.js'});
   ctx.baselineTab=ctx.TabScan;
 }
 vm.runInContext(source,ctx,{filename:f});
}
// Read only the existing pure review candidate selector; do not initialize AIHelp.
const aiSource=fs.readFileSync(path.resolve(__dirname,'../aihelp.js'),'utf8'),aiBuf=Buffer.from(aiSource);
if(crypto.createHash('sha1').update('blob '+aiBuf.length+'\0').update(aiBuf).digest('hex')!=='423ab8b0671c089b72651c0ed68edb83714c1b5f')throw Error('AIHelp blob mismatch');
const aiStart=aiSource.indexOf('function musicNotes('),aiEnd=aiSource.indexOf('  // 인쇄된 코드/빠르기 후보만 수집.',aiStart);
if(aiStart<0||aiEnd<=aiStart||!aiSource.slice(aiStart,aiEnd).includes('function measureCandidates('))throw Error('AI review selector anchors');
vm.runInContext(aiSource.slice(aiStart,aiEnd),ctx,{filename:'aihelp-pure-selector.js'});
const result=vm.runInContext(`(async()=>{
 const values=['10','16','18','13','18','16','10','18','16','10','13','10','16','18','11','12'];
 const plan=window.phase==='holdout'?[
 {name:'continuous',seed:28818003,n:4,keep:true,q:55,target:true,values,font:'Arial'},
 {name:'compressed',seed:28829003,n:3,keep:true,q:44,target:true,values,font:'Arial'},
 {name:'open-sans',seed:28840203,n:2,keep:true,q:62,target:true,values,font:'Open Sans'},
 {name:'noto-sans',seed:28851303,n:2,keep:true,q:55,target:true,values,font:'Noto Sans'},
 {name:'clean',seed:28862403,n:2,keep:false,q:80,target:true,values,font:'Arial'},
 {name:'dense',seed:28873503,n:3,keep:true,q:55,target:false,font:'Arial'},
 {name:'parens',seed:28884603,n:3,keep:true,q:55,target:true,values,font:'Arial'}
 ]:[
 {name:'prior-continuous',seed:28318003,n:3,keep:true,q:55,target:true,values:['10','16','18','10','13','10','16','19','18','11','12','10','13','18','16','15'],font:'Arial'},
 {name:'prior-compressed',seed:28329103,n:2,keep:true,q:44,target:true,values:['18','10','16','10','13','15','18','14','16','10','19','10'],font:'Arial'},
 {name:'prior-parens',seed:28384603,n:3,keep:true,q:55,target:true,values:['10','16','18','10','13','15'],font:'Arial'}
 ];
 const noteSig=e=>!e.notes.length?'rest':e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
 const truthSig=e=>!e.notes.length?'rest':e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
 const kind=e=>!e.notes.length?'rest':e.notes.some(n=>n.fromStem)?'fromStem':e.notes.some(n=>n.ghost)?'gap':'digit';
 function strip(tab){
  const copy=structuredClone(tab);for(const b of copy.bars){if(b.at?.review?.sharedStemPairs){delete b.at.review.sharedStemPairs;b.at.review.reasons=b.at.review.reasons.filter(r=>r!=='shared-rhythm-stem');}}
  return copy;
 }
 function convert(engine,m){
  window.__rawBars=[];window.__columns=[];const t=performance.now(),tab=engine.toTab([structuredClone(m)],{});return {tab,ms:performance.now()-t};
 }
 let protectedTested=0,protectedSame=0;
 function ins(c,truth){
  const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),recognitionMs=performance.now()-t;
  const base=convert(baselineTab,m),trial=convert(TabScan,m),tab=trial.tab,ms=recognitionMs+trial.ms;
  if(JSON.stringify(base.tab)!==JSON.stringify(strip(tab)))throw Error('non-review result changed');
  const trace=structuredClone(window.__rawBars),columns=structuredClone(window.__columns);
  const G=truth.gap, res={ms,recognitionMs,baselineTabMs:base.ms,trialTabMs:trial.ms,unchanged:1,reviewQueueSame:0,baseQueue:0,trialQueue:0,markedBars:0,markedPairs:0,markedTrue:0,markedFalse:0,truth:0,found:0,pitch:0,rawDuration:0,finalDuration:0,combined:0,exactBars:0,bars:0,unmatched:0,missing:0,extraDigit:0,extraRest:0,extraGap:0,extraFromStem:0,changed:0,matchedChanged:0,overflow:0,extraOverflow:0,extraOverflowMatchedChanged:0,sharedStemPairs:0,sharedStemDuplicates:0,sharedStemDistinct:0,sharedStemUnresolved:0,sharedStemExtra:0,sharedStemProtected:0,extra:[],suspects:[]};
  const queue=x=>measureCandidates(x,[m],[c]).map(q=>({identity:q.identity,priority:q.priority,signature:q.signature,flexible:q.flexible,untouched:q.untouched,reasons:q.reasons.filter(r=>r!=='shared-rhythm-stem')}));
  const oldQueue=queue(base.tab),newQueue=queue(trial.tab);
  res.baseQueue=oldQueue.length;res.trialQueue=newQueue.length;
  if(JSON.stringify(oldQueue)!==JSON.stringify(newQueue))throw Error('existing review selector changed');
  res.reviewQueueSame++;
  if(tab.bars.length!==truth.bars.length||window.__rawBars.length!==tab.bars.length)throw Error('bar count mismatch');
  const stems=m.staves[0].rhythm.stems;
  for(let bi=0;bi<truth.bars.length;bi++){
   const T=truth.bars[bi],R=trace[bi].events,O=tab.bars[bi].beats;
   const markers=tab.bars[bi].at?.review?.sharedStemPairs||[], markerKeys=new Set(markers.map(q=>q.join(':')));res.markedPairs+=markerKeys.size;if(markerKeys.size)res.markedBars++;
   if(R.length!==O.length)throw Error('event count mismatch');
   const pairs=[],mt=new Map(),mr=new Set();
   for(let ti=0;ti<T.length;ti++)for(let ri=0;ri<R.length;ri++){const d=Math.abs(T[ti].x-R[ri].x);if(d<=G*.85)pairs.push({ti,ri,d});}
   for(const {ti,ri} of pairs.sort((a,b)=>a.d-b.d||a.ti-b.ti||a.ri-b.ri)){if(!mt.has(ti)&&!mr.has(ri)){mt.set(ti,ri);mr.add(ri);}}
   const sum=R.reduce((n,e)=>n+e.units,0),overflow=sum>16,hasExtra=mr.size<R.length;
   let changed=0,exact=R.length===T.length;
   res.bars++;res.truth+=T.length;res.found+=R.length;if(overflow)res.overflow++;if(overflow&&hasExtra)res.extraOverflow++;
   for(let ti=0;ti<T.length;ti++){
    const ti0=T[ti],ri=mt.get(ti);if(ri===undefined){res.missing++;exact=false;continue;}
    const r=R[ri],o=O[ri],pitch=noteSig(r)===truthSig(ti0),raw=r.units===ti0.units,final=o.units===ti0.units;
    if(pitch)res.pitch++;if(raw)res.rawDuration++;if(final)res.finalDuration++;if(pitch&&final)res.combined++;else exact=false;
    if(r.units!==o.units){res.matchedChanged++;changed++;}
   }
   if(exact)res.exactBars++;if(overflow&&hasExtra)res.extraOverflowMatchedChanged+=changed;
   // Geometry-only triage: the same actually detected outside stem supplies two
   // adjacent single-digit columns on the same string. This is evidence that
   // independent timing is doubtful, not evidence for any replacement fret.
   // Do not change or delete events, their timing, or protected source values.
   if(G===14&&m.staves[0].lines.length===4){
    const closest=e=>stems.filter(t=>Math.abs(t.x-e.x)<G*.45).sort((a,b)=>Math.abs(a.x-e.x)-Math.abs(b.x-e.x))[0];
    for(let j=0;j+1<R.length;j++){
     const a=R[j],b=R[j+1],dx=b.x-a.x;
     if(kind(a)!=='digit'||kind(b)!=='digit'||!a.timed||!b.timed||a.notes.length!==1||b.notes.length!==1||a.notes[0].string!==b.notes[0].string||dx<G*.55||dx>G*.95)continue;
     const ca=columns.find(c=>Math.abs(c.x-a.x)<.01),cb=columns.find(c=>Math.abs(c.x-b.x)<.01);
     if(ca?.ds.length!==1||cb?.ds.length!==1||![ca.ds[0],cb.ds[0]].every(d=>/^\\d$/.test(String(d.label))))continue;
     const st=closest(a);
     if(!st||st!==closest(b)||st.dir!==-1||st.inner||st.recovered||st.anchor==null||st.near>m.staves[0].top||st.far>=m.staves[0].top-G*.7||st.x<=a.x||st.x>=b.x)continue;
     const inWindow=stems.filter(t=>t.x>=a.x-G*.12&&t.x<=b.x+G*.12);
     if(inWindow.length!==1)continue;
     const closestTruth=e=>T.map((t,i)=>({t,i,d:Math.abs(t.x-e.x)})).filter(z=>z.d<=G*.85).sort((x,y)=>x.d-y.d||x.i-y.i)[0];
     const ta=closestTruth(a),tb=closestTruth(b);
     const same=ta&&tb&&ta.i===tb.i&&ta.t.notes.length===1&&/^\\d{2}$/.test(ta.t.notes[0].v)&&3-ta.t.notes[0].line===a.notes[0].string;
     const distinct=ta&&tb&&ta.i!==tb.i;
     const flags=['verified','ownerConfirmed','ai','gptAccepted','learned','taught','tied','ghost','paren'];
     const protect=[ca.ds[0],cb.ds[0]].some(d=>flags.some(f=>d[f])||m.digits.some(q=>q.x===d.x&&q.y===d.y&&flags.some(f=>q[f])));
     const mark=markerKeys.delete(j+':'+(j+1));if(mark){if(same)res.markedTrue++;else res.markedFalse++;}
     if(mark!==(!protect&&!!base.tab.bars[bi].at?.review))throw Error('protected/candidate review marker mismatch '+JSON.stringify({mark,protect,review:base.tab.bars[bi].at?.review,bar:bi,a:a.x,b:b.x}));
     if(mark&&protectedTested===0&&same){
      // Each side, each existing protective flag, on clones of the same model.
      for(const x of [a.x,b.x])for(const f of ['verified','ownerConfirmed','ai','gptAccepted','learned','taught','tied','ghost','paren']){
       const model=structuredClone(m),d=model.digits.find(d=>d.x===x&&Math.abs(d.y-ca.ds[0].y)<.01&&!d.reject&&!d.ignored&&!d.merged);
       if(!d)throw Error('protection probe digit missing');d[f]=true;
       const old=convert(baselineTab,model),cur=convert(TabScan,model);protectedTested++;
       if(JSON.stringify(old.tab)!==JSON.stringify(strip(cur.tab)))throw Error('protected result changed');
       const q=cur.tab.bars[bi].at?.review?.sharedStemPairs||[],r=window.__rawBars[bi].events;
       if(q.some(([i,j])=>r[i].x===a.x&&r[j].x===b.x))throw Error('protected pair marked '+f+' x='+x+' y='+d.y+' actual='+JSON.stringify(window.__columns.filter(c=>c.x===x).map(c=>c.ds.map(d=>({label:d.label,flag:d[f],x:d.x,y:d.y})))));
       protectedSame++;
      }
     }
     res.sharedStemPairs++;if(same)res.sharedStemDuplicates++;else if(distinct)res.sharedStemDistinct++;else res.sharedStemUnresolved++;
     res.sharedStemExtra+=Number(!mr.has(j))+Number(!mr.has(j+1));if(protect)res.sharedStemProtected++;
     res.suspects.push({bar:bi,classification:same?'two-digit-split':distinct?'distinct':'unresolved',protected:protect,labels:[noteSig(a),noteSig(b)],targets:[ta?truthSig(ta.t):null,tb?truthSig(tb.t):null],dx,stemX:st.x-a.x});
    }
   }

   if(markerKeys.size)throw Error('review marker without geometric candidate');
   for(let ri=0;ri<R.length;ri++){
    const r=R[ri];if(r.units!==O[ri].units)res.changed++;
    if(mr.has(ri))continue;
    res.unmatched++;const k=kind(r);res['extra'+k[0].toUpperCase()+k.slice(1)]++;
    const ti=T.map((e,i)=>({e,i})).sort((a,b)=>Math.abs(a.e.x-r.x)-Math.abs(b.e.x-r.x))[0];
    const near=R.map((e,i)=>({e,i})).filter(({e})=>Math.abs(e.x-r.x)<=G*1.5).map(({e,i})=>({dx:Math.round(e.x-r.x),label:noteSig(e),matched:mr.has(i),timed:e.timed,raw:e.units,out:O[i].units}));
    const cols=columns.filter(c=>Math.abs(c.x-r.x)<=G*1.5).map(c=>({dx:Math.round(c.x-r.x),ds:c.ds.map(d=>({label:d.label,dx:Math.round(d.x-r.x),dy:Math.round(d.y-truth.top),box:d.box.map((v,i)=>Math.round(v-(i%2?truth.top:r.x))),score:d.score,margin:d.margin,eligible:d.eligible,flags:Object.keys(d).filter(k=>d[k]===true)}))}));
    const ss=stems.filter(s=>Math.abs(s.x-r.x)<=G*1.5).map(s=>({dx:Math.round(s.x-r.x),dir:s.dir,anchor:s.anchor!=null?Math.round(s.anchor-r.x):null,far:s.far,near:s.near}));
    res.extra.push({bar:bi,kind:k,dx:Math.round(r.x-ti.e.x),label:noteSig(r),target:truthSig(ti.e),targetUnits:ti.e.units,expectedMatched:mt.has(ti.i),timed:r.timed,raw:r.units,out:O[ri].units,barRaw:sum,matchedChanged:changed,near,cols,stems:ss});
   }
  }return res;
 }
 const output=[];
 for(const p of plan){
   const group={name:p.name,images:p.n,totals:{},extra:[],suspects:[]};
   for(let k=0;k<p.n;k++){
     const ghost=p.name.includes('parens')?k+1:0,dense=p.name.includes('dense')?k+1:0;
     const seed=p.seed+k*4253,q=SynthTab.makeBass(seed,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:p.font,keepDigitLine:p.keep,target:p.target,targetValues:p.values,offset:k,dense,ghost}),c=await jpeg(q.canvas,p.q);
     const z=ins(c,q.truth);
     for(const [key,value] of Object.entries(z))if(typeof value==='number')group.totals[key]=(group.totals[key]||0)+value;
     group.extra.push(...z.extra.map(e=>({...e,seed,stratum:p.name})));group.suspects.push(...z.suspects.map(e=>({...e,seed,stratum:p.name})));
   }for(const key of ['ms','recognitionMs','baselineTabMs','trialTabMs'])group.totals[key]=Math.round(group.totals[key]*100)/100;output.push(group);
 }
 const scope={name:'scope',images:4,same:0,markers:0};
 if(window.phase==='holdout'){
   for(let k=0;k<4;k++){
    const q=k===3?SynthTab.makeTab(28895703+k*4253,{gap:14}):SynthTab.makeBass(28895703+k*4253,{gap:[12,16,20][k],width:1400,restRate:.2,xRate:.1,keepDigitLine:true,target:true,targetValues:['10','11','12']});
    const c=await jpeg(q.canvas,70),m=ScoreV4.analyze(c,{first:true}),b=convert(baselineTab,m),a=convert(TabScan,m);
    const n=a.tab.bars.reduce((v,z)=>v+(z.at?.review?.sharedStemPairs?.length||0),0);scope.markers+=n;
    if(JSON.stringify(a.tab)===JSON.stringify(b.tab))scope.same++;
   }
   if(scope.markers||scope.same!==scope.images)throw Error('non-target behavior changed');
   output.push(scope);
 }
 if(window.phase==='holdout'&&(!output.some(g=>g.totals?.markedTrue)||output.some(g=>g.totals?.markedFalse)||protectedSame!==18))throw Error('review-only safety gate failed');
 output.push({name:'protected',tested:protectedTested,same:protectedSame});
 return output;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
