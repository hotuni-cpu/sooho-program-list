/* Actual client and private lab functions, synthetic metadata only; no browser/server/network. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const base=process.argv.includes('--baseline'),read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const clientSource=read(base?'music-study.before.js':'music-study.js'),html=read(base?'admin/baseline.html':'admin/gpt-review.html');
const id=c=>c.repeat(64),A=id('1'),B=id('2'),C=id('3'),R=id('a'),S=id('b'),T=id('c'),U=id('d'),V=id('e'),W=id('f');
const owner=[{id:A,at:'2026-12-26T00:00:00Z'},{id:B,at:'2026-12-25T00:00:00Z'},{id:C,at:'2026-12-24T00:00:00Z'},{id:A,at:'2026-12-26T00:00:00Z'}];
const review=[{id:R,at:'2026-12-26T00:00:00Z',parent:A}, // untyped index entry, not a verified link
 {id:S,at:'2026-12-26T00:00:00Z',parent:B,parentKind:'owner'},
 {id:T,at:'2026-12-25T00:00:00Z',parent:B,parentKind:'owner'},
 {id:U,at:'2026-12-24T00:00:00Z',parent:B,parentKind:'owner'},
 {id:U,at:'2026-12-23T00:00:00Z',parent:B,parentKind:'owner'}];
const verdict=[{id:V,at:'2026-12-26T00:00:00Z',parent:B,parentKind:'owner'},{id:W,at:'2026-12-25T00:00:00Z',parent:B,parentKind:'owner'}];
const pages={owner,review,verdict},storage=new Map();
const ctx={crypto:webcrypto,TextEncoder,AbortSignal,navigator:{onLine:true},clearTimeout(){},setTimeout(){return 1;},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 fetch:async url=>({ok:true,json:async()=>({items:pages[new URL(url).pathname.split('/').at(-1)]||[],cursor:null})}),URL};
ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(clientSource,ctx);
const dom=new Map(),elem=()=>({hidden:false,open:false,children:[],style:{},textContent:'',replaceChildren(){this.children=[]},append(x){this.children.push(x)}});
const root={txt:v=>v==null?'':typeof v==='object'?JSON.stringify(v).slice(0,1000):String(v).slice(0,1000),
 image:()=>'',proposalText:(_t,v)=>String(v??''),score:v=>Number.isFinite(v)?v:null,recordIdOk:v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),
 document:{createElement:elem},$:name=>{if(!dom.has(name))dom.set(name,elem());return dom.get(name)}};
vm.createContext(root);
const pick=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
vm.runInContext(pick('function showRemote(','async function loadRemote()')+'\n'+pick('function normalize(','const reasonsKr=')+(base?'':'\n'+pick('function renderOwnerLinks(','function choose(')),root);
(async()=>{
 const c=ctx.SoohoStudy.client({key:()=> 'test-private-fixture',owner:()=>true});await c.start();
 const rows=await c.ownerQueue(),checks=[];
 checks.push(rows.length===3,rows[0]?.id===A,rows.find(x=>x.id===A)?.reviewState==='pending',rows.find(x=>x.id===B)?.reviewIds.length===3);
 const row=rows.find(x=>x.id===B),make=(song,before)=>({kind:'owner',t:1,data:{type:'bar',song,before,after:'fixture',confirmed:true}}),item=root.showRemote(make('fixture-B','old'),B);
 const data={
  [S]:{parent:B,parentKind:'owner',decision:'uncertain',opinion:'disagree',proposal:'fixture',reason:'x'.repeat(700)},
  [T]:null, // read exception (e.g. missing or failed hash)
  [U]:{parent:B,parentKind:'owner',decision:'uncertain',reason:'y'.repeat(700)},
  [V]:{kind:'owner-verdict',parent:A,parentKind:'owner',category:'preference',confirmed:true,reason:'mismatched secret'},
  [W]:{kind:'owner-verdict',parent:B,parentKind:'owner',category:'preference',confirmed:true,reason:'last valid source'}
 };
 let status=null;try{status=await root.describeOwner({read:async(_kind,key)=>{if(!data[key])throw Error('unavailable');return {v:1,kind:_kind,t:1,data:data[key]}}},row,item);}catch(_){}
 checks.push(status?.checked===3,status?.held===2,item.answer.sourceLinks?.length===5,
  item.answer.sourceLinks?.filter(x=>x.checked).length===3,
  !JSON.stringify(item).includes('mismatched secret'),
  (item.answer.sourceLinks||[]).some(x=>x.id===W&&x.text.includes('last valid source')));
 const ordered=root.normalize([root.showRemote(make('fixture-A','old'),A),item,root.showRemote(make('fixture-C',''),C)],true);
 checks.push(ordered.map(x=>x.recordId).join()=== [A,B,C].join(),ordered.find(x=>x.recordId===B)?.sourceLinks?.length===5);
 if(!base){
   root.renderOwnerLinks(ordered.find(x=>x.recordId===B));
   checks.push(dom.get('reviewLinkRows').children.length===5,dom.get('reviewLinkRows').children.at(-1).textContent.includes('last valid source'));
   const imported=root.normalize([item],false);checks.push(imported[0]?.sourceLinks?.length===0);
   root.renderOwnerLinks(null);checks.push(dom.get('reviewLinks').hidden&&dom.get('reviewLinkRows').children.length===0);
 }else checks.push(false,false,false,false);
 console.log(JSON.stringify({passed:checks.filter(Boolean).length,total:checks.length,ownerRows:rows.length,checked:status?.checked??0,held:status?.held??0,details:item.answer.sourceLinks?.length??0,checks}));
 assert(checks.every(Boolean),'pending order, typed links, partial read failures, full history and import boundary');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
