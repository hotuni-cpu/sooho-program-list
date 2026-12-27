#!/usr/bin/env node
// Usage: node tools/proof-learn-report.cjs <private directory of R2 proof-learn-v1-*.json>
// Read-only. Never print source hashes or raw record contents. AI verification is not human truth.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=process.argv[2];if(!dir)throw Error('Provide private directory of authorized R2 downloads');
const rank={'candidate':0,'local-agreement':1,'ai-verified':2};
// Same closed schema as worker/sound-worker.js. Validate an entire file before contributing any rows.
const proofTopics=new Set(['same','general','fret','rhythm','rest','effect','detail']);
const proofModes=new Set(['engine','direct','smart','fast','device']);
const proofNum=n=>Number.isInteger(n)&&n>=0&&n<=1000000;
const proofExact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const proofFeatures=v=>v===null||(Array.isArray(v)&&v.length===8&&v.every(proofNum));
function proofValid(r){
  if(r?.v!==1)return false;
  if(r.kind==='history'){
    return proofExact(r,['v','kind','shapes','methods','totals','counts'])&&r.shapes&&typeof r.shapes==='object'&&!Array.isArray(r.shapes)&&
      Object.entries(r.shapes).length<=448&&Object.entries(r.shapes).every(([k,v])=>/^[01]{6}:(same|general|fret|rhythm|rest|effect|detail)$/.test(k)&&proofNum(v))&&
      Array.isArray(r.methods)&&r.methods.length<=70&&r.methods.every(m=>Array.isArray(m)&&m.length===4&&proofTopics.has(m[0])&&Number.isInteger(m[1])&&m[1]>=0&&m[1]<10&&m.slice(2).every(proofNum))&&
      Array.isArray(r.totals)&&r.totals.length===7&&r.totals.every(proofNum)&&Array.isArray(r.counts)&&r.counts.length===3&&r.counts.every(proofNum);
  }
  return r.kind==='bars'&&proofExact(r,['v','kind','mode','source','total','bars'])&&proofModes.has(r.mode)&&typeof r.source==='string'&&/^[a-f0-9]{64}$/.test(r.source)&&
    Number.isInteger(r.total)&&r.total>0&&r.total<=1000000&&Array.isArray(r.bars)&&r.bars.length>0&&r.bars.length<=96&&new Set(r.bars.map(b=>b?.i)).size===r.bars.length&&
    r.bars.every(b=>(proofExact(b,['i','before','after','firstAI','quality','focus','error','methods'])||(proofExact(b,['i','before','after','firstAI','quality','focus','error','methods','aiFocus'])&&proofTopics.has(b.aiFocus)))&&Number.isInteger(b.i)&&b.i>=0&&b.i<r.total&&
      b.before!==null&&b.after!==null&&proofFeatures(b.before)&&proofFeatures(b.after)&&proofFeatures(b.firstAI)&&
      ['candidate','local-agreement','ai-verified'].includes(b.quality)&&(r.mode!=='device'||b.quality==='candidate')&&
      proofTopics.has(b.focus)&&proofTopics.has(b.error)&&Array.isArray(b.methods)&&b.methods.length<=30&&
      b.methods.every(m=>Array.isArray(m)&&m.length===4&&Number.isInteger(m[0])&&m[0]>=0&&m[0]<30&&m.slice(1).every(proofNum))&&new Set(b.methods.map(m=>m[0])).size===b.methods.length);
}
const groups=new Map(),historical=new Set();let invalid=0,files=0;
for(const file of fs.readdirSync(dir)){
  const m=/^proof-learn-v1-([a-f0-9]{64})\.json$/.exec(file);if(!m)continue;
  try{
    const location=path.join(dir,file),stat=fs.lstatSync(location);
    if(!stat.isFile()||stat.size<1||stat.size>128*1024)throw Error('file/size');
    const raw=fs.readFileSync(location);if(!raw.length||raw.length>128*1024||crypto.createHash('sha256').update(raw).digest('hex')!==m[1])throw Error('hash/size');
    const r=JSON.parse(raw);if(!proofValid(r))throw Error('schema');
    if(r.kind==='history'){historical.add(m[1]);files++;continue;}
    for(const b of r.bars){
      const k=[r.source,r.mode,b.i].join(':'),old=groups.get(k);
      // Equal-ranked but contradictory first-AI drafts or audit judgments also conflict.
      const sig=JSON.stringify([b.focus,b.after,b.before,b.firstAI,b.firstAI===null?null:b.aiFocus??null,b.error]);
      if(!old){groups.set(k,{source:r.source,mode:r.mode,bar:b,signatures:new Set([sig]),methods:new Map(b.methods.map(x=>[x[0],x.slice(1)]))});continue;}
      for(const [m,...counts] of b.methods){const a=old.methods.get(m)||[0,0,0];old.methods.set(m,a.map((x,i)=>Math.max(x,counts[i]||0)));}
      if(rank[b.quality]>rank[old.bar.quality]){old.bar=b;old.signatures=new Set([sig]);}
      else if(rank[b.quality]===rank[old.bar.quality])old.signatures.add(sig);
    }
    files++;
  }catch(_){invalid++;}
}
const modes={},independent=new Set();
for(const g of groups.values()){
  const m=modes[g.mode]??={candidate:0,'local-agreement':0,'ai-verified':0,conflicting:0,focus:{},aiInitialFocus:{},auditErrors:{},featureComparisons:{},methods:{},independentSources:0,_source:new Set()};
  m._source.add(g.source);independent.add(g.source);
  if(g.signatures.size>1){m.conflicting++;continue;}
  m[g.bar.quality]++;
  // These are aggregate feature vectors, not note-for-note agreement or truth.
  const compare=m.featureComparisons[g.bar.quality]??={beforeToFinal:{same:0,changed:0},firstAIToFinal:{same:0,changed:0,absent:0}};
  const same=(a,b)=>a.every((v,i)=>v===b[i]);
  compare.beforeToFinal[same(g.bar.before,g.bar.after)?'same':'changed']++;
  if(g.bar.firstAI===null)compare.firstAIToFinal.absent++;
  else compare.firstAIToFinal[same(g.bar.firstAI,g.bar.after)?'same':'changed']++;
  if(g.bar.quality==='ai-verified'){
    m.focus[g.bar.focus]=(m.focus[g.bar.focus]||0)+1;
    if(g.bar.firstAI&&g.bar.aiFocus)m.aiInitialFocus[g.bar.aiFocus]=(m.aiInitialFocus[g.bar.aiFocus]||0)+1;
  }
  if(g.bar.error&&g.bar.error!=='same')m.auditErrors[g.bar.error]=(m.auditErrors[g.bar.error]||0)+1;
  for(const [method,counts] of g.methods){const a=m.methods[method]??=[0,0,0];counts.forEach((n,i)=>a[i]+=n);}
}
for(const m of Object.values(modes)){m.independentSources=m._source.size;delete m._source;}
console.log(JSON.stringify({files,invalid,historicalSnapshots:historical.size,independentSources:independent.size,modes,
  note:'AI verified ≠ human confirmed; historical snapshots may overlap, never sum as independent samples; methods are per-source/mode/bar observations (componentwise maxima across retries), not ground truth; feature comparisons are only vector equality, not musical agreement; equal-rank conflicts, including first-AI/audit differences, are excluded from counts.'},null,2));
