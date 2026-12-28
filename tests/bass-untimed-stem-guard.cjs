/* Offline synthetic regression: adjacent untimed fragments and shared-stem proposal guard.
 * Run: node tests/bass-untimed-stem-guard.cjs [--holdout]
 * Actual source blobs, fixed seeds, isolated VM. Only pure AIHelp functions run.
 * No external assets, network, paid calls, learned answers, or app execution.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),{createCanvas,Path2D,loadImage,GlobalFonts}=require('@napi-rs/canvas');
const crypto=require('node:crypto');
if(!GlobalFonts.has('Open Sans')||!GlobalFonts.has('Noto Sans'))throw Error('independent holdout font unavailable');
const hashes={'score-v3.js':'3a9488644a779c56343fda8c846ded23365dc4a2','score-v4.js':'8b84f6614f014e09eb604e4b0f3956dfd27006ad','tabscan.js':'d6e58a93b02ec49062abac2a9f9536de3f3f8dbd','tabgp.js':'d4e48c387c4f5ae18395c97227d21da440ba0298','tests/synth.js':'1c3847761d089db7319a677b2edc7d6b54086b3b'};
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
   const oldBarBlock="      /* REVIEW_SHARED_BASS_STEM_BAR_BEGIN\n         기존 검수 마디에만 기둥 충돌 이유와 박 번호를 보탠다.\n         기존 flexible(자동 길이 보정 허용 범위), 우선순위·호출 수는 늘리지 않는다. */\n      if(at.review && b.sG===14){\n        const staff=models[b.mi]?.staves?.find(s=>s.top===b.sTop), stems=staff?.rhythm?.stems||[], sharedStemPairs=[];\n        if(staff?.lines?.length===4)for(let i=0;i+1<b.evs.length;i++){\n          const a=b.evs[i],z=b.evs[i+1],st=a.reviewStem,dx=z.x-a.x;\n          if(!st||z.reviewStem!==st||!a.timed||!z.timed||a.notes.length!==1||z.notes.length!==1||\n            a.notes[0].string!==z.notes[0].string||dx<b.sG*.55||dx>b.sG*.95||st.x<=a.x||st.x>=z.x||\n            stems.filter(t=>t.x>=a.x-b.sG*.12&&t.x<=z.x+b.sG*.12).length!==1)continue;\n          sharedStemPairs.push([i,i+1]);\n        }\n        if(sharedStemPairs.length){reasons.push('shared-rhythm-stem');at.review.sharedStemPairs=sharedStemPairs;}\n      }\n      /* REVIEW_SHARED_BASS_STEM_BAR_END */";
   const baseline=source.replace(/^          \/\* REVIEW_ADJACENT_UNTIMED_BASS_BEGIN[\s\S]*?\/\* REVIEW_ADJACENT_UNTIMED_BASS_END \*\/\n/m,'').replace(/^      \/\* REVIEW_SHARED_BASS_STEM_BAR_BEGIN[\s\S]*?\/\* REVIEW_SHARED_BASS_STEM_BAR_END \*\//m,()=>oldBarBlock).replace("engine: '4.4.136'","engine: '4.4.135'");
   if(hash(baseline)!=='a88035d1222741560065ceb5556788399915b2d2')throw Error('prior TabScan blob mismatch');
   const instrument=s=>{
     const a='const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;';
     if(s.split(a).length!==2)throw Error('raw trace anchor');
     return s.replace(a,'root.__rawBars.push(structuredClone({events:b.evs,left:b.x0,right:b.edge,top:b.sTop,gap:b.sG}));'+a);
   };
   vm.runInContext(instrument(baseline),ctx,{filename:'tabscan-baseline.js'});ctx.baselineTab=ctx.TabScan;
   source=instrument(source);
 }
 vm.runInContext(source,ctx,{filename:f});
}
function hash(s){const b=Buffer.from(s);return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
const aiSource=fs.readFileSync(path.resolve(__dirname,'../aihelp.js'),'utf8');
if(hash(aiSource)!=='4bbfec69b49736fcdab52d9b629f6d23790311ea')throw Error('AIHelp blob mismatch');
const aiBase=aiSource.replace(/^    \/\* REVIEW_STEM_CONFLICT_GUARD_BEGIN[\s\S]*?\/\* REVIEW_STEM_CONFLICT_GUARD_END \*\/\n/m,'');
if(hash(aiBase)!=='423ab8b0671c089b72651c0ed68edb83714c1b5f')throw Error('AIHelp baseline blob mismatch');
function pureAI(s,name){
 const selectorStart=s.indexOf('function musicNotes('),selectorEnd=s.indexOf('  // 인쇄된 코드/빠르기 후보만 수집.',selectorStart);
 const applyStart=s.indexOf('function applyMeasureProposal('),applyEnd=s.indexOf('  async function reviewMeasures(',applyStart);
 const unit=s.match(/const REVIEW_UNITS = new Set\([^\n]+;/)?.[0];
 if(!unit||selectorStart<0||selectorEnd<=selectorStart||applyStart<0||applyEnd<=applyStart)throw Error('pure AI anchors');
 vm.runInContext('globalThis.'+name+'=(()=>{'+unit+';const gptLast=[];'+s.slice(selectorStart,selectorEnd)+s.slice(applyStart,applyEnd)+';return {select:measureCandidates,apply:(it,a)=>{gptLast.length=0;const applied=applyMeasureProposal(it,a);return {applied,undo:gptLast.length,bar:it.bar};}};})();',ctx,{filename:name+'.js'});
}
pureAI(aiBase,'oldAI');pureAI(aiSource,'newAI');
const result=vm.runInContext(`(async()=>{
 const values=['10','16','18','13','18','16','10','18','16','10','13','10','16','18','11','12'];
 const plan=window.phase==='holdout'?[
 {name:'parens',seed:29618003,n:6,keep:true,q:55,target:true,values,font:'Arial'},
 {name:'compressed-parens',seed:29629103,n:3,keep:true,q:44,target:true,values:['10','18','16','10','13','11','12','15'],font:'Arial'},
 {name:'continuous',seed:29640203,n:2,keep:true,q:55,target:true,values,font:'Arial'},
 {name:'dense',seed:29651303,n:4,keep:true,q:55,target:false,font:'Arial'},
 {name:'open-sans-parens',seed:29662403,n:1,keep:true,q:65,target:true,values,font:'Open Sans'},
 {name:'noto-sans-parens',seed:29673503,n:1,keep:true,q:55,target:true,values,font:'Noto Sans'},
 {name:'clean',seed:29684603,n:2,keep:false,q:80,target:true,values,font:'Arial'}
 ]:[
 {name:'prior-parens',seed:28884603,n:3,keep:true,q:55,target:true,values,font:'Arial'},
 {name:'prior-continuous',seed:28818003,n:2,keep:true,q:55,target:true,values,font:'Arial'},
 {name:'prior-dense',seed:28873503,n:1,keep:true,q:55,target:false,font:'Arial'}
 ];
 const noteSig=e=>!e.notes.length?'rest':e.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+');
 const truthSig=e=>!e.notes.length?'rest':e.notes.map(n=>(3-n.line)+':'+n.v).sort().join('+');
 const newReason='adjacent-untimed-stem',oldReason='shared-rhythm-stem',flags=['verified','ownerConfirmed','ai','gptAccepted','learned','taught','tied','ghost','paren'];
 function strip(tab){const copy=structuredClone(tab);for(const b of copy.bars)if(b.at?.review?.adjacentUntimedStemPairs){delete b.at.review.adjacentUntimedStemPairs;b.at.review.reasons=b.at.review.reasons.filter(r=>r!==newReason);}return copy;}
 function convert(engine,m){window.__rawBars=[];const t=performance.now(),tab=engine.toTab([structuredClone(m)],{});return {tab,ms:performance.now()-t,raw:structuredClone(window.__rawBars)};}
 function selectorSig(q){return q.map(x=>({identity:x.identity,priority:x.priority,signature:x.signature,flexible:x.flexible,untouched:x.untouched,reasons:x.reasons.filter(r=>r!==newReason)}));}
 const allowed=[1,2,3,4,6,8,12,16];
 // Find a syntactically valid alternative proposal, not an AI output and not a known answer.
 function possible(it){
  if(!it.untouched||!it.flexible.length)return null;
  const u=it.signature.map(x=>x.units),flex=new Set(it.flexible),cache=new Map();
  function visit(i,left,changed){
   if(i===u.length)return left===0&&changed?[]:null;
   if(left<0)return null;
   const key=[i,left,changed].join(':');if(cache.has(key))return cache.get(key);
   const opts=flex.has(i)?[u[i],...allowed.filter(x=>x!==u[i])]:[u[i]];
   for(const v of opts){if(!allowed.includes(v))continue;const y=visit(i+1,left-v,changed||v!==u[i]);if(y){const r=[v,...y];cache.set(key,r);return r;}}
   cache.set(key,null);return null;
  }
  const units=visit(0,it.expected,false);return units?{sure:true,noStructuralChange:true,units}:null;
 }
 function apply(api,it,a){const q=structuredClone({bar:it.bar,signature:it.signature,expected:it.expected,untouched:it.untouched,flexible:it.flexible,reasons:it.reasons});const before=JSON.stringify(q.bar);const r=api.apply(q,a);return {...r,changed:before!==JSON.stringify(r.bar)};}
 let protectedTested=0,protectedSame=0;
 function inspect(c,truth){
  const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),recognitionMs=performance.now()-t,base=convert(baselineTab,m),trial=convert(TabScan,m);
  if(JSON.stringify(base.tab)!==JSON.stringify(strip(trial.tab)))throw Error('non-review payload changed');
  if(trial.tab.bars.length!==truth.bars.length||trial.raw.length!==trial.tab.bars.length)throw Error('bar count mismatch');
  const oq=oldAI.select(base.tab,[m],[c]),nq=newAI.select(trial.tab,[m],[c]);
  if(JSON.stringify(selectorSig(oq))!==JSON.stringify(selectorSig(nq)))throw Error('review selection/priority/flexible changed');
  const res={recognitionMs,baseMs:base.ms,trialMs:trial.ms,unchanged:1,reviewQueueSame:1,baseQueue:oq.length,trialQueue:nq.length,truth:0,pitch:0,rawDuration:0,finalDuration:0,combined:0,extra:0,missing:0,oldMarkers:0,newMarkers:0,newTrue:0,newDistinct:0,newUnresolved:0,markedBars:0,oldNoProposal:0,newNoProposal:0,oldWouldApply:0,newWouldApply:0,blockedOldShared:0,blockedNewUntimed:0,unmarkedApplySame:0,nonconflictValid:0,suspects:[]};
  for(let q=0;q<oq.length;q++){
   const o=oq[q],n=nq[q],proposal=possible(o),oldConflict=n.reasons.includes(oldReason),newConflict=n.reasons.includes(newReason),conflict=oldConflict||newConflict;
   if(!proposal){if(oldConflict)res.oldNoProposal++;if(newConflict)res.newNoProposal++;continue;}
   const a=apply(oldAI,o,proposal),b=apply(newAI,n,proposal);
   if(conflict){
    if(b.applied||b.changed||b.undo)throw Error('structural ambiguity applied');
    if(a.applied){if(!a.changed||!a.undo)throw Error('baseline proposal no effect');res.oldWouldApply++;if(oldConflict)res.blockedOldShared++;if(newConflict)res.blockedNewUntimed++;}
   }else{
    const clean=structuredClone(b.bar);if(JSON.stringify(a.bar)!==JSON.stringify(clean)||a.applied!==b.applied||a.undo!==b.undo||a.changed!==b.changed)throw Error('non-conflict proposal behavior changed');
    res.unmarkedApplySame++;if(a.applied)res.nonconflictValid++;
   }
   if(conflict&&b.applied)res.newWouldApply++;
  }
  const G=truth.gap;
  for(let bi=0;bi<truth.bars.length;bi++){
   const T=truth.bars[bi],R=trial.raw[bi].events,O=trial.tab.bars[bi].beats,markers=trial.tab.bars[bi].at?.review?.adjacentUntimedStemPairs||[];
   res.oldMarkers+=trial.tab.bars[bi].at?.review?.sharedStemPairs?.length||0;res.newMarkers+=markers.length;if(markers.length)res.markedBars++;
   if(R.length!==O.length)throw Error('event count mismatch');
   const pairs=[],mt=new Map(),mr=new Set();
   for(let ti=0;ti<T.length;ti++)for(let ri=0;ri<R.length;ri++){const d=Math.abs(T[ti].x-R[ri].x);if(d<=G*.85)pairs.push({ti,ri,d});}
   for(const {ti,ri} of pairs.sort((a,b)=>a.d-b.d||a.ti-b.ti||a.ri-b.ri))if(!mt.has(ti)&&!mr.has(ri)){mt.set(ti,ri);mr.add(ri);}
   res.truth+=T.length;res.extra+=R.length-mr.size;res.missing+=T.length-mt.size;
   for(let ti=0;ti<T.length;ti++){const ri=mt.get(ti);if(ri===undefined)continue;const want=T[ti],r=R[ri],o=O[ri],p=noteSig(r)===truthSig(want),d=o.units===want.units;if(p)res.pitch++;if(r.units===want.units)res.rawDuration++;if(d)res.finalDuration++;if(p&&d)res.combined++;}
   const near=e=>T.map((t,i)=>({t,i,d:Math.abs(t.x-e.x)})).filter(x=>x.d<=G*.85).sort((a,b)=>a.d-b.d||a.i-b.i)[0];
   for(const [i,j] of markers){
    const a=R[i],b=R[j],ta=near(a),tb=near(b),same=!!(ta&&tb&&ta.i===tb.i&&ta.t.notes.length===1&&/^\\d{2}$/.test(ta.t.notes[0].v)&&3-ta.t.notes[0].line===a.notes[0].string);
    const distinct=!!(ta&&tb&&ta.i!==tb.i);
    if(same)res.newTrue++;else if(distinct)res.newDistinct++;else res.newUnresolved++;
    res.suspects.push({bar:bi,classification:same?'split':distinct?'distinct':'unresolved',labels:[noteSig(a),noteSig(b)],truth:[ta?truthSig(ta.t):null,tb?truthSig(tb.t):null],timed:[a.timed,b.timed]});
    if(same&&!protectedTested){
     const row=truth.top+(3-a.notes[0].string)*G;
     for(const e of [a,b])for(const flag of flags){
      const model=structuredClone(m),d=model.digits.find(d=>Math.abs(d.x-e.x)<.01&&Math.abs(d.y-row)<=G*.3&&!d.reject&&!d.ignored&&!d.merged);
      if(!d)throw Error('protect digit not found');d[flag]=true;
      const was=convert(baselineTab,model),now=convert(TabScan,model);protectedTested++;
      if(JSON.stringify(was.tab)!==JSON.stringify(strip(now.tab)))throw Error('protected notes changed');
      const mark=now.tab.bars[bi].at?.review?.adjacentUntimedStemPairs||[],r=now.raw[bi].events;
      if(mark.some(([k,l])=>r[k].x===a.x&&r[l].x===b.x))throw Error('protected pair kept: '+flag);
      protectedSame++;
     }
    }
   }
  }
  return res;
 }
 const output=[];
 for(const p of plan){const group={name:p.name,images:p.n,totals:{},suspects:[]};
  for(let k=0;k<p.n;k++){
   const ghost=p.name.includes('parens')?k%3+1:0,dense=p.name.includes('dense')?k+1:0,seed=p.seed+k*4253;
   const q=SynthTab.makeBass(seed,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:p.font,keepDigitLine:p.keep,target:p.target,targetValues:p.values,offset:k,dense,ghost}),c=await jpeg(q.canvas,p.q),r=inspect(c,q.truth);
   for(const [key,v] of Object.entries(r))if(typeof v==='number')group.totals[key]=(group.totals[key]||0)+v;
   group.suspects.push(...r.suspects.map(s=>({...s,seed})));
  }output.push(group);
 }
 // Pure actual gate functions on exact mock inputs: accepted durations, structural risks and stale data.
 const bar={beats:[{units:2,notes:[{string:0,fret:3,pitch:31}]},{units:2,notes:[{string:0,fret:5,pitch:33}]}]};
 const signature=bar.beats.map(x=>({units:x.units,rest:false,notes:musicNotesForTest(x)}));
 function musicNotesForTest(x){return x.notes.map(n=>({string:n.string,fret:n.fret,pitch:n.pitch,tie:false,dead:false}));}
 const it={bar,signature,expected:8,untouched:true,flexible:[0,1],reasons:['meter-mismatch']},valid={sure:true,noStructuralChange:true,units:[4,4]};
 const cases=[
 ['valid',{},valid,true,true],
 ['old-shared',{reasons:[oldReason]},valid,true,false],
 ['new-untimed',{reasons:[newReason]},valid,true,false],
 ['inferred-rest',{reasons:['inferred-rest']},valid,false,false],
 ['inferred-tie',{reasons:['inferred-tie']},valid,false,false],
 ['structure',{}, {...valid,noStructuralChange:false},false,false],
 ['sum',{}, {...valid,units:[2,4]},false,false],
 ['fixed-position',{flexible:[1]},valid,false,false],
 ['stale',{signature:[{...signature[0],units:1},signature[1]]},valid,false,false]
 ];
 const gate={name:'direct-gate',cases:0,passed:0};
 for(const [name,override,proposal,wantOld,wantNew] of cases){const x={...it,...override},a=apply(oldAI,x,proposal),b=apply(newAI,x,proposal);gate.cases++;if(a.applied!==wantOld||b.applied!==wantNew||a.changed!==wantOld||b.changed!==wantNew||(!wantNew&&b.undo))throw Error('direct gate '+name);gate.passed++;}
 output.push(gate,{name:'protected',tested:protectedTested,same:protectedSame});
 if(window.phase==='holdout'){
  const scope={name:'scope',images:4,unchanged:0,markers:0};
  for(let k=0;k<4;k++){
   const q=k===3?SynthTab.makeTab(29695703+k*4253,{gap:14}):SynthTab.makeBass(29695703+k*4253,{gap:[12,16,20][k],width:1400,restRate:.2,xRate:.1,keepDigitLine:true,target:true,targetValues:['10','11','12']});
   const c=await jpeg(q.canvas,70),m=ScoreV4.analyze(c,{first:true}),a=convert(baselineTab,m),b=convert(TabScan,m);
   scope.markers+=b.tab.bars.reduce((n,z)=>n+(z.at?.review?.adjacentUntimedStemPairs?.length||0),0);
   if(JSON.stringify(a.tab)===JSON.stringify(b.tab))scope.unchanged++;
  }
  output.push(scope);
  const sum=key=>output.reduce((n,g)=>n+(g.totals?.[key]||0),0);
  if(scope.markers||scope.unchanged!==scope.images||protectedSame!==18||!sum('newMarkers')||
    sum('newTrue')!==sum('newMarkers')||sum('newDistinct')||sum('newUnresolved')||
    !sum('oldWouldApply')||sum('newWouldApply')||!sum('nonconflictValid'))throw Error('holdout safety gate');
  output.push({name:'holdout-gate',passed:true});
 }
 return output;
})()`,ctx,{timeout:180000});
result.then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
