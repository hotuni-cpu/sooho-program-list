/* 수호의 프로그램 리스트 — 영어 문장 끝 찾기 엔진 (공용)
 * 2026-12-12 16:20 수호: 「영어는 그런 엔진이 없나, 문장 끝난 것을 알아차려야 하는데」 → 16:24 「1」(영어 전용 문장부호 엔진)
 * 모델: Edge-Punct-Casing (Jian You, Cisco · Apache-2.0) 를 sherpa-onnx 가 ONNX 로 싼 것(sherpa-onnx-online-punct-en-2024-08-06, model.int8.onnx).
 *   마침표·쉼표·물음표가 없는 영어 글에 부호와 대문자를 다시 넣는다 → 마침표·물음표 뒤 = 문장 끝.
 *   앞뒤 계산은 sherpa-onnx 의 online-punctuation-cnn-bilstm-impl.h 와 같게(낱말마다 첫 조각만 「유효」, <s>=1 … </s>=2, 200 조각씩).
 *   글 조각 나누기(unigram, bpe.vocab 점수)는 이 파일 안에서 비터비로. 실행 부품은 음원 분리와 같은 stems-ort/(onnxruntime-web, CPU).
 * 쓰는 법: await Punct.ready() → await Punct.run('i dont belong here so kiss me') → { text: 'I dont belong here, so kiss me.', marks: ['', '', '', ',', …], ends: [false, …] }
 *   marks[i] = i 번째 낱말 뒤에 넣은 부호('' , ',' '.' '?'), ends[i] = 그 낱말에서 문장이 끝남(. ?) */
window.Punct = (function (root) {
  'use strict';
  var VERSION = '1.0.0', MAXLEN = 200;
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; return s ? s.slice(0, s.lastIndexOf('/') + 1) : ''; } catch (e) { return ''; } })();
  var S = { p: null, sess: null, voc: null, maxp: 1 };
  var B64 = (function () { var t = new Uint8Array(128), c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (var i = 0; i < 64; i++) t[c.charCodeAt(i)] = i; return t; })();
  function b64bytes(src) {
    var n = src.length; while (n > 0 && (src[n - 1] === 61 || src[n - 1] === 10 || src[n - 1] === 13 || src[n - 1] === 32)) n--;
    var full = Math.floor(n / 4), rem = n % 4, out = new Uint8Array(full * 3 + (rem === 3 ? 2 : rem === 2 ? 1 : 0)), o = 0, i = 0;
    for (var k = 0; k < full; k++, i += 4) { var v = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6) | B64[src[i + 3]]; out[o++] = v >> 16; out[o++] = (v >> 8) & 255; out[o++] = v & 255; }
    if (rem === 3) { var v3 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6); out[o++] = v3 >> 16; out[o++] = (v3 >> 8) & 255; }
    else if (rem === 2) { var v2 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12); out[o++] = v2 >> 16; }
    return out;
  }
  async function loadPacked(dir, name) {   // tools/pack-bin.js 로 싸 둔 파일 풀기 (downbeat.js 와 같음)
    var mr = await fetch(dir + name + '.json'); if (!mr.ok) throw new Error('없음: ' + name);
    var meta = await mr.json(), chunks = [];
    if (!root.DecompressionStream) throw new Error('이 브라우저는 압축 풀기를 지원하지 않아요');
    for (var i = 0; i < meta.parts.length; i++) { var r = await fetch(dir + meta.parts[i]); if (!r.ok) throw new Error('조각을 받지 못했어요: ' + meta.parts[i]); chunks.push(b64bytes(new Uint8Array(await r.arrayBuffer()))); }
    var buf = await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (meta.bytes && buf.byteLength !== meta.bytes) throw new Error('받은 파일 크기가 달라요');
    return buf;
  }
  function loadScript(url) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = url; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('불러오지 못했어요: ' + url)); }; document.head.appendChild(s); }); }
  function setVocab(text) {
    var m = new Map(), mx = 1;
    String(text).split('\n').forEach(function (ln, i) { if (!ln) return; var t = ln.indexOf('\t'), p = t < 0 ? ln : ln.slice(0, t), sc = t < 0 ? 0 : +ln.slice(t + 1); if (!m.has(p)) m.set(p, [i, sc]); if (p.length > mx) mx = p.length; });
    S.voc = m; S.maxp = mx;
  }
  /* 낱말 → 조각 번호 (sentencepiece unigram: 점수 합이 가장 큰 나눔, 사전에 없는 글자는 <unk>=0) */
  function encode(word) {
    var s = '▁' + word, n = s.length, best = new Float64Array(n + 1).fill(-1e18), from = new Int32Array(n + 1), id = new Int32Array(n + 1);
    best[0] = 0;
    for (var i = 0; i < n; i++) { if (best[i] < -1e17) continue;
      for (var j = i + 1; j <= Math.min(n, i + S.maxp); j++) { var e = S.voc.get(s.slice(i, j)); if (e) { var sc = best[i] + e[1]; if (sc > best[j]) { best[j] = sc; from[j] = i; id[j] = e[0]; } } }
      if (best[i + 1] < -1e17) { best[i + 1] = best[i] - 20; from[i + 1] = i; id[i + 1] = 0; } }
    var out = [], k = n; while (k > 0) { out.push(id[k]); k = from[k]; }
    return out.reverse();
  }
  function ready() {
    if (S.sess) return Promise.resolve(true);
    if (!S.p) S.p = (async function () {
      var wasm = null;
      if (!root.ort) { await loadScript(BASE + 'stems-ort/ort.wasm.min.js'); }
      try { if (!root.ort.env.wasm.wasmBinary) { wasm = await loadPacked(BASE + 'stems-ort/', 'ort-wasm'); root.ort.env.wasm.wasmPaths = BASE + 'stems-ort/'; root.ort.env.wasm.wasmBinary = wasm; root.ort.env.wasm.numThreads = 1; } } catch (e) { /* 이미 다른 엔진이 준비했으면 그대로 */ }
      try { root.ort.env.logLevel = 'error'; } catch (e) { /* 무시 */ }
      var r = await Promise.all([loadPacked(BASE + 'punct-model/', 'punct-en'), fetch(BASE + 'punct-model/bpe.vocab').then(function (x) { if (!x.ok) throw new Error('조각 사전 없음'); return x.text(); })]);
      setVocab(r[1]);
      S.sess = await root.ort.InferenceSession.create(new Uint8Array(r[0]), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      return true;
    })().catch(function (e) { S.p = null; throw e; });
    return S.p;
  }
  /* 글 → 부호. 200 조각이 넘으면 sherpa-onnx 처럼 여러 줄로 나눠 한 번에 */
  async function run(text) {
    await ready();
    var words = String(text).split(/\s+/).filter(Boolean); if (!words.length) return { text: '', marks: [], ends: [] };
    var rows = [], cur = { t: [1], v: [1], n: 0 };
    var close = function () { cur.t.push(2); cur.v.push(1); var L = cur.v.reduce(function (a, b) { return a + b; }, 0); while (cur.t.length < MAXLEN) { cur.t.push(0); cur.v.push(0); } rows.push({ t: cur.t, v: cur.v, L: L, n: cur.n }); cur = { t: [1], v: [1], n: 0 }; };
    words.forEach(function (w) { var wt = encode(w.toLowerCase().replace(/[^a-z0-9'À-ɏ]/g, '') || w.toLowerCase()); if (cur.t.length + wt.length > MAXLEN - 1) close(); cur.t = cur.t.concat(wt); cur.v.push(1); cur.n++; for (var q = 1; q < wt.length; q++) cur.v.push(0); });
    close();
    var N = rows.length, tk = new Int32Array(N * MAXLEN), vd = new Int32Array(N * MAXLEN), ll = new Int32Array(N);
    rows.forEach(function (r, i) { tk.set(r.t.slice(0, MAXLEN), i * MAXLEN); vd.set(r.v.slice(0, MAXLEN), i * MAXLEN); ll[i] = r.L; });
    var feeds = {}, inN = S.sess.inputNames;
    feeds[inN[0]] = new root.ort.Tensor('int32', tk, [N, MAXLEN]); feeds[inN[1]] = new root.ort.Tensor('int32', vd, [N, MAXLEN]); feeds[inN[2]] = new root.ort.Tensor('int32', ll, [N]);
    var out = await S.sess.run(feeds), cl = out[S.sess.outputNames[0]], pl = out[S.sess.outputNames[1]], nc = cl.dims[1], np = pl.dims[1];
    var marks = [], ends = [], txt = [];
    /* 나오는 점수는 줄마다 낱말 수만큼 칸이 이어 붙어 있다(<s> 는 빠짐, 맨 끝에 한 칸 더 — 시험으로 확인) → 낱말 i 의 칸 번호 */
    var at = [], base = 0; rows.forEach(function (r) { for (var q = 0; q < r.n; q++) at.push(base + q); base += r.n; });
    words.forEach(function (w, wi) { var i = at[wi];
      var c = 0, cb = -1e9, p = 0, pb = -1e9;
      for (var k = 0; k < nc; k++) if (cl.data[i * nc + k] > cb) { cb = cl.data[i * nc + k]; c = k; }
      for (var k2 = 0; k2 < np; k2++) if (pl.data[i * np + k2] > pb) { pb = pl.data[i * np + k2]; p = k2; }
      var mk = p === 1 ? ',' : p === 2 ? '.' : p === 3 ? '?' : '';
      marks.push(mk); ends.push(mk === '.' || mk === '?'); txt.push((c === 1 ? w.toUpperCase() : c === 2 ? w.charAt(0).toUpperCase() + w.slice(1) : w) + mk);
    });
    return { text: txt.join(' '), marks: marks, ends: ends };
  }
  return { VERSION: VERSION, ready: ready, run: run, encode: function (w) { return encode(w); }, _vocab: setVocab, get ok() { return !!S.sess; } };
})(typeof window !== 'undefined' ? window : globalThis);
