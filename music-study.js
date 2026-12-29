/* Owner-only outbox shared by the score viewer and the private review site.
   No key is retained in the queue. Only the fixed Worker origin is contacted. */
(function(root){
 'use strict';
 const base='https://sooho-sound.hotuni.workers.dev/study/';
 const hash=async text=>[...new Uint8Array(await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const stringify=o=>JSON.stringify(o), copy=o=>JSON.parse(stringify(o));
 function client({key,owner,busy=()=>false,status=()=>{},review}){
   let running=false,timer,again=false,delay=3500,lastError='',checked=0,auth='',scope='',reviewing=false;
   const storage=root.localStorage;
   const ready=()=>!!key()&&key()===auth&&scope&&owner();
   const set=(msg='')=>{lastError=msg;status(state());};
   function keys(){
     const names=[];if(!ready())return names;
     for(let i=0;i<storage.length;++i){const n=storage.key(i);if(n?.startsWith(scope+'q.'))names.push(n);}
     const late=new Set(names.filter(n=>/^\{"v":1,"kind":"(?:review|verdict)"/.test(storage.getItem(n))));
     return names.sort((a,b)=>Number(late.has(a))-Number(late.has(b))||a.localeCompare(b));
   }
   function state(){return {pending:keys().length,checked,error:lastError,connected:!!ready()};}
   async function api(path,method='GET',body){
     const k=key();if(!k||!owner())throw Error('관리자 연결 필요');
     const r=await root.fetch(base+path,{method,headers:{Authorization:'Bearer '+k,...(body?{'Content-Type':'application/json'}:{})},
       cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000),body});
     if(k!==key()||!owner())throw Error('계정 변경');
     if(!r.ok)throw Error('R2 '+r.status);
     return r.json();
   }
   async function start(){
     const k=key();if(!k||!owner())return false;
     const pre='sooho.study.v1.'+(await hash('scope-v1:'+k)).slice(0,24)+'.';
     if(k!==key()||!owner())return false;
     if(scope!==pre){todoReview.clear();checked=0;lastError='';}
     scope=pre;auth=k;wake();return true;
   }
   function wake(ms=1300){
     if(running){again=true;return;}
     root.clearTimeout(timer);timer=root.setTimeout(()=>flush().catch(()=>{}),ms);
   }
   async function list(kind){
     const out=[],pre=scope,seenCursors=new Set();let cursor='';
     do{const r=await api(kind+(cursor?'?cursor='+encodeURIComponent(cursor):''));
       if(pre!==scope||!ready())throw Error('계정 변경');
       if(!Array.isArray(r.items)||r.items.some(x=>!x||typeof x.id!=='string'||!/^[0-9a-f]{64}$/.test(x.id)))throw Error('목록 형식 대조 보류');
       out.push(...r.items);cursor=r.cursor;
       // A truncated or looping index cannot establish that a review is absent.
       if(cursor!==null&&(typeof cursor!=='string'||!cursor))throw Error('목록 끝 대조 보류');
       if(cursor&&(seenCursors.has(cursor)||out.length>=20000||seenCursors.size>=2000))throw Error('목록 끝 대조 보류');
       if(cursor)seenCursors.add(cursor);
     }while(cursor);
     return out.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
   }
   // Partition the entire index before slicing the first page. An opinion is
   // never evidence that the original score or audio was actually checked.
   async function ownerQueue(){
     const pre=scope;
     // An unavailable child index is not evidence that no review exists.
     // Do not let one child index hide independently readable owner edits.
     const [owners,reviewIndex,verdictIndex]=await Promise.allSettled(['owner','review','verdict'].map(list));
     if(!ready()||scope!==pre)throw Error('계정 변경');
     if(owners.status!=='fulfilled')throw owners.reason;
     const rows=owners.value,reviews=reviewIndex.status==='fulfilled'?reviewIndex.value:[],
       verdicts=verdictIndex.status==='fulfilled'?verdictIndex.value:[];
     const byParent=items=>{
       const claims=new Map(),index=new Map(),conflicts=new Map();
       for(const r of items){
         const parent=r.parent??null,parentKind=r.parentKind??null;
         let claim=claims.get(r.id);
         if(!claim){claim={parent,parentKind,owners:new Set(),conflict:false};claims.set(r.id,claim);}
         if(claim.parent!==parent||claim.parentKind!==parentKind)claim.conflict=true;
         if(parentKind==='owner'&&typeof parent==='string'&&/^[0-9a-f]{64}$/.test(parent))claim.owners.add(parent);
       }
       // Exact retry overlaps collapse; contradictory claims for one content
       // ID cannot count as a linked source for any implicated owner.
       for(const [id,claim] of claims)for(const parent of claim.owners){
         const dst=claim.conflict?conflicts:index,ids=dst.get(parent)||[];
         ids.push(id);dst.set(parent,ids);
       }
       return {index,conflicts};
     };
     const opinions=byParent(reviews),judgments=byParent(verdicts);
     // Paged results can overlap during retry; keep one row per owner ID.
     const distinct=new Map();for(const r of rows)if(!distinct.has(r.id))distinct.set(r.id,r);
     const rank=state=>state==='pending'?0:state==='unavailable'?1:2;
     return [...distinct.values()].map(r=>{
       const reviewIds=opinions.index.get(r.id)||[],verdictIds=judgments.index.get(r.id)||[];
       const reviewConflictIds=opinions.conflicts.get(r.id)||[],verdictConflictIds=judgments.conflicts.get(r.id)||[];
       const reviewId=reviewIds[0],verdictId=verdictIds[0];
       // Keep the four authorities separate. A linked AI opinion or study report
       // never upgrades an owner edit to verified ground truth.
       const reviewState=reviewIndex.status!=='fulfilled'||reviewConflictIds.length?'unavailable':reviewId?'linked':'pending',
         verdictState=verdictIndex.status!=='fulfilled'||verdictConflictIds.length?'unavailable':verdictId?'linked':'pending';
       const sourceKinds=['owner-confirmed',
         reviewState==='linked'?'ai-review':reviewState==='unavailable'?'ai-review-unavailable':'ai-review-pending',
         verdictState==='linked'?'private-lab-verdict':verdictState==='unavailable'?'private-lab-unavailable':'private-lab-pending'];
       return {...r,reviewId,verdictId,reviewIds,verdictIds,reviewConflictIds,verdictConflictIds,sourceKinds,reviewState,verdictState};
     }).sort((a,b)=>rank(a.reviewState)-rank(b.reviewState)||rank(a.verdictState)-rank(b.verdictState));
   }
   async function read(kind,id){
     if(!/^[0-9a-f]{64}$/.test(id))throw Error('잘못된 기록 번호');
     const pre=scope,o=await api(kind+'/'+id);
     if(o.kind!==kind||await hash(stringify(o))!==id)throw Error('기록 대조 실패');
     if(pre!==scope||!ready())throw Error('계정 변경');
     return o;
   }
   // A repeated click on the same change is a no-op. A→B→A uses a new predecessor.
   let chain=Promise.resolve();
   function enqueue(kind,data,at=Date.now()){
     if(!owner()||!key())return Promise.resolve(false);
     const snapshot=copy(data),k=key();
     if(kind==='owner')Object.assign(snapshot,{origin:'owner-confirmed',evidenceStatus:'missing-original',groundTruth:false});
     if(kind==='candidate')Object.assign(snapshot,{origin:snapshot.sourceKind==='private-file-owner-edit'?'imported-owner-edit-unverified':snapshot.kind==='gpt-proposal'?'ai-proposal':'engine-candidate',groundTruth:false});
     if(kind==='review'){
       Object.assign(snapshot,{origin:'ai-review',confirmed:false,groundTruth:false});
       if(snapshot.scope==='change-only'||snapshot.parentKind==='owner'){
         snapshot.opinion=snapshot.decision;
         snapshot.decision='uncertain';
         snapshot.evidenceStatus='missing-original';
       }
     }
     const job=chain.then(async()=>{
       if(k!==key()||(!ready()&&!await start()))return false;
       const pre=scope;
       const identity=kind==='owner'?[snapshot.type,snapshot.song,snapshot.file,snapshot.bars,snapshot.audio,snapshot.track,snapshot.bar]:[kind,snapshot.t||at,snapshot.parent||''];
       const sig=await hash(stringify(kind==='owner'?[snapshot.after]:snapshot));
       const lastKey=pre+'last.'+await hash(stringify(identity));
       const last=storage.getItem(lastKey)||'';
       if(last.split('.')[0]===sig)return last.slice(65);
       const payload={v:1,kind,t:at,data:snapshot};
       if(kind==='owner'&&last.length===129)payload.previous=last.slice(65);
       const body=stringify(payload),id=await hash(body);
       if(!ready()||scope!==pre||k!==key())return false;
       if(new TextEncoder().encode(body).length>2097152)throw Error('단일 기록 크기 초과');
       storage.setItem(pre+'q.'+id,body);
       if(kind==='owner')try{storage.setItem(lastKey,sig+'.'+id);}catch(_){}
       if(kind==='review')try{storage.setItem(pre+'checked.'+snapshot.parent,id);}catch(_){}
       wake();set();return id;
     });
     chain=job.catch(()=>{set('기기 저장 공간 또는 기록 크기를 확인하세요');return false;});
     return chain;
   }
   async function flush(){
     if(running||!ready())return;
     if(busy()||root.navigator?.onLine===false){if(keys().length)wake(15000);return;}
     running=true;again=false;let failed=false;
     const pre=scope;
     try{
       for(const name of keys().slice(0,8)){
         if(!ready()||pre!==scope||busy())break;
         const body=storage.getItem(name);if(!body)continue;
         let o;
         const id=name.slice(-64);
         if(await hash(body)!==id){set('손상된 대기 기록 보존');continue;}
         try{o=JSON.parse(body);}catch(_){continue;}
         if(!/^(owner|review|candidate|verdict)$/.test(o.kind))continue;
         if(!ready()||pre!==scope||busy())break;
         const ack=await api(o.kind+'/'+id,'PUT',body);
         if(ack.id!==id||ack.verified!==true)throw Error('저장 확인 대기');
         if(pre!==scope||!ready())throw Error('계정 변경');
         const back=await read(o.kind,id);
         if(stringify(back)!==body||pre!==scope||!ready())throw Error('저장 대조 실패');
         if(storage.getItem(name)===body)storage.removeItem(name);
         checked++;delay=3500;set();
         if(o.kind==='owner'&&review)tryReview(id,o.data);
       }
     }catch(e){failed=true;delay=Math.min(300000,delay*2);set('재전송 대기 · '+e.message);}
     finally{running=false;if(again||keys().length)wake(failed?delay:2500);}
   }
   const todoReview=new Map();
   async function tryReview(id,data){
     if(id&&ready()&&!storage.getItem(scope+'checked.'+id))todoReview.set(id,data);
     if(!review||reviewing||!ready()||!todoReview.size)return;
     if(busy()){root.setTimeout(()=>tryReview(),15000);return;}
     const pre=scope;reviewing=true;
     try{
       for(const [parent,input] of todoReview){
         if(!ready()||scope!==pre)break;if(busy()){root.setTimeout(()=>tryReview(),15000);break;}
         const result=await review(input);
         if(!ready()||scope!==pre)break;
         if(!result){todoReview.clear();break;}
         const stored=await enqueue('review',{...result,type:input.type,engine:input.engine,parent,parentKind:'owner',confirmed:false});
         if(!stored||scope!==pre)break;
         todoReview.delete(parent);
       }
     }catch(_){/* the original remains in R2, still pending */}finally{reviewing=false;}
   }
   root.addEventListener?.('online',()=>wake());
   root.addEventListener?.('pageshow',()=>wake());
   return {start,state,connected:()=>!!ready(),enqueue,flush,list,ownerQueue,read,tryReview,api,reviewQueued:id=>ready()&&!!storage.getItem(scope+'checked.'+id)};
 }
 root.SoohoStudy={client,hash};
})(typeof window!=='undefined'?window:globalThis);
