/* Fixed unseen synthetic page-boundary/UI scenario. Actual private lab JS
 * executed against a mock DOM and client with in-memory responses only. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createHash,webcrypto}=require('node:crypto');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const docs=new Map(),rows=[],calls=[];
function add(kind,data,t){const body={v:1,kind,t,data},id=createHash('sha256').update(JSON.stringify(body)).digest('hex');docs.set(kind+'/'+id,body);return id;}
const missing='a'.repeat(64),invalid=add('owner',{type:'timing',song:'INVALID BODY',after:'x',confirmed:false},5);
const expected=[];
for(let i=0;i<8;i++){
 const id=add('owner',{type:['sync','lyrics','bar','barLyrics','timing'][i%5],song:'case '+i,before:'a',after:'b',confirmed:true},100+i);
 rows.push({id,at:new Date(Date.UTC(2026,11,20-i)).toISOString()});expected.push(id);
}
rows.unshift({id:missing,at:'2026-12-22'});rows.push({id:invalid,at:'2026-12-01'});
const review=add('review',{parentKind:'owner',parent:expected[1],decision:'uncertain',reason:'independent AI',evidenceStatus:'missing-original'},7);
const verdict=add('verdict',{kind:'owner-verdict',parentKind:'owner',parent:expected[2],category:'preference',confirmed:true,reason:'independent judgment'},8);
const storage=new Map();
let reviewDown=false;
const clientCtx=vm.createContext({crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},clearTimeout(){},setTimeout(){return 1},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 fetch:async(url,opt)=>{assert.equal(opt.method,'GET');const u=new URL(url);assert.equal(u.hostname,'sooho-sound.hotuni.workers.dev');const [, ,kind,id]=u.pathname.split('/');calls.push([kind,id??'',u.search]);
   if(id){const o=docs.get(kind+'/'+id);return o?{ok:true,json:async()=>o}:{ok:false,status:404};}
   if(kind==='owner')return {ok:true,json:async()=>u.searchParams.has('cursor')?{items:rows.slice(5),cursor:null}:{items:rows.slice(0,6),cursor:'next-page'}};
   if(kind==='review'&&reviewDown&&u.searchParams.has('cursor'))return {ok:false,status:503};
   if(kind==='review')return {ok:true,json:async()=>({items:[{id:review,parentKind:'owner',parent:expected[1],at:'2026-12-21'}],cursor:reviewDown?'next-page':null})};
   if(kind==='verdict')return {ok:true,json:async()=>({items:[{id:verdict,parentKind:'owner',parent:expected[2],at:'2026-12-21'}],cursor:null})};
   throw Error('unexpected mocked GET');}});
vm.runInContext(read('music-study.js'),clientCtx);
const c=clientCtx.SoohoStudy.client({key:()=> 'test-only-admin',owner:()=>true});
const elements=new Map(),elem=()=>({children:[],style:{},value:'',textContent:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},setAttribute(){}});
const el=id=>{if(!elements.has(id))elements.set(id,elem());return elements.get(id);};
const ctx=vm.createContext({document:{createElement:elem,getElementById:el},c,console}),js=s=>vm.runInContext(s,ctx);
js(read('admin/gpt-review.html').split('<script>')[1].split('</script>')[0]);
const state=()=>JSON.parse(js('JSON.stringify(items.map(x=>({id:x.recordId,readOnly:x.readOnly,links:x.sourceLinks,info:x.info})))'));
(async()=>{
 assert(await c.start());js('lab=c');el('labKind').value='owner';reviewDown=true;
 const checks=[],check=(n,ok)=>checks.push([n,!!ok]);
 await js('loadRemote()');
 let first=state();
 check('duplicate paged owner row removed',first.length===8&&el('labRange').textContent==='1–8 / 10건');
 check('partial AI index held, not falsely pending',first.filter(x=>!x.readOnly).every(x=>x.info.includes('AI 검수 목록 대조 보류')));
 check('missing owner placeholder read-only',first.some(x=>x.id===missing&&x.readOnly));
 check('actual UI controls are disabled for held record',el('save').disabled&&el('correct').disabled&&el('ask').disabled);
 await js("$('save').onclick()");
 check('cannot export a held placeholder as correction',JSON.parse(js('JSON.stringify(exportDecisions())')).records.length===0&&el('export').disabled);
 check('no unread body was rendered',!JSON.stringify(first).includes('INVALID BODY'));
 js('batch=1');await js('loadRemote()');let second=state();
 check('second page is reachable',second.length===2&&el('labRange').textContent==='9–10 / 10건');
 check('all unique owners including held slots across pages',new Set(first.concat(second).map(x=>x.id)).size===10);
 check('invalid body held and excluded from actual decision controls',second.some(x=>x.id===invalid&&x.readOnly));
 check('independent verdict survives failed AI index',first.concat(second).some(x=>x.links.some(l=>l.id===verdict&&l.checked)));
 // A later successful reload resumes independent source links; history is not overwritten.
 reviewDown=false;js('batch=0');await js('loadRemote()');first=state();js('batch=1');await js('loadRemote()');second=state();
 check('resolved index exposes the separate AI source',first.concat(second).some(x=>x.links.some(l=>l.id===review&&l.checked)));
 check('every valid owner remains original-evidence pending',first.concat(second).filter(x=>!x.readOnly).every(x=>x.info.includes('원본 대조 보류')));
 check('zero writes or external calls',calls.every(x=>['owner','review','verdict'].includes(x[0])));
 console.log(JSON.stringify({passed:checks.filter(x=>x[1]).length,total:checks.length,checks}));
 assert(checks.every(x=>x[1]));
})().catch(e=>{console.error(e);process.exitCode=1});
