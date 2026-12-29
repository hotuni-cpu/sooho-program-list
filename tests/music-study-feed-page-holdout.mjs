/* End-to-end isolated feed → actual Worker → actual client → UI.
 * All reports are generated text, and R2/HTTP are in-memory fixtures. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {syncStudies,studyRoute} from '../worker/music-study.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const max=ch=>ch.repeat(2996)+'END';
const large={id:'fixture-max-report',t:1798450000000,engine:max('E'),issue:max('I'),finding:max('F'),evidence:max('V'),next:max('N')};
const concise=(id,t)=>({id,t,engine:'fixture',issue:'issue '+id,finding:'rule pending',evidence:'mock only',next:'recheck'});
const feed=[large,concise('fixture-recover',1798450000010),concise('fixture-control',1798450000020),large];
const files=new Map(),writes=new Map();
const bucket={
 async put(k,v,opt){if(opt?.onlyIf&&files.has(k))return null;files.set(k,v);writes.set(k,1+(writes.get(k)||0));return {key:k};},
 async get(k){const body=files.get(k);return body==null?null:{text:async()=>body,json:async()=>JSON.parse(body)};},
 async head(k){return files.has(k)?{key:k}:null;},
 async list({prefix}){return {objects:[...files].filter(([k])=>k.startsWith(prefix)).map(([key,body],i)=>({key,uploaded:new Date(1798450000000+i),size:body.length})),truncated:false};}
};
const env={MODELS:bucket,ADMIN_KEY:'fake-owner',VIEW_KEY:'fake-member'};
const gh=async(_env,p,opts)=>{assert.equal(p,'/repos/hotuni-cpu/sooho-program-list/contents/study-reports.json?ref=sooho-work');assert.equal(opts.redirect,'manual');return Response.json(feed);};
const receipt=await syncStudies(env,gh);
const initialWrites=[...writes];
const second=await syncStudies(env,gh);
const reportKeys=[...files.keys()].filter(k=>k.includes('/study/'));
const keyFor=id=>reportKeys.find(k=>JSON.parse(files.get(k)).data.id===id);
const idFor=id=>keyFor(id).split('/').pop().slice(0,-5);
const recoveryKey=keyFor('fixture-recover'), recoveryBody=files.get(recoveryKey);
const recoveryId=idFor('fixture-recover'),largeId=idFor(large.id),controlId=idFor('fixture-control');
files.set(recoveryKey,JSON.stringify({...JSON.parse(recoveryBody),data:{...JSON.parse(recoveryBody).data,evidence:'CORRUPTED'}}));
const storage=new Map(),calls=[];let timers=0;
const ctx=vm.createContext({crypto,TextEncoder,AbortSignal,navigator:{onLine:true},clearTimeout(){},setTimeout(){timers++;return 1},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 fetch:async(url,options)=>{assert.equal(options.method,'GET');const u=new URL(url);assert.equal(u.hostname,'sooho-sound.hotuni.workers.dev');calls.push(u.pathname);
 return studyRoute(new Request(url,{method:options.method,headers:{Authorization:options.headers.Authorization,Origin:'https://sooho-score-lab.lacymelon512.chatgpt.site'}}),env,options.headers.Authorization==='Bearer '+env.ADMIN_KEY,gh);}
});
vm.runInContext(read('music-study.js'),ctx);
const c=ctx.SoohoStudy.client({key:()=>env.ADMIN_KEY,owner:()=>true});assert(await c.start());
const elements=new Map(),elem=()=>({children:[],style:{},value:'',textContent:'',append(...x){this.children.push(...x)},replaceChildren(){this.children=[];this.textContent=''},setAttribute(){}}),
 el=id=>{if(!elements.has(id))elements.set(id,elem());return elements.get(id);};
const ui=vm.createContext({document:{createElement:elem,getElementById:el},c,console}),js=s=>vm.runInContext(s,ui);
vm.runInContext(read('admin/gpt-review.html').split('<script>')[1].split('</script>')[0],ui);
js('lab=c');el('labKind').value='study';
const checks=[],check=(n,ok)=>checks.push([n,!!ok]);
const state=()=>JSON.parse(js('JSON.stringify(items.map(x=>({id:x.recordId,kind:x.recordKind,title:x.title,guess:x.guess,proposal:x.proposal,info:x.info,readOnly:x.readOnly,held:x.heldSource})))'));
check('Worker verifies/deduplicates feed',receipt.checked===3&&receipt.total===3&&reportKeys.length===3);
check('retry keeps existing records and receipt',JSON.stringify(receipt)===JSON.stringify(second)&&JSON.stringify(initialWrites)===JSON.stringify([...writes]));
await js('loadRemote()');const first=state();
check('corrupt record held while two other verified reports visible',first.length===3&&first.some(x=>x.id===recoveryId&&x.held&&x.readOnly&&!x.guess&&!x.proposal)&&first.some(x=>x.id===controlId&&!x.held));
check('corrupt private bytes not displayed',!JSON.stringify(first).includes('CORRUPTED'));
const full=first.find(x=>x.id===largeId);
check('all five maximum-length fields displayed without truncation',!!full&&full.title===large.issue&&full.guess===large.finding&&full.proposal===large.evidence&&full.info.includes(large.engine)&&full.info.endsWith(large.next));
check('body count is not a claim of original-note verification',el('labMsg').textContent.includes('본문 대조 2건, 보류 1건 (원본 정답 대조 아님)'));
ui.recoveryId=recoveryId;js('if(items.some(x=>x.recordId===recoveryId))choose(items.find(x=>x.recordId===recoveryId))');
check('placeholder buttons cannot save or ask',el('save').disabled===true&&el('ask').disabled===true&&el('correct').disabled===true);
files.set(recoveryKey,recoveryBody);
await js('loadRemote()');const next=state();
check('explicit reload recovers the original ID and data',next.length===3&&next.some(x=>x.id===recoveryId&&!x.held&&x.proposal==='mock only')&&el('labMsg').textContent.includes('본문 대조 3건, 보류 0건'));
check('study remains read-only and no correction exported',next.every(x=>x.readOnly)&&js('exportDecisions().records.length')===0);
check('no extra requests per page and no automatic recheck',calls.length===8&&timers===1&&storage.size===0);
check('UI never writes any record or receipt',JSON.stringify(initialWrites)===JSON.stringify([...writes]));
const unauthorized=await studyRoute(new Request('https://local.invalid/study/study'),env,false,gh);
check('non-admin denied by actual Worker',unauthorized.status===403);
console.log(JSON.stringify({passed:checks.filter(x=>x[1]).length,total:checks.length,readback:receipt.checked,requests:calls.length,checks},null,2));
assert(checks.every(x=>x[1]));
