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
     const late=new Set(names.filter(n=>storage.getItem(n)?.startsWith('{"v":1,"kind":"review"')));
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
     scope=pre;auth=k;wake();return true;
   }
   function wake(ms=1300){
     if(running){again=true;return;}
     root.clearTimeout(timer);timer=root.setTimeout(()=>flush().catch(()=>{}),ms);
   }
   async function list(kind){
     const out=[];let cursor='';
     do{const r=await api(kind+(cursor?'?cursor='+encodeURIComponent(cursor):''));
       out.push(...r.items);cursor=r.cursor;
     }while(cursor&&out.length<20000);
     return out.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
   }
   async function read(kind,id){
     if(!/^[0-9a-f]{64}$/.test(id))throw Error('잘못된 기록 번호');
     const o=await api(kind+'/'+id);
     if(o.kind!==kind||await hash(stringify(o))!==id)throw Error('기록 대조 실패');
     return o;
   }
   // A repeated click on the same change is a no-op. A→B→A uses a new predecessor.
   let chain=Promise.resolve();
   function enqueue(kind,data,at=Date.now()){
     if(!owner()||!key())return Promise.resolve(false);
     const snapshot=copy(data),k=key();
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
         const ack=await api(o.kind+'/'+id,'PUT',body);
         if(ack.id!==id||ack.verified!==true)throw Error('저장 확인 대기');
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
     reviewing=true;
     try{
       for(const [parent,input] of todoReview){
         if(!ready())break;if(busy()){root.setTimeout(()=>tryReview(),15000);break;}
         const result=await review(input);if(!result){todoReview.clear();break;}
         const stored=await enqueue('review',{...result,parent,parentKind:'owner',confirmed:false});
         if(!stored)break;
         todoReview.delete(parent);
       }
     }catch(_){/* the original remains in R2, still pending */}finally{reviewing=false;}
   }
   root.addEventListener?.('online',()=>wake());
   root.addEventListener?.('pageshow',()=>wake());
   return {start,state,enqueue,flush,list,read,tryReview,api,reviewQueued:id=>ready()&&!!storage.getItem(scope+'checked.'+id)};
 }
 root.SoohoStudy={client,hash};
})(typeof window!=='undefined'?window:globalThis);
