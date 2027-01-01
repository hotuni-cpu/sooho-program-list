// Workers and the standby Edge Function share one private bucket. No public release writes.
// The release importer publishes READY last. Clients must use the same generation on both hosts.
import { gptRoute } from './gpt-review.js';
import { homrArchive } from './homr-models.js';
const ROOT='sooho-v2/', INDEX=ROOT+'shared.json', REG=ROOT+'devices.json';
const MB=1024*1024, MAX=95*MB;
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Methods':'GET,HEAD,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers':'Authorization,Content-Type,Range,X-Sooho-Key,X-Sooho-Auth,X-Sooho-Store,Mcp-Session-Id,Mcp-Protocol-Version',
  'Access-Control-Expose-Headers':'Content-Length,Content-Range,ETag,Accept-Ranges','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const error=(status,message)=>reply({error:message},status);
// Intercept before either runtime can enter legacy routes, consume QR codes,
// relay signals, fill caches or reserve quota. Only a full-mode readiness
// check may read the marker while locked. A 423 is not a retryable outage.
export function maintenance(req,path,env,cors){
  if(env.SOOHO_MAINTENANCE!=='1')return null;
  const h={...headers,...cors,'Cache-Control':'no-store'};
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
  const probe=req.method==='GET'&&path==='/capabilities';
  if(probe&&env.SOOHO_FULL==='1')return null;
  const body=probe?{maintenance:true,full:false,generation:env.STORE_GENERATION,storage:env.SOOHO_STORAGE}
    :{maintenance:true,error:'서버 점검 중입니다. 저장을 잠시 멈춰 주세요.'};
  return new Response(JSON.stringify(body),{status:423,headers:h});
}
const encoder=new TextEncoder();
export async function digest(value){
  const bytes=typeof value==='string'?encoder.encode(value):value;
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
const keyOf=req=>req.headers.get('x-sooho-auth')||(/^Bearer (.+)$/.exec(req.headers.get('authorization')||'')?.[1]||'');
const owner=role=>role==='admin'||role==='device';
const same=(a,b)=>{if(!a||!b||a.length>512||b.length>512)return false;let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;};
async function read(bucket,key,initial){
  const obj=await bucket.get(key);
  if(!obj){if(initial===undefined)throw Error('missing private store');return {data:initial};}
  if(!obj.etag)throw Error('version required');
  return {data:await obj.json(),etag:obj.etag};
}
// Retry only a rejected conditional update. Never repeat a side effect after a lost response.
export async function update(bucket,key,initial,change){
  for(let n=0;n<5;n++){
    const {data,etag}=await read(bucket,key,initial===undefined?undefined:structuredClone(initial));
    const result=change(data);
    if(result instanceof Response)return result;
    const saved=await bucket.put(key,JSON.stringify(data),{onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json'}});
    if(saved)return result;
  }
  return error(409,'동시 저장 충돌');
}
async function role(req,env){
  const key=keyOf(req), shared=req.headers.get('x-sooho-key')||'';
  if(same(key,env.ADMIN_KEY)||same(shared,env.ADMIN_KEY))return 'admin';
  if(key&&key.length<=512&&!same(key,env.VIEW_KEY)){
    const reg=(await read(env.MODELS,REG)).data;
    if(reg.devices.includes(await digest(key)))return 'device';
  }
  return same(key,env.VIEW_KEY)||same(shared,env.VIEW_KEY)?'member':'';
}
// 20번: 소유자와 등록 기기만 같은 보드를 공유한다. 일반 회원/공개 자료와 분리한다.
// 구형 앱의 저장으로 새 편집이 사라지지 않도록 직전 버전이 일치할 때만 조건부 쓰기한다.
export async function pedalBoard(req,bucket,authorized){
 if(!authorized)return error(403,'관리자 또는 등록 기기가 필요합니다');
 const key='private-pedalboard/owner-v1.json';
 const empty={revision:0,board:null};
 if(req.method==='GET')return reply((await read(bucket,key,empty)).data);
 if(req.method!=='PUT')return error(405,'GET, PUT');
 if(Number(req.headers.get('content-length'))>250000)return error(413,'보드 용량 초과');
 const raw=await req.text();
 if(raw.length>250000)return error(413,'보드 용량 초과');
 let data;
 try{data=JSON.parse(raw)}catch{return error(400,'JSON 오류')}
 const b=data?.board;
 const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
 if(!Number.isSafeInteger(data?.revision)||!record(b)||b.version!==1||!record(b.layout)||!record(b.state)||
   !Object.entries(b.layout).every(([id,p])=>/^(?:[0-9]|1[0-9]|2[0-2])$/.test(id)&&Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
   !Object.entries(b.state).every(([id,s])=>/^(?:[0-9]|1[0-9]|2[0-2])$/.test(id)&&record(s)))return error(400,'보드 형식 오류');
 const result=await update(bucket,key,empty,current=>{
  if(current.revision!==data.revision)return error(409,'다른 기기에서 먼저 저장했습니다');
  current.revision++;current.board=b;
  return {revision:current.revision}
 });
 return result instanceof Response?result:reply(result)
}
async function devices(req,env,path,who){
  if(req.method!=='POST')return error(405,'POST');
  const pair=path==='/pair';
  if((pair&&!owner(who))||(path==='/claim'&&who!=='admin'))return error(403,'관리자 또는 등록 기기가 필요합니다');
  const b=pair?{}:await req.json().catch(()=>null);
  if(!pair&&(typeof b?.key!=='string'||b.key.length<16||b.key.length>512))return error(400,'기기 키 형식 오류');
  const token=pair?crypto.randomUUID().replaceAll('-',''):b.token;
  if(path!=='/claim'&&!/^[a-f0-9]{32}$/.test(token||''))return error(400,'QR 형식 오류');
  const th=await digest(token||''),dh=await digest(b.key||'');
  return update(env.MODELS,REG,undefined,reg=>{
    const now=Date.now();reg.tokens=reg.tokens.filter(t=>t.exp>now);
    if(pair){
      if(reg.tokens.length>=64)return error(429,'QR 발급 한도');
      reg.tokens.push({t:th,exp:now+600000});return {token,expires:10};
    }
    if(path==='/claim'&&reg.devices.length)return error(403,'이미 등록된 기기가 있습니다');
    if(path==='/join'){
      const i=reg.tokens.findIndex(t=>same(t.t,th));
      if(i<0)return error(403,'만료되었거나 사용한 QR입니다');
      reg.tokens.splice(i,1);
    }
    if(!reg.devices.includes(dh))reg.devices.push(dh);
    return {ok:true,devices:reg.devices.length};
  }).then(x=>x instanceof Response?x:reply(x));
}
export const FILE=/^([a-f0-9]{24})\.(json|audio|gp|pdf|png|jpg|s-(?:bass|drums|other|vocal|guitar|piano)\.mp3)$/;
export const FIX=/^fix-[a-f0-9]{24}\.(json|pdf|png|jpg|gp)$/;
export function meta(d){
  return {audioId:typeof d.audioId==='string'&&/^[0-9a-f]{24}$/.test(d.audioId)?d.audioId:'',
    title:String(d.title||'').slice(0,512),at:Number(d.at)||0,fromVideo:!!d.fromVideo,hasOptions:!!d.opts,
    kind:d.kind==='folder'?'folder':'score',folder:typeof d.folder==='string'?d.folder:'',gpName:typeof d.gpName==='string'?d.gpName:''};
}
function listing(index){
  const items=[];
  for(const [name,entry] of Object.entries(index)){
    if(!entry.meta||!FILE.test(name))continue;
    const id=name.slice(0,24),has=k=>!!index[id+'.'+k];
    const audio=k=>!!index[(entry.meta.audioId||id)+'.'+k];
    items.push({...entry.meta,id,sound:audio('audio'),files:{gp:has('gp'),pdf:has('pdf'),image:has('jpg')||has('png'),
      stems:['vocal','bass','drums','other','guitar','piano'].filter(k=>audio('s-'+k+'.mp3'))}});
  }
  return reply({items:items.sort((a,b)=>b.at-a.at)});
}
async function shared(req,bucket,path,who){
  if(!who)return error(401,'공유 암호가 필요합니다');
  if(path==='/list')return req.method==='GET'?listing((await read(bucket,INDEX)).data):error(405,'GET');
  const name=path.slice(3),fix=FIX.test(name);
  if(req.method==='DELETE'){
    if(!owner(who))return error(403,'삭제 권한이 없습니다');
    if(!/^[a-f0-9]{24}$/.test(name))return error(400,'잘못된 이름');
    const result=await update(bucket,INDEX,undefined,index=>{
      let removed=0;
      const inUse=Object.entries(index).some(([key,item])=>key!==name+'.json'&&item.meta?.audioId===name);
      for(const file of Object.keys(index)){
        if(!file.startsWith(name+'.'))continue;
        if(inUse&&(file===name+'.audio'||file.startsWith(name+'.s-')))continue;
        delete index[file];removed++;
      }
      return {ok:true,removed};
    });
    return result instanceof Response?result:reply(result);
  }
  if(!fix&&!FILE.test(name))return error(400,'잘못된 파일명');
  if(fix&&!owner(who))return error(403,'교정 기록은 개인 자료입니다');
  if(req.method==='GET'||req.method==='HEAD'){
    const item=(await read(bucket,INDEX)).data[name];
    if(!item)return error(404,'없는 파일');
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range')||'');
    const start=range?Number(range[1]):0,end=range?.[2]?Math.min(Number(range[2]),item.size-1):item.size-1;
    if(start>end||!Number.isSafeInteger(start))return error(416,'범위 오류');
    const h={...headers,'Content-Type':item.type,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes',ETag:'"'+item.hash+'"'};
    if(range)h['Content-Range']='bytes '+start+'-'+end+'/'+item.size;
    const obj=req.method==='HEAD'?null:await bucket.get(ROOT+'objects/'+item.hash,range?{range:{offset:start,length:end-start+1}}:undefined);
    if(req.method!=='HEAD'&&!obj)return error(503,'저장된 파일 확인이 필요합니다');
    return new Response(obj?.body||null,{status:range?206:200,headers:h});
  }
  if(req.method!=='PUT')return error(405,'지원하지 않는 요청');
  const isJson=name.endsWith('.json'),limit=fix?(isJson?2:40)*MB:MAX;
  if(Number(req.headers.get('content-length'))>limit)return error(413,'용량 초과');
  const body=await req.arrayBuffer(),size=body.byteLength;
  if(!size||size>limit)return error(size?413:400,'파일 크기 오류');
  const item={size,type:isJson?'application/json; charset=utf-8':'application/octet-stream',hash:await digest(body)};
  if(isJson){
    try{const value=JSON.parse(new TextDecoder().decode(body));if(!fix)item.meta=meta(value);}
    catch{return error(400,'JSON 형식 오류');}
  }
  // Store immutable bytes before the index swap. A failed write never removes the previous file.
  await bucket.put(ROOT+'objects/'+item.hash,body,{httpMetadata:{contentType:item.type}});
  const out=await update(bucket,INDEX,undefined,index=>{index[name]=item;return {ok:true,name,size};});
  return out instanceof Response?out:reply(out);
}
function quota(bucket){
  return {idFromName:x=>x,get:()=>({async fetch(url,init){
    const {limit}=JSON.parse(init.body),day=new Date(Date.now()+32400000).toISOString().slice(0,10);
    const key=ROOT+'quota/'+day+'.json';
    if(url.endsWith('/status'))return reply({ok:true,used:(await read(bucket,key,{used:0})).data.used,day,limit});
    const result=await update(bucket,key,{used:0},d=>{
      if(d.used>=limit)return reply({ok:false,used:d.used,limit,day},429);
      return {ok:true,used:++d.used,limit,day};
    });
    return result instanceof Response?result:reply(result);
  }})};
}
function decode64(s){
  const b=atob(s||'');return Uint8Array.from(b,c=>c.charCodeAt(0));
}
function encode64(bytes){
  let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);
}
// The connector enters through the same authorization checks as the browser.
// A sequence is ordered, scoped to the caller and file, and expires after 30 minutes.
async function chunk(bucket,caller,path,a,bytes){
  if(!bytes.length||bytes.length>4*MB||!Number.isInteger(a.parts)||a.parts>400||!Number.isInteger(a.part)||a.part<0||a.part>=a.parts)return error(400,'조각 번호 또는 크기 오류');
  const prefix=ROOT+'tmp/'+await digest(caller+'\n'+path)+'/',state=prefix+'state';
  const hash=await digest(bytes);
  await bucket.put(prefix+hash,bytes);
  const result=await update(bucket,state,{},d=>{
    if(a.part===0){
      if(d.parts&&d.at>Date.now()-1800000)return error(409,'다른 업로드가 진행 중입니다');
      Object.assign(d,{parts:a.parts,hashes:[],size:0,at:Date.now()});
    }
    if(a.part>0&&d.parts===a.parts&&d.hashes.length===a.part+1&&d.hashes[a.part]===hash)return d;
    if(d.parts!==a.parts||d.at<Date.now()-1800000||d.hashes.length!==a.part)return error(409,'조각 순서 오류');
    d.size+=bytes.length;if(d.size>MAX)return error(413,'용량 초과');
    d.hashes.push(hash);return d;
  });
  if(result instanceof Response)return result;
  if(a.part+1<a.parts)return reply({ok:true,part:a.part});
  const combined=new Uint8Array(result.size);
  let offset=0;
  for(const h of result.hashes){
    const obj=await bucket.get(prefix+h);if(!obj)return error(409,'조각 누락');
    const data=new Uint8Array(await obj.arrayBuffer());combined.set(data,offset);offset+=data.length;
  }
  if(offset!==combined.length)return error(409,'파일 크기 불일치');
  return {combined,state,result};
}
export async function connectorCall(env,a,outer,dispatch){
  const path=String(a.path||''),method=String(a.method||'GET').toUpperCase();
  if(!/^\/(?:s\/[a-z0-9.-]+|m\/[a-z0-9._-]+|list|check|band\/(?:time|wait|send)|(?:learn|r2\/(?:music-[a-z]+|secret))(?:\/[^/?#]+)?)(?:\?[^#]*)?$/.test(path)||
     !['GET','PUT','POST','DELETE'].includes(method))return {status:400,body:''};
  const url=new URL('https://local.invalid'+path);
  if(url.pathname!==path.split('?')[0]||url.origin!=='https://local.invalid')return {status:400,body:''};
  const h=new Headers();
  if(a.auth)h.set('Authorization','Bearer '+a.auth);
  else if(keyOf(outer))h.set('Authorization','Bearer '+keyOf(outer));
  if(outer.headers.has('x-sooho-key'))h.set('x-sooho-key',outer.headers.get('x-sooho-key'));
  if(a.contentType)h.set('Content-Type',a.contentType);
  const offset=Math.max(0,Math.floor(Number(a.offset)||0)),len=Math.min(4*MB,Math.max(1,Math.floor(Number(a.length)||4*MB)));
  const ranged=method==='GET'&&/^\/(s|m)\//.test(path);
  if(ranged)h.set('Range','bytes='+offset+'-'+(offset+len-1));
  let body=method==='GET'?undefined:decode64(a.body),upload;
  if(method==='PUT'&&a.parts>1){
    const req=new Request(url,{headers:h}),who=await role(req,env);
    const normal=path.startsWith('/s/')&&FILE.test(path.slice(3));
    if(!who||(!normal&&!(owner(who)&&/^\/r2\/music-score\/[^/?]+$/.test(path))))return {status:403,body:''};
    upload=await chunk(env.MODELS,keyOf(req)||h.get('x-sooho-key'),path,a,body);
    if(upload instanceof Response)return {status:upload.status,part:a.part,body:''};
    body=upload.combined;
  }
  const res=await dispatch(new Request(url,{method,headers:h,body}));
  if(res.ok&&upload)await update(env.MODELS,upload.state,{},d=>{
    if(d.at!==upload.result.at)return error(409,'다른 업로드');
    d.parts=0;d.hashes=[];return true;
  }).catch(()=>{});
  const bytes=new Uint8Array(await res.arrayBuffer()),range=res.headers.get('Content-Range');
  return {status:res.status===206?200:res.status,type:res.headers.get('Content-Type')||'',
    total:range?Number(range.split('/')[1]):bytes.length,offset:ranged?offset:0,body:encode64(bytes),...(upload?{size:body.length}:{})};
}
export async function fullServer(req,env,api){
  const url=new URL(req.url),p=url.pathname,m=req.method,bucket=env.MODELS;
  if(m==='OPTIONS')return new Response(null,{status:204,headers});
  if(!['supabase','r2'].includes(env.SOOHO_STORAGE)||!bucket||!env.VIEW_KEY||!env.ADMIN_KEY||!env.STORE_GENERATION||env.ADMIN_KEY===env.VIEW_KEY)return error(503,'저장소 설정 필요');
  const expected=req.headers.get('x-sooho-store');
  if(expected&&expected!==env.STORE_GENERATION)return error(409,'서버 버전 불일치');
  const ready=await bucket.get(ROOT+'ready.json');
  const marker=ready&&await ready.json();
  if(!marker||marker.generation!==env.STORE_GENERATION||marker.storage!==env.SOOHO_STORAGE)return error(503,'저장소 이전 확인 필요');
  if(p==='/capabilities'&&m==='GET'){
    const locked=env.SOOHO_MAINTENANCE==='1';
    return reply({full:true,maintenance:locked,generation:marker.generation,storage:marker.storage,storeId:marker.storeId},locked?423:200);
  }
  // Owner and study records stay on R2. Never switch to a second learning store.
  if(p.startsWith('/study/')){
    if(env.SOOHO_STORAGE!=='r2')return error(409,'학습 저장소는 R2로 유지합니다');
    return api.study(req,env);
  }
  if(p==='/mcp'&&Number(req.headers.get('Content-Length'))>7*MB)return error(413,'MCP 요청이 너무 큽니다');
  if(['/check','/claim','/pair','/join'].includes(p)&&Number(req.headers.get('Content-Length'))>8192)return error(413,'요청이 너무 큽니다');
  if(p==='/mcp')return api.mcp(req,{...env,connector:a=>connectorCall(env,a,req,r=>fullServer(r,env,api))});
  if(p.startsWith('/gpt/')){
    const h=new Headers(req.headers);
    if(h.has('x-sooho-auth'))h.set('Authorization','Bearer '+h.get('x-sooho-auth'));
    return gptRoute(new Request(req,{headers:h}),{...env,GPT_QUOTA:quota(bucket)});
  }
  if(p==='/check'&&m==='POST')return api.check(req,env);
  if(p.startsWith('/band/'))return api.band(req,p,env);
  if(p.startsWith('/homr/0.6.3/')&&m==='GET')return homrArchive(bucket,p.slice('/homr/0.6.3/'.length));
  if(p.startsWith('/m/')&&['HEAD','GET'].includes(m))return api.getModel(req,env,p.slice(3));
  const who=await role(req,env);
  if(p==='/pedalboard')return pedalBoard(req,bucket,owner(who));
  if(['/claim','/pair','/join'].includes(p))return devices(req,env,p,who);
  if(p==='/list'||p.startsWith('/s/'))return shared(req,bucket,p,who);
  const match=/^\/(learn|r2\/(music-(?:learn|score|notice|work)|secret))(?:\/([^/]+))?$/.exec(p);
  if(match){
    let name='';try{name=decodeURIComponent(match[3]||'');}catch{return error(400,'이름 오류');}
    if(name==='.'||name==='..'||(name&&name.includes('/')))return error(400,'이름 오류');
    if(!who||(!owner(who)&&(match[2]||'music-learn')!=='music-learn'))return error(403,'접근 권한이 없습니다');
    return api.r2dir(req,env,match[2]||'music-learn',name,url,owner(who));
  }
  return error(404,'경로 없음');
}
