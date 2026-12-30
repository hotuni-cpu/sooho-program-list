/* Offline owner page regression: actual client and admin loadRemote, synthetic
 * records only; all fetches are mocked. --baseline compares pre-change files. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto,createHash}=require('node:crypto');
const baseline=process.argv.includes('--baseline'),read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const clientSource=read(baseline?'music-study.before.js':'music-study.js'),html=read(baseline?'admin/baseline.html':'admin/gpt-review.html');
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex'),key='synthetic-test-admin';
const owner=(type,confirmed=true)=>({v:1,kind:'owner',t:1798300000000,data:{type,song:'fixture-'+type,before:'old',after:'new',confirmed}});
const A='1'.repeat(64),B=hash(owner('lyrics')),C='3'.repeat(64),D=hash(owner('sync')),E=hash(owner('bar',false)),F=hash(owner('barLyrics'));
const V={v:1,kind:'verdict',t:1798300000001,data:{kind:'owner-verdict',parentKind:'owner',parent:D,category:'preference',confirmed:true,reason:'synthetic preference'}},VId=hash(V);
const R={v:1,kind:'review',t:1798300000002,data:{parentKind:'owner',parent:B,decision:'uncertain',evidenceStatus:'missing-original',reason:'synthetic AI opinion'}},RId=hash(R);
const row=(id,day)=>({id,at:'2026-12-'+day+'T00:00:00Z'});
const ownerRows=[row(A,27),row(B,26),row(C,25),row(D,24),row(E,23),row(F,22)];
const pages={owner:ownerRows,review:[{...row(RId,26),parentKind:'owner',parent:B}],verdict:[{...row(VId,24),parentKind:'owner',parent:D}]};
const bodies={[B]:owner('lyrics'),[C]:{...owner('timing'),data:{...owner('timing').data,song:'DO-NOT-DISPLAY CORRUPT'}},[D]:owner('sync'),[E]:owner('bar',false),[F]:owner('barLyrics'),[VId]:V,[RId]:R};
let failures=new Set(),intercept=null,fetches=[],connected=true,loopReview=false,reviewPages=0;
const storage=new Map(),ctx={crypto:webcrypto,TextEncoder,AbortSignal,URL,navigator:{onLine:true},clearTimeout(){},setTimeout(){return 1},addEventListener(){},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 fetch:async url=>{let [, ,kind,id]=new URL(url).pathname.split('/');fetches.push({kind,id});if(intercept)intercept(kind,id);if(failures.has(kind)&&!id)return {ok:false,status:503};if(id){const o=bodies[id];return o?{ok:true,json:async()=>o}:{ok:false,status:404};}
 if(loopReview&&kind==='review'){
   reviewPages++;
   return {ok:true,json:async()=>({items:pages.review,cursor:reviewPages<3?'repeated-cursor':null})};
 }
 return {ok:true,json:async()=>({items:pages[kind]||[],cursor:null})};}};
ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(clientSource,ctx);
const dom=new Map(),elem=()=>({disabled:false,value:'owner',textContent:'',children:[],replaceChildren(){this.children=[]},append(x){this.children.push(x)}});
let loaded=null,normalized=null,status='';
const root={txt:v=>v==null?'':typeof v==='object'?JSON.stringify(v).slice(0,1000):String(v).slice(0,1000),
 image:()=>'',proposalText:(_t,v)=>String(v??''),score:v=>Number.isFinite(v)?v:null,recordIdOk:v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),
 lab:null,loading:false,busy:false,batch:0,labStatus:s=>{status=s;},$:name=>{if(!dom.has(name))dom.set(name,elem());return dom.get(name)}};
vm.createContext(root);
const pick=(start,end)=>{const i=html.indexOf(start),j=html.indexOf(end,i);assert(i>=0&&j>i,start);return html.slice(i,j)};
vm.runInContext(pick('function showRemote(', "$('labConnect').onclick")+'\n'+pick('function normalize(','const reasonsKr='),root);
root.$('file').onchange=async(e,remote,verified)=>{loaded=JSON.parse(await e.target.files[0].text()).records;normalized=root.normalize(loaded,remote,verified);};
const client=ctx.SoohoStudy.client({key:()=>key,owner:()=>connected}),checks=[];
const check=(name,ok)=>checks.push({name,ok:!!ok});
async function run(failed=[]){failures=new Set(failed);root.lab=client;root.loading=false;root.batch=0;connected=true;status='';loaded=normalized=null;fetches=[];await root.loadRemote();return {loaded,normalized,status,fetches:[...fetches]};}
(async()=>{
 await client.start();
 // Known unavailable AI index: do not invent the "no review" state.
 failures=new Set(['review']);let q=null;try{q=await client.ownerQueue()}catch(_){}
 check('review index failure still shows six owners',q?.length===6);
 check('review index unknown, never pending',q?.every(x=>x.reviewState==='unavailable'&&x.sourceKinds.includes('ai-review-unavailable')));
 check('independent verdict survives index failure',q?.find(x=>x.id===D)?.verdictIds?.[0]===VId);
 let partial=await run(['review']);
 check('partial index plus missing owner still renders page',partial.loaded?.length===6);
 check('three checked owner rows and three held placeholders',partial.normalized?.filter(x=>!x.readOnly).length===3&&partial.normalized?.filter(x=>x.readOnly).length===3);
 check('missing/corrupt/invalid rows are reference-only and keep IDs',[A,C,E].every(id=>partial.normalized?.find(x=>x.recordId===id)?.readOnly===true));
 check('corrupt or unconfirmed body not disclosed',!!partial.loaded&&!JSON.stringify(partial.loaded).includes('DO-NOT-DISPLAY')&&!JSON.stringify(partial.loaded).includes('fixture-bar"'));
 check('no content invented for held records',partial.normalized?.filter(x=>x.readOnly).every(x=>!x.source&&!x.guess&&!x.proposal));
 check('independent verdict history displayed',partial.normalized?.find(x=>x.recordId===D)?.sourceLinks?.some(x=>x.id===VId&&x.checked));
 check('unknown index displayed separately rather than pending',partial.normalized?.filter(x=>!x.readOnly).every(x=>x.info.includes('AI 검수 목록 대조 보류')&&!x.info.includes('AI 검수 대기')));
 check('counts separate owner readback from held, unknown index slots',/확정 기록 대조 3건, 보류 3건/.test(partial.status)&&/목록 대조 보류 3건/.test(partial.status));
 check('range reflects all six slots',root.$('labRange').textContent==='1–6 / 6건');
 check('only one read per parent index',partial.fetches.filter(x=>!x.id).length===3);
 // All indexes healthy: missing and malformed individual owner bodies still
 // cannot suppress the other legitimate rows or their independent links.
 let clean=await run();
 check('all indexes healthy page rendered despite parent errors',clean.loaded?.length===6);
 check('AI opinion is a linked source, not an original-based answer',clean.normalized?.find(x=>x.recordId===B)?.sourceLinks?.some(x=>x.id===RId&&x.checked&&x.text.includes('수정 전후만 검토')));
 check('valid source links neither duplicate nor overwrite',clean.normalized?.find(x=>x.recordId===D)?.sourceLinks?.filter(x=>x.id===VId).length===1);
 check('known absent AI remains pending',clean.normalized?.find(x=>x.recordId===F)?.info.includes('AI 검수 대기'));
 check('owner missing original remains held for objective ground truth',clean.normalized?.filter(x=>!x.readOnly).every(x=>!x.source&&x.info.includes('원본 대조 보류')));
 let verdictFail=await run(['verdict']);
 check('verdict index failure keeps AI and marks independent unknown',verdictFail.normalized?.find(x=>x.recordId===B)?.sourceLinks?.some(x=>x.id===RId)&&verdictFail.normalized?.find(x=>x.recordId===B)?.info.includes('비공개 연구실 목록 대조 보류'));
 let both=await run(['review','verdict']);
 check('two failed child indexes still show owner page and count both slots',both.loaded?.length===6&&/목록 대조 보류 6건/.test(both.status));
 loopReview=true;reviewPages=0;let loop=await run();loopReview=false;
 check('repeated cursor stops and marks index unavailable',reviewPages===2&&loop.loaded?.length===6&&loop.normalized?.find(x=>x.recordId===B)?.info.includes('AI 검수 목록 대조 보류'));
 check('partial cursor history is not falsely displayed as fully checked',!!loop.normalized&&!loop.normalized.some(x=>x.sourceLinks.some(l=>l.id===RId)));
 const goodReview=pages.review;pages.review=[null];let malformed=await run();pages.review=goodReview;
 check('malformed child index row is held without suppressing owners',malformed.loaded?.length===6&&malformed.normalized?.find(x=>x.recordId===B)?.info.includes('AI 검수 목록 대조 보류'));
 let ownerFail=await run(['owner']);
 check('owner index failure not falsely treated as empty or successful',ownerFail.loaded===null&&ownerFail.status.includes('불러오기 실패'));
 // Full success negative control: no errors and existing order unchanged.
 pages.owner=[row(B,26),row(D,24),row(F,22)];let valid=await run();
 check('healthy 3-row page preserves pending-first order',valid.normalized?.map(x=>x.recordId).join()=== [F,D,B].join());
 check('healthy page all editable owner rows, no synthetic holds',valid.normalized?.every(x=>!x.readOnly)&&valid.normalized?.length===3);
 check('healthy page has no held readback',/보류 0건/.test(valid.status));
 // Session switch during a body fetch: nothing from old session rendered.
 intercept=(kind,id)=>{if(kind==='owner'&&id){connected=false;root.lab=null;}};
 const switched=await run();intercept=null;
 check('session switch aborts and renders no old data',switched.loaded===null);
 // A switch after the remote page starts its asynchronous file read must also
 // prevent normalization of private contents. Execute the real import callback.
 vm.runInContext(pick("$('file').onchange=async", "$('connect').onclick="),root);
 let normalizeCalls=0,currentImport=true;const originalNormalize=root.normalize;
 root.normalize=(...args)=>{normalizeCalls++;return originalNormalize(...args);};
 await root.$('file').onchange({target:{files:[{size:0,text:async()=>{currentImport=false;return JSON.stringify({records:[]});}}]}},true,new Set(),()=>currentImport);
 check('session change during asynchronous remote import prevents normalization',normalizeCalls===0);
 console.log(JSON.stringify({passed:checks.filter(x=>x.ok).length,total:checks.length,partialStatus:partial.status,cleanStatus:clean.status,checks},null,2));
 if(!baseline)assert(checks.every(x=>x.ok),'owner page partial read, isolation, counts and connection guard');
})().catch(e=>{console.error(e);process.exitCode=1});
