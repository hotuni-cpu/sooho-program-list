/* 수호의 프로그램 리스트 — 한국어 띄어쓰기 엔진 (공용)
 * 2026-12-12 16:15 수호: 「띄어쓰기가 전혀 안 돼, 띄어쓰기 엔진 다운받을 수 없나」 → 16:16 「1,2,3」
 *   ① 받은 엔진이 먼저 바로 띄어 쓰고 ② Claude 가 다시 보고 고치고 ③ 고친 것을 모아 다음 곡에 씀(학습).
 * 모델: quickspacer (cosmoquester, MIT — spacer-model/README.txt). 글자마다 「이 글자 뒤에 띄어 쓸까」 점수를 내는 작은 합성곱 신경망.
 *   저장소의 TensorFlow.js 모델(model1~3)에서 가중치만 꺼내(tools 없이 /tmp 에서 한 번) spacer-model/ 에 싸 둠(gzip→base64 글 조각, 다른 모델과 같은 방식).
 *   신경망 실행 부품 없이 이 파일 안의 짧은 계산으로 돈다(가사 한 줄은 수십 글자라 핸드폰에서도 금방).
 * 쓰는 법: await Spacer.ready(3) → Spacer.space('모두안녕히계세요') === '모두 안녕히 계세요'
 *   Spacer.probs(글) → 글자마다 뒤에 띄울 확률(0~1), Spacer.ok → 준비됐는지 */
window.Spacer = (function (root) {
  'use strict';
  var VERSION = '1.0.0';
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; return s ? s.slice(0, s.lastIndexOf('/') + 1) : ''; } catch (e) { return ''; } })();
  /* 모델 모양 (quickspacer configs/conv*-spacer-config.json) — convs: [크기, 들어옴, 나감], cat: 이어 붙이는 방식 */
  var ARCH = {
    1: { emb: 64, convs: [[9, 64, 128], [3, 128, 1]] },
    2: { emb: 64, convs: [[5, 64, 256], [11, 320, 256], [3, 256, 1]] },
    3: { emb: 128, convs: [[5, 128, 256], [7, 128, 256], [11, 128, 256], [5, 896, 256], [3, 256, 1]] }
  };
  var VOCAB_N = 4250, OOV = 1;
  var S = { level: 0, W: null, vocab: null, p: {} };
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
  /* 가중치(float32 한 줄): 글자 사전 표 → (합성곱 판, 치우침) × n */
  function setWeights(level, f32, vocabText) {
    var a = ARCH[level], o = 0, W = { emb: f32.subarray(0, VOCAB_N * a.emb), convs: [] }; o = VOCAB_N * a.emb;
    a.convs.forEach(function (c) { var n = c[0] * c[1] * c[2]; W.convs.push({ k: c[0], i: c[1], o: c[2], w: f32.subarray(o, o + n), b: f32.subarray(o + n, o + n + c[2]) }); o += n + c[2]; });
    if (o !== f32.length) throw new Error('띄어쓰기 모델 크기가 안 맞아요');
    var V = new Map(); String(vocabText).split('\n').forEach(function (ch, i) { if (i < VOCAB_N && !V.has(ch)) V.set(ch, i); });
    S.level = level; S.W = W; S.vocab = V;
  }
  function ready(level) {
    level = ARCH[level] ? level : 3;
    if (S.level === level) return Promise.resolve(true);
    if (!S.p[level]) S.p[level] = Promise.all([loadPacked(BASE + 'spacer-model/', 'spacer' + level), fetch(BASE + 'spacer-model/vocab.txt').then(function (r) { if (!r.ok) throw new Error('글자 사전 없음'); return r.text(); })])
      .then(function (r) { setWeights(level, new Float32Array(r[0]), r[1]); return true; })
      .catch(function (e) { S.p[level] = null; throw e; });
    return S.p[level];
  }
  /* 같은 길이 합성곱(padding same) + relu(마지막 줄은 빼고) — x: L×cin(한 줄로), 돌려줌: L×cout */
  function conv(x, L, c, relu) {
    var k = c.k, ci = c.i, co = c.o, w = c.w, pad = (k - 1) >> 1, y = new Float32Array(L * co);
    for (var p = 0; p < L; p++) {
      var yo = p * co; for (var q = 0; q < co; q++) y[yo + q] = c.b[q];
      for (var t = 0; t < k; t++) { var s = p + t - pad; if (s < 0 || s >= L) continue;
        var xo = s * ci, wo = t * ci * co;
        for (var i = 0; i < ci; i++) { var v = x[xo + i]; if (v === 0) continue; var wr = wo + i * co; for (var q2 = 0; q2 < co; q2++) y[yo + q2] += v * w[wr + q2]; } }
      if (relu) for (var r = 0; r < co; r++) if (y[yo + r] < 0) y[yo + r] = 0;
    }
    return y;
  }
  function cat(parts, L) {   // 글자마다 여러 결과를 옆으로 이어 붙임
    var n = parts.reduce(function (s, p) { return s + p.c; }, 0), y = new Float32Array(L * n);
    for (var p = 0; p < L; p++) { var o = p * n; parts.forEach(function (q) { y.set(q.x.subarray(p * q.c, (p + 1) * q.c), o); o += q.c; }); }
    return y;
  }
  /* 글자마다 「이 글자 뒤에 띄울」 확률 */
  function probs(text) {
    if (!S.W) throw new Error('띄어쓰기 엔진이 아직 준비 안 됐어요');
    var ch = Array.from(String(text)), L = ch.length; if (!L) return [];
    var a = ARCH[S.level], E = a.emb, x = new Float32Array(L * E);
    ch.forEach(function (c, p) { var id = S.vocab.has(c) ? S.vocab.get(c) : OOV; x.set(S.W.emb.subarray(id * E, (id + 1) * E), p * E); });
    var C = S.W.convs, out;
    if (S.level === 1) out = conv(conv(x, L, C[0], true), L, C[1], false);
    else if (S.level === 2) { var h = conv(x, L, C[0], true); out = conv(conv(cat([{ x: x, c: E }, { x: h, c: 256 }], L), L, C[1], true), L, C[2], false); }
    else { var h1 = conv(x, L, C[0], true), h2 = conv(x, L, C[1], true), h3 = conv(x, L, C[2], true);
      out = conv(conv(cat([{ x: x, c: E }, { x: h1, c: 256 }, { x: h2, c: 256 }, { x: h3, c: 256 }], L), L, C[3], true), L, C[4], false); }
    var r = []; for (var i = 0; i < L; i++) r.push(1 / (1 + Math.exp(-out[i])));
    return r;
  }
  /* 띄어 쓴 글 — 원래 있던 띄어쓰기는 지우고 새로 (가사 낱말 나눔은 음표에 맞춘 것이라 믿지 않음) */
  function space(text, th) {
    th = th == null ? 0.5 : th;
    var bare = String(text).replace(/\s+/g, ''), ch = Array.from(bare), p = probs(bare), s = '';
    ch.forEach(function (c, i) { s += c; if (i < ch.length - 1 && p[i] >= th) s += ' '; });
    return s;
  }
  return { VERSION: VERSION, ready: ready, probs: probs, space: space, _set: setWeights, get ok() { return !!S.W; }, get level() { return S.level; } };
})(typeof window !== 'undefined' ? window : globalThis);
