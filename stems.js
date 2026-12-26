/* 수호의 프로그램 리스트 — 음원 분리 공용 엔진 (StemEngine)
 *
 * 노래를 보컬·베이스·드럼·그 외 4가지 소리로 나누고, 나눈 소리를 이 기기에 보관하고, 원하는 크기로 다시 섞는다.
 * 4번 프로그램(stems.html)의 엔진이면서 1번(뷰어)·2번(MP3 타브)·3번(유튜브 캡처)이 같이 쓴다.
 *   <script src="stems.js?v=1"></script>   →   window.StemEngine
 *
 * 구성
 *   stems-core.js     앞뒤 계산(스펙트로그램, 조각 겹쳐 붙이기)
 *   stems-worker.js   신경망 실행(화면이 멈추지 않게 따로 돎)
 *   stems-ort/        onnxruntime-web 1.23.0 (MIT, Microsoft) — 신경망 실행 부품
 *   stems-model/      분리 모델 HTDemucs(ONNX, gzip+base64 조각). Meta 가 공개한 모델로 「개인·연구용」으로만 쓸 수 있어
 *                     공개 GitHub 저장소에는 넣지 않고 수호의 claude.ai 아티팩트에만 둔다. 없으면 모델 파일을 직접 지정한다.
 *
 * 보관: IndexedDB 'sooho-stems' (같은 주소의 1~4번 프로그램이 함께 본다)
 *   kv    'model:htdemucs6' 모델 파일(한 번 받으면 다시 받지 않음)
 *   songs 곡 정보 { key, name, size, dur, sr, at, ms, backend, overlap, peaks }
 *   pcm   key + '#' + 줄기 이름 → 16비트 스테레오 소리(Blob)
 */
(function (root) {
  'use strict';
  var VERSION = '1.1.1';
  var SOURCES = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];
  var LABELS = { vocals: '보컬', bass: '베이스', drums: '드럼', other: '그 외', guitar: '기타', piano: '건반' };
  var SHORT = { vocals: '보컬', bass: '베이스', drums: '드럼', other: '그 외', guitar: '기타', piano: '건반' };
  var COLORS = { vocals: '#b7791f', bass: '#1d4ed8', drums: '#7c3aed', other: '#0f766e', guitar: '#dc2626', piano: '#db2777' };
  var SR = 44100;
  var MODEL_SHA = 'cb2c631e809e0b03650b6da54b4d69ae5786c0d82a963e575c6ff8c881adaef8', MODEL_BYTES = 59796090;   // htdemucs6 (6악기, 16비트 가중치)
  var SOUND = 'https://sooho-sound.hotuni.workers.dev';   // 밴드 공유 서버 — 모델을 프로그램 폴더에 둘 수 없는 깃허브 버전이 받는 곳
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; if (s) return s.slice(0, s.lastIndexOf('/') + 1); } catch (e) { /* 무시 */ } return ''; })();

  /* ---------- 작은 도구 ---------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fmtBytes(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(2) + 'GB' : n >= 1048576 ? Math.round(n / 1048576) + 'MB' : Math.round(n / 1024) + 'KB'; }
  function fmtTime(sec) { sec = Math.max(0, Math.round(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m ? m + '분' + (s ? ' ' + s + '초' : '') : s + '초'; }
  var listeners = {};
  function on(ev, fn) { (listeners[ev] || (listeners[ev] = [])).push(fn); }
  function emit(ev, data) { (listeners[ev] || []).forEach(function (f) { try { f(data); } catch (e) { /* 무시 */ } }); }
  var bc = null;
  try { if (root.BroadcastChannel) { bc = new BroadcastChannel('sooho-stems'); bc.onmessage = function (e) { if (e.data && e.data.ev) emit(e.data.ev, e.data.data); }; } } catch (e) { bc = null; }
  function announce(ev, data) { emit(ev, data); try { if (bc) bc.postMessage({ ev: ev, data: data }); } catch (e) { /* 무시 */ } }

  /* ---------- 보관함(IndexedDB) ---------- */
  var dbP = null, dbName = 'sooho-stems';
  // 수호 뮤직의 멤버마다 보관함을 따로 쓴다(한 기기를 같이 써도 노래가 섞이지 않게)
  function useDb(name) { dbName = name; dbP = null; }
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      try {
        var rq = indexedDB.open(dbName, 1);
        rq.onupgradeneeded = function () { var d = rq.result; ['kv', 'songs', 'pcm'].forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); }); };
        rq.onsuccess = function () { res(rq.result); };
        rq.onerror = function () { rej(rq.error || new Error('보관함을 열 수 없어요')); };
      } catch (e) { rej(e); }
    });
    dbP.catch(function () { dbP = null; });
    return dbP;
  }
  // fn 이 요청(get 등)을 돌려주면 그 결과를(없는 열쇠면 undefined), 아니면 fn 의 값을 그대로 준다
  function tx(store, mode, fn) {
    return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(store, mode), out; try { out = fn(t.objectStore(store)); } catch (e) { rej(e); return; } t.oncomplete = function () { res(out && typeof out === 'object' && 'result' in out ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error || new Error('보관함 오류')); }; }); });
  }
  function idbGet(store, key) { return tx(store, 'readonly', function (s) { return s.get(key); }); }
  function idbPut(store, key, val) { return tx(store, 'readwrite', function (s) { s.put(val, key); }); }
  function idbDel(store, key) { return tx(store, 'readwrite', function (s) { s.delete(key); }); }
  function idbAll(store) { return tx(store, 'readonly', function (s) { return s.getAll(); }); }

  /* ---------- 싸 둔 큰 파일 풀기 (gzip → base64 글 조각, tools/pack-bin.js 로 만든 것) ---------- */
  var B64 = (function () { var t = new Uint8Array(128), c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (var i = 0; i < 64; i++) t[c.charCodeAt(i)] = i; return t; })();
  function b64bytes(src) {   // src: 글 파일의 바이트(Uint8Array) → 원래 바이트
    var n = src.length; while (n > 0 && (src[n - 1] === 61 || src[n - 1] === 10 || src[n - 1] === 13 || src[n - 1] === 32)) n--;
    var full = Math.floor(n / 4), rem = n % 4, out = new Uint8Array(full * 3 + (rem === 3 ? 2 : rem === 2 ? 1 : 0)), o = 0, i = 0;
    for (var k = 0; k < full; k++, i += 4) { var v = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6) | B64[src[i + 3]]; out[o++] = v >> 16; out[o++] = (v >> 8) & 255; out[o++] = v & 255; }
    if (rem === 3) { var v3 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6); out[o++] = v3 >> 16; out[o++] = (v3 >> 8) & 255; }
    else if (rem === 2) { var v2 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12); out[o++] = v2 >> 16; }
    return out;
  }
  async function loadPacked(dir, name, onProgress) {
    var mr = await fetch(dir + name + '.json', { cache: 'no-cache' });
    if (!mr.ok) { var e0 = new Error('없음: ' + name); e0.code = 'not-found'; throw e0; }
    var meta = await mr.json(), chunks = [];
    if (!root.DecompressionStream) throw new Error('이 브라우저는 압축 풀기를 지원하지 않아요. 크롬·엣지 최신판에서 열어 주세요.');
    for (var i = 0; i < meta.parts.length; i++) {
      var r = await fetch(dir + meta.parts[i]);
      if (!r.ok) throw new Error('조각을 받지 못했어요: ' + meta.parts[i] + ' (' + r.status + ')');
      chunks.push(b64bytes(new Uint8Array(await r.arrayBuffer())));
      if (onProgress) onProgress((i + 1) / meta.parts.length, meta);
    }
    var buf = await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (meta.bytes && buf.byteLength !== meta.bytes) throw new Error('받은 파일 크기가 달라요(' + buf.byteLength + ' / ' + meta.bytes + '). 다시 시도해 주세요.');
    return { buffer: buf, meta: meta };
  }
  async function sha256(buf) { try { if (!root.crypto || !crypto.subtle) return ''; var h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), s = ''; for (var i = 0; i < h.length; i++) s += (h[i] < 16 ? '0' : '') + h[i].toString(16); return s; } catch (e) { return ''; } }

  /* ---------- 모델 ---------- */
  var M = { state: 'idle', hosted: null };   // state: idle | loading | ready(워커에 올라감) | error
  async function modelStatus() {
    var out = { cached: false, hosted: false, bytes: MODEL_BYTES, ready: M.state === 'ready' };
    try { var rec = await idbGet('kv', 'model:htdemucs6'); out.cached = !!(rec && rec.blob && rec.blob.size > 5e7); /* 6악기 모델 약 60MB */ } catch (e) { /* 무시 */ }
    if (M.hosted == null) { M.dir = BASE + 'stems-model/'; try { var r = await fetch(M.dir + 'htdemucs6.json', { cache: 'no-cache' }); M.hosted = r.ok ? await r.json() : false; } catch (e) { M.hosted = false; }
      /* 깃허브(웹) 버전에도 악기 나누기 (2026-12-12 수호: 「악기 나누기도 깃허브 버전에 있어야 해, 멤버가 새로 올리는 파일이 있을 수 있어」):
         모델은 공개 저장소에 넣지 않으므로, 프로그램 폴더에 없으면 밴드 공유 서버(sooho-sound)에 올려 둔 것을 받는다(클로드 버전이 한 번 올려 둠, 이름 stems-htdemucs6.*) */
      if (!M.hosted) { try { var d2 = SOUND + '/s/stems-'; var r2 = await fetch(d2 + 'htdemucs6.json', { cache: 'no-cache' }); if (r2.ok) { M.hosted = await r2.json(); M.dir = d2; } } catch (e) { /* 무시 */ } } }
    out.hosted = !!M.hosted; if (M.hosted) out.download = M.hosted.gzip || 0;
    return out;
  }
  // 원래 배포 폴더와 공유 저장소에 모델이 없을 때만 사용한다. 서버로 곡은 보내지 않는다.
  var PUBLIC_6S='https://huggingface.co/Kani95/htdemucs-6s-ort/resolve/6f6a2a9e402764cd432ca8f2c0768f5390a078bc/htdemucs_6s.onnx';
  var PUBLIC_SHA='35cb61d4d35173ff1d16df7393f41f05651ffdfe13d3c10e06abc26708bd6933';
  async function publicSix(onStatus){
    if(onStatus)onStatus('기타 포함 6악기 분리 모델을 처음 한 번 받는 중… (115MB)',0);
    var r=await fetch(PUBLIC_6S,{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok)throw Error('6악기 모델 다운로드 실패 ('+r.status+')');
    var buffer=await r.arrayBuffer();
    if(buffer.byteLength!==114562080 || await sha256(buffer)!==PUBLIC_SHA)throw Error('6악기 모델 파일 확인 실패');
    return {buffer:buffer};
  }
  // 모델 바이트를 구한다: ① 이 기기 보관함 ② 프로그램 폴더(stems-model/) ③ 없으면 code 'need-model'
  async function modelBytes(onStatus) {
    var rec = null; try { rec = await idbGet('kv', 'model:htdemucs6'); } catch (e) { rec = null; }
    if (rec && rec.blob && rec.blob.size > 5e7) { if (onStatus) onStatus('분리 모델을 불러오는 중… (기기에 저장된 것)', 0.5); return rec.blob.arrayBuffer(); }
    var st = await modelStatus();
    var got;
    if(st.hosted){
      try{
        if(onStatus)onStatus('분리 모델을 받는 중… ('+fmtBytes(st.download||MODEL_BYTES)+', 처음 한 번만)',0);
        got=await loadPacked(M.dir || (BASE+'stems-model/'),'htdemucs6',function(p){if(onStatus)onStatus('분리 모델을 받는 중… '+Math.round(p*100)+'%',p);});
      }catch(err){console.warn('기본 분리 모델',err);}
    }
    if(!got){
      try{got=await publicSix(onStatus);}
      catch(err){err.code='need-model';throw err;}
    }
    try { await idbPut('kv', 'model:htdemucs6', { blob: new Blob([got.buffer]), at: Date.now(), from: 'hosted' }); } catch (e2) { console.warn('모델을 기기에 저장하지 못했어요(다음에 다시 받습니다)', e2); }
    return got.buffer;
  }
  // 사용자가 고른 모델 파일(htdemucs.onnx)을 기기에 저장
  async function setModelFile(file) {
    if (!file || file.size < 5e7) throw new Error('모델 파일이 아닌 것 같아요. (htdemucs.onnx, 약 60MB)');
    var buf = await file.arrayBuffer(), h = await sha256(buf);
    if (h && h !== MODEL_SHA && buf.byteLength !== MODEL_BYTES) throw new Error('이 엔진에 맞는 모델 파일이 아니에요. htdemucs.onnx(약 60MB)를 골라 주세요.');
    await idbPut('kv', 'model:htdemucs6', { blob: new Blob([buf]), at: Date.now(), from: 'file', name: file.name });
    announce('model', { cached: true });
    return true;
  }
  async function forgetModel() { stopWorker(); await idbDel('kv', 'model:htdemucs6'); announce('model', { cached: false }); }

  /* ---------- 워커 ---------- */
  var W = { w: null, ready: null, info: null, job: null, gpu: null };
  function stopWorker() { try { if (W.w) W.w.terminate(); } catch (e) { /* 무시 */ } W.w = null; W.ready = null; W.info = null; if (W.job) { var j = W.job; W.job = null; j.reject(Object.assign(new Error('멈췄어요'), { code: 'cancelled' })); } M.state = 'idle'; }
  function loadScript(url) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = url; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('불러오지 못했어요: ' + url)); }; document.head.appendChild(s); }); }
  /* 일꾼(Web Worker)을 만든다. 일꾼을 못 쓰는 곳이면 같은 코드를 화면 쪽에서 돌린다(그동안 화면이 뚝뚝 끊길 수 있지만 결과는 같다). */
  async function inlineRunner() {
    if (!root.StemRunner) await loadScript(BASE + 'stems-worker.js?v=' + VERSION);
    var fake = { onmessage: null, onerror: null, inline: true, terminate: function () {},
      postMessage: function (m) { root.StemRunner.handle(m, function (msg) { setTimeout(function () { if (fake.onmessage) fake.onmessage({ data: msg }); }, 0); }); } };
    return fake;
  }
  function makeRunner() {
    return new Promise(function (res) {
      var w = null, done = false, fall = function () { if (done) return; done = true; try { if (w) w.terminate(); } catch (e) { /* 무시 */ } res(inlineRunner()); };
      try { w = new Worker(BASE + 'stems-worker.js?v=' + VERSION); } catch (e) { return fall(); }
      var timer = setTimeout(fall, 8000);
      w.onerror = function () { clearTimeout(timer); fall(); };
      w.onmessage = function (e) { if (done || !e.data || e.data.type !== 'hello') return; done = true; clearTimeout(timer); res(w); };
      w.postMessage({ type: 'hello' });
    });
  }
  async function gpuAvailable() { try { if (!navigator.gpu) return false; var a = await navigator.gpu.requestAdapter(); return !!a; } catch (e) { return false; } }
  /* 엔진 준비: 모델·실행 부품을 받아 워커에 올린다. opt.device: 'auto'(기본) | 'gpu' | 'cpu' */
  function prepare(opt) {
    opt = opt || {};
    var want = opt.device || 'auto';
    if (W.ready && W.wantDevice === want) return W.ready;
    stopWorker(); W.wantDevice = want; M.state = 'loading';
    var onStatus = opt.onStatus || function () {};
    W.ready = (async function () {
      var gpu = want === 'cpu' ? false : await gpuAvailable();
      if (want === 'gpu' && !gpu) throw new Error('이 기기·브라우저에서는 그래픽 가속(WebGPU)을 쓸 수 없어요.');
      var model = await modelBytes(onStatus);
      onStatus('신경망 실행 부품을 준비하는 중…', 0.9);
      var wasm = (await loadPacked(BASE + 'stems-ort/', gpu ? 'ort-jsep' : 'ort-wasm')).buffer;
      onStatus('신경망을 올리는 중… (' + (gpu ? '그래픽 가속' : 'CPU') + ')', 0.95);
      var w = await makeRunner();
      W.w = w;
      var info = await new Promise(function (res, rej) {
        w.onerror = function (e) { rej(new Error('분리 일꾼을 시작하지 못했어요: ' + (e.message || '알 수 없는 오류'))); };
        w.onmessage = function (e) { var m = e.data || {}; if (m.type === 'ready') res(m); else if (m.type === 'error') rej(new Error(m.message)); };
        w.postMessage({ type: 'init', model: model, wasm: wasm, gpu: gpu, base: BASE, ver: VERSION }, [model, wasm]);
      });
      w.onmessage = onWorkerMessage; w.onerror = function (e) { if (W.job) { var j = W.job; W.job = null; j.reject(new Error('분리 중 오류: ' + (e.message || ''))); } };
      W.info = info; M.state = 'ready';
      announce('engine', info);
      return info;
    })();
    W.ready.catch(function () { W.ready = null; M.state = 'error'; try { if (W.w) W.w.terminate(); } catch (e) { /* 무시 */ } W.w = null; });
    return W.ready;
  }
  function onWorkerMessage(e) {
    var m = e.data || {}, j = W.job; if (!j || (m.id != null && m.id !== j.id)) return;
    if (m.type === 'progress') { if (j.onProgress) { var per = m.done ? m.ms / m.done : 0; j.onProgress({ done: m.done, total: m.total, ms: m.ms, left: m.done ? per * (m.total - m.done) / 1000 : null }); } }
    else if (m.type === 'done') { W.job = null; var st = {}; Object.keys(m.stems).forEach(function (k) { st[k] = [new Float32Array(m.stems[k][0]), new Float32Array(m.stems[k][1])]; }); j.resolve({ stems: st, ms: m.ms, backend: m.backend }); }
    else if (m.type === 'error') { W.job = null; j.reject(Object.assign(new Error(m.cancelled ? '멈췄어요' : m.message), { code: m.cancelled ? 'cancelled' : 'error' })); }
  }
  var jobId = 0;
  /* 나누기. audio: { left, right } (44.1kHz Float32Array). opt: { overlap, device, onStatus, onProgress } → { stems, ms, backend } */
  async function separate(audio, opt) {
    opt = opt || {};
    if (W.job) throw new Error('이미 다른 곡을 나누고 있어요. 끝난 뒤에 다시 해 주세요.');
    await prepare({ device: opt.device, onStatus: opt.onStatus });
    return new Promise(function (resolve, reject) {
      var id = ++jobId; W.job = { id: id, resolve: resolve, reject: reject, onProgress: opt.onProgress };
      var L = new Float32Array(audio.left), R = new Float32Array(audio.right || audio.left);   // 복사본을 넘긴다(원본은 화면에서 계속 씀)
      W.w.postMessage({ type: 'separate', id: id, left: L.buffer, right: R.buffer, overlap: opt.overlap == null ? 0.25 : opt.overlap }, [L.buffer, R.buffer]);
    });
  }
  function cancel() { if (W.w && W.job) W.w.postMessage({ type: 'cancel' }); }
  function busy() { return !!W.job; }

  /* ---------- 소리 읽기: 소리·동영상 파일 → 44.1kHz 스테레오 ---------- */
  async function decode(src) {
    var ab = src instanceof ArrayBuffer ? src : (src && src.buffer instanceof ArrayBuffer && src.byteLength != null) ? src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength) : await src.arrayBuffer();
    var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext; if (!OAC) throw new Error('이 브라우저는 소리 읽기를 지원하지 않아요');
    var buf;
    try { buf = await new OAC(2, 2, SR).decodeAudioData(ab); }
    catch (e) { throw new Error('이 파일에서 소리를 읽지 못했어요. mp3·m4a·wav·ogg 나 mp4·webm 동영상인지 확인해 주세요.'); }
    var left = new Float32Array(buf.getChannelData(0)), right = buf.numberOfChannels > 1 ? new Float32Array(buf.getChannelData(1)) : new Float32Array(left);
    if (buf.sampleRate !== SR) {   // 드물게 브라우저가 44.1kHz 로 맞춰 주지 않을 때 직접 맞춘다
      var ctx = new OAC(2, Math.ceil(buf.duration * SR), SR), s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
      var rb = await ctx.startRendering(); left = new Float32Array(rb.getChannelData(0)); right = new Float32Array(rb.getChannelData(rb.numberOfChannels > 1 ? 1 : 0));
    }
    return { left: left, right: right, sr: SR, dur: left.length / SR };
  }

  /* ---------- 줄기 저장·불러오기 ---------- */
  function keyOf(o) { return String(o.name || '').trim() + '|' + (o.size || 0); }
  function toInt16(L, R) { var n = L.length, a = new Int16Array(n * 2); for (var i = 0; i < n; i++) { var l = L[i], r = R[i]; a[i * 2] = l <= -1 ? -32767 : l >= 1 ? 32767 : Math.round(l * 32767); a[i * 2 + 1] = r <= -1 ? -32767 : r >= 1 ? 32767 : Math.round(r * 32767); } return a; }
  function peaksOf(L, R, n) { var len = L.length, out = new Int8Array(n), step = len / n; for (var i = 0; i < n; i++) { var a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)), m = 0, hop = Math.max(1, Math.floor((b - a) / 64)); for (var k = a; k < b; k += hop) { var v = Math.abs(L[k]); if (v > m) m = v; if (R) { v = Math.abs(R[k]); if (v > m) m = v; } } out[i] = Math.round(clamp(m, 0, 1) * 127); } return out; }
  /* 저장. info: { name, size, dur, ms, backend, overlap }, stems: { vocals:[L,R], … } → 곡 정보 */
  async function save(info, stems) {
    try { if (navigator.storage && navigator.storage.persist) { var per = await navigator.storage.persisted(); if (!per) await navigator.storage.persist(); } } catch (e0) { /* 무시 */ }   /* 나눈 소리를 크롬이 공간이 모자란다며 지우지 않게 영구 저장을 요청 (12-16 14:51 수호 「3」) */
    var key = info.key || keyOf(info), peaks = {}, bytes = 0;
    for (var i = 0; i < SOURCES.length; i++) {
      var nm = SOURCES[i], st = stems[nm]; if (typeof st === 'function') { try { st = await st(); } catch (e) { st = null; } } if (!st) continue;   // 함수면 그때 받아서(하나씩 — 메모리 절약)
      var pcm = toInt16(st[0], st[1]); bytes += pcm.byteLength;
      peaks[nm] = Array.from(peaksOf(st[0], st[1], 1200));
      await idbPut('pcm', key + '#' + nm, new Blob([pcm.buffer]));
    }
    return inLine(async function () {
    var old = null; try { old = await idbGet('songs', key); } catch (e0) { old = null; }
    var meta = { key: key, name: info.name || '이름 없는 곡', size: info.size || 0, dur: info.dur || (stems[SOURCES[0]][0].length / SR), sr: SR, at: Date.now(), ms: info.ms || 0, backend: info.backend || '', overlap: info.overlap == null ? 0.25 : info.overlap, peaks: peaks, bytes: bytes, engine: VERSION };
    if (old) ['title', 'title0', 'artist', 'named', 'pick', 'file5', 'lists', 'lyrics', 'bpm', 'keyName', 'added'].forEach(function (k) { if (old[k] != null && meta[k] == null) meta[k] = old[k]; });
    meta.state = 'ready'; if (!meta.added) meta.added = meta.at;
    await idbPut('songs', key, meta);
    try { await idbDel('pcm', key + '#src'); } catch (e1) { /* 무시 */ }
    try { localStorage.setItem('sooho.stems.last', key); } catch (e) { /* 무시 */ }
    announce('saved', { key: key, name: meta.name });
    return meta; });
  }
  function list() { return idbAll('songs').then(function (a) { return (a || []).sort(function (x, y) { return (y.at || 0) - (x.at || 0); }); }).catch(function () { return []; }); }
  function get(key) { return idbGet('songs', key).catch(function () { return null; }); }
  /* 같은 파일(이름+크기)로 나눠 둔 것이 있나. 크기를 모르면 이름만으로 찾는다 */
  async function find(o) {
    if (!o) return null;
    var hit = o.key ? await get(o.key) : null; if (hit) return hit;
    if (o.name && o.size) { hit = await get(keyOf(o)); if (hit) return hit; }
    if (o.name) { var all = await list(), nm = String(o.name).trim(); hit = all.filter(function (m) { return m.name === nm; })[0] || all.filter(function (m) { return m.name.replace(/\.[^.]+$/, '') === nm.replace(/\.[^.]+$/, ''); })[0]; }
    return hit && hit.state !== 'wait' ? hit : null;   // 아직 나누지 않고 넣어만 둔 곡은 「나눠 둔 곡」이 아니다
  }
  async function remove(key) { for (var i = 0; i < SOURCES.length; i++) await idbDel('pcm', key + '#' + SOURCES[i]); await idbDel('pcm', key + '#src'); await idbDel('songs', key); await idbDel('kv','guitar.v1.'+key); try{choices=new WeakMap();localStorage.removeItem('sooho.guitar.v1.'+key);}catch(_){} announce('removed', { key: key }); }
  async function usage() { var all = await list(), b = 0; all.forEach(function (m) { b += m.bytes || 0; }); var q = null; try { if (navigator.storage && navigator.storage.estimate) q = await navigator.storage.estimate(); } catch (e) { q = null; } return { songs: all.length, bytes: b, quota: q && q.quota || 0, used: q && q.usage || 0 }; }
  /* ---------- 보관함: 곡 정보 고치기·대기 곡·세트리스트 ---------- */
  // 읽고 고쳐 쓰는 일은 한 줄로 세운다: 나누기가 끝날 때 제목 찾기가 옛 정보를 덮어써 「대기」로 되돌아가던 것을 막는다(2026-12-27)
  var metaLine = Promise.resolve(); function inLine(fn) { var p = metaLine.then(fn); metaLine = p.catch(function () { /* 다음 차례로 */ }); return p; }
  function updateMeta(key, patch) { return inLine(function () { return updateNow(key, patch); }); }
  async function updateNow(key, patch) { var m = await idbGet('songs', key); if (!m) return null; Object.keys(patch || {}).forEach(function (k) { m[k] = patch[k]; }); await idbPut('songs', key, m); announce('meta', { key: key }); return m; }
  /* 노래를 보관함에 넣어 두기만 한다(나누기는 차례가 오면). 원래 파일은 나눌 때까지만 보관한다 */
  async function addSong(file) {
    var key = keyOf({ name: file.name, size: file.size }), had = await get(key);
    if (had) return had;
    await idbPut('pcm', key + '#src', file);
    var meta = { key: key, name: file.name || '이름 없는 곡', size: file.size || 0, dur: 0, sr: SR, at: Date.now(), added: Date.now(), state: 'wait', type: file.type || '', bytes: file.size || 0, peaks: {} };
    await idbPut('songs', key, meta); announce('saved', { key: key, name: meta.name });
    return meta;
  }
  async function songFile(key) { var m = await get(key), b = await idbGet('pcm', key + '#src'); if (!m || !b) return null; return new File([b], m.name, { type: m.type || b.type || '' }); }
  function lists() { return idbGet('kv', 'lists').then(function (a) { return Array.isArray(a) ? a : []; }).catch(function () { return []; }); }
  async function saveLists(a) { await idbPut('kv', 'lists', a); announce('lists', {}); return a; }

  /* ---------- 곡 분석: 빠르기(BPM)와 조 ----------
     빠르기: 드럼·베이스 줄기의 「새로 나는 소리」 곡선이 어떤 간격으로 되풀이되는지(자기 닮음). 조: 그 외·베이스·보컬 줄기의 음이름별 세기를 장조·단조 꼴과 견줌 */
  function fftInPlace(re, im) {
    var n = re.length, i, j = 0, k, t;
    for (i = 1; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) { var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) { var cr = 1, ci = 0; for (k = 0; k < len / 2; k++) { var a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
  }
  var KEY_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], KEY_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  var KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], KEY_NAMES_M = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
  /* 조 이름을 반음 n 개만큼 옮긴 이름 (키를 바꿨을 때 표시용) */
  function shiftKey(name, n) { if (!name) return ''; var minor = /m$/.test(name), list = minor ? KEY_NAMES_M : KEY_NAMES, i = list.indexOf(name); if (i < 0) return name; return list[((i + n) % 12 + 12) % 12]; }
  function bpmOf(stems, n) {   // stems: Int16Array(좌우 번갈아) 목록
    var hop = 512, F = Math.floor(n / hop), e = new Float32Array(F), env = new Float32Array(F), f, i, k;
    for (f = 0; f < F; f++) { var a = 0, o = f * hop * 2; for (i = 0; i < hop; i += 2) { var v = 0; for (k = 0; k < stems.length; k++) v += stems[k][o + i * 2] + stems[k][o + i * 2 + 1]; v /= 65536; a += v * v; } e[f] = Math.log(1 + a * 400); }
    var mx = 0; for (f = 2; f < F; f++) { var d = e[f] - (e[f - 1] + e[f - 2]) / 2; env[f] = d > 0 ? d : 0; if (env[f] > mx) mx = env[f]; }
    if (!(mx > 0) || F < 200) return 0;
    var fps = SR / hop, best = 0, bestS = -1, scores = {};
    for (var lag = Math.floor(fps * 60 / 200); lag <= Math.ceil(fps * 60 / 55); lag++) {
      var s1 = 0, s2 = 0, c = 0; for (i = 0; i + 2 * lag < F; i++) { s1 += env[i] * env[i + lag]; s2 += env[i] * env[i + 2 * lag]; c++; }
      if (!c) continue; var bpm = 60 * fps / lag, w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 112) / 0.75, 2)), sc = (s1 + 0.5 * s2) / c * w; scores[lag] = sc;
      if (sc > bestS) { bestS = sc; best = lag; }
    }
    if (!best) return 0;
    var y0 = scores[best - 1], y1 = scores[best], y2 = scores[best + 1], off = (y0 != null && y2 != null && (y0 - 2 * y1 + y2) !== 0) ? 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2) : 0;
    return Math.round(60 * fps / (best + clamp(off, -0.5, 0.5)));
  }
  function keyOfStems(stems, n) {
    var dec = 4, N = 4096, m = Math.floor(n / dec), re = new Float32Array(N), im = new Float32Array(N), chroma = new Float64Array(12), frames = Math.floor(m / N), srd = SR / dec, i, k, f;
    if (frames < 2) return '';
    var win = new Float32Array(N); for (i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    var binPc = new Int8Array(N / 2).fill(-1); for (k = 1; k < N / 2; k++) { var hz = k * srd / N; if (hz >= 108 && hz <= 1800) binPc[k] = ((Math.round(12 * Math.log2(hz / 261.6256)) % 12) + 12) % 12; }
    var step = Math.max(1, Math.floor(frames / 400));   // 아주 긴 곡은 띄엄띄엄
    for (f = 0; f < frames; f += step) {
      for (i = 0; i < N; i++) { var o = (f * N + i) * dec * 2, v = 0; for (k = 0; k < stems.length; k++) v += stems[k][o] + stems[k][o + 1]; re[i] = v / 65536 * win[i]; im[i] = 0; }
      fftInPlace(re, im);
      for (k = 1; k < N / 2; k++) if (binPc[k] >= 0) chroma[binPc[k]] += Math.sqrt(Math.sqrt(re[k] * re[k] + im[k] * im[k]));
    }
    var corr = function (prof, sh) { var ma = 0, mb = 0, j; for (j = 0; j < 12; j++) { ma += chroma[(j + sh) % 12]; mb += prof[j]; } ma /= 12; mb /= 12; var num = 0, da = 0, db = 0; for (j = 0; j < 12; j++) { var x = chroma[(j + sh) % 12] - ma, y = prof[j] - mb; num += x * y; da += x * x; db += y * y; } return num / Math.sqrt(da * db + 1e-12); };
    var bestN = '', bs = -2; for (var sh = 0; sh < 12; sh++) { var a = corr(KEY_MAJ, sh), b = corr(KEY_MIN, sh); if (a > bs) { bs = a; bestN = KEY_NAMES[sh]; } if (b > bs) { bs = b; bestN = KEY_NAMES_M[sh]; } }
    return bestN;
  }
  async function analyze(key) {
    var d = await stemInt16(key, 'drums'), b = await stemInt16(key, 'bass'), o = await stemInt16(key, 'other'), v = await stemInt16(key, 'vocals');
    var any = d || b || o || v; if (!any) return null; var n = any.length >> 1;
    var loud = function (a) { if (!a) return 0; var s = 0, st = Math.max(2, Math.floor(a.length / 20000) * 2); for (var i = 0; i < a.length; i += st) s += Math.abs(a[i]); return s / (a.length / st); };
    var rhythm = [d, b].filter(Boolean); if (loud(d) < 60) rhythm = [d, b, o, v].filter(Boolean);
    var g = await stemInt16(key, 'guitar'), p = await stemInt16(key, 'piano'), tonal = [o, b, v, g, p].filter(Boolean);   // 여섯으로 나눈 곡은 화음이 기타·건반에 있다 if (!tonal.length) tonal = [any];
    var out = { bpm: bpmOf(rhythm, n), keyName: keyOfStems(tonal, n), kv: 2 };
    await updateMeta(key, out); return out;
  }

  /* 줄기 하나를 16비트 그대로(Int16Array, 좌우 번갈아) */
  // PC 기타 전용 결과는 원래 6악기 파일과 분리한다. 공유·합주·분석에는 원본을 쓴다.
  let choices=new WeakMap();
  if(typeof window!=='undefined' && window.addEventListener)window.addEventListener('storage',()=>{choices=new WeakMap();});
  function guitarChoice(meta) {
    if(!meta?.at)return '';
    try{
      const hit=choices.get(meta);
      if(hit && hit.key===meta.key && hit.at===meta.at)return hit.value;
      const [at,choice]=(localStorage.getItem('sooho.guitar.v1.'+meta.key)||'').split(':');
      const value=at===String(meta.at)?choice:'';
      choices.set(meta,{at:meta.at,key:meta.key,value});
      return value;
    }catch(_){return '';}
  }
  async function chooseGuitar(meta,choice) {
    const saved=await idbGet('kv','guitar.v1.'+meta.key);
    if(!saved||saved.at!==meta.at)throw Error('기타 전용 분리를 다시 실행해 주세요.');
    localStorage.setItem('sooho.guitar.v1.'+meta.key,meta.at+':'+choice);
    choices=new WeakMap();
  }
  async function saveGuitar(meta,guitar,other) {
    if(!meta.at || (await get(meta.key))?.at!==meta.at)throw Error('분리 음원이 바뀌었습니다.');
    await idbPut('kv','guitar.v1.'+meta.key,{at:meta.at,guitar:new Blob([guitar]),other:new Blob([other])});
    await chooseGuitar(meta,'base');
  }
  async function stemInt16(key,name,version) {
    let b;
    if(version && (name==='guitar'||name==='other')){
      const saved=await idbGet('kv','guitar.v1.'+key);
      if(saved?.at===version)b=saved[name];
    }
    if(!b)b=await idbGet('pcm',key+'#'+name);
    return b?new Int16Array(await b.arrayBuffer()):null;
  }
  /* 줄기 하나를 소수(Float32)로: [L, R] */
  async function stemFloat(key, name) { var a = await stemInt16(key, name); if (!a) return null; var n = a.length >> 1, L = new Float32Array(n), R = new Float32Array(n); for (var i = 0; i < n; i++) { L[i] = a[i * 2] / 32767; R[i] = a[i * 2 + 1] / 32767; } return [L, R]; }
  /* 줄기 하나를 한 줄(모노)로: 음 찾기·싱크 분석용 */
  async function stemMono(key, name) { var a = await stemInt16(key, name); if (!a) return null; var n = a.length >> 1, M2 = new Float32Array(n); for (var i = 0; i < n; i++) M2[i] = (a[i * 2] + a[i * 2 + 1]) / 65534; return M2; }

  /* ---------- 섞기 ---------- */
  function wavHeader(n, ch, sr) { var ab = new ArrayBuffer(44), dv = new DataView(ab), w = function (o, t) { for (var i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); }; w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * ch * 2, true); return new Uint8Array(ab); }
  /* 보관한 줄기를 크기(gains: {vocals:1, bass:0, …}, 1 = 원래 크기)대로 섞어 WAV(Uint8Array)로. 넘치는 소리는 부드럽게 눌러 찢어지지 않게 한다. */
  async function mixWav(key, gains) {
    gains = gains || {};
    var acc = null, n2 = 0;
    for (var i = 0; i < SOURCES.length; i++) {
      var nm = SOURCES[i], g = gains[nm] == null ? 1 : +gains[nm]; if (!(g > 0)) continue;
      var a = await stemInt16(key, nm); if (!a) continue;
      if (!acc) { acc = new Float32Array(a.length); n2 = a.length; }
      var m = Math.min(n2, a.length); for (var k = 0; k < m; k++) acc[k] += a[k] * g;
    }
    if (!acc) { var meta = await get(key); n2 = meta ? Math.round(meta.dur * SR) * 2 : 2; acc = new Float32Array(n2); }
    var out = new Uint8Array(44 + n2 * 2); out.set(wavHeader(n2 / 2, 2, SR), 0);
    var pcm = new Int16Array(out.buffer, 44), T = 26000, room = 32767 - T;
    for (var j = 0; j < n2; j++) { var v = acc[j], s = v < 0 ? -1 : 1, x = v * s; if (x > T) x = T + room * Math.tanh((x - T) / room); pcm[j] = Math.round(s * x); }
    return out;
  }
  /* 줄기 하나를 WAV 파일 바이트로 */
  async function stemWav(key, name, version) { var a = await stemInt16(key, name, version); if (!a) return null; var out = new Uint8Array(44 + a.byteLength); out.set(wavHeader(a.length >> 1, 2, SR), 0); out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), 44); return out; }

  /* ---------- 섞기 설정: 곡마다 기억하고 1번 뷰어와 4번이 같이 쓴다 ----------
     { g: 줄기별 크기(0~2, 1 = 원래), m: 끄기, s: 이것만 듣기 } */
  function defMix() { var d = { g: {}, m: {}, s: {} }; SOURCES.forEach(function (n) { d.g[n] = 1; d.m[n] = false; d.s[n] = false; }); return d; }
  /* 악기별 크기·끄기는 곡이 바뀌어도 그대로 (2026-12-24 06:38 수호: 「음원재생 옵션은 곡이 바뀌더라도 유지하기」).
     전에는 곡마다 따로 기억했다. 처음 한 번은 지금 여는 곡에 기억해 둔 것에서 시작한다 */
  var MIX_ALL = 'sooho.stems.mixAll.v1';
  function mixSaved(key) {
    var all = localStorage.getItem(MIX_ALL); if (all) return all;
    var old = localStorage.getItem('sooho.stems.mix.' + key); if (old) try { localStorage.setItem(MIX_ALL, old); } catch (e) { /* 무시 */ }
    return old;
  }
  function getMix(key) {
    var d = defMix();
    try { var o = JSON.parse(mixSaved(key) || 'null'); if (o && o.g) SOURCES.forEach(function (n) { if (typeof o.g[n] === 'number') d.g[n] = clamp(o.g[n], 0, 2); d.m[n] = !!(o.m && o.m[n]); d.s[n] = !!(o.s && o.s[n]); }); } catch (e) { /* 무시 */ }
    return d;
  }
  function setMix(key, mix) { try { var t = JSON.stringify(mix); localStorage.setItem(MIX_ALL, t); localStorage.setItem('sooho.stems.mix.' + key, t); } catch (e) { /* 무시 */ } }
  /* 끄기·이것만 듣기를 반영한 실제 크기 */
  function effGains(mix) { var solo = SOURCES.some(function (n) { return mix.s && mix.s[n]; }), o = {}; SOURCES.forEach(function (n) { o[n] = ((mix.m && mix.m[n]) || (solo && !(mix.s && mix.s[n]))) ? 0 : (mix.g && mix.g[n] != null ? +mix.g[n] : 1); }); return o; }
  function isPlainMix(mix) { var g = effGains(mix); return SOURCES.every(function (n) { return Math.abs(g[n] - 1) < 0.005; }); }
  var PRESETS = [
    { id: 'all', label: '전체', mix: { vocals: 1, bass: 1, drums: 1, other: 1, guitar: 1, piano: 1 } },
    { id: 'nobass', label: '베이스 빼고 연습', mix: { vocals: 1, bass: 0, drums: 1, other: 1, guitar: 1, piano: 1 } },
    { id: 'bassup', label: '베이스 크게', mix: { vocals: 0.7, bass: 1.8, drums: 0.8, other: 0.6, guitar: 0.6, piano: 0.6 } },
    { id: 'bass', label: '베이스만', mix: { vocals: 0, bass: 1, drums: 0, other: 0, guitar: 0, piano: 0 } },
    { id: 'bassdrum', label: '베이스 + 드럼', mix: { vocals: 0, bass: 1, drums: 1, other: 0, guitar: 0, piano: 0 } },
    { id: 'novocal', label: '보컬 빼고 (반주)', mix: { vocals: 0, bass: 1, drums: 1, other: 1, guitar: 1, piano: 1 } }
  ];
  function presetMix(id) { var p = PRESETS.filter(function (x) { return x.id === id; })[0], d = defMix(); if (p) SOURCES.forEach(function (n) { d.g[n] = p.mix[n]; }); return d; }

  /* ---------- 파일로 저장 ----------
     claude.ai 안에서는 받을 수 있는 확장자가 정해져 있어(wav 는 안 됨) zip 으로 묶어 준다. 밖에서는 그대로 받는다. */
  var CRC = null;
  function crc32(u8) { if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } } var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8); return (crc ^ 0xFFFFFFFF) >>> 0; }
  function makeZip(files) {   // [[이름, Uint8Array], …] → Blob (압축하지 않고 묶기만 함)
    var enc = new TextEncoder(), parts = [], central = [], off = 0, csize = 0;
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = f[1], crc = crc32(data), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(h.buffer, name, data); central.push(c.buffer, name); off += 30 + name.length + data.length; csize += 46 + name.length;
    });
    var e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [e.buffer]), { type: 'application/zip' });
  }
  var DL_OK = /^(gif|png|jpe?g|webp|mp4|webm|mov|txt|json|md|docx|pptx|epub|csv|ttf|html|svg|pdf|xlsx|zip|fig)$/i;
  function inClaude() { return !!(root.claude && typeof root.claude.use === 'function'); }
  /* → { ok, name, zipped, code } */
  async function saveFile(filename, data) {
    var isBlob = (typeof Blob !== 'undefined') && data instanceof Blob;
    if (inClaude()) {
      var dl = null; try { dl = await root.claude.use('downloads'); } catch (e) { dl = null; }
      if (!dl) return { ok: false, code: 'unavailable' };
      var ext = (/\.([a-z0-9]+)$/i.exec(filename) || [])[1] || '', okExt = DL_OK.test(ext), name = filename, payload = isBlob ? data : new Blob([data]);
      if (!okExt) { payload = makeZip([[filename, isBlob ? new Uint8Array(await data.arrayBuffer()) : data]]); name = filename.replace(/\.[^.]+$/, '') + '.zip'; }
      try { await dl.save({ filename: name, data: payload }); return { ok: true, name: name, zipped: !okExt }; } catch (e2) { return { ok: false, code: (e2 && e2.code) || 'error' }; }
    }
    var url = URL.createObjectURL(isBlob ? data : new Blob([data])), a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
    return { ok: true, name: filename, zipped: false };
  }

  /* ---------- 다른 프로그램에서 4번으로 파일 넘기기 ---------- */
  function sendToStems(file, from) { return idbPut('kv', 'inbox', { name: file.name || '이름 없는 곡', type: file.type || '', blob: file, from: from || '', at: Date.now() }); }
  async function takeInbox() { try { var r = await idbGet('kv', 'inbox'); if (!r || !r.blob) return null; await idbDel('kv', 'inbox'); if (Date.now() - (r.at || 0) > 10 * 60000) return null; return new File([r.blob], r.name, { type: r.type || r.blob.type || '' }); } catch (e) { return null; } }

  function wavFromFloat(L, R) { var n = L.length, out = new Uint8Array(44 + n * 4); out.set(wavHeader(n, 2, SR), 0); new Int16Array(out.buffer, 44).set(toInt16(L, R || L)); return out; }

  /* ---------- 한 번에: 파일 → 읽기 → 나누기 → 보관 ----------
   * opt: { overlap, device, onStatus(text, 0~1 또는 null), force } → 곡 정보. 이미 나눠 둔 파일이면(같은 이름·크기) 그대로 돌려준다. */
  async function separateFile(file, opt) {
    opt = opt || {};
    var st = opt.onStatus || function () {};
    var info = { name: opt.name || file.name || '이름 없는 곡', size: file.size || 0 };
    if (!opt.force) { var had = await find(info); if (had && had.size === info.size) { st('이미 나눠 둔 곡이에요.', 1); return had; } }
    st('소리를 읽는 중…', null);
    var audio = opt.audio || await decode(file);
    info.dur = audio.dur;
    var t0 = Date.now();
    var r = await separate(audio, { overlap: opt.overlap, device: opt.device, onStatus: st, onProgress: function (p) { st('악기별로 나누는 중… ' + p.done + ' / ' + p.total + ' 조각' + (p.left != null && p.done ? ' · 약 ' + fmtTime(p.left) + ' 남음' : ''), p.total ? p.done / p.total : 0); if (opt.onProgress) opt.onProgress(p); } });
    st('나눈 소리를 저장하는 중…', 1);
    info.ms = Date.now() - t0; info.backend = r.backend; info.overlap = opt.overlap == null ? 0.25 : opt.overlap;
    var meta = await save(info, r.stems);
    if (opt.keepStems) meta.stems = r.stems;
    st('다 나눴어요.', 1);
    return meta;
  }

  root.StemEngine = {
    version: VERSION, SOURCES: SOURCES, LABELS: LABELS, SHORT: SHORT, COLORS: COLORS, SR: SR, base: BASE,
    on: on, fmtBytes: fmtBytes, fmtTime: fmtTime,
    modelStatus: modelStatus, setModelFile: setModelFile, forgetModel: forgetModel, gpuAvailable: gpuAvailable,
    prepare: prepare, engineInfo: function () { return W.info; }, state: function () { return M.state; }, stop: stopWorker,
    decode: decode, separate: separate, separateFile: separateFile, cancel: cancel, busy: busy,
    keyOf: keyOf, useDb: useDb, save: save, list: list, get: get, find: find, remove: remove, usage: usage,
    updateMeta: updateMeta, addSong: addSong, songFile: songFile, lists: lists, saveLists: saveLists, analyze: analyze, shiftKey: shiftKey,
    guitarChoice, chooseGuitar, saveGuitar,
    stemInt16: stemInt16, stemFloat: stemFloat, stemMono: stemMono, stemWav: stemWav, mixWav: mixWav,
    getMix: getMix, setMix: setMix, effGains: effGains, isPlainMix: isPlainMix, defMix: defMix, PRESETS: PRESETS, presetMix: presetMix,
    makeZip: makeZip, saveFile: saveFile, inClaude: inClaude, sendToStems: sendToStems, takeInbox: takeInbox, wavFromFloat: wavFromFloat, peaksOf: peaksOf, loadPacked: loadPacked
  };
})(window);
