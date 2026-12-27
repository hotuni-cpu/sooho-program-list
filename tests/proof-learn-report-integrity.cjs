/* Purely synthetic files in an isolated temporary directory. No network or original score. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'proof-report-fixture-'));
const feature=n=>[n,n,0,0,0,0,0,0];
const bar=(i,quality='candidate',extra={})=>({i,before:feature(3),after:feature(4),firstAI:feature(2),quality,focus:'fret',error:'rhythm',methods:[[0,1,1,0]],aiFocus:'rest',...extra});
const bars=(source,mode,list)=>({v:1,kind:'bars',source:source.repeat(64),mode,total:5,bars:list});
function put(o){
 const body=JSON.stringify(o),hash=crypto.createHash('sha256').update(body).digest('hex');
 fs.writeFileSync(path.join(dir,'proof-learn-v1-'+hash+'.json'),body);
}
try{
 put(bars('a','engine',[bar(0,'ai-verified'),bar(1,'local-agreement'),bar(2)]));
 put(bars('a','engine',[bar(0,'ai-verified',{methods:[[0,2,1,1]]}),bar(3,'ai-verified')]));
 put(bars('a','engine',[bar(3,'ai-verified',{firstAI:feature(1),aiFocus:'detail'})]));
 put(bars('a','direct',[bar(0,'ai-verified',{firstAI:null})]));
 put(bars('b','engine',[bar(0),bar(1,'invalid-quality')])); // Late error must discard the entire file.
 put(bars('c','device',[bar(0,'ai-verified')])); // Device is not independently verified.
 put(bars('d','smart',[bar(0),bar(0)])); // Duplicate index within a file.
 put(bars('e','fast',[bar(0,'local-agreement',{methods:[[1,1,-1,0]]})]));
 put(bars('f','device',[bar(0)]));
 put({v:1,kind:'history',shapes:{'000000:rest':1},methods:[],totals:[0,0,0,0,0,0,0],counts:[0,0,0]});
 put({v:1,kind:'history',shapes:{'000000:rest':'invalid'},methods:[],totals:[0,0,0,0,0,0,0],counts:[0,0,0]});
 const run=tool=>JSON.parse(execFileSync(process.execPath,[tool,dir],{encoding:'utf8'}));
 const tool=process.argv[2]||path.join(__dirname,'../tools/proof-learn-report.cjs');
 if(!process.argv[2]){
   const w=fs.readFileSync(path.join(__dirname,'../worker/sound-worker.js'),'utf8'),t=fs.readFileSync(tool,'utf8');
   const validator=(s,end)=>s.slice(s.indexOf('const proofTopics'),s.indexOf(end,s.indexOf('const proofTopics'))).trim();
   assert.equal(validator(t,'const groups='),validator(w,'async function proofRoute'),'offline report schema must match Worker');
 }
 const r=run(tool),e=r.modes.engine,d=r.modes.direct,dev=r.modes.device;
 const checks=[
   r.files===6, r.invalid===5, r.historicalSnapshots===1, r.independentSources===2,
   e.candidate===1&&e['local-agreement']===1&&e['ai-verified']===1&&e.conflicting===1,
   JSON.stringify(e.methods['0'])==='[4,3,1]',
   e.aiInitialFocus.rest===1&&!Object.hasOwn(e.aiInitialFocus,'detail'),
   d['ai-verified']===1&&d.independentSources===1,
   dev.candidate===1&&dev['ai-verified']===0,
   !r.modes.smart&&!r.modes.fast,
   !JSON.stringify(r).includes('a'.repeat(64)),
   e.featureComparisons?.['ai-verified']?.beforeToFinal.changed===1,
   e.featureComparisons?.['ai-verified']?.firstAIToFinal.changed===1,
   d.featureComparisons?.['ai-verified']?.firstAIToFinal.absent===1
 ];
 console.log(JSON.stringify({passed:checks.filter(Boolean).length,total:checks.length,files:r.files,invalid:r.invalid,independentSources:r.independentSources,history:r.historicalSnapshots,engine:e,device:dev},null,2));
 assert(checks.every(Boolean),'integrity, source dedup, conflict and authority expectations');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
