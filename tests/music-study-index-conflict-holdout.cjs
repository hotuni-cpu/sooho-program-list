/* Actual study client and private lab owner page; independent synthetic records
 * with overlapping cursor pages. No network, real records, or AI calls. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto,createHash}=require('node:crypto');
const baseline=process.argv.includes('--baseline'),read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const js=read(baseline?'music-study.before.js':'music-study.js'),html=read(baseline?'admin/baseline.html':'admin/gpt-review.html');
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const bodies=new Map(),add=(kind,data,t=1798500000000)=>{const o={v:1,kind,t,data},id=hash(o);bodies.set(id,o);return id;};
const [A,B,C,D,E,F]=['bar','lyrics','sync','timing','barLyrics','bar'].map((type,i)=>add('owner',{type,song:'fixture-'+i,after:i,confirmed:true},1798500000000+i));
const row=(id,day)=>({id,at:'2026-12-'+day+'T00:00:00Z'});
const link=(id,parent,parentKind='owner')=>({...row(id,26),parent,parentKind});
const child=(kind,parent,n)=>add(kind,{...(kind==='verdict'?{kind:'owner-verdict'}:{}),parent,parentKind:'owner',reason:'fixture-'+n,decision:'uncertain',category:'uncertain'});
const R=child('review',B,1),X=child('review',A,2),Y=child('review',C,3),Z=child('verdict',D,4),V=child('verdict',D,5),W=child('review',E,6);
const owners=[A,B,C,D,E,F].map((id,i)=>row(id,28-i));
const pages={
 owner:[{items:owners,cursor:null}],
 review:[{items:[link(R,B),link(X,A),link(Y,C),link(W,E)],cursor:'second'},
         {items:[link(R,B),link(X,B),{...row(Y,25),parent:C}],cursor:null}],
 verdict:[{items:[link(Z,D),link(V,D)],cursor:'second'},
          {items:[link(Z,A,'candidate'),link(V,D)],cursor:null}]
};
const storage=new Map();let calls=[],timers=0,mutations=0;
const ctx={crypto:webcrypto,TextEncoder,URL,AbortSignal,navigator:{onLine:true},clearTimeout(){},setTimeout(){return ++timers},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>{mutations++;storage.set(k,v)},removeItem:k=>{mutations++;storage.delete(k)}},
 fetch:async (url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://sooho-sound.hotuni.workers.dev');
  const [,,kind,id]=u.pathname.split('/');assert.equal(options.method,'GET');
  calls.push({kind,id,cursor:u.searchParams.get('cursor')});
  const o=id?bodies.get(id):pages[kind][u.searchParams.has('cursor')?1:0];
  return o?{ok:true,json:async()=>JSON.parse(JSON.stringify(o))}:{ok:false,status:404};
 }};
ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(js,ctx);
const app={txt:v=>v==null?'':typeof v==='object'?JSON.stringify(v):String(v),recordIdOk:v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)};
vm.createContext(app);
vm.runInContext(html.slice(html.indexOf('function showRemote('),html.indexOf('async function loadSourcePage(')),app);
const client=ctx.SoohoStudy.client({key:()=> 'offline-fixture-only',owner:()=>true}),checks=[];
const check=(name,ok)=>checks.push({name,ok:!!ok});
const qrow=(q,id)=>q.find(x=>x.id===id);
const info=(page,id)=>page.records.find(x=>x.recordId===id).answer;
(async()=>{
 await client.start();
 let q=await client.ownerQueue();
 check('all six owner IDs preserved',q.length===6&&new Set(q.map(x=>x.id)).size===6);
 check('cross-page same ID with two owner parents cannot rank linked',[A,B].every(id=>qrow(q,id).reviewState==='unavailable'));
 check('typed/untyped same ID conflict held',qrow(q,C).reviewState==='unavailable');
 check('owner/candidate conflict held in separate verdict namespace',qrow(q,D).verdictState==='unavailable'&&qrow(q,D).reviewState==='pending');
 check('identical retries collapse for valid history',qrow(q,B).reviewIds.filter(id=>id===R).length===1&&qrow(q,D).verdictIds.filter(id=>id===V).length===1);
 check('only healthy IDs can count as links',!q.some(x=>x.reviewIds.some(id=>[X,Y].includes(id))||x.verdictIds.includes(Z)));
 check('true pending first, partial indexes before fully linked',q.map(x=>x.id).join()===[F,D,A,B,C,E].join());
 check('unaffected linked review remains linked',qrow(q,E).reviewState==='linked');
 check('conflicting ID retained for each affected parent',qrow(q,A).reviewConflictIds?.[0]===X&&qrow(q,B).reviewConflictIds?.[0]===X&&qrow(q,C).reviewConflictIds?.[0]===Y&&qrow(q,D).verdictConflictIds?.[0]===Z);
 calls=[];
 const page=await app.loadOwnerPage(client,q,()=>true);
 const count=calls.length;
 check('all six owner confirmations read but still lack original',page.ownerChecked===6&&page.ownerHeld===0&&page.records.every(r=>r.answer.info.includes('원본 대조 보류')));
 check('healthy links checked independently',page.linkChecked===3&&info(page,B).sourceLinks.some(l=>l.id===R&&l.checked)&&info(page,D).sourceLinks.some(l=>l.id===V&&l.checked));
 check('four conflict placements counted, no body promoted',page.linkHeld===4&&page.indexHeld===4);
 check('conflicts preserved as identifier-only held placeholders',[A,B,C,D].every(id=>info(page,id).sourceLinks.some(l=>!l.checked&&l.text.includes('목록 연결 충돌'))));
 check('mixed healthy and conflicting sources show partial index state',info(page,B).info.includes('AI 검수 목록 대조 보류')&&info(page,D).info.includes('비공개 연구실 목록 대조 보류'));
 check('no fetch of any disputed body',!calls.some(c=>[X,Y,Z].includes(c.id)));
 check('same valid child body fetched once',[R,V,W].every(id=>calls.filter(c=>c.id===id).length===1));
 // A missing or empty cursor is not an explicit terminal response.
 const originalReview=pages.review,originalOwner=pages.owner;
 for(const [label,cursor] of [['omitted',undefined],['empty','']]){
   pages.review=[{items:[link(R,B)],cursor}];
   q=await client.ownerQueue();
   check(label+' child cursor holds entire AI index',q.every(x=>x.reviewState==='unavailable'&&!x.reviewIds.length));
   check(label+' child cursor preserves verdict conflict/healthy link',qrow(q,D).verdictIds.includes(V));
   pages.owner=[{items:owners,cursor}];
   let rejected=false;try{await client.ownerQueue()}catch(_){rejected=true}
   check(label+' owner cursor cannot replace page with a false complete list',rejected);
   pages.owner=originalOwner;
 }
 pages.review=[{items:[],cursor:null}];pages.verdict=[{items:[],cursor:null}];
 q=await client.ownerQueue();
 check('explicit null and empty items genuinely pending',q.every(x=>x.reviewState==='pending'&&x.verdictState==='pending'));
 pages.review=originalReview;
 check('no added background timer or local write',timers===1&&mutations===0);
 const report={passed:checks.filter(x=>x.ok).length,total:checks.length,ownerPageGETs:count,ownerChecked:page.ownerChecked,linkChecked:page.linkChecked,linkHeld:page.linkHeld,indexHeld:page.indexHeld,checks};
 console.log(JSON.stringify(report,null,2));
 if(!baseline)assert(checks.every(x=>x.ok),'index claims must be isolated and cursors explicit');
})().catch(e=>{console.error(e);process.exitCode=1});
