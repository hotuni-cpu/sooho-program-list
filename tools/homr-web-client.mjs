// 웹용 HOMR. 모델은 기기에 보관하고, 인식은 악보가 열린 기기에서만 한다.
import { browserCache } from 'homr-model-cache';
import { createRecognizer } from 'homr-engine';
const bundles=HOMR_BUNDLES;
const dir=new URL('./',import.meta.url);
const conn=navigator.connection || navigator.mozConnection || navigator.webkitConnection;
const wifi=()=>conn?.type==='wifi' && !conn.saveData && navigator.onLine!==false;
const idleTime=300000;
let timer,warming,running=false,ready=false;
const installedKey='sooho.homr-web.0.6.3';
function available() {
  if (ready || wifi()) return true;
  try { return localStorage.getItem(installedKey)==='1'; } catch (_) { return false; }
}
function prepare(signal,say) {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise(resolve=>{
    const job=new Worker(new URL('install.js',dir),{type:'module'});
    const stop=()=>finish(false);
    const timeout=setTimeout(stop,1200000);
    function finish(ok) {
      clearTimeout(timeout);
      signal.removeEventListener('abort',stop);
      job.terminate();
      resolve(ok);
    }
    signal.addEventListener('abort',stop,{once:true});
    job.onerror=stop;
    job.onmessage=({data})=>{
      if ('progress' in data) { if (say) say('HOMR 모델 준비 '+data.progress+'%'); return; }
      try {
        if (data.done) localStorage.setItem(installedKey,'1');
        else if (data.error==='wifi') localStorage.removeItem(installedKey);
      } catch (_) {}
      if (data.done && say) say('HOMR 모델 준비 100%');
      finish(data.done===true);
    };
    job.postMessage(wifi());
  });
}
function postpone() {
  clearTimeout(timer);
  warming?.controller.abort();
  if (!ready && !running && !document.hidden && wifi()) timer=setTimeout(warm,idleTime);
}
function warm() {
  if (running || warming || ready || document.hidden || !wifi()) return;
  const controller=new AbortController();
  const task=prepare(controller.signal).then(done=>{ready=done;}).catch(()=>{}).finally(()=>{warming=null;});
  warming={controller,task};
}
// 실행 파일은 캐시에서 가져온 직후에도 독립적으로 다시 검증한다.
async function unpack(cache,parts,signal) {
  const chunks=[];
  for (const f of parts) {
    if (signal.aborted) throw Error('cancelled');
    const bytes=await cache.read(f.sha256);
    if (bytes?.length!==f.bytes) throw Error('missing');
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    if (Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==f.sha256) throw Error('digest');
    chunks.push(bytes);
  }
  return new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function start(signal) {
  const cache=await browserCache();
  const code=await (await unpack(cache,bundles.worker,signal)).blob();
  const wasm=await (await unpack(cache,bundles.wasm,signal)).arrayBuffer();
  if (signal.aborted) throw Error('cancelled');
  const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  try {
    return await createRecognizer({baseUrl:new URL('models/',dir),prefer:'wasm',createWorker:()=>{
      const w=new Worker(url,{type:'module'});
      w.postMessage(wasm,[wasm]);
      return w;
    }});
  } finally { URL.revokeObjectURL(url); }
}
async function read(strips,say) {
  if (running || !strips?.length) return null;
  running=true;
  clearTimeout(timer);
  let engine;
  const abort=new AbortController();
  const stop=()=>abort.abort();
  const changed=()=>{ if (!wifi() && !ready) stop(); };
  const limit=setTimeout(stop,3600000);
  window.addEventListener('pagehide',stop);
  conn?.addEventListener('change',changed);
  try {
    if (warming) { warming.controller.abort(); await warming.task; }
    ready=false;
    ready=await prepare(abort.signal,say);
    if (!ready || abort.signal.aborted) return null;
    say('HOMR 브라우저 엔진 준비 중…');
    engine=await start(abort.signal);
    const out=Array(strips.length).fill(null);
    for (const [i,c] of strips.entries()) {
      if (abort.signal.aborted) break;
      say('HOMR 멜로디 '+(i+1)+' / '+strips.length);
      const png=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
      if (!png) continue;
      const result=await engine.recognizePage(png,{signal:abort.signal,ocr:false});
      if (result.ok && result.musicXml) out[i]=result.musicXml;
      if (['worker_lost','engine_missing','engine_failed','timeout','cancelled'].includes(result.error)) break;
    }
    return out.some(Boolean) ? out : null;
  } catch (_) { return null; }
  finally {
    clearTimeout(limit);
    window.removeEventListener('pagehide',stop);
    conn?.removeEventListener('change',changed);
    if (engine) await engine.dispose().catch(()=>{});
    running=false;
    postpone();
  }
}
if (window.isSecureContext && window.Worker && window.DecompressionStream && dir.origin===location.origin) {
  window.SoohoHomrWeb={read,available};
  for (const e of ['pointerdown','pointermove','keydown','wheel','touchstart','input','visibilitychange'])
    document.addEventListener(e,postpone,{capture:true,passive:true});
  conn?.addEventListener('change',postpone);
  window.addEventListener('online',postpone);
  window.addEventListener('offline',postpone);
  window.addEventListener('pagehide',()=>{ clearTimeout(timer); warming?.controller.abort(); });
  postpone();
}
