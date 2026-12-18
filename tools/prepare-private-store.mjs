// Offline-development artifact. Run only during an explicitly approved, write-frozen migration.
// Requires Node 22+ and @aws-sdk/client-s3 in the operator environment. Never logs file names or keys.
import {pathToFileURL} from 'node:url';
import {privateStore} from '../worker/private-store.js';
import {s3Bucket} from '../supabase/functions/sooho-backup/bucket.js';
import {digest,FILE,FIX,meta} from '../worker/full-server.js';
const ROOT='sooho-v2/',onlyIf={etagDoesNotMatch:'*'};
// Probe only our two public capability endpoints. Do not send any credentials.
// This cannot drain existing sessions or stop writers with direct bucket access.
export async function checkHosts({project,generation,storage,phase,transport=fetch}){
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(project)||!['r2','supabase'].includes(storage)||
     !/^[a-zA-Z0-9_-]{12,80}$/.test(generation)||!['frozen','staged','active'].includes(phase))throw Error('invalid preflight settings');
  const locked=phase!=='active',full=phase!=='frozen';
  const hosts=['https://sooho-sound.hotuni.workers.dev',project+'/functions/v1/sooho-backup'];
  const ids=await Promise.all(hosts.map(async host=>{
    const r=await transport(host+'/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(r.status!==(locked?423:200))throw Error('unexpected host status');
    const info=await r.json();
    if(info.maintenance!==locked||info.full!==full||info.generation!==generation||info.storage!==storage)throw Error('host configuration mismatch');
    if(full&&!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(info.storeId))throw Error('unverified store');
    return info.storeId;
  }));
  if(ids[0]!==ids[1])throw Error('different stores');
  return {phase,matched:true};
}
async function checked(dest,k,bytes,type,sha){
  const expected=await digest(bytes);
  if(sha&&expected!==sha)throw Error('source digest');
  let obj=await dest.get(k);
  if(!obj){
    if(!await dest.put(k,bytes,{onlyIf,httpMetadata:{contentType:type},...(sha?{sha256:sha}:{})}))throw Error('write conflict');
    obj=await dest.get(k);
  }
  if(!obj||await digest(await obj.arrayBuffer())!==expected)throw Error('destination differs');
  return expected;
}
async function scan(bucket){
  const found=[];let cursor;
  do{
    const page=await bucket.list({prefix:'',limit:1000,cursor});
    for(const o of page.objects){
      if(/^(?:music-(?:score|notice|learn|work)|secret|whisper|homr)\//.test(o.key)||/^(wt-(enc|dec)|mms-fa)\.(json|\d\d\.bin)$|^(tokenizer|generation_config)\.json$/.test(o.key))found.push(o);
    }
    cursor=page.truncated?page.cursor:null;if(page.truncated&&!cursor)throw Error('missing cursor');
  }while(cursor);
  return found;
}
// Pre-copy only immutable shared bytes; no device records, index or activation.
// A later --apply still requires both locks and verifies the source and every object.
export async function stageShared({dest,assets,load}){
  const active=async()=>{if(await dest.head(ROOT+'ready.json'))throw Error('store already active');};
  await active();
  const inventory=async()=>{
    const items=(await assets()).filter(a=>FILE.test(a.name)||FIX.test(a.name));
    const seen=new Set();
    if(!items.length)throw Error('empty release');
    for(const a of items){
      if(!Number.isSafeInteger(a.size)||a.size<=0||a.size>95*1024*1024||!/^sha256:[0-9a-f]{64}$/.test(a.digest)||
         seen.has(a.name)||a.state!=='uploaded')throw Error('invalid staged inventory');
      seen.add(a.name);
    }
    return items.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  };
  const snapshot=rows=>JSON.stringify(rows.map(a=>[a.name,a.id,a.digest,a.size,a.updated_at]));
  const rows=await inventory(),verified=new Set();
  let bytes=0;
  for(const a of rows){
    const hash=a.digest.slice(7),key=ROOT+'objects/'+hash;
    bytes+=a.size;
    if(verified.has(hash))continue;
    const existing=await dest.get(key);
    if(existing){
      if(existing.size!==a.size||await digest(await existing.arrayBuffer())!==hash)throw Error('staged data mismatch');
    }else{
      const body=await load(a);
      if(body.byteLength!==a.size||await digest(body)!==hash)throw Error('source data mismatch');
      await checked(dest,key,body,a.name.endsWith('.json')?'application/json; charset=utf-8':'application/octet-stream');
    }
    verified.add(hash);
  }
  if(snapshot(rows)!==snapshot(await inventory()))throw Error('release changed while staging');
  await active();
  return {files:rows.length,bytes,verifiedObjects:verified.size,applied:false};
}
export async function prepare({src,dest,assets,load,generation,apply=false,emptyRegistry=false,project,transport}){
  if(!/^[a-zA-Z0-9_-]{12,80}$/.test(generation))throw Error('generation');
  const frozen=()=>checkHosts({project,generation,storage:src===dest?'r2':'supabase',phase:'frozen',transport});
  if(apply)await frozen();
  if(await dest.get(ROOT+'ready.json'))throw Error('store already active');
  const all=await assets(),shared=all.filter(a=>FILE.test(a.name)||FIX.test(a.name));
  if(!shared.length)throw Error('empty release');
  const reg=all.find(a=>a.name==='devices.json');
  if(!reg&&!emptyRegistry)throw Error('missing registry');
  const privateKeys=await scan(src);
  if(!privateKeys.length)throw Error('empty R2 source');
  const report={shared:shared.length,private:privateKeys.length,registry:!!reg,applied:false};
  if(!apply)return report;
  const registry=reg?await load(reg):null;
  if(reg&&(registry.byteLength!==reg.size||(reg.digest&&reg.digest!=='sha256:'+await digest(registry))))throw Error('registry changed');
  const data=reg?JSON.parse(new TextDecoder().decode(registry)):{devices:[]};
  if(!Array.isArray(data.devices)||!data.devices.every(x=>/^[0-9a-f]{64}$/.test(x)))throw Error('invalid registry');
  const index={};
  for(const a of shared){
    const bytes=await load(a),size=bytes.byteLength;
    if(size!==a.size||!size)throw Error('source size changed');
    const hash=await digest(bytes),isJSON=a.name.endsWith('.json');
    const type=isJSON?'application/json; charset=utf-8':'application/octet-stream';
    if(a.digest&&a.digest!=='sha256:'+hash)throw Error('GitHub digest failure');
    await checked(dest,ROOT+'objects/'+hash,bytes,type);
    index[a.name]={size,hash,type};
    if(isJSON&&FILE.test(a.name))index[a.name].meta=meta(JSON.parse(new TextDecoder().decode(bytes)));
  }
  if(src!==dest){
    for(const o of privateKeys){
      const srcObj=await src.get(o.key);
      if(!srcObj||srcObj.size!==o.size||(o.etag&&srcObj.etag!==o.etag))throw Error('source changed');
      const bytes=await srcObj.arrayBuffer();if(bytes.byteLength!==o.size)throw Error('truncated R2 response');
      await checked(dest,o.key,bytes,srcObj.httpMetadata?.contentType||'application/octet-stream',srcObj.checksums?.toJSON().sha256);
    }
  }
  if(src!==dest){
    const inventory=rows=>JSON.stringify(rows.map(o=>[o.key,o.size]).sort());
    if(inventory(privateKeys)!==inventory(await scan(dest)))throw Error('target inventory mismatch');
  }
  const snapshot=rows=>JSON.stringify(rows.map(o=>JSON.stringify([o.name||o.key,o.id,o.size,o.updated_at||o.uploaded,o.etag,o.digest])).sort());
  if(snapshot(all)!==snapshot(await assets())||snapshot(privateKeys)!==snapshot(await scan(src)))throw Error('source changed during migration');
  const putJSON=(key,value)=>checked(dest,ROOT+key,new TextEncoder().encode(JSON.stringify(value)),'application/json');
  await putJSON('devices.json',{devices:data.devices,tokens:[]});
  await putJSON('shared.json',index);
  await frozen();
  const ready=await dest.put(ROOT+'ready.json',JSON.stringify({generation,storeId:crypto.randomUUID(),storage:src===dest?'r2':'supabase',shared:shared.length,private:privateKeys.length}),{onlyIf});
  if(!ready)throw Error('concurrent activation');
  return {...report,applied:true};
}
async function main(){
  const env=process.env,args=process.argv.slice(2),apply=args.includes('--apply');
  if(args.length>1||args.some(a=>!['--apply','--stage-shared','--verify-staged','--verify-active'].includes(a)))throw Error('invalid options');
  const project=env.SUPABASE_URL?.replace(/\/$/,'');
  if(args[0]?.startsWith('--verify-')){
    console.log(await checkHosts({project,generation:env.STORE_GENERATION,storage:env.SOOHO_STORAGE,phase:args[0].slice(9)}));
    return;
  }
  if(!env.GH_TOKEN||!['supabase','r2'].includes(env.SOOHO_STORAGE))throw Error('missing settings');
  if(apply&&env.SOOHO_FROZEN!=='YES')throw Error('writes must be frozen');
  const sdk=await import('@aws-sdk/client-s3');
  const src=s3Bucket(sdk,k=>env[k]),dest=env.SOOHO_STORAGE==='supabase'?privateStore(env):src;
  const api='https://api.github.com/repos/hotuni-cpu/sooho-program-list/releases/';
  async function get(suffix,accept='application/vnd.github+json'){
    const r=await fetch(api+suffix,{redirect:'manual',headers:{Accept:accept,Authorization:'Bearer '+env.GH_TOKEN,'User-Agent':'sooho-private-migration'}});
    if(r.ok)return r;
    if(r.status===302&&accept==='application/octet-stream'){
      const url=new URL(r.headers.get('location'));
      if(!['https://release-assets.githubusercontent.com','https://objects.githubusercontent.com','https://github-releases.githubusercontent.com'].includes(url.origin))throw Error('disallowed asset origin');
      const response=await fetch(url,{redirect:'error',credentials:'omit'});if(response.ok)return response;
    }
    throw Error('unavailable release asset');
  }
  const assets=async()=>{
    const {id}=await (await get('tags/sounds')).json(),all=[];
    for(let page=1;;page++){
      const rows=await (await get(id+'/assets?per_page=100&page='+page)).json();
      all.push(...rows);if(rows.length<100)return all;
    }
  };
  const load=async a=>(await get('assets/'+a.id,'application/octet-stream')).arrayBuffer();
  if(args[0]==='--stage-shared'){
    if(env.SOOHO_STORAGE!=='r2')throw Error('R2 staging only');
    console.log(await stageShared({dest:src,assets,load}));return;
  }
  console.log(await prepare({src,dest,assets,load,
    generation:env.STORE_GENERATION,project,apply,emptyRegistry:env.SOOHO_EMPTY_REGISTRY==='YES'}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Migration stopped. Check the isolated target, source access and counts before any cutover.');process.exitCode=1;});
