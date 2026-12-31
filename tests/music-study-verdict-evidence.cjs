// Offline regression: artificial records and in-memory admin responses only.
// No song, lyric, account data, model call or live server access.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createHash,webcrypto}=require('node:crypto');
const path=require('node:path'),root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const img='data:image/png;base64,AA==',other='data:image/png;base64,AQ==';
const sourceHash='sha256:'+'7'.repeat(64);
const fixture={type:'digit',source:img,sourceHash,fp:'fixture',x:0.3,y:0.4,measure:1,originalMeasure:1,partKind:'tab',partIndex:0};
const candidate={kind:'measure-pending',title:'fixture',answers:[fixture]};
const docs=new Map(),requests=[];
function put(kind,data){
 const doc={v:1,kind,t:1,data},body=JSON.stringify(doc),id=createHash('sha256').update(body).digest('hex');
 docs.set(kind+'/'+id,doc);return id;
}
const parent=put('candidate',candidate),owner=put('owner',{type:'sync',song:'fixture',after:{},confirmed:true});
const wrongTitle=put('candidate',{...candidate,title:'another'});
const corrupt='9'.repeat(64);docs.set('candidate/'+corrupt,{v:1,kind:'candidate',t:1,data:candidate});
const common={kind:'owner-verdict',origin:'private-lab',title:'fixture',t:1,category:'objective',confirmed:true,
 value:'7',reason:'fixture',parent,parentKind:'candidate',...fixture};
const cases=[
 ['linked candidate',{},'objective'],
 ['no original',{source:null},'uncertain'],
 ['missing source digest',{sourceHash:null},'uncertain'],
 ['owner completion',{parent:owner,parentKind:'owner'},'uncertain'],
 ['parent absent',{parent:'3'.repeat(64)},'uncertain'],
 ['different original bytes',{source:other},'uncertain'],
 ['different location',{x:0.8},'uncertain'],
 ['different title',{parent:wrongTitle},'uncertain'],
 ['sync completion',{type:'sync'},'uncertain'],
 ['parent corrupted',{parent:corrupt},'uncertain'],
 ['preference',{category:'preference',source:null},'preference'],
 ['prior hold',{category:'uncertain',confirmed:false,source:null},'uncertain'],
];
const entries=cases.map(([name,patch,expect],i)=>({name,expect,id:put('verdict',{...common,...patch,t:10+i})}));
const memory=new Map(),localStorage={get length(){return memory.size;},key:i=>[...memory.keys()][i],getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
const clientCtx=vm.createContext({localStorage,crypto:webcrypto,TextEncoder,AbortSignal,navigator:{onLine:true},clearTimeout(){},setTimeout(){return 1;},addEventListener(){},
 fetch:async(url,options)=>{assert.equal(options.method,'GET');const u=new URL(url);assert.equal(u.pathname.startsWith('/study/'),true);const key=u.pathname.slice(7);requests.push(key);
  if(key==='verdict')return{ok:true,json:async()=>({items:entries.map(e=>{const {parent,parentKind}=docs.get('verdict/'+e.id).data;return {id:e.id,at:'2026-01-01',parent,parentKind};}),cursor:null})};
  const doc=docs.get(key);return{ok:!!doc,status:doc?200:404,json:async()=>structuredClone(doc)};
 }});
vm.runInContext(read('music-study.js'),clientCtx);
const c=clientCtx.SoohoStudy.client({key:()=> 'fixture-only',owner:()=>true});
function lab(file){
 const elements=new Map();
 const elem=()=>({children:[],style:{},value:'',textContent:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},setAttribute(){}});
 const el=id=>{if(!elements.has(id))elements.set(id,elem());return elements.get(id)};
 const ctx=vm.createContext({document:{createElement:elem,getElementById:el},c,console});
 const js=s=>vm.runInContext(s,ctx);
 js(read(file).split('<script>')[1].split('</script>')[0]);
 return {ctx,js,el};
}
const run=async()=>{
 assert(await c.start());
 const after=lab('admin/gpt-review.html');
 const {js,el,ctx}=after;ctx.entries=entries;
 js("lab=c");
 el('labKind').value='verdict';
 let actual=[],counts=[];
 for(let i=0;i<2;i++){
  js('batch='+i);await js('loadRemote()');
  assert.match(el('labMsg').textContent,/관리자 연결됨/);
  actual.push(...JSON.parse(js("JSON.stringify(items.map(x=>({id:x.recordId,state:decisionState(x,decisions.get(x.id)),prior:x.initialDecision.category})))")));
  counts.push([el('pending').textContent,el('confirmed').textContent,el('preferences').textContent]);
 }
 const expected=new Map(entries.map(e=>[e.id,e.expect]));
 assert.equal(actual.length,entries.length);
 assert.equal(actual.filter(x=>x.state.category===expected.get(x.id)).length,entries.length);
 assert.equal(actual.filter(x=>x.state.held).length,9);
 assert.equal(actual.filter(x=>x.prior==='objective').length,10);
 assert.deepEqual(counts,[[7,1,0],[3,0,1]]);
 // Verify export and re-import: blocked history is not exported as an active
 // correction, and the original category/value/reason survive unchanged.
 const input=await Promise.all(entries.map(async e=>({...((await c.read('verdict',e.id)).data),recordKind:'verdict',recordId:e.id})));
 ctx.input=input;
 await js("(async()=>{const verified=new Set();for(const d of input)if(await verifiedVerdictSource(c,d.recordId,d))verified.add(d.recordId);items=normalize(input,true,verified);decisions.clear();items.forEach(x=>decisions.set(x.id,x.initialDecision));counts()})()");
 assert.deepEqual([el('pending').textContent,el('confirmed').textContent,el('preferences').textContent],[10,1,1]);
 const exported=JSON.parse(js('JSON.stringify(exportDecisions())'));
 assert.equal(exported.records.length,3);assert.equal(exported.heldRecords.length,9);
 for(const held of exported.heldRecords)assert.deepEqual(held,input.find(x=>x.recordId===held.recordId));
 ctx.exported=exported;await js("$('file').onchange({target:{files:[{size:1,text:async()=>JSON.stringify(exported)}]}})");
 assert.equal(el('confirmed').textContent,0);assert.equal(el('pending').textContent,11);assert.equal(el('preferences').textContent,1);
 // The file's old remote IDs or forged verification flag do not help.
 ctx.forged={...input[0],verifiedSource:true};
 js('items=normalize([forged],false,new Set([forged.recordId]));decisions.clear();decisions.set(items[0].id,items[0].initialDecision);choose(items[0])');
 assert.equal(el('classify').value,'uncertain');assert.match(el('reviewStatus').textContent,/이전 객관 오류 분류/);
 el('filter').value='pending';js('renderQueue()');assert.equal(el('queue').children.length,1);
 // A new manual classification remains possible from an actual candidate.
 ctx.fresh=candidate;js("lab=null;items=normalize([fresh]);decisions.clear();choose(items[0])");
 el('classify').value='objective';el('correct').value='7';await js("$('save').onclick()");
 assert.equal(el('confirmed').textContent,1);
 // Old owner completion label is explicitly a judgment pending original evidence.
 assert.match(js("verdictText({category:'objective',confirmed:true,reason:'fixture'})"),/^판단 보류/);
 // Optional baseline file is a local copy of the previous revision, not shipped.
 let before='not provided';
 if(process.argv[2]){
  const baseline=lab(process.argv[2]);baseline.ctx.input=input;
  baseline.js('items=normalize(input,true);decisions.clear();items.forEach(x=>decisions.set(x.id,x.initialDecision));counts()');
  const old=JSON.parse(baseline.js('JSON.stringify(items.map(x=>({id:x.recordId,category:decisions.get(x.id).category})))'));
  before=old.filter(x=>x.category===expected.get(x.id)).length;
  assert.equal(before,3);
  console.log('before counts',baseline.el('pending').textContent,baseline.el('confirmed').textContent,baseline.el('preferences').textContent);
 }
 console.log('verdict classification',before+' / '+entries.length+' → '+actual.length+' / '+entries.length,
  'held 9 · raw history preserved · export/reimport protected · fresh manual choice · source-link hash checked; mock only');
 assert(requests.every(k=>/^(verdict|candidate)(\/([0-9a-f]{64}))?$/.test(k)));
};
run().catch(e=>{console.error(e);process.exitCode=1;});
