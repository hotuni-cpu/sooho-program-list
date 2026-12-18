// Both servers can use this adapter after an explicit, verified cutover.
// Immutable 4 MiB chunks keep reads consistent even if another request replaces a file.
const BLOCK=4*1024*1024;
export function privateStore(env,transport=fetch){
  const base=env.SUPABASE_URL?.replace(/\/$/,''),key=env.SUPABASE_SERVICE_ROLE_KEY;
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base||'')||!key)throw Error('Private storage configuration');
  async function call(path,method='GET',body,type='application/json'){
    const r=await transport(base+path,{headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':type},
      method,body,redirect:'error',cache:'no-store'});
    if(!r.ok)throw Error('Storage '+r.status);
    return r;
  }
  const rpc=async(name,args)=>(await call('/rest/v1/rpc/'+name,'POST',JSON.stringify(args))).json();
  const swap=(k,v,size,mime,sha,expected)=>rpc('sooho_swap',{p_key:k,p_expected:expected??null,
    p_version:v,p_size:size,p_mime:mime,p_sha:sha||null});
  const part=(v,n)=>'sooho-private/'+v+'/'+n;
  return {
    portable:true,
    async get(k,opt={}){
      const q=new URLSearchParams({k:'eq.'+k,select:'version,size,mime,sha',limit:'1'});
      const [row]=await (await call('/rest/v1/sooho_objects?'+q)).json();
      if(!row)return null;
      const {version:v,size,mime,sha}=row;
      const start=opt.range?.offset??0,end=Math.min(size,start+(opt.range?.length??size));
      if(start<0||start>=end)throw Error('Range');
      let i=Math.floor(start/BLOCK);
      const body=new ReadableStream({async pull(c){
        const n=i++,offset=n*BLOCK;
        const res=await call('/storage/v1/object/authenticated/'+part(v,n));
        const bytes=new Uint8Array(await res.arrayBuffer());
        if(bytes.length!==Math.min(BLOCK,size-offset))throw Error('Missing or truncated chunk');
        c.enqueue(bytes.subarray(Math.max(0,start-offset),Math.min(bytes.length,end-offset)));
        if(offset+bytes.length>=end)c.close();
      }},{highWaterMark:0});
      return {etag:v,httpEtag:'"'+v+'"',body,size,range:{offset:start,length:end-start},
        checksums:sha?{toJSON:()=>({sha256:sha})}:undefined,httpMetadata:{contentType:mime},
        json:()=>new Response(body).json(),arrayBuffer:()=>new Response(body).arrayBuffer()};
    },
    async put(k,value,opt={}){
      const b=typeof value==='string'?new TextEncoder().encode(value):value instanceof Uint8Array?value:new Uint8Array(value);
      if(!b.byteLength)throw Error('Empty storage object');
      const id=crypto.randomUUID(),match=opt.onlyIf?.etagMatches??opt.onlyIf?.etagDoesNotMatch;
      for(let n=0;n*BLOCK<b.length;n++){
        const response=await call('/storage/v1/object/'+part(id,n),'POST',b.subarray(n*BLOCK,(n+1)*BLOCK),'application/octet-stream');
        await response.body?.cancel();
      }
      return await swap(k,id,b.length,opt.httpMetadata?.contentType||'application/octet-stream',opt.sha256,match)?{etag:id}:null;
    },
    async delete(k){await swap(k,null,0,'',null,null);},
    async list({prefix,cursor='',limit=1000}){
      const rows=await rpc('sooho_keys',{p_prefix:prefix,p_after:cursor,p_limit:limit});
      // A full page may be followed by an empty page, but never skips a key.
      return {objects:rows.map(o=>({key:o.k,size:o.size,uploaded:o.uploaded})),truncated:rows.length===limit,cursor:rows.at(-1)?.k};
    }
  };
}
