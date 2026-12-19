// 화면과 분리된 작업자에서 큰 파일을 차례대로 받는다. 악보는 받지 않는다.
import { unzipSync } from 'fflate';
import { browserCache } from 'homr-model-cache';
const {files,bundles,archives} = HOMR_INSTALL;
const base = new URL('./',import.meta.url);
const host = 'https://sooho-sound.hotuni.workers.dev/homr/0.6.3/';
const chunks = [...bundles.worker,...bundles.wasm];
const total = [...chunks,...files].reduce((n,f)=>n+f.bytes,0);
let n=0,last=-1;
function progress(extra=0) {
  const pct=Math.min(99,Math.floor((n+extra)*100/total));
  if (pct>last) { last=pct; postMessage({progress:pct}); }
}
const hex = b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
async function valid(bytes,f) {
  return !!bytes && (f.bytes ? bytes.length===f.bytes : bytes.length>0 && bytes.length<=f.maxBytes) &&
    hex(await crypto.subtle.digest('SHA-256',bytes))===f.sha256;
}
let transportReady;
async function loadTransport() {
  if (globalThis.SoohoFailover) return; // 화면이 이미 불러왔으면 두 번 감싸지 않는다(합주 상태가 지워짐)
  // Only the model archive runs on the remote API. Preserve the original local assets.
  try {
    await import(new URL('../../supabase-backup-config.js',import.meta.url).href);
    await import(new URL('../../server-failover.js',import.meta.url).href);
  } catch { /* Local standalone install still works without the optional adapter. */ }
}
async function download(url,f,weight,enabled) {
  if (!enabled) throw Error('wifi');
  if (String(url).startsWith(host)) await (transportReady ||= loadTransport());
  const response=await fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(240000)});
  if (response.status!==200 || !response.body) throw Error('response');
  const size=f.bytes || Number(response.headers.get('content-length')) || f.maxBytes;
  if (!Number.isSafeInteger(size) || size<=0 || size>(f.bytes||f.maxBytes)) throw Error('size');
  const reader=response.body.getReader(), bytes=new Uint8Array(size);
  let pos=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      if (pos+value.length>size) throw Error('size');
      bytes.set(value,pos);
      pos+=value.length;
      progress(Math.floor(weight*pos/size*0.95));
    }
  } finally { await reader.cancel().catch(()=>{}); }
  const data=bytes.subarray(0,pos);
  if (!await valid(data,f)) throw Error('digest');
  return data;
}
async function install(enabled) {
  const cache=await browserCache();
  if (cache.kind==='memory') throw Error('storage');
  progress();
  async function needed(f) {
    if (!await valid(await cache.read(f.sha256),f)) return true;
    n+=f.bytes; progress();
    return false;
  }
  async function save(f,data) {
    await cache.write(f.sha256,data);
    n+=f.bytes; progress();
  }
  for (const f of chunks) if (await needed(f))
    await save(f,await download(new URL(f.path,base),f,f.bytes,enabled));
  if (!archives) {
    for (const f of files) if (await needed(f))
      await save(f,await download(new URL('models/'+f.urlPath,base),f,f.bytes,enabled));
    return;
  }
  for (const [name,info] of Object.entries(archives)) {
    const pending=[];
    for (const f of files) if (f.archive===name && await needed(f)) pending.push(f);
    if (!pending.length) continue;
    const archive=await download(host+name,info,pending.reduce((a,b)=>a+b.bytes,0),enabled);
    if (name==='tab.onnx') {
      if (!await valid(archive,pending[0])) throw Error('model');
      await save(pending[0],archive);
      continue;
    }
    const targets=new Map(pending.map(f=>[(name==='rapidocr.whl'?'rapidocr/models/':'')+f.urlPath.split('/')[1],f]));
    // 해시가 맞는 고정 배포본 안에서도 명시한 모델 외에는 압축을 풀지 않는다.
    const out=unzipSync(archive,{filter:e=>targets.get(e.name)?.bytes===e.originalSize});
    for (const [path,f] of targets) {
      if (!await valid(out[path],f)) throw Error('model');
      await save(f,out[path]);
      delete out[path];
    }
  }
}
self.onmessage=({data})=>install(data===true).then(()=>postMessage({done:true}))
  .catch(e=>postMessage({done:false,error:e.message}));
