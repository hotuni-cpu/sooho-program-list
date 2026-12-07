/* 수호의 프로그램 리스트 — 첫 박자 찾기 일꾼 (downbeat.js 가 부른다)
 * 「Beat This!」 작은 모델(small0, MIT, JKU Linz — db-model/README.txt)을 onnxruntime-web(stems-ort/, CPU)으로 돌린다.
 * 소리(22,050Hz 한 채널) → 로그 멜 스펙트로그램(1024/441, 30~11000Hz, 128띠, slaney) → 30초(1500칸)씩 신경망 → 0.02초마다 「박」·「첫 박」 점수 → 봉우리.
 * 앞뒤 계산은 원본(beat_this/preprocessing.py · inference.py 의 split_piece/aggregate_prediction · postprocessor 의 minimal)과 같게 했다.
 * 받는 말: { type:'run', id, model:ArrayBuffer, wasm:ArrayBuffer, pcm:ArrayBuffer(Float32), base, ver } → { type:'progress', id, done, total, ms } … { type:'done', id, beats, downs, ms }
 *          { type:'cancel' } · 잘못되면 { type:'error', id, message } */
/* global importScripts, ort, WorkerGlobalScope */
(function (g) {
  'use strict';
  const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && g instanceof WorkerGlobalScope;
  const SR = 22050, N = 1024, HOP = 441, BANDS = 128, CHUNK = 1500, BORDER = 6, FPS = 50;
  let session = null, sessionTag = '', cancelled = false, busy = false, ortLoaded = false;
  function loadScript(url) {
    if (IN_WORKER) { importScripts(url); return Promise.resolve(); }
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = url; s.onload = () => res(); s.onerror = () => rej(new Error('불러오지 못했어요: ' + url)); document.head.appendChild(s); });
  }
  /* ---- 멜 띠 (slaney 눈금, 넓이 맞춤 없음 — torchaudio 의 melscale_fbanks(norm=None)) ---- */
  const hz2mel = f => f >= 1000 ? 15 + Math.log(f / 1000) / (Math.log(6.4) / 27) : f / (200 / 3);
  const mel2hz = m => m >= 15 ? 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)) : m * 200 / 3;
  let FB = null;
  function fbank() {
    if (FB) return FB;
    const bins = N / 2 + 1, m0 = hz2mel(30), m1 = hz2mel(11000), pts = [];
    for (let i = 0; i < BANDS + 2; i++) pts.push(mel2hz(m0 + (m1 - m0) * i / (BANDS + 1)));
    const lo = new Int32Array(BANDS), hi = new Int32Array(BANDS), w = [];
    for (let b = 0; b < BANDS; b++) { const a = pts[b], c = pts[b + 1], d = pts[b + 2], ws = []; let first = -1;
      for (let k = 0; k < bins; k++) { const f = k * SR / N, v = Math.max(0, Math.min((f - a) / (c - a), (d - f) / (d - c))); if (v > 0) { if (first < 0) first = k; ws.push(v); } else if (first >= 0) break; }
      lo[b] = first < 0 ? 0 : first; hi[b] = lo[b] + ws.length; w.push(Float32Array.from(ws)); }
    return (FB = { lo, hi, w });
  }
  /* ---- FFT (2의 거듭제곱, 제자리) ---- */
  const COS = new Float64Array(N / 2), SIN = new Float64Array(N / 2), REV = new Uint16Array(N), WIN = new Float64Array(N);
  (function () { for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = -Math.sin(2 * Math.PI * i / N); }
    let bits = 0; while ((1 << bits) < N) bits++; for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); REV[i] = r; }
    for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); })();
  function fft(re, im) {
    for (let i = 0; i < N; i++) { const j = REV[i]; if (j > i) { const t = re[i]; re[i] = re[j]; re[j] = t; } im[i] = 0; }
    for (let size = 2; size <= N; size <<= 1) { const half = size >> 1, step = N / size;
      for (let s = 0; s < N; s += size) for (let k = 0, t = 0; k < half; k++, t += step) { const a = s + k, b = a + half, wr = COS[t], wi = SIN[t], xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
  }
  /* 소리 → 로그 멜 (칸 수 = 길이÷441 + 1, 가운데 맞춤·끝은 되비침) */
  function logmel(x) {
    const F = fbank(), n = x.length, nf = Math.floor(n / HOP) + 1, out = new Float32Array(nf * BANDS), re = new Float64Array(N), im = new Float64Array(N), mag = new Float32Array(N / 2 + 1), k0 = 1000 / Math.sqrt(N), mx = 2 * n - 2;
    for (let f = 0; f < nf; f++) { const s = f * HOP - N / 2;
      for (let i = 0; i < N; i++) { let j = s + i; if (j < 0) j = -j; if (j >= n) j = mx - j; re[i] = j >= 0 && j < n ? x[j] * WIN[i] : 0; }
      fft(re, im);
      for (let k = 0; k <= N / 2; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      for (let b = 0, o = f * BANDS; b < BANDS; b++) { const w = F.w[b]; let v = 0; for (let k = F.lo[b], q = 0; k < F.hi[b]; k++, q++) v += mag[k] * w[q]; out[o + b] = Math.log1p(v * k0); } }
    return { data: out, frames: nf };
  }
  /* 점수(로짓) → 봉우리 시각: 0 보다 크고 앞뒤 3칸에서 가장 큰 칸, 붙어 있는 봉우리는 하나로 */
  function peaks(l) {
    const n = l.length, p = [];
    for (let i = 0; i < n; i++) { const v = l[i]; if (!(v > 0)) continue; let ok = true; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) if (l[j] > v) { ok = false; break; } if (ok) p.push(i); }
    const out = []; for (let i = 0; i < p.length;) { let j = i + 1, sum = p[i]; while (j < p.length && p[j] - p[j - 1] <= 1) { sum += p[j]; j++; } out.push(sum / (j - i) / FPS); i = j; }
    return out;
  }
  async function run(m, post) {
    if (busy) throw new Error('이미 다른 곡을 보고 있어요');
    busy = true; cancelled = false; const t0 = Date.now();
    try {
      /* 화면 쪽에서 돌 때 음원 분리(stems-worker.js)가 이미 실행 부품을 올려 두었으면 그것을 그대로 쓴다(설정을 건드리지 않음) */
      if (!ortLoaded) { if (!g.ort) { await loadScript((m.base || '') + 'stems-ort/ort.wasm.min.js' + (m.ver ? '?v=' + m.ver : ''));
          ort.env.wasm.wasmPaths = (m.base || '') + 'stems-ort/';
          if (m.wasm) ort.env.wasm.wasmBinary = m.wasm;
          ort.env.wasm.numThreads = g.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
          try { ort.env.logLevel = 'error'; } catch (e) { /* 무시 */ } }
        ortLoaded = true; }
      /* 모델이 바뀌면(큰 모델 ↔ 작은 모델) 새로 올린다 */
      if (!session || sessionTag !== (m.tag || '')) { if (session) { try { await session.release(); } catch (e) { /* 무시 */ } session = null; } session = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }); sessionTag = m.tag || ''; }
      /* 나오는 값: 작은 모델 파일은 한 덩어리 [1, 길이, 2](박, 첫 박), 큰 모델 파일은 두 덩어리 beat·downbeat [1, 길이] */
      const ON = session.outputNames, two = ON.length >= 2, oBeat = two ? (ON.indexOf('beat') >= 0 ? 'beat' : ON[0]) : ON[0], oDown = two ? (ON.indexOf('downbeat') >= 0 ? 'downbeat' : ON[1]) : ON[0];
      const M = logmel(new Float32Array(m.pcm)), n = M.frames, beat = new Float32Array(n).fill(-1000), down = new Float32Array(n).fill(-1000);
      const starts = []; for (let s = -BORDER; s < n - BORDER; s += CHUNK - 2 * BORDER) starts.push(s);
      if (n > CHUNK - 2 * BORDER) starts[starts.length - 1] = n - (CHUNK - BORDER);
      post({ type: 'progress', id: m.id, done: 0, total: starts.length, ms: Date.now() - t0 });
      /* 겹치는 곳은 앞 조각의 값을 쓴다(keep_first) → 뒤 조각부터 채우고 앞 조각으로 덮는다 */
      for (let q = starts.length - 1, k = 0; q >= 0; q--, k++) {
        if (cancelled) throw new Error('cancelled');
        const s = starts[q], a = Math.max(s, 0), b = Math.min(s + CHUNK, n), padL = Math.max(0, -s), padR = Math.max(0, Math.min(BORDER, s + CHUNK - n)), len = padL + (b - a) + padR, seg = new Float32Array(len * BANDS);
        seg.set(M.data.subarray(a * BANDS, b * BANDS), padL * BANDS);
        const feeds = {}; feeds[session.inputNames[0]] = new ort.Tensor('float32', seg, [1, len, BANDS]);
        const r = await session.run(feeds), y = r[oBeat].data, y2 = two ? r[oDown].data : null;
        for (let i = BORDER; i < len - BORDER; i++) { const f = s + i; if (f >= 0 && f < n) { if (two) { beat[f] = y[i]; down[f] = y2[i]; } else { beat[f] = y[i * 2]; down[f] = y[i * 2 + 1]; } } }
        post({ type: 'progress', id: m.id, done: k + 1, total: starts.length, ms: Date.now() - t0 });
        if (!IN_WORKER) await new Promise(r2 => setTimeout(r2, 0));
      }
      const beats = peaks(beat), d0 = peaks(down), downs = [];
      /* 첫 박은 가장 가까운 박 위로 옮긴다(원본과 같음) */
      if (beats.length) { let c = 0; d0.forEach(t => { while (c + 1 < beats.length && Math.abs(beats[c + 1] - t) < Math.abs(beats[c] - t)) c++; if (!downs.length || downs[downs.length - 1] !== beats[c]) downs.push(beats[c]); }); }
      post({ type: 'done', id: m.id, beats, downs, raw: d0, frames: n, ms: Date.now() - t0 });
    } finally { busy = false; }
  }
  function handle(m, post) {
    m = m || {};
    if (m.type === 'cancel') { cancelled = true; return; }
    if (m.type === 'hello') { post({ type: 'hello', worker: IN_WORKER }); return; }
    (m.type === 'run' ? run(m, post) : Promise.reject(new Error('모르는 요청: ' + m.type))).catch(err => post({ type: 'error', id: m.id, message: String((err && err.message) || err), cancelled: String(err && err.message) === 'cancelled' }));
  }
  if (IN_WORKER) g.onmessage = e => handle(e.data, msg => g.postMessage(msg));
  else g.DownbeatRunner = { handle, logmel, peaks };
})(typeof self !== 'undefined' ? self : this);
