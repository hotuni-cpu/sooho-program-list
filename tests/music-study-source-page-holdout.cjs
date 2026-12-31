/* Isolated regression of independent MusicRun source pages, actual client + UI.
 * Node only; artificial records, mocked GETs, no real API / R2 / account.
 * Optional argv: baseline admin HTML; print the failed baseline assertions. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createHash,webcrypto}=require('node:crypto');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):read('admin/gpt-review.html');
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const docs=new Map(),indexes=new Map(),cases=new Map();
let seq=0;
function add(kind,data,opt={}){
 const o={v:1,kind,t:++seq,data,...opt},id=hash(o);
 docs.set(kind+'/'+id,o);return id;
}
function spec(kind,data,expect='valid',mode=''){
 const id=add(kind,data,mode==='invalid-wrapper'?{t:0}:{});
 if(mode==='missing')docs.delete(kind+'/'+id);
 if(mode==='corrupt')docs.set(kind+'/'+id,{...docs.get(kind+'/'+id),data:{...data,title:'UNVERIFIED BODY'}});
 return {id,expect,meta:data.parentKind?{parent:data.parent,parentKind:data.parentKind}:{}};
}
const candidateData=i=>({kind:'pending',title:'fixture '+i,digits:[{guess:String(i),proposal:String(i+1),source:null}]});
const cand=[...Array.from({length:7},(_,i)=>spec('candidate',candidateData(i))),
 spec('candidate',candidateData(7),'held','missing'),spec('candidate',candidateData(8),'held','corrupt'),
 spec('candidate',{kind:'pending',title:'UNVERIFIED BODY',digits:[null]},'held'),
 spec('candidate',candidateData(10),'held','invalid-wrapper'),
 spec('candidate',{kind:'pending',title:'UNVERIFIED BODY',digits:[{guess:'2'},null]},'held')];
cand.splice(0,0,cand.splice(7,1)[0]); // first row fails; second page still reachable
const parent=cand.find(c=>c.expect==='valid').id;
const reviewData=i=>({parent,parentKind:'candidate',decision:'uncertain',proposal:'fixture '+i,reason:'synthetic',evidenceStatus:'ai-source-opinion'});
const rev=[spec('review',reviewData(0),'held','missing'),spec('review',reviewData(1)),
 spec('review',{...reviewData(2),decision:'unknown',reason:'UNVERIFIED BODY'},'held'),
 spec('review',reviewData(3)),spec('review',reviewData(4),'held','corrupt')];
const verdictData=i=>({kind:'owner-verdict',origin:'private-lab',title:'fixture '+i,type:'digit',value:'7',category:'preference',confirmed:true,parent,parentKind:'candidate',reason:'synthetic'});
const ver=[spec('verdict',verdictData(0),'held','missing'),spec('verdict',verdictData(1)),
 spec('verdict',{...verdictData(2),category:'unknown',title:'UNVERIFIED BODY'},'held'),
 spec('verdict',{...verdictData(3),category:'objective',source:null,parentKind:null,parent:null}),
 spec('verdict',verdictData(4),'held','invalid-wrapper')];
const long=s=>s.repeat(1100)+'-end-'+s;
const studyData=i=>({id:'fixture-study-'+i,engine:long('e'),issue:'fixture issue '+i,finding:long('f'),evidence:long('v'),next:long('n'),origin:'chatgpt-study',groundTruth:false});
const stu=[spec('study',studyData(0),'held','missing'),spec('study',studyData(1)),
 spec('study',{...studyData(2),evidence:'',issue:'UNVERIFIED BODY'},'held'),
 spec('study',studyData(3)),spec('study',studyData(4),'held','corrupt')];
for(const [kind,list] of Object.entries({candidate:cand,review:rev,verdict:ver,study:stu})){
 cases.set(kind,list);indexes.set(kind,list.map((x,i)=>({id:x.id,...x.meta,at:new Date(Date.UTC(2026,11,25-i)).toISOString()})));
}
let calls=[],timers=0,connected=true,readSwitch=false,indexFail=false,duplicate=true;
const storage=new Map();
const clientCtx=vm.createContext({crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},clearTimeout(){},setTimeout(){timers++;return 1},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 fetch:async(url,opt)=>{assert.equal(opt.method,'GET');const u=new URL(url);assert.equal(u.hostname,'sooho-sound.hotuni.workers.dev');const [, ,kind,id]=u.pathname.split('/');calls.push([kind,id??'',u.search]);
   if(id){if(readSwitch)connected=false;const o=docs.get(kind+'/'+id);return o?{ok:true,json:async()=>structuredClone(o)}:{ok:false,status:404};}
   if(indexFail)return {ok:false,status:503};
   const rows=indexes.get(kind)||[];
   if(!duplicate)return {ok:true,json:async()=>({items:rows,cursor:null})};
   return {ok:true,json:async()=>u.searchParams.has('cursor')?{items:rows.slice(2),cursor:null}:{items:rows.slice(0,3),cursor:'next-page'}};
 }});
vm.runInContext(read('music-study.js'),clientCtx);
const c=clientCtx.SoohoStudy.client({key:()=> 'synthetic-test-key',owner:()=>connected});
function lab(){
 const elements=new Map(),elem=()=>({children:[],style:{},value:'',textContent:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},setAttribute(){}});
 const el=id=>{if(!elements.has(id))elements.set(id,elem());return elements.get(id);};
 const ctx=vm.createContext({document:{createElement:elem,getElementById:el},c,console}),js=s=>vm.runInContext(s,ctx);
 js(html.split('<script>')[1].split('</script>')[0]);js('lab=c');
 const state=()=>JSON.parse(js('JSON.stringify(items.map(x=>({id:x.recordId,kind:x.recordKind,readOnly:x.readOnly,source:x.source,info:x.info,guess:x.guess,proposal:x.proposal,title:x.title,state:decisionState(x,decisions.get(x.id))})))'));
 return {js,el,state};
}
const checks=[],check=(n,ok)=>checks.push([n,!!ok]);
(async()=>{
 assert(await c.start());const initialTimers=timers;const requests={};
 for(const [kind,list] of cases){
  const current=lab(),{js,el,state}=current;el('labKind').value=kind;calls=[];
  const output=[];let correctRanges=true,statusCounts=true,uniqueFetch=true;
  for(let page=0;page<Math.ceil(list.length/8);page++){
   const before=calls.length;js('batch='+page);await js('loadRemote()');
   const rows=state(),want=list.slice(page*8,page*8+8);
   output.push(...rows);
   correctRanges&&=el('labRange').textContent===((page*8+1)+'–'+(page*8+want.length)+' / '+list.length+'건');
   const okCount=want.filter(x=>x.expect==='valid').length;
   statusCounts&&=el('labMsg').textContent.includes('본문 대조 '+okCount+'건, 보류 '+(want.length-okCount)+'건');
   const relevant=calls.slice(before).filter(x=>x[0]===kind&&x[1]).map(x=>x[1]);
   uniqueFetch&&=relevant.length===want.length&&new Set(relevant).size===want.length;
  }
  requests[kind]=calls.length;
  const good=list.filter(x=>x.expect==='valid'),held=list.filter(x=>x.expect==='held');
  check(kind+' every unique ID visible including held rows',output.length===list.length&&new Set(output.map(x=>x.id)).size===list.length&&list.every(x=>output.some(y=>x.id===y.id)));
  check(kind+' valid entries independently visible',good.every(x=>output.some(y=>x.id===y.id&&y.kind===kind&&!y.info.includes('본문 대조 실패'))));
  check(kind+' failed rows hold ID only / no source or alleged body',held.every(x=>output.some(y=>x.id===y.id&&y.kind===kind&&y.readOnly&&y.info.includes('본문 대조 실패')&&!y.source&&!y.guess&&!y.proposal)));
  check(kind+' no unverified contents shown',!JSON.stringify(output).includes('UNVERIFIED BODY'));
  check(kind+' page ranges deduplicated',correctRanges);
  check(kind+' checked vs held counts',statusCounts);
  check(kind+' each same-page ID fetched once',uniqueFetch);
  if(kind==='review'||kind==='study')check(kind+' opinion or study never editable or exported',output.length===list.length&&output.every(x=>x.readOnly)&&js('exportDecisions().records.length')===0);
  if(kind==='verdict')check('old objective without original remains held, preference distinct',output.some(x=>x.id===ver[3].id&&x.state.held&&x.state.category==='uncertain')&&output.some(x=>x.id===ver[1].id&&x.state.category==='preference'));
  if(kind==='study')check('full finding, evidence, engine and next retained',output.some(x=>x.id===stu[1].id&&x.guess.endsWith('-end-f')&&x.proposal.endsWith('-end-v')&&x.info.includes('-end-e')&&x.info.endsWith('-end-n')));
 }
 // Duplicate-only healthy list: no extra body fetch, no timer or write.
 const valid=cand.filter(x=>x.expect==='valid');indexes.set('candidate',valid.map((x,i)=>({id:x.id,...x.meta,at:new Date(Date.UTC(2026,11,25-i)).toISOString()})));
 const current=lab();current.el('labKind').value='candidate';calls=[];await current.js('loadRemote()');
 const healthy={requests:calls.length,bodies:calls.filter(x=>x[1]).length,shown:current.state().length};
 check('healthy overlapping pages retain seven unique candidates',healthy.shown===7&&new Set(current.state().map(x=>x.id)).size===7);
 check('healthy overlapping pages only seven body requests',healthy.bodies===7&&healthy.requests===9);
 indexFail=true;await current.js('loadRemote()');indexFail=false;
 check('failed index not reported empty/complete',current.el('labMsg').textContent.includes('불러오기 실패')&&current.state().length===healthy.shown);
 // Fresh screen with account revoked during body read: render nothing.
 const switched=lab();switched.el('labKind').value='candidate';readSwitch=true;await switched.js('loadRemote()');readSwitch=false;
 check('account change mid-page prevents old content',switched.state().length===0);
 check('no new timers, writes or background requests',timers===initialTimers&&storage.size===0);
 console.log(JSON.stringify({passed:checks.filter(x=>x[1]).length,total:checks.length,healthy,requests,timers,checks},null,2));
 if(!process.argv[2])assert(checks.every(x=>x[1]));
})().catch(e=>{console.error(e);process.exitCode=1});
