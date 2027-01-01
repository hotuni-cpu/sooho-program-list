/* Offline viewer-side R2 verdict linkage regression.
 * Only artificial records, fake GETs and in-memory browser storage.
 * node tests/music-study-viewer-verdict-holdout.cjs [previous-aihelp.js]
 */
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createHash,webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const fp=n=>'f100-'+n.toString(16).padStart(256,'0');
const sha=n=>'sha256:'+n.toString(16).padStart(64,'0');
const image='data:image/png;base64,AA==',other='data:image/png;base64,AQ==';
const date=1798762800000,doc=(kind,t,data)=>({v:1,kind,t,data});
function fixture(){
 const docs=new Map(),rows=[],cases=new Map();
 const put=o=>{const id=hash(o);docs.set(o.kind+'/'+id,o);return id;};
 const anchor=n=>({type:'digit',fp:fp(n),x:.4,y:.5,source:image,sourceHash:sha(n),measure:3,originalMeasure:3,partKind:'tab',partIndex:0});
 const cand=(name,entries,patch={})=>put(doc('candidate',date,{kind:'measure-pending',title:name,answers:entries,...patch}));
 const add=(name,d,parent,expected,claim,patch={})=>{
   const data={kind:'owner-verdict',origin:'private-lab',title:'fixture',category:'objective',confirmed:true,value:'7',engineGuess:'4',t:date+cases.size+1,parentKind:'candidate',parent,...d};
   const o={...doc('verdict',data.t,data),...patch},id=put(o);
   cases.set(name,{id,expected,data,parent});
   rows.push({id,at:new Date(date).toISOString(),parent:data.parent,parentKind:data.parentKind,...claim});
   return id;
 };
 const common=cand('fixture',[anchor(1),anchor(2),anchor(3),anchor(4),anchor(5),anchor(6),anchor(7),anchor(8)]);
 const parentWrong=cand('other',[anchor(9)]);
 const malformed=cand('fixture',[anchor(10),null]);
 const owner=put(doc('owner',date,{type:'sync',song:'fixture',after:{},confirmed:true}));
 const delayedDoc=doc('candidate',date,{kind:'measure-pending',title:'fixture',answers:[anchor(11)]});
 const delayed=hash(delayedDoc);
 add('correct-1',anchor(1),common,'objective');
 add('wrong-index',anchor(3),common,null,{parent:parentWrong});
 const conflict=add('conflicting-index',anchor(4),common,null);
 add('body-parent-location',{...anchor(5),x:.8},common,null);
 add('body-parent-image',{...anchor(6),source:other},common,null);
 add('body-parent-title',anchor(9),parentWrong,null);
 add('invalid-candidate-array',anchor(10),malformed,null);
 add('missing-parent',anchor(11),delayed,null);
 add('missing-proof',{...anchor(12),sourceHash:null},common,null);
 add('missing-anchor',{...anchor(13),fp:null,x:null},common,null);
 add('invalid-fret',{...anchor(7),value:'99'},common,null);
 add('untyped-objective',{...anchor(14),parent:null,parentKind:null},null,null);
 add('preference',{...anchor(15),category:'preference',value:'personal-choice',parentKind:'owner',type:'sync'},owner,'preference');
 add('legacy-preference',{...anchor(16),category:'preference',value:'legacy-choice',parentKind:null},null,'preference');
 add('uncertain',{...anchor(8),category:'uncertain',confirmed:false,value:''},common,'uncertain');
 const correct=add('correct-2',anchor(2),common,'objective');
 // Exact retry on the later index page + conflicting retry across pages.
 rows.push({...rows.find(r=>r.id===correct)},{...rows.find(r=>r.id===conflict),parent:parentWrong});
 return {docs,rows,cases,delayedDoc,delayed,common,correct,conflict};
}
async function run(code,fx,options={}){
 const mem=new Map([['sooho.shKey','fixture-admin']]),requests=[],timers=[],events={};
 const localStorage={get length(){return mem.size;},key:i=>[...mem.keys()][i],getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
 const ctx=vm.createContext({console,localStorage,crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},
  setTimeout:(fn,ms)=>{timers.push(ms);return timers.length},clearTimeout(){},addEventListener:(n,fn)=>{(events[n]??=[]).push(fn)},
  SoohoR2:{db:async()=>({}),user:async()=>({isOwner:async()=>true,id:async()=> 'fixture'})},
  __soohoBusy:()=>!!options.busy,
  fetch:async(url,opt)=>{
   assert.equal(opt.method,'GET');assert.equal(opt.headers.Authorization,'Bearer fixture-admin');
   const u=new URL(url);assert.equal(u.origin,'https://sooho-sound.hotuni.workers.dev');
   const key=u.pathname.slice('/study/'.length);requests.push(key);
   if(key==='verdict'){
    const n=u.searchParams.get('cursor')?14:0;return {ok:true,json:async()=>({items:fx.rows.slice(n,n?undefined:14),cursor:n?null:'page2'})};
   }
   if(options.switchOn===key)mem.set('sooho.shKey','different-account');
   const o=fx.docs.get(key);
   if(!o)return {ok:false,status:404};
   return {ok:true,json:async()=>structuredClone(o)};
  }});
 vm.runInContext(read('music-study.js'),ctx);
 const anchor='  root.AIHelp = { ';
 assert.equal(code.split(anchor).length,2);
 vm.runInContext(code.replace(anchor,'  root.__pullStudy=pullStudy; root.__studyStatus=()=>studyStatus;\n'+anchor),ctx);
 await ctx.AIHelp.init();
 const local=()=>JSON.parse(mem.get('sooho.gpt.private-export.v1')||'[]');
 const seen=()=>[...mem].filter(([k])=>k.startsWith('sooho.study.received.')).flatMap(([,v])=>JSON.parse(v));
 const summary=()=>JSON.parse(JSON.stringify(ctx.AIHelp.ownerLearningSummary()));
 const once=()=>ctx.__pullStudy();
 return {mem,requests,timers,ctx,local,seen,summary,once};
}
const status=(r,fx)=>Object.fromEntries([...fx.cases].map(([name,c])=>{
 const v=r.local().find(x=>x.verdictId===c.id);
 return [name,v?v.category:null];
}));
(async()=>{
 const fx=fixture(),beforePath=process.argv[2],after=await run(read('aihelp.js'),fx);
 let before=null,beforeMs=null;
 if(beforePath){
   const base=await run(fs.readFileSync(beforePath,'utf8'),fixture());
   const t=performance.now();await base.once();beforeMs=performance.now()-t;
   before={status:status(base,fx),count:base.local().length,seen:base.seen().length,requests:base.requests.length,summary:base.summary()};
 }
 const start=performance.now();await after.once();const ms=performance.now()-start;
 const first=status(after,fx),expected=Object.fromEntries([...fx.cases].map(([k,c])=>[k,c.expected]));
 assert.deepEqual(first,expected);
 assert.equal(after.local().length,5);assert.equal(after.seen().length,5);
 assert(!after.requests.includes('verdict/'+fx.conflict),'conflict must not fetch body');
 assert.equal(after.requests.filter(x=>x==='candidate/'+fx.common).length,1,'parent hash read once');
 assert.equal(after.summary().counts.objective,2);assert.equal(after.summary().counts.preference,2);
 assert.equal(after.summary().counts.uncertain,1);
 assert.equal(after.summary().objectiveCandidates.length,1);
 assert.equal(after.summary().objectiveCandidates[0].examples,2);
 assert.equal(after.summary().objectiveCandidates[0].distinctPages,2);
 assert.match(after.ctx.__studyStatus(),/보류 11건/);
 assert(!after.timers.includes(15000),'must not schedule verdict retry');
 const initialSummary=after.summary();
 const firstCounts={local:after.local().length,seen:after.seen().length,requests:after.requests.length,
    verdictGets:after.requests.filter(x=>x.startsWith('verdict/')).length,parentGets:after.requests.filter(x=>x.startsWith('candidate/')).length};
 // A missing original becomes readable only on an explicit existing event.
 fx.docs.set('candidate/'+fx.delayed,fx.delayedDoc);
 await after.once();assert.equal(after.local().length,6);assert.equal(after.seen().length,6);
 assert.equal(after.local().filter(x=>x.verdictId===fx.cases.get('missing-parent').id).length,1);
 await after.once();assert.equal(after.local().length,6);assert.equal(after.seen().length,6);
 // A corrupt body is held without hiding the next normal record.
 const failureFx=fixture();
 failureFx.docs.delete('verdict/'+failureFx.cases.get('body-parent-location').id);
 const failure=await run(read('aihelp.js'),failureFx);await failure.once();
 assert.equal(failure.local().length,5);assert.equal(failure.seen().length,5);
 // Account or playback change prevents old data from being imported.
 const switched=await run(read('aihelp.js'),fixture(),{switchOn:'candidate/'+fx.common});
 await switched.once();assert.equal(switched.local().length,0);assert.equal(switched.seen().length,0);
 const busy=await run(read('aihelp.js'),fixture(),{busy:true});await busy.once();
 assert.equal(busy.requests.length,0);assert.equal(busy.local().length,0);
 // No failed group of 16 can monopolize the next explicit event.
 const backlog=fixture();
 const valid=backlog.rows.find(r=>r.id===backlog.correct);
 backlog.rows=Array.from({length:20},(_,i)=>{
   const o=doc('verdict',date+i,{kind:'owner-verdict',t:date+i,title:'blocked',type:'digit',category:'objective',confirmed:true,value:'7',source:null,parent:null,parentKind:null});
   const id=hash(o);backlog.docs.set('verdict/'+id,o);return{id,at:new Date(date).toISOString()};
 }).concat(valid);
 const rotating=await run(read('aihelp.js'),backlog);
 await Promise.all([rotating.once(),rotating.once()]);assert.equal(rotating.requests.filter(x=>x.startsWith('verdict/')).length,16);
 assert.equal(rotating.local().length,0);await rotating.once();
 assert.equal(rotating.local().length,1);assert.equal(rotating.seen().length,1);assert(!rotating.timers.includes(15000));
 const fit=s=>Object.keys(expected).filter(k=>s[k]===expected[k]).length;
 console.log(JSON.stringify({cases:fx.cases.size,before:before&&{...before,expected:fit(before.status),ms:beforeMs},
  after:{status:first,expected:fit(first),...firstCounts,summary:initialSummary,ms},
  followup:{recovered:1,duplicateFinal:after.local().length,corruptContinued:failure.local().length,switched:switched.local().length,busyGets:busy.requests.length,backlogRecovered:rotating.local().length}},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
