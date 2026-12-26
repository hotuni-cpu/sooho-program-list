/* 수호의 프로그램 리스트 — 보컬 받아적기 일꾼
 * 화면이 멈추지 않도록 따로 도는 일꾼(Web Worker). onnxruntime-web(stems-ort/)으로 Whisper large-v3-turbo(q4) 를 돌리고,
 * 소리 → 멜 스펙트럼 → 글자 풀기는 whisper-core.js 가 한다. 일꾼을 못 만드는 곳에서는 whisper.js 가 이 파일을 화면 쪽에서 그대로 쓴다(WhisperRunner.handle).
 * 받는 말: { type:'init', enc:ArrayBuffer, dec:ArrayBuffer, wasm:ArrayBuffer, gpu, base, ver }   →  { type:'ready', backend, ms }
 *          { type:'run', id, audio:ArrayBuffer(16kHz 모노 Float32), lang, active, tokenizer, gencfg } →  { type:'progress', id, f, text } … { type:'done', id, segs, ms }
 *          { type:'cancel' }
 * 잘못되면 { type:'error', id?, message } */
/* global importScripts, ort, WhisperCore, WorkerGlobalScope */
(function (g) {
  'use strict';
  const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && g instanceof WorkerGlobalScope;
  const L = 4, H = 20, HD = 64;   // 디코더 층 4, 머리 20, 머리 크기 64 (large-v3-turbo)
  let enc = null, dec = null, backend = '', cancelled = false, busy = false, ortLoaded = '', coreLoaded = false, tok = null, tokSrc = null;

  function loadScript(url) {
    if (IN_WORKER) { importScripts(url); return Promise.resolve(); }
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = () => res(); s.onerror = () => rej(new Error('불러오지 못했어요: ' + url)); document.head.appendChild(s); });
  }
  async function loadOrt(base, gpu, wasm, ver) {
    const file = gpu ? 'ort.min.js' : 'ort.wasm.min.js';
    if(!g.Progress4)try{await loadScript(base+'progress4.js?v=1');}catch(e){console.warn(e);}
    if (!coreLoaded) { if (!g.WhisperCore) await loadScript(base + 'whisper-core.js' + ver); coreLoaded = true; }
    if (ortLoaded !== file && !(g.ort && ortLoaded === '' && !IN_WORKER)) { await loadScript(base + 'stems-ort/' + file + ver); ortLoaded = file; }
    ort.env.wasm.wasmPaths = base + 'stems-ort/';
    if (wasm) ort.env.wasm.wasmBinary = wasm;
    ort.env.wasm.numThreads = g.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    try { ort.env.logLevel = 'error'; } catch (e) { /* 무시 */ }
  }

  async function init(m, post) {
    const t0 = performance.now(), base = m.base || '';
    const wantGpu = m.gpu !== false && typeof navigator !== 'undefined' && !!navigator.gpu;
    enc = dec = null; backend = '';
    await loadOrt(base, wantGpu, m.wasm, m.ver ? '?v=' + m.ver : '');
    const encBytes = new Uint8Array(m.enc), decBytes = new Uint8Array(m.dec);
    let lastErr = null;
    for (const ep of (wantGpu ? ['webgpu', 'wasm'] : ['wasm'])) {
      try {
        const opt = { executionProviders: [ep], graphOptimizationLevel: 'all' };
        enc = await ort.InferenceSession.create(encBytes, opt);
        dec = await ort.InferenceSession.create(decBytes, opt);
        backend = ep; break;
      } catch (e) { lastErr = e; enc = dec = null; }
    }
    if (!dec) throw new Error('받아적기 신경망을 준비하지 못했어요: ' + ((lastErr && lastErr.message) || lastErr));
    post({ type: 'ready', backend, worker: IN_WORKER, ms: Math.round(performance.now() - t0) });
  }

  const data = async t => (t.getData ? await t.getData() : t.data);
  async function encF(mel) {
    const r = await enc.run({ input_features: new ort.Tensor('float32', mel, [1, 128, 3000]) });
    return r.last_hidden_state;
  }
  const empty = () => new ort.Tensor('float32', new Float32Array(0), [1, H, 0, HD]);
  async function decF(ids, encOut, pastDec, pastEnc, useCache) {
    const feeds = { input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), encoder_hidden_states: encOut, use_cache_branch: new ort.Tensor('bool', new Uint8Array([useCache ? 1 : 0]), [1]) };
    for (let i = 0; i < L; i++) {
      feeds['past_key_values.' + i + '.decoder.key'] = pastDec ? pastDec[i][0] : empty();
      feeds['past_key_values.' + i + '.decoder.value'] = pastDec ? pastDec[i][1] : empty();
      feeds['past_key_values.' + i + '.encoder.key'] = pastEnc ? pastEnc[i][0] : empty();
      feeds['past_key_values.' + i + '.encoder.value'] = pastEnc ? pastEnc[i][1] : empty();
    }
    const r = await dec.run(feeds), pd = [], pe = [];
    for (let i = 0; i < L; i++) { pd.push([r['present.' + i + '.decoder.key'], r['present.' + i + '.decoder.value']]); pe.push([r['present.' + i + '.encoder.key'], r['present.' + i + '.encoder.value']]); }
    // 인코더 쪽 기억은 첫 걸음에만 새로 생긴다(그다음 걸음의 present.*.encoder 는 빈 값) → 처음 것을 계속 쓴다
    return { logits: await data(r.logits), vocab: r.logits.dims[2], pastDec: pd, pastEnc: useCache && pastEnc ? pastEnc : pe };
  }

  async function run(m, post) {
    if (!dec) throw new Error('받아적기 신경망이 아직 준비되지 않았어요');
    if (busy) throw new Error('이미 받아적는 중이에요');
    busy = true; cancelled = false;
    const t0 = performance.now();
    try {
      if (m.tokenizer && m.tokenizer !== tokSrc) { tok = WhisperCore.makeTokenizer(typeof m.tokenizer === 'string' ? JSON.parse(m.tokenizer) : m.tokenizer); tokSrc = m.tokenizer; }
      const x = new Float32Array(m.audio), gc = m.gencfg ? (typeof m.gencfg === 'string' ? JSON.parse(m.gencfg) : m.gencfg) : {};
      const active = m.active || WhisperCore.activeRanges(x);
      const progress4=g.Progress4?await g.Progress4.audio('voice-v1',[x],[m.lang,active]):null;
      const segs = await WhisperCore.transcribe(x, {
        progress4,
        enc: encF, dec: decF, tok, lang: m.lang || 'ko', suppress: gc.suppress_tokens || [], vocab: 51866, active,
        cancelled: () => cancelled,
        onProgress: (f, text) => post({ type: 'progress', id: m.id, f, text, ms: Math.round(performance.now() - t0) })
      });
      if (cancelled) throw new Error('cancelled');
      post({ type: 'done', id: m.id, segs, active, backend, ms: Math.round(performance.now() - t0) });
    } finally { busy = false; }
  }

  function handle(m, post) {
    m = m || {};
    if (m.type === 'cancel') { cancelled = true; return; }
    if (m.type === 'hello') { post({ type: 'hello', worker: IN_WORKER }); return; }
    const p = m.type === 'init' ? init(m, post) : m.type === 'run' ? run(m, post) : Promise.reject(new Error('모르는 요청: ' + m.type));
    p.catch(err => post({ type: 'error', id: m.id, message: String((err && err.message) || err), cancelled: String(err && err.message) === 'cancelled' }));
  }

  if (IN_WORKER) g.onmessage = e => handle(e.data, (msg, transfer) => g.postMessage(msg, transfer || []));
  else g.WhisperRunner = { handle };
})(typeof self !== 'undefined' ? self : this);
