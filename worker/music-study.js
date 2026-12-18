// R2 only. Nested keys are outside the flat /learn and /r2 filename grammar.
const root = 'music-learn/private-v1/';
const kinds = ['owner','candidate','verdict','review','study'];
const allowed = ['https://hotuni-cpu.github.io','https://sooho-score-lab.lacymelon512.chatgpt.site'];
const hex = /^[0-9a-f]{64}$/;
const cap = 2 * 1024 * 1024;
const digest = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const keyOf = (kind,id) => root+kind+'/'+id+'.json';
async function persist(bucket,kind,data,id) {
  const body=JSON.stringify(data);
  if(new TextEncoder().encode(body).length>cap)throw Error('size');
  const hash=await digest(body);
  if(id && id!==hash)throw Error('hash');
  const path=keyOf(kind,hash);
  // Content addressing makes a retry after an interrupted acknowledgement idempotent.
  const {parent,parentKind}=data.data;
  const link=(kind==='review'||kind==='verdict')&&parentKind?{customMetadata:{parent,parentKind}}:{};
  const created=await bucket.put(path,body,{onlyIf:{etagDoesNotMatch:'*'},...link,httpMetadata:{contentType:'application/json'}});
  const check=await bucket.get(path);
  if(!check||await check.text()!==body)throw Error('readback');
  return {id:hash,verified:true,created:!!created};
}
function valid(kind,o){
  if(!o||o.v!==1||!Number.isSafeInteger(o.t)||o.t<=0||o.kind!==kind||!o.data||typeof o.data!=='object'||Array.isArray(o.data))return false;
  const d=o.data;
  if(kind==='owner')return ['sync','lyrics','timing','bar','barLyrics'].includes(d.type)&&typeof d.song==='string'&&Object.hasOwn(d,'after')&&d.confirmed===true;
  if(kind==='verdict'){
    if(d.kind!=='owner-verdict'||!['objective','preference','uncertain'].includes(d.category))return false;
    // Older local exports have no typed parent. Never infer a link from them.
    if(d.parentKind==null)return !d.parent||hex.test(d.parent);
    return ['owner','candidate'].includes(d.parentKind)&&hex.test(d.parent)&&
      !(d.category==='objective'&&d.confirmed===true&&(d.parentKind==='owner'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(d.source)));
  }
  if(kind==='review')return hex.test(d.parent)&&['candidate','owner'].includes(d.parentKind)&&['agree','disagree','uncertain'].includes(d.decision);
  return kind==='candidate' && ['gpt-proposal','pending','measure-pending'].includes(d.kind);
}
async function read(req){
  if(Number(req.headers.get('Content-Length'))>cap)throw Error('size');
  const r=req.body?.getReader();if(!r)throw Error('empty');
  const decoder=new TextDecoder('utf-8',{fatal:true});let n=0, s='';
  while(true){const {value,done}=await r.read();if(done)break;
    if((n+=value.byteLength)>cap){await r.cancel();throw Error('size');}
    s+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(s+decoder.decode());
}
// The GitHub job supplies non-personal observations only. Never accept reports from an HTTP caller.
export async function syncStudies(env,gh){
  if(!env.MODELS||env.SOOHO_FROZEN==='1'||env.SOOHO_MAINTENANCE==='1')throw Error('unavailable');
  const resp=await gh(env,'/repos/hotuni-cpu/sooho-program-list/contents/study-reports.json?ref=sooho-work',
      {headers:{Accept:'application/vnd.github.raw+json'},redirect:'manual'});
  if(!resp.ok)throw Error('study feed '+resp.status);
  const feed=await read(resp);
  if(!Array.isArray(feed)||feed.length>2000)throw Error('study feed invalid');
  const prepared=[],seen=new Map();
  for(const r of feed){
    if(!r||typeof r.id!=='string'||!/^[-a-z0-9.]{4,90}$/.test(r.id)||!Number.isSafeInteger(r.t)||r.t<1||
        ![r.engine,r.issue,r.finding,r.evidence,r.next].every(s=>typeof s==='string'&&s.length>0&&s.length<3000))throw Error('invalid report');
    const {id,engine,issue,finding,evidence,next}=r;
    const o={v:1,kind:'study',t:r.t,data:{id,engine,issue,finding,evidence,next,origin:'chatgpt-study',groundTruth:false}};
    const hash=await digest(JSON.stringify(o));
    if(seen.has(id)){
      if(seen.get(id)!==hash)throw Error('conflicting study id');
      continue;
    }
    seen.set(id,hash);
    prepared.push([o,hash]);
  }
  const queue=await digest(JSON.stringify(prepared.map(x=>x[1])));
  const receipt=root+'receipt.json';
  const old=await env.MODELS.get(receipt);
  const prev=old?await old.json():null;
  let at=prev?.queue===queue?prev.checked:0;
  const prefixHash=n=>digest(JSON.stringify(prepared.slice(0,n).map(x=>x[1])));
  if(prev&&prev.queue!==queue){
    // A retry may append new jobs, never replace already verified history.
    if(!Number.isSafeInteger(prev.checked)||prev.checked<0||prev.checked>prepared.length||
       prev.prefix!==await prefixHash(prev.checked))throw Error('study history changed');
    at=prev.checked;
  }
  if(at===prepared.length&&prev?.queue===queue)return prev;
  const end=Math.min(at+8,prepared.length);
  for(;at<end;at++)await persist(env.MODELS,'study',...prepared[at]);
  const result={queue,prefix:await prefixHash(at),checked:at,total:prepared.length,at:Date.now()};
  await env.MODELS.put(receipt,JSON.stringify(result),{httpMetadata:{contentType:'application/json'}});
  return result;
}
export async function studyRoute(req,env,isAdmin,gh){
  const url=new URL(req.url),origin=req.headers.get('origin');
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
    'Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization,X-Sooho-Store,X-Sooho-Auth'};
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&origin!=='null'&&!allowed.includes(origin))return reply({error:'origin'},403);
  if(origin)headers['Access-Control-Allow-Origin']=origin;
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(!isAdmin||!env.ADMIN_KEY||env.ADMIN_KEY===env.VIEW_KEY)return reply({error:'admin'},403);
  const bucket=env.MODELS;
  if(!bucket)return reply({error:'unavailable'},503);
  try{
    if(url.pathname==='/study/import'&&req.method==='POST')return reply(await syncStudies(env,gh));
    const m=/^\/study\/(owner|candidate|verdict|review|study)(?:\/([a-f0-9]{64}))?$/.exec(url.pathname);
    if(!m||!kinds.includes(m[1]))return reply({error:'path'},404);
    const [,kind,id]=m;
    if(req.method==='GET'){
      if(id){
        const file=await bucket.get(keyOf(kind,id));
        if(!file)return reply({error:'missing'},404);
        const s=await file.text();if(await digest(s)!==id)return reply({error:'integrity'},409);
        return new Response(s,{headers});
      }
      const prefix=root+kind+'/',cursor=url.searchParams.get('cursor')||undefined;
      const page=await bucket.list({prefix,cursor,limit:500,...(kind==='review'||kind==='verdict'?{include:['customMetadata']}:{})});
      return reply({items:page.objects.map(o=>({id:o.key.slice(prefix.length,-5),at:o.uploaded,size:o.size,parent:o.customMetadata?.parent,parentKind:o.customMetadata?.parentKind})).filter(o=>hex.test(o.id)),cursor:page.truncated?page.cursor:null});
    }
    if(req.method!=='PUT'||!id||kind==='study')return reply({error:'method'},405);
    let o;try{o=await read(req);}catch(e){return reply({error:'format'},e.message==='size'?413:400);}
    if(!valid(kind,o))return reply({error:'record'},400);
    if((kind==='review'||kind==='verdict'&&o.data.parentKind)&&!await bucket.head(keyOf(o.data.parentKind,o.data.parent)))return reply({error:'parent'},409);
    return reply(await persist(bucket,kind,o,id));
  }catch(e){return reply({error:e.message==='hash'?'hash':'retry'},e.message==='hash'?409:503);}
}
