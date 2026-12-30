/* Offline: real content-addressed client + admin page, independent synthetic
 * linkage assertions. No actual records, network, writes, or AI requests. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto,createHash}=require('node:crypto');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const baseline=process.argv.includes('--baseline');
const html=read(baseline?'admin/baseline.html':'admin/gpt-review.html');
const docs=new Map(),pages={owner:[],review:[],verdict:[]};
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
function put(kind,o,meta){
 const id=hash(o);docs.set(kind+'/'+id,o);
 pages[kind].push({id,at:new Date(1798600000000+pages[kind].length*1000).toISOString(),...meta});
 return id;
}
const owner=(type,n)=>put('owner',{v:1,kind:'owner',t:1798600000000+n,data:{type,song:'synthetic-'+n,before:'before',after:'after',confirmed:true}});
const [A,B,C,D]=['lyrics','sync','bar','barLyrics'].map(owner);
const r=(parent,reason)=>({parent,parentKind:'owner',decision:'uncertain',opinion:'disagree',reason,evidenceStatus:'missing-original',proposal:'synthetic candidate'});
const v=(parent,reason)=>({kind:'owner-verdict',parent,parentKind:'owner',category:'preference',confirmed:true,reason});
const envelope=(kind,data)=>({v:1,kind,t:1798600001000,data});
const valid=[],held=[],invalid=[];
function child(kind,parent,body,isValid=false,standaloneValid=isValid){
 const id=put(kind,body,{parent,parentKind:'owner'});
 (isValid?valid:held).push({kind,parent,id});
 if(!standaloneValid)invalid.push({kind,id});
 return id;
}
const goodR=child('review',A,envelope('review',r(A,'healthy-AI')),true);
const goodV=child('verdict',B,envelope('verdict',v(B,'healthy-lab')),true);
const oldObjective=child('verdict',C,envelope('verdict',{...v(C,'legacy-objective'),category:'objective'}),true);
const oldUnconfirmed=child('verdict',C,envelope('verdict',{...v(C,'legacy-no-flag'),confirmed:undefined}),true);
child('review',A,{...envelope('review',r(A,'INVALID_VERSION')),v:2});
child('review',A,{...envelope('review',r(A,'INVALID_TIME')),t:0});
child('review',A,envelope('review',{...r(A,'INVALID_DECISION'),decision:'not-a-decision'}));
child('review',B,envelope('review',{...r(B,'INVALID_OPINION'),opinion:'not-an-opinion'}));
child('review',B,envelope('review',{...r(B,'WRONG_PARENT'),parent:D}),false,true);
child('verdict',B,envelope('verdict',{...v(B,'INVALID_KIND'),kind:'other'}));
child('verdict',B,envelope('verdict',{...v(B,'INVALID_CATEGORY'),category:'other'}));
child('verdict',C,envelope('verdict',{...v(C,'INVALID_BOOLEAN'),confirmed:'false'}));
child('verdict',C,{...envelope('verdict',v(C,'INVALID_VERDICT_TIME')),t:-1});
child('verdict',C,envelope('verdict',{...v(C,'INVALID_PARENT_KIND'),parentKind:'other'}));
const noBody='f'.repeat(64);pages.review.push({id:noBody,at:'2026-12-30',parent:A,parentKind:'owner'});held.push({kind:'review',parent:A,id:noBody});invalid.push({kind:'review',id:noBody});
pages.review.push({...pages.review.find(x=>x.id===goodR)}); // exact replay
let calls=[],timers=0,writes=0,connected=true,intercept=null;
const memory=new Map(),ctx=vm.createContext({crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},clearTimeout(){},setTimeout(){return ++timers},addEventListener(){},localStorage:{get length(){return memory.size},key:i=>[...memory.keys()][i],getItem:k=>memory.get(k)||null,setItem:(k,v)=>{writes++;memory.set(k,v)},removeItem:k=>{writes++;memory.delete(k)}},fetch:async(url,opt)=>{
 const u=new URL(url);assert.equal(u.origin,'https://sooho-sound.hotuni.workers.dev');assert.equal(opt.method,'GET');
 const [,,kind,id]=u.pathname.split('/');calls.push({kind,id});if(intercept)intercept(kind,id);
 const o=id?docs.get(kind+'/'+id):{items:pages[kind],cursor:null};
 return o?{ok:true,json:async()=>JSON.parse(JSON.stringify(o))}:{ok:false,status:404};
}});
vm.runInContext(read('music-study.js'),ctx);
const c=ctx.SoohoStudy.client({key:()=> 'synthetic-admin',owner:()=>connected});
const elements=new Map(),el=()=>({children:[],style:{},value:'',textContent:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},setAttribute(){}});
const node=id=>{if(!elements.has(id))elements.set(id,el());return elements.get(id)};
const ui=vm.createContext({document:{createElement:el,getElementById:node},c,console});const run=s=>vm.runInContext(s,ui);
run(html.split('<script>')[1].split('</script>')[0]);
const checks=[],check=(name,ok)=>checks.push({name,ok:!!ok});
const rows=()=>JSON.parse(run('JSON.stringify(items.map(x=>({id:x.recordId,readOnly:x.readOnly,links:x.sourceLinks,info:x.info})))'));
(async()=>{
 await c.start();run('lab=c');node('labKind').value='owner';const started=performance.now();
 await run('loadRemote()');const elapsed=performance.now()-started;
 const out=rows(),bodyCalls=calls.filter(x=>x.id).length,links=out.flatMap(x=>x.links);
 const getLink=id=>links.find(l=>l.id===id);
 check('all owner edits are readable and original evidence still pending',out.length===4&&out.every(x=>!x.readOnly&&x.info.includes('원본 대조 보류')));
 check('true unreviewed owner first',out[0]?.id===D);
 check('all independently valid links preserved',valid.every(x=>getLink(x.id)?.checked));
 check('no duplicate replay link',links.filter(l=>l.id===goodR).length===1);
 for(const e of held)check('held ID only '+e.kind+' '+e.id.slice(0,8),getLink(e.id)?.checked===false&&getLink(e.id)?.text.includes('대조 보류'));
 check('schema failures do not expose their alleged content',!/(INVALID_|WRONG_PARENT)/.test(JSON.stringify(out)));
 check('checked vs held count matches expectations',links.filter(l=>l.checked).length===valid.length&&links.filter(l=>!l.checked).length===held.length);
 check('UI status reports exact checked and held counts',node('labMsg').textContent.includes('연결 대조 '+valid.length+'건, 보류 '+held.length+'건'));
 check('old objective verdict never shown as truth',getLink(oldObjective)?.text.includes('판단 보류'));
 check('missing confirmation remains held, not preference confirmed',getLink(oldUnconfirmed)?.text.includes('판단 보류'));
 check('healthy preference and AI sources have separate display',getLink(goodV)?.text.includes('개인 취향 확정')&&getLink(goodR)?.text.includes('AI 제안'));
 check('owner view reads each unique body once',bodyCalls===4+valid.length+held.length);
 // Same malformed source must also be held in standalone history. Read the
 // pure page loader (explicit single page, no extra production prefetch).
 for(const kind of ['review','verdict']){
  ui.testRows=pages[kind].filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i);
  ui.kind=kind;
  const res=await run('loadSourcePage(c,kind,testRows,()=>true)');
  check('standalone '+kind+' holds same malformed IDs',invalid.filter(x=>x.kind===kind).every(x=>res.records.some(y=>y.recordId===x.id&&y.heldSource===true)));
  check('standalone '+kind+' keeps valid history',valid.filter(x=>x.kind===kind).every(x=>res.records.some(y=>y.recordId===x.id&&!y.heldSource)));
 }
 intercept=(kind,id)=>{if(kind==='review'&&id){connected=false;run('lab=null');}};
 const previous=JSON.stringify(rows());await run('loadRemote()');
 check('session invalidation never replaces previous page',JSON.stringify(rows())===previous);
 check('no writes, extra timers or unexpected request methods',writes===0&&timers===1);
 const result={passed:checks.filter(x=>x.ok).length,total:checks.length,ownerBodyGETs:bodyCalls,checked:links.filter(x=>x.checked).length,held:links.filter(x=>!x.checked).length,elapsedMs:Math.round(elapsed*100)/100,checks};
 console.log(JSON.stringify(result,null,2));
 if(!baseline)assert(checks.every(x=>x.ok),'linked body and standalone history must share validation');
})().catch(e=>{console.error(e);process.exitCode=1});
