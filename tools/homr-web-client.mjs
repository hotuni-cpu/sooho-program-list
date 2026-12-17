// build-homr-web.mjs가 모델 목록과 라이브러리의 캐시 모듈을 넣어 빌드한다.
// 배포자가 준비한 client.mjs를 명시적으로 붙인 화면에서만 초기화한다.
import { browserCache } from 'homr-model-cache';
const files = HOMR_ASSETS;
const dir = new URL('./',import.meta.url);
const models = new URL('models/',dir);
const conn = navigator.connection;
const wifi = () => conn?.type==='wifi' && !conn.saveData && navigator.onLine!==false;
const total = files.reduce((n,f)=>n+f.bytes,0);
const idleTime = 300000;
let timer, warming, running=false, ready=false;
const hex = buffer=>Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,'0')).join('');
async function valid(bytes,f) {
  return bytes?.byteLength===f.bytes && hex(await crypto.subtle.digest('SHA-256',bytes))===f.sha256;
}
async function download(f,signal,progress) {
  if (!wifi() || signal.aborted) throw Error('Wi-Fi 대기');
  const response=await fetch(new URL(f.urlPath,models),{signal,credentials:'omit',redirect:'error'});
  if (!response.ok || !response.body) throw Error('모델 응답 오류');
  const reader=response.body.getReader(), bytes=new Uint8Array(f.bytes);
  let n=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      if (n+value.length>f.bytes || !wifi() || signal.aborted) throw Error('모델 받기 중단');
      bytes.set(value,n);
      n+=value.length;
      progress(n);
    }
  } finally { await reader.cancel().catch(()=>{}); }
  if (!await valid(bytes,f)) throw Error('모델 검증 실패');
  return bytes;
}
async function prepare(signal,say) {
  const cache=await browserCache();
  if (cache.kind==='memory') return false;
  let n=0,last=-1;
  function progress(bytes) {
    const percent=Math.floor((n+bytes)*100/total);
    if (say && percent!==last) { last=percent; say('HOMR 모델 준비 '+percent+'%'); }
  }
  progress(0);
  for (const f of files) {
    if (signal.aborted) return false;
    if (!await valid(await cache.read(f.sha256),f)) {
      const bytes=await download(f,signal,progress);
      if (signal.aborted) return false;
      await cache.write(f.sha256,bytes);
    }
    n+=f.bytes;
    progress(0);
  }
  return true;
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
async function read(strips,say) {
  if (running || !strips?.length) return null;
  running=true;
  clearTimeout(timer);
  let engine;
  const abort=new AbortController();
  const stop=()=>abort.abort();
  const changed=()=>{ if (!wifi()) stop(); };
  const limit=setTimeout(stop,3600000);
  window.addEventListener('pagehide',stop);
  conn?.addEventListener('change',changed);
  try {
    if (warming) {
      warming.controller.abort();
      await warming.task;
    }
    ready=await prepare(abort.signal,say);
    if (!ready || abort.signal.aborted) return null;
    say('HOMR 브라우저 엔진 준비 중…');
    const {createRecognizer}=await import(new URL('engine.mjs',dir).href);
    engine=await createRecognizer({baseUrl:models,wasmPaths:new URL('runtime/',dir),prefer:'wasm-threads'});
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
if (window.isSecureContext && window.Worker && dir.origin===location.origin) {
  window.SoohoHomrWeb={read};
  for (const e of ['pointerdown','keydown','wheel','touchstart','input','visibilitychange'])
    document.addEventListener(e,postpone,{capture:true,passive:true});
  conn?.addEventListener('change',postpone);
  window.addEventListener('online',postpone);
  window.addEventListener('offline',postpone);
  postpone();
}
