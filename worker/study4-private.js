// Bind only to a private bucket with public access disabled. Never fall back to MODELS.
export async function study4Private(req,env){
  const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  const bucket=env.STUDY4_PRIVATE;
  if(!bucket || bucket===env.MODELS)return reply(503,{error:'private-storage'});
  const url=new URL(req.url), name=url.pathname.slice('/study4/'.length);
  const prefix='music-learn/study4/';
  if(name==='list' && req.method==='GET'){
    const kind=url.searchParams.get('kind');
    if(!['pair','result','review','status'].includes(kind))return reply(400,{error:'kind'});
    const page=await bucket.list({prefix:prefix+kind+'/',limit:100,cursor:url.searchParams.get('cursor')||undefined});
    return reply(200,{keys:page.objects.map(o=>o.key.slice(prefix.length)),cursor:page.truncated?page.cursor:null});
  }
  const match=/^(pdf|gp|pair|result|review|status)\/([a-f0-9]{64})$/.exec(name);
  if(!match)return reply(400,{error:'key'});
  const [,kind,id]=match,key=prefix+name;
  const max=kind==='pdf'||kind==='gp'?64*1024*1024:1024*1024;
  const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
  if(req.method==='GET'){
    const obj=await bucket.get(key);
    if(!obj)return reply(404,{error:'missing'});
    return new Response(obj.body,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store','Content-Disposition':'attachment','X-Content-Type-Options':'nosniff'}});
  }
  if(req.method!=='PUT')return reply(405,{error:'method'});
  const size=Number(req.headers.get('Content-Length'));
  if(!Number.isSafeInteger(size)||size<1||size>max)return reply(413,{error:'size'});
  const data=await req.arrayBuffer();
  if(data.byteLength!==size||await digest(data)!==id)return reply(422,{error:'hash'});
  if(!['pdf','gp'].includes(kind)){
    let meta;
    try{meta=JSON.parse(new TextDecoder().decode(data))}catch{return reply(422,{error:'json'})}
    if(meta?.schema!==1||meta.kind!==kind)return reply(422,{error:'schema'});
    if(kind==='pair'){
      for(const f of ['pdf','gp']){
        const hash=meta[f+'_sha'];
        if(!/^[a-f0-9]{64}$/.test(hash)||!await bucket.head(prefix+f+'/'+hash))return reply(409,{error:'incomplete'});
      }
    }
  }
  const created=await bucket.put(key,data,{onlyIf:{etagDoesNotMatch:'*'}});
  const stored=await bucket.get(key);
  if(!stored||stored.size!==size||await digest(await stored.arrayBuffer())!==id)return reply(409,{error:'readback'});
  return reply(200,{id,verified:true,created:!!created});
}
