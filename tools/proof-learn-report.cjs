#!/usr/bin/env node
// Usage: node tools/proof-learn-report.cjs <private directory of R2 proof-learn-v1-*.json>
// Read-only. Never print source hashes or raw record contents. AI verification is not human truth.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=process.argv[2];if(!dir)throw Error('Provide private directory of authorized R2 downloads');
const rank={'candidate':0,'local-agreement':1,'ai-verified':2};
const groups=new Map(),historical=new Set();let invalid=0,files=0;
for(const file of fs.readdirSync(dir)){
  const m=/^proof-learn-v1-([a-f0-9]{64})\.json$/.exec(file);if(!m)continue;
  try{
    const raw=fs.readFileSync(path.join(dir,file));if(crypto.createHash('sha256').update(raw).digest('hex')!==m[1])throw Error('hash');
    const r=JSON.parse(raw);if(r.v!==1)throw Error('version');
    if(r.kind==='history'){historical.add(m[1]);files++;continue;}
    if(r.kind!=='bars'||!['engine','direct','smart','fast','device'].includes(r.mode)||!/^[a-f0-9]{64}$/.test(r.source)||!Array.isArray(r.bars))throw Error('schema');
    for(const b of r.bars){
      if(!Number.isInteger(b.i)||!Object.hasOwn(rank,b.quality)||!Array.isArray(b.methods))throw Error('bar');
      const k=[r.source,r.mode,b.i].join(':'),old=groups.get(k);
      const sig=JSON.stringify([b.focus,b.after,b.before]);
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
  const m=modes[g.mode]??={candidate:0,'local-agreement':0,'ai-verified':0,conflicting:0,focus:{},aiInitialFocus:{},auditErrors:{},methods:{},independentSources:0,_source:new Set()};
  m._source.add(g.source);independent.add(g.source);
  if(g.signatures.size>1){m.conflicting++;continue;}
  m[g.bar.quality]++;
  if(g.bar.quality==='ai-verified'){
    m.focus[g.bar.focus]=(m.focus[g.bar.focus]||0)+1;
    if(g.bar.firstAI&&g.bar.aiFocus)m.aiInitialFocus[g.bar.aiFocus]=(m.aiInitialFocus[g.bar.aiFocus]||0)+1;
  }
  if(g.bar.error&&g.bar.error!=='same')m.auditErrors[g.bar.error]=(m.auditErrors[g.bar.error]||0)+1;
  for(const [method,counts] of g.methods){const a=m.methods[method]??=[0,0,0];counts.forEach((n,i)=>a[i]+=n);}
}
for(const m of Object.values(modes)){m.independentSources=m._source.size;delete m._source;}
console.log(JSON.stringify({files,invalid,historicalSnapshots:historical.size,independentSources:independent.size,modes,
  note:'AI verified ≠ human confirmed; historical snapshots may overlap, never sum as independent samples; methods are observations, not ground truth; conflicts are excluded from focus counts.'},null,2));
