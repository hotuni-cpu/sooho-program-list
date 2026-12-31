/* Independent synthetic standalone history regression. Actual content-addressed
 * client + admin UI, in-memory GETs only. No original score/audio or server.
 * --baseline reads admin/baseline.html without asserting the old failures.
 */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto,createHash}=require('node:crypto');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const baseline=process.argv.includes('--baseline'),html=read(baseline?'admin/baseline.html':'admin/gpt-review.html');
const docs=new Map(),lists={review:[],verdict:[]},expected={review:[],verdict:[]},repeats={review:[],verdict:[]};
let seq=0;
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64);
const owner={parent:A,parentKind:'owner'},candidate={parent:C,parentKind:'candidate'};
function add(kind,name,data,meta,hold=false,duplicate=null,mode=''){
 const o={v:1,kind,t:1798660000000+(++seq),data};const id=hash(o);
 if(mode!=='missing')docs.set(kind+'/'+id,o);
 const row={id,at:new Date(1798670000000-seq*1000).toISOString(),...meta};
 lists[kind].push(row);expected[kind].push({id,name,hold,legacy:kind==='verdict'&&data.parentKind==null&&!hold,conflict:duplicate!==null&&(duplicate.parent!==meta.parent||duplicate.parentKind!==meta.parentKind)});
 if(duplicate!==null)repeats[kind].push({...row,...duplicate,at:new Date(1798660000000-seq*1000).toISOString()});
 return id;
}
const review=(name,p=owner)=>({...p,decision:'uncertain',opinion:'disagree',proposal:'AI_'+name,reason:'PRIVATE_'+name,evidenceStatus:'missing-original'});
const verdict=(name,p=owner,category='preference')=>({kind:'owner-verdict',origin:'private-lab',title:'PRIVATE_'+name,type:'digit',category,confirmed:true,value:'4',reason:'PRIVATE_'+name,...p});
// Independent named controls and failures: all test content is synthetic.
add('review','valid-owner',review('valid-owner'),owner);
add('review','valid-candidate',review('valid-candidate',candidate),candidate);
add('review','retry',review('retry'),owner,false,owner);
add('review','parent-conflict',review('parent-conflict'),owner,true,{parent:B,parentKind:'owner'});
add('review','kind-conflict',review('kind-conflict'),owner,true,{parent:A,parentKind:'candidate'});
add('review','parent-mismatch',review('parent-mismatch'),{parent:B,parentKind:'owner'},true);
add('review','kind-mismatch',review('kind-mismatch'),{parent:A,parentKind:'candidate'},true);
add('review','metadata-missing',review('metadata-missing'),{},true);
add('review','metadata-partial',review('metadata-partial'),{parent:A},true);
add('review','unavailable-body',review('unavailable-body'),owner,true,null,'missing');
add('review','valid-later',review('valid-later'),owner);
add('verdict','valid-preference',verdict('valid-preference'),owner);
add('verdict','valid-objective',verdict('valid-objective',candidate,'objective'),candidate);
add('verdict','legacy-preference',verdict('legacy-preference',{parent:B}),{});
add('verdict','legacy-objective',verdict('legacy-objective',{},'objective'),{});
add('verdict','retry',verdict('retry'),owner,false,owner);
add('verdict','parent-conflict',verdict('parent-conflict'),owner,true,{parent:B,parentKind:'owner'});
add('verdict','parent-mismatch',verdict('parent-mismatch'),{parent:B,parentKind:'owner'},true);
add('verdict','kind-mismatch',verdict('kind-mismatch'),{parent:A,parentKind:'candidate'},true);
add('verdict','metadata-missing',verdict('metadata-missing'),{},true);
add('verdict','metadata-partial',verdict('metadata-partial'),{parentKind:'owner'},true);
add('verdict','untyped-claimed',verdict('untyped-claimed',{parent:B}),{parent:B,parentKind:'owner'},true);
add('verdict','valid-later',verdict('valid-later'),owner);
let calls=[],timers=0,writes=0,connected=true;
const storage=new Map(),ctx=vm.createContext({crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},clearTimeout(){},setTimeout(){return ++timers},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>{writes++;storage.set(k,v)},removeItem:k=>{writes++;storage.delete(k)}},
 fetch:async(url,opt)=>{const u=new URL(url);assert.equal(u.origin,'https://sooho-sound.hotuni.workers.dev');assert.equal(opt.method,'GET');const [,,kind,id]=u.pathname.split('/');calls.push({kind,id});
  if(id){const o=docs.get(kind+'/'+id);return o?{ok:true,json:async()=>structuredClone(o)}:{ok:false,status:404};}
  const rows=lists[kind]||[];return {ok:true,json:async()=>u.searchParams.has('cursor')?{items:rows.slice(5).concat(repeats[kind]),cursor:null}:{items:rows.slice(0,6),cursor:'next'}};
 }});
vm.runInContext(read('music-study.js'),ctx);
const client=ctx.SoohoStudy.client({key:()=> 'synthetic-admin',owner:()=>connected});
function screen(){
 const elements=new Map(),elem=()=>({children:[],style:{},value:'',textContent:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},setAttribute(){}});
 const el=id=>{if(!elements.has(id))elements.set(id,elem());return elements.get(id)};
 const ui=vm.createContext({document:{createElement:elem,getElementById:el},client,console});
 const run=s=>vm.runInContext(s,ui);
 run(html.split('<script>')[1].split('</script>')[0]);run('lab=client');
 return {el,run,rows:()=>JSON.parse(run('JSON.stringify(items.map(x=>({id:x.recordId,held:x.heldSource,readOnly:x.readOnly,title:x.title,info:x.info,guess:x.guess,proposal:x.proposal,source:x.source,state:decisionState(x,decisions.get(x.id))})))'))};
}
const checks=[],check=(label,ok)=>checks.push({label,ok:!!ok});
(async()=>{
 await client.start();const summaries={};
 for(const kind of ['review','verdict']){
  const {el,run,rows}=screen();el('labKind').value=kind;calls=[];
  const seen=[],wanted=expected[kind],begin=performance.now();let ranges=true,status=true,linkedHeld=0;
  for(let page=0;page<Math.ceil(wanted.length/8);page++){
   run('batch='+page);await run('loadRemote()');
   const output=rows(),slice=wanted.slice(page*8,(page+1)*8),ok=slice.filter(x=>!x.hold).length;
   seen.push(...output);
   ranges&&=el('labRange').textContent===((page*8+1)+'–'+(page*8+slice.length)+' / '+wanted.length+'건');
   status&&=el('labMsg').textContent.includes('본문 대조 '+ok+'건, 보류 '+(slice.length-ok)+'건');
   const match=el('labMsg').textContent.match(/목록 연결 보류 (\d+)건/);linkedHeld+=Number(match?.[1]||0);
  }
  for(const e of wanted){const row=seen.find(x=>x.id===e.id);
   check(kind+' '+e.name,e.hold?row?.held&&row.readOnly&&!row.source&&!row.guess&&!row.proposal&&!row.title.includes('PRIVATE_')&&!row.info.includes('PRIVATE_'):row&&!row.held);
   if(e.legacy)check(kind+' '+e.name+' marked as legacy/unlinked',row?.info.includes('출처 연결 없음'));
  }
  check(kind+' stable page ranges and dedup',ranges&&seen.length===wanted.length&&new Set(seen.map(x=>x.id)).size===wanted.length);
  check(kind+' honest status totals',status);
  const conflicts=wanted.filter(x=>x.conflict);
  check(kind+' contradictory duplicate skips body GET',conflicts.every(x=>!calls.some(c=>c.id===x.id)));
  check(kind+' exact overlap fetched just once',wanted.filter(x=>x.name==='retry').every(x=>calls.filter(c=>c.id===x.id).length===1));
  check(kind+' normal references not promoted to objective',seen.filter(x=>!x.held).every(x=>x.state.category!=='objective'||!x.state.confirmed));
  const expectedLinkHeld=wanted.filter(x=>x.hold&&x.name!=='unavailable-body').length;
  check(kind+' separate list link held count',linkedHeld===expectedLinkHeld);
  summaries[kind]={records:seen.length,held:seen.filter(x=>x.held).length,linkHeld:linkedHeld,bodyGETs:calls.filter(c=>c.id).length,totalGETs:calls.length,ms:performance.now()-begin};
 }
 check('no new timers or writes',timers===1&&writes===0);
 console.log(JSON.stringify({passed:checks.filter(x=>x.ok).length,total:checks.length,summaries,timers,writes,checks},null,2));
 if(!baseline)assert(checks.every(x=>x.ok));
})().catch(e=>{console.error(e);process.exitCode=1});
