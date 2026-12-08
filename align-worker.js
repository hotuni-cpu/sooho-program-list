/* 수호의 프로그램 리스트 — 가사 강제 정렬 일꾼
 * 화면이 멈추지 않도록 따로 도는 일꾼(Web Worker). onnxruntime-web(stems-ort/, CPU)으로 MMS forced aligner(int8)를 돌리고,
 * 줄마다 그 구간 소리의 글자 확률 → 비터비 줄 세우기(align-core.js)로 글자마다 시각을 낸다. 일꾼을 못 만드는 곳에서는 align.js 가 이 파일을 화면 쪽에서 그대로 쓴다(AlignRunner.handle).
 * 받는 말: { type:'init', model:ArrayBuffer, wasm:ArrayBuffer, base, ver } → { type:'ready', ms }
 *          { type:'run', id, audio:ArrayBuffer(16kHz 모노 Float32), lines:[{ t0, t1, text }] } → { type:'progress', id, f } … { type:'done', id, lines:[[{w,text,t,e,conf}…] | null], ms }
 *          { type:'cancel' }
 * 잘못되면 { type:'error', id?, message } */
/* global importScripts, ort, AlignCore, WorkerGlobalScope */
(function (g) {
  'use strict';
  const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && g instanceof WorkerGlobalScope;
  const WIN = 16000 * 30;   // 한 번에 30초까지 (모델이 그만큼은 한 번에 본다)
  let sess = null, cancelled = false, busy = false, ortLoaded = false;

  function loadScript(url) {
    if (IN_WORKER) { importScripts(url); return Promise.resolve(); }
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = () => res(); s.onerror = () => rej(new Error('불러오지 못했어요: ' + url)); document.head.appendChild(s); });
  }
  async function init(m, post) {
    const t0 = performance.now(), base = m.base || '', v = m.ver ? '?v=' + m.ver : '';
    if (!g.AlignCore) await loadScript(base + 'align-core.js' + v);
    if (!ortLoaded && !g.ort) { await loadScript(base + 'stems-ort/ort.wasm.min.js' + v); }
    ortLoaded = true;
    ort.env.wasm.wasmPaths = base + 'stems-ort/';
    if (m.wasm) ort.env.wasm.wasmBinary = m.wasm;
    ort.env.wasm.numThreads = g.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    try { ort.env.logLevel = 'error'; } catch (e) { /* 무시 */ }
    sess = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });   // int8 모델이라 그래픽 가속은 쓰지 않는다
    post({ type: 'ready', worker: IN_WORKER, ms: Math.round(performance.now() - t0) });
  }
  /* 한 구간 소리 → log 확률 (T×31) */
  async function emis(x) {
    const C = AlignCore.C, parts = [];
    let T = 0;
    for (let s = 0; s < x.length; s += WIN) {
      if (cancelled) throw new Error('cancelled');
      const seg = AlignCore.normalize(x.subarray(s, Math.min(x.length, s + WIN)));
      const r = await sess.run({ input_values: new ort.Tensor('float32', seg, [1, seg.length]) });
      const lg = r.logits, d = lg.getData ? await lg.getData() : lg.data, n = lg.dims[1];
      parts.push({ d, n }); T += n;
    }
    const lp = new Float32Array(T * C); let o = 0;
    parts.forEach(p => { lp.set(p.d.subarray(0, p.n * C), o * C); o += p.n; });
    return { lp: AlignCore.logSoftmax(lp, T), T };
  }
  async function run(m, post) {
    if (!sess) throw new Error('정렬 신경망이 아직 준비되지 않았어요');
    if (busy) throw new Error('이미 맞추는 중이에요');
    busy = true; cancelled = false;
    const t0 = performance.now();
    try {
      const x = new Float32Array(m.audio), sr = 16000, out = [], L = m.lines || [];
      const total = L.reduce((p, l) => p + Math.max(0, l.t1 - l.t0), 0) || 1; let done = 0;
      for (let i = 0; i < L.length; i++) {
        const l = L[i], a = Math.max(0, Math.floor(l.t0 * sr)), b = Math.min(x.length, Math.ceil(l.t1 * sr));
        let res = null;
        if (b - a >= sr * 0.2 && AlignCore.units(l.text).some(u => u.toks.length)) {
          try { const e = await emis(x.subarray(a, b)); res = AlignCore.alignLine(e.lp, e.T, a / sr, l.text); }
          catch (err) { if (String(err && err.message) === 'cancelled') throw err; res = null; }
        }
        out.push(res); done += Math.max(0, l.t1 - l.t0);
        post({ type: 'progress', id: m.id, f: done / total, i: i + 1, n: L.length, ms: Math.round(performance.now() - t0) });
      }
      post({ type: 'done', id: m.id, lines: out, ms: Math.round(performance.now() - t0) });
    } finally { busy = false; }
  }
  function handle(m, post) {
    m = m || {};
    if (m.type === 'cancel') { cancelled = true; return; }
    if (m.type === 'hello') { post({ type: 'hello', worker: IN_WORKER }); return; }
    const p = m.type === 'init' ? init(m, post) : m.type === 'run' ? run(m, post) : Promise.reject(new Error('모르는 요청: ' + m.type));
    p.catch(err => post({ type: 'error', id: m.id, message: String((err && err.message) || err), cancelled: String(err && err.message) === 'cancelled' }));
  }
  if (IN_WORKER) g.onmessage = e => handle(e.data, msg => g.postMessage(msg));
  else g.AlignRunner = { handle };
})(typeof self !== 'undefined' ? self : this);
