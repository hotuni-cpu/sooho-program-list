/* 수호의 프로그램 리스트 — 음원 분리 일꾼
 * 화면이 멈추지 않도록 따로 도는 일꾼(Web Worker). onnxruntime-web 으로 HTDemucs(ONNX) 신경망을 돌리고, 앞뒤 계산은 stems-core.js 가 한다.
 * 일꾼을 못 만드는 곳에서는 stems.js 가 이 파일을 화면 쪽에서 그대로 불러 쓴다(StemRunner.handle).
 * 받는 말: { type:'init', model:ArrayBuffer, wasm:ArrayBuffer, gpu:true|false, base }  →  { type:'ready', backend, threads, ms }
 *          { type:'separate', id, left, right, overlap }                             →  { type:'progress', id, done, total, ms } … { type:'done', id, stems:{…}, ms }
 *          { type:'cancel' }
 * 잘못되면 { type:'error', id?, message }
 * 실행 부품은 같은 폴더의 stems-ort/ 에서 읽는다(외부 주소에 기대지 않음). wasm 본체는 화면 쪽에서 풀어서 넘겨준다. */
/* global importScripts, ort, StemCore, WorkerGlobalScope */
(function (g) {
  'use strict';
  const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && g instanceof WorkerGlobalScope;
  let session = null, backend = '', cancelled = false, busy = false, ortLoaded = '', coreLoaded = false;

  function loadScript(url) {
    if (IN_WORKER) { importScripts(url); return Promise.resolve(); }
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = () => res(); s.onerror = () => rej(new Error('불러오지 못했어요: ' + url)); document.head.appendChild(s); });
  }
  async function loadOrt(base, gpu, wasm, ver) {
    // 그래픽 가속(WebGPU)이 되면 그 묶음, 아니면 가벼운 CPU(WASM) 묶음
    const file = gpu ? 'ort.min.js' : 'ort.wasm.min.js';
    if(!g.Progress4)try{await loadScript(base+'progress4.js?v=1');}catch(e){console.warn(e);}
    if (!coreLoaded) { if (!g.StemCore) await loadScript(base + 'stems-core.js' + ver); coreLoaded = true; }
    if (ortLoaded !== file) { await loadScript(base + 'stems-ort/' + file + ver); ortLoaded = file; }
    ort.env.wasm.wasmPaths = base + 'stems-ort/';
    if (wasm) ort.env.wasm.wasmBinary = wasm;
    // 여러 코어를 쓰려면 페이지가 '교차 출처 격리' 상태여야 한다. 아니면 한 코어로 돈다.
    ort.env.wasm.numThreads = g.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    try { ort.env.logLevel = 'error'; } catch (e) { /* 무시 */ }
  }

  async function init(m, post) {
    const t0 = performance.now();
    const base = m.base || '';
    const wantGpu = m.gpu !== false && typeof navigator !== 'undefined' && !!navigator.gpu;
    const bytes = new Uint8Array(m.model);
    session = null; backend = '';
    let lastErr = null;
    await loadOrt(base, wantGpu, m.wasm, m.ver ? '?v=' + m.ver : '');   // 버전을 붙여 예전 파일이 캐시에서 나오지 않게
    const tries = wantGpu ? ['webgpu', 'wasm'] : ['wasm'];
    for (const ep of tries) {
      try {
        session = await ort.InferenceSession.create(bytes, { executionProviders: [ep], graphOptimizationLevel: 'all' });
        backend = ep; break;
      } catch (e) { lastErr = e; session = null; }
    }
    if (!session) throw new Error('신경망을 준비하지 못했어요: ' + ((lastErr && lastErr.message) || lastErr));
    post({ type: 'ready', backend, threads: ort.env.wasm.numThreads || 1, isolated: !!g.crossOriginIsolated, worker: IN_WORKER, ms: Math.round(performance.now() - t0) });
  }

  async function forward(mix, mag) {
    const C = StemCore;
    const feeds = {};
    feeds[session.inputNames[0]] = new ort.Tensor('float32', mix, [1, 2, C.TRAIN]);
    feeds[session.inputNames[1]] = new ort.Tensor('float32', mag, [1, 4, C.FR, C.LE]);
    const r = await session.run(feeds);
    const x = r[session.outputNames[0]], xt = r[session.outputNames[1]];
    // 그래픽 가속은 결과를 그래픽 카드 쪽에 둘 수 있다 → 꺼내 온 뒤 풀어 준다
    const outX = x.getData ? await x.getData(true) : x.data, outXt = xt.getData ? await xt.getData(true) : xt.data;
    if (!IN_WORKER) await new Promise(r2 => setTimeout(r2, 0));   // 화면 쪽에서 돌 때는 조각 사이에 화면이 숨 쉴 틈을 준다
    return { outX, outXt };
  }

  async function separate(m, post) {
    if (!session) throw new Error('신경망이 아직 준비되지 않았어요');
    if (busy) throw new Error('이미 다른 곡을 나누고 있어요');
    busy = true; cancelled = false;
    const t0 = performance.now();
    try {
      const left = new Float32Array(m.left), right = new Float32Array(m.right);
      const progress4=m.checkpoint&&g.Progress4?await g.Progress4.audio('stem-v1',[left,right],m.overlap):null;
      const stems = await StemCore.separate(left, right, forward, {
        progress4,
        overlap: m.overlap,
        cancelled: () => cancelled,
        onProgress: (done, total) => post({ type: 'progress', id: m.id, done, total, ms: Math.round(performance.now() - t0) })
      });
      const out = {}, transfer = [];
      StemCore.SOURCES.forEach(name => {
        // subarray 는 큰 버퍼의 한 부분이라, 따로 복사해서 넘긴다
        const L = new Float32Array(stems[name][0]), R = new Float32Array(stems[name][1]);
        out[name] = [L.buffer, R.buffer]; transfer.push(L.buffer, R.buffer);
      });
      post({ type: 'done', id: m.id, progressKey:progress4?.key, stems: out, ms: Math.round(performance.now() - t0), backend }, transfer);
    } finally { busy = false; }
  }

  function handle(m, post) {
    m = m || {};
    if (m.type === 'cancel') { cancelled = true; return; }
    if (m.type === 'hello') { post({ type: 'hello', worker: IN_WORKER }); return; }
    const run = m.type === 'init' ? init(m, post) : m.type === 'separate' ? separate(m, post) : Promise.reject(new Error('모르는 요청: ' + m.type));
    run.catch(err => post({ type: 'error', id: m.id, message: String((err && err.message) || err), cancelled: String(err && err.message) === 'cancelled' }));
  }

  if (IN_WORKER) g.onmessage = e => handle(e.data, (msg, transfer) => g.postMessage(msg, transfer || []));
  else g.StemRunner = { handle };
})(typeof self !== 'undefined' ? self : this);
