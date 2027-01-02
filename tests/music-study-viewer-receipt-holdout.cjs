/* Offline viewer import receipt: private history and owner summary readback.
 * Synthetic data only, real client and AIHelp in VM; no network or AI calls.
 * node tests/music-study-viewer-receipt-holdout.cjs [previous-aihelp.js]
 */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createHash,webcrypto}=require('node:crypto');
const read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const rawKey='sooho.gpt.private-export.v1',summaryKey='sooho.gpt.owner-edits.v1',prefix='sooho.study.received.';
const now=1798859100000,source='data:image/png;base64,AQID',sourceHash='sha256:'+'c'.repeat(64);
const fp='f203-'+'a'.repeat(256);
const envelope=(kind,t,data)=>({v:1,kind,t,data});
function fixture(){
 const anchor={type:'digit',fp,x:.32,y:.65,measure:2,originalMeasure:3,partKind:'tab',partIndex:1,source,sourceHash};
 const parent=envelope('candidate',now,{kind:'measure-pending',title:'synthetic-only',answers:[anchor]});
 const p=hash(parent),judgment=envelope('verdict',now+1,{kind:'owner-verdict',origin:'private-lab',title:'synthetic-only',...anchor,t:now+1,parent:p,parentKind:'candidate',category:'objective',confirmed:true,value:'8',engineGuess:'6'});
 const id=hash(judgment);
 const reference={kind:'owner-fix',t:now-2,tag:'older protected record'};
 const row={id,at:new Date(now).toISOString(),parent:p,parentKind:'candidate'};
 return {id,row,reference,docs:new Map([['candidate/'+p,parent],['verdict/'+id,judgment]])};
}
const scenarios=[
 {name:'normal',initial:true,recovered:true},
 {name:'private-write-throws',stage:'private',mode:'throw',initial:false,recovered:true},
 {name:'private-write-discarded',stage:'private',mode:'drop',initial:false,recovered:true},
 {name:'summary-write-throws',stage:'summary',mode:'throw',initial:false,recovered:true},
 {name:'summary-write-discarded',stage:'summary',mode:'drop',initial:false,recovered:true},
 {name:'receipt-write-throws',stage:'receipt',mode:'throw',initial:false,recovered:true},
 {name:'receipt-write-discarded',stage:'receipt',mode:'drop',initial:false,recovered:true},
 {name:'full-private-cache',full:true,initial:false,recovered:false},
 {name:'conflicting-local-id',conflict:true,initial:false,recovered:false},
 {name:'newer-existing-summary',newer:true,initial:true,recovered:true}
];
async function run(code,p){
 const f=fixture(),requests=[],timers=[],flags={enabled:true},mem=new Map([['sooho.shKey','mock-admin']]);
 let secondId=null,secondRow=null;
 if(p.mixed){
  const next=structuredClone(f.docs.get('verdict/'+f.id));next.t++;next.data.t++;next.data.value='9';
  secondId=hash(next);f.docs.set('verdict/'+secondId,next);secondRow={...f.row,id:secondId};
 }
 const old=p.full?Array.from({length:100},(_,i)=>({...f.reference,t:now-i,tag:'protected-'+i})):
  p.conflict?[f.reference,{kind:'owner-verdict',verdictId:f.id,title:'conflicting local value'}]:[f.reference];
 mem.set(rawKey,JSON.stringify(old));
 const target=JSON.stringify(['synthetic-only','digit',fp,.32,.65,sourceHash]);
 if(p.newer)mem.set(summaryKey,JSON.stringify([{at:now+5,classification:'preference',example:{kind:'owner-verdict',title:'synthetic-only',type:'digit',value:'9',confirmed:true,category:'preference'},target,ref:{title:'synthetic-only',type:'digit',fp,x:.32,y:.65,proof:sourceHash}}]));
 const locals={
  get length(){return mem.size},key:i=>[...mem.keys()][i],getItem:k=>mem.get(k)??null,
  setItem(k,v){
   const stage=k===rawKey?'private':k===summaryKey?'summary':k.startsWith(prefix)?'receipt':null;
   if(flags.enabled&&p.stage&&stage===p.stage&&(!p.mixed||String(v).includes(f.id))){
    if(p.mode==='throw'){const e=Error('mock quota');e.name='QuotaExceededError';throw e;}
    return;
   }
   mem.set(k,String(v));
  },removeItem:k=>mem.delete(k)
 };
 const ctx=vm.createContext({console,localStorage:locals,crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},
  setTimeout:(fn,ms)=>{timers.push(ms);return timers.length},clearTimeout(){},addEventListener(){},
  SoohoR2:{db:async()=>({}),user:async()=>({isOwner:async()=>true,id:async()=> 'synthetic'})},
  __soohoBusy:()=>false,
  fetch:async(url,opt)=>{assert.equal(opt.method,'GET');assert.equal(opt.headers.Authorization,'Bearer mock-admin');
   const u=new URL(url);assert.equal(u.origin,'https://sooho-sound.hotuni.workers.dev');
   const k=u.pathname.slice('/study/'.length);requests.push(k);
   if(k==='verdict')return{ok:true,json:async()=>({items:secondRow?[f.row,secondRow]:[f.row],cursor:null})};
   const o=f.docs.get(k);return o?{ok:true,json:async()=>structuredClone(o)}:{ok:false,status:404};
  }});
 vm.runInContext(read('music-study.js'),ctx);
 const anchor='  root.AIHelp = { ';assert.equal(code.split(anchor).length,2);
 vm.runInContext(code.replace(anchor,'  root.__pullStudy=pullStudy; root.__studyStatus=()=>studyStatus;\n'+anchor),ctx);
 await ctx.AIHelp.init();
 const result=()=>{
  const local=JSON.parse(mem.get(rawKey)||'[]'),summary=JSON.parse(mem.get(summaryKey)||'[]');
  const seen=[...mem].filter(([k])=>k.startsWith(prefix)).flatMap(([,v])=>JSON.parse(v));
  return {receipt:seen.includes(f.id),privateCopies:local.filter(r=>r.verdictId===f.id).length,
   originalPreserved:old.every(o=>local.some(z=>JSON.stringify(o)===JSON.stringify(z))),
   actualCopy:local.some(r=>r.verdictId===f.id&&r.value==='8'&&r.parent===f.row.parent),
   secondReceipt:secondId?seen.includes(secondId):null,secondCopies:secondId?local.filter(r=>r.verdictId===secondId).length:null,latestValue:summary.find(r=>r.target===target)?.example?.value??null,
   objectiveRows:summary.filter(r=>r.classification==='objective').length,
   preferenceRows:summary.filter(r=>r.classification==='preference').length,
   gets:requests.length,held:/보류/.test(ctx.__studyStatus()),deviceHeld:Number(/기기 저장·수신 확인 보류 (\d+)건/.exec(ctx.__studyStatus())?.[1]||0)};
 };
 const t=performance.now();
 try{await ctx.__pullStudy();}catch(_){}
 const elapsed=performance.now()-t,first=result();
 flags.enabled=false;
 try{await ctx.__pullStudy();}catch(_){}
 const second=result();
 // One more existing event confirms idempotency; never fire timers.
 try{await ctx.__pullStudy();}catch(_){}
 const third=result();
 return {first,second,third,elapsed,timers:timers.filter(x=>x===15000).length};
}
(async()=>{
 const code=read('aihelp.js'),prior=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):null,rows=[];
 for(const p of scenarios){
  const old=prior?await run(prior,p):null,next=await run(code,p);
  assert.equal(next.first.receipt,p.initial,p.name);
  assert.equal(next.second.receipt,p.recovered,p.name);
  assert.equal(next.third.receipt,p.recovered,p.name);
  assert(next.first.originalPreserved&&next.second.originalPreserved&&next.third.originalPreserved,p.name);
  assert.equal(next.third.privateCopies,p.full?0:1,p.name);
  if(p.recovered){
   assert(next.third.actualCopy,p.name);
   assert.equal(next.third.objectiveRows,p.newer?0:1,p.name);
   assert.equal(next.third.preferenceRows,p.newer?1:0,p.name);
  }else assert.equal(next.third.objectiveRows,0,p.name);
  if(p.stage==='private'){assert.equal(next.first.objectiveRows,0);assert.equal(next.first.privateCopies,0);}
  if(p.stage==='summary'){assert.equal(next.first.objectiveRows,0);assert.equal(next.first.privateCopies,1);}
  if(p.stage==='receipt'){assert.equal(next.first.objectiveRows,1);assert.equal(next.first.privateCopies,1);}
  assert.equal(next.timers,0);
  assert.equal(next.first.deviceHeld,p.initial?0:1,p.name);
  rows.push({name:p.name,expected:p.initial,old,next});
 }
 // In the same page a failed write must not consume a valid following row.
 const mixed=await run(code,{name:'mixed',stage:'private',mode:'drop',mixed:true});
 assert.equal(mixed.first.receipt,false);assert.equal(mixed.first.secondReceipt,true);
 assert.equal(mixed.first.deviceHeld,1);assert.equal(mixed.second.deviceHeld,0);assert.equal(mixed.first.latestValue,'9');assert.equal(mixed.first.privateCopies,0);
 assert.equal(mixed.third.receipt,true);assert.equal(mixed.third.secondReceipt,true);
 assert.equal(mixed.third.privateCopies,1);assert.equal(mixed.third.secondCopies,1);
 assert.equal(mixed.third.latestValue,'9');assert(mixed.third.originalPreserved);
 const mixedOld=prior?await run(prior,{name:'mixed',stage:'private',mode:'drop',mixed:true}):null;
 const fits=(r,which)=>r[which]?.first.receipt===r.expected;
 console.log(JSON.stringify({cases:rows.length,before:prior?rows.filter(r=>fits(r,'old')).length:null,after:rows.filter(r=>fits(r,'next')).length,
  beforeMs:prior?rows.reduce((n,r)=>n+r.old.elapsed,0):null,afterMs:rows.reduce((n,r)=>n+r.next.elapsed,0),
  falseReceiptBefore:prior?rows.filter(r=>r.old.first.receipt&&!r.expected).length:null,falseReceiptAfter:rows.filter(r=>r.next.first.receipt&&!r.expected).length,mixed:{before:mixedOld,after:mixed},rows},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
