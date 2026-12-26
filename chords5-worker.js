/* 수호의 프로그램 리스트 — 코드 찾기 일꾼 (chords5.js 가 부른다)
 * ChordMini 의 ChordNet(MIT, github.com/ptnghia-j/ChordMini)을 브라우저용으로 바꿔 둔 파일(MIT, huggingface.co/musetric/chordmini-onnx)로 돌린다.
 * 소리(22,050Hz 한 채널) → CQT(C1 부터 반의반음 144칸, 2048 표본마다) → 108칸(약 10초)씩 신경망 → 칸마다 코드 170가지의 점수.
 * CQT 는 원본이 쓰는 librosa.cqt 와 같은 값이 나오게 했다(tests/chords5.cjs 가 확인).
 * 받는 말: { type:'run', id, model, wasm, pcm, base } · { type:'cqt', id, pcm }(신경망 없이 음 분포만)
 * 보내는 말: { type:'progress', id, f } · { type:'done', id, frames, hopSec, logits(Float32, frames×170) 또는 null, chroma(Float32, frames×12) } · { type:'error', id, message } */
/* global importScripts, ort */
(function (g) {
  'use strict';
  const SR = 22050, HOP = 2048, BINS = 144, BPO = 24, FMIN = 32.70319566257483, NFFT = 32768, T = 108, BATCH = 16, CLASSES = 170;
  let session = null;

  /* ---- FFT (2의 거듭제곱, 제자리) ---- */
  const COS = new Float64Array(NFFT / 2), SIN = new Float64Array(NFFT / 2), REV = new Uint16Array(NFFT);
  (function () {
    for (let i = 0; i < NFFT / 2; i++) { COS[i] = Math.cos(2 * Math.PI * i / NFFT); SIN[i] = -Math.sin(2 * Math.PI * i / NFFT); }
    const bits = Math.log2(NFFT);
    for (let i = 0; i < NFFT; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); REV[i] = r; }
  })();
  function fft(re, im) {
    for (let i = 0; i < NFFT; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= NFFT; size <<= 1) {
      const half = size >> 1, step = NFFT / size;
      for (let s = 0; s < NFFT; s += size) for (let k = 0, t = 0; k < half; k++, t += step) {
        const a = s + k, b = a + half, wr = COS[t], wi = SIN[t], xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }

  /* 음 높이마다의 거름틀을 주파수 쪽에 미리 만들어 둔다(값이 거의 0인 곳은 버림) */
  let KERNEL = null;
  function kernel() {
    if (KERNEL) return KERNEL;
    const r2 = Math.pow(2, 2 / BPO), Q = (r2 + 1) / (r2 - 1), out = [];
    for (let k = 0; k < BINS; k++) {
      const f = FMIN * Math.pow(2, k / BPO), len = Q * SR / f, lo = Math.floor(-len / 2), n = Math.floor(len / 2) - lo;
      const re = new Float64Array(NFFT), im = new Float64Array(NFFT); let norm = 0;
      const w = new Float64Array(n);
      for (let i = 0; i < n; i++) { w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); norm += w[i]; }
      for (let i = 0; i < n; i++) { const p = 2 * Math.PI * f * (lo + i) / SR, at = NFFT / 2 + lo + i, v = w[i] / norm * Math.sqrt(len); re[at] = v * Math.cos(p); im[at] = v * Math.sin(p); }
      fft(re, im);
      let top = 0; for (let i = 0; i < NFFT; i++) top = Math.max(top, Math.hypot(re[i], im[i]));
      let a = 0, b = NFFT / 2; while (a < b && Math.hypot(re[a], im[a]) < top * 1e-3) a++; while (b > a && Math.hypot(re[b - 1], im[b - 1]) < top * 1e-3) b--;
      out.push({ a, re: Float32Array.from(re.subarray(a, b)), im: Float32Array.from(im.subarray(a, b)) });
    }
    return (KERNEL = out);
  }
  /* 소리 → 크기만 남긴 CQT [칸 × 144]. 두 칸을 한 번의 FFT 로 함께 센다 */
  async function cqt(x, tick) {
    const K = kernel(), frames = Math.floor(x.length / HOP) + 1, out = new Float32Array(frames * BINS), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
    for (let t = 0; t < frames; t += 2) {
      const s0 = t * HOP - NFFT / 2, s1 = s0 + HOP, two = t + 1 < frames;
      for (let i = 0; i < NFFT; i++) { const a = s0 + i, b = s1 + i; re[i] = a >= 0 && a < x.length ? x[a] : 0; im[i] = two && b >= 0 && b < x.length ? x[b] : 0; }
      fft(re, im);
      for (let k = 0; k < BINS; k++) {
        const q = K[k], n = q.re.length; let ar = 0, ai = 0, br = 0, bi = 0;
        for (let i = 0; i < n; i++) {
          const p = q.a + i, m = (NFFT - p) & (NFFT - 1), kr = q.re[i], ki = q.im[i];
          const xr = (re[p] + re[m]) / 2, xi = (im[p] - im[m]) / 2, yr = (im[p] + im[m]) / 2, yi = (re[m] - re[p]) / 2;
          ar += xr * kr + xi * ki; ai += xi * kr - xr * ki; br += yr * kr + yi * ki; bi += yi * kr - yr * ki;
        }
        out[t * BINS + k] = Math.hypot(ar, ai) / NFFT; if (two) out[(t + 1) * BINS + k] = Math.hypot(br, bi) / NFFT;
      }
      if (tick && t % 64 === 0) await tick(t / frames);
    }
    return { data: out, frames };
  }
  function chromaOf(C) {
    const out = new Float32Array(C.frames * 12);
    for (let t = 0; t < C.frames; t++) for (let k = 0; k < BINS; k++) out[t * 12 + Math.floor(((k + 0.5) % BPO) / 2) % 12] += C.data[t * BINS + k];
    return out;
  }

  async function network(m, C, tick) {
    if (!session) {
      if (!g.ort) importScripts(m.base + 'stems-ort/ort.wasm.min.js');
      ort.env.wasm.wasmPaths = m.base + 'stems-ort/'; if (m.wasm) ort.env.wasm.wasmBinary = m.wasm;
      ort.env.wasm.numThreads = g.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
      session = await ort.InferenceSession.create(new Uint8Array(m.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    }
    // 반씩 겹쳐 보고 평균한다: 조각 경계에서 코드가 튀지 않게
    const starts = []; for (let s = 0; ; s += T / 2) { starts.push(s); if (s + T >= C.frames) break; }
    const sum = new Float32Array(C.frames * CLASSES), hits = new Uint8Array(C.frames);
    for (let b = 0; b < starts.length; b += BATCH) {
      const input = new Float32Array(BATCH * T * BINS).fill(Math.log(1e-6));
      for (let j = 0; j < BATCH && b + j < starts.length; j++) for (let t = 0; t < T && starts[b + j] + t < C.frames; t++)
        for (let k = 0; k < BINS; k++) input[(j * T + t) * BINS + k] = Math.log(C.data[(starts[b + j] + t) * BINS + k] + 1e-6);
      const feeds = {}; feeds[session.inputNames[0]] = new ort.Tensor('float32', input, [BATCH, T, BINS]);
      const y = (await session.run(feeds))[session.outputNames[0]].data;
      for (let j = 0; j < BATCH && b + j < starts.length; j++) for (let t = 0; t < T && starts[b + j] + t < C.frames; t++) {
        const f = starts[b + j] + t, o = (j * T + t) * CLASSES; hits[f]++;
        for (let c = 0; c < CLASSES; c++) sum[f * CLASSES + c] += y[o + c];
      }
      await tick(Math.min(1, (b + BATCH) / starts.length));
    }
    for (let f = 0; f < C.frames; f++) for (let c = 0; c < CLASSES; c++) sum[f * CLASSES + c] /= hits[f] || 1;
    return sum;
  }

  async function run(m) {
    const say = f => g.postMessage({ type: 'progress', id: m.id, f }), part = m.type === 'run' ? 0.5 : 1;
    const C = await cqt(new Float32Array(m.pcm), f => say(f * part)), chroma = chromaOf(C);
    const logits = m.type === 'run' ? await network(m, C, f => say(part + f * (1 - part))) : null;
    g.postMessage({ type: 'done', id: m.id, frames: C.frames, hopSec: HOP / SR, logits, chroma }, [chroma.buffer].concat(logits ? [logits.buffer] : []));
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { cqt, chromaOf, BINS, HOP, SR }; return; }
  g.onmessage = e => { const m = e.data || {}; if (m.type === 'run' || m.type === 'cqt') run(m).catch(err => g.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) })); };
})(typeof self !== 'undefined' ? self : globalThis);
