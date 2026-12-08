/* 수호의 프로그램 리스트 — 가사 강제 정렬(forced alignment) 계산 부분 (AlignCore)
 *
 * 「이 줄의 가사는 이미 안다 → 각 글자를 언제 부르는가」를 잰다. 받아 적기(Whisper)는 글을 알아맞히면서 시각을 어림하지만,
 * 강제 정렬은 정답 글을 주고 소리에 줄 세우기만 하므로 글자마다 시각이 훨씬 정확하다 (2026-12-09 수호: 「6번 하자」 — 가사 싱크 개선 6번).
 * 모델: MMS-300M forced aligner (CC-BY-NC-4.0, 개인용) — 글자 31개(로마자) CTC. 한글은 음절마다 로마자로 바꿔 넣는다(국어 로마자 표기 비슷하게).
 * align.js / align-worker.js 가 쓰고, node 에서도 그대로 시험할 수 있다(tests/align-*.js). 파이썬 기준 구현은 /tmp/mms/t/align.py 와 같은 규칙.
 */
(function (root) {
  'use strict';
  var VOCAB = { '<blank>': 0, '<pad>': 1, '</s>': 2, '<unk>': 3, a: 4, i: 5, e: 6, n: 7, o: 8, u: 9, t: 10, s: 11, r: 12, m: 13, k: 14, l: 15, d: 16, g: 17, h: 18, y: 19, b: 20, p: 21, w: 22, c: 23, v: 24, j: 25, z: 26, f: 27, "'": 28, q: 29, x: 30 };
  var C = 31, SR = 16000, STRIDE = 320, FRAME = STRIDE / SR;   // 한 칸 = 0.02초
  // 한글 음절 → 로마자 (첫소리 19, 가운데소리 21, 끝소리 28)
  var I = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  var M = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  var F = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
  function roman(ch) {
    var c = ch.charCodeAt(0);
    if (c >= 0xAC00 && c <= 0xD7A3) { var s = c - 0xAC00; return I[Math.floor(s / 588)] + M[Math.floor((s % 588) / 28)] + F[s % 28]; }
    var l = ch.toLowerCase(); return l.length === 1 && VOCAB[l] != null && VOCAB[l] > 3 ? l : '';
  }
  /* 글 한 줄 → 정렬 단위. 한글은 한 글자(음절)씩, 영어 등은 한 낱말씩. { w: 몇째 낱말, text, toks:[번호…] } — 소리로 못 바꾸는 것(숫자·기호)은 toks 가 빈 배열 */
  function units(text) {
    var out = [];
    String(text || '').split(/\s+/).filter(Boolean).forEach(function (word, wi) {
      if (/[가-힣]/.test(word)) {
        var buf = '';
        var flush = function () { if (!buf) return; var tk = []; for (var k = 0; k < buf.length; k++) { var r = roman(buf[k]); for (var q = 0; q < r.length; q++) tk.push(VOCAB[r[q]]); } out.push({ w: wi, text: buf, toks: tk }); buf = ''; };
        for (var j = 0; j < word.length; j++) { var ch = word[j]; if (/[가-힣]/.test(ch)) { flush(); var r2 = roman(ch), tk2 = []; for (var q2 = 0; q2 < r2.length; q2++) tk2.push(VOCAB[r2[q2]]); out.push({ w: wi, text: ch, toks: tk2 }); } else buf += ch; }
        flush();
        // 글자 사이 기호(「사랑해!」의 !)는 앞 글자에 붙인다
        for (var z = out.length - 1; z > 0; z--) if (out[z].w === wi && !out[z].toks.length && out[z - 1].w === wi) { out[z - 1].text += out[z].text; out.splice(z, 1); }
      } else {
        var tk3 = []; for (var k3 = 0; k3 < word.length; k3++) { var r3 = roman(word[k3]); if (r3) tk3.push(VOCAB[r3]); }
        out.push({ w: wi, text: word, toks: tk3 });
      }
    });
    return out;
  }
  /* 소리 고르기: 평균 0, 표준편차 1 (모델이 그렇게 배웠다) */
  function normalize(x) {
    var n = x.length, m = 0, v = 0, i; for (i = 0; i < n; i++) m += x[i]; m /= Math.max(1, n);
    for (i = 0; i < n; i++) { var d = x[i] - m; v += d * d; } var sd = Math.sqrt(v / Math.max(1, n)) + 1e-7, out = new Float32Array(Math.max(n, 400));
    for (i = 0; i < n; i++) out[i] = (x[i] - m) / sd; return out;
  }
  /* 모델 출력(logits, T×31) → 칸마다 log 확률 (제자리에서) */
  function logSoftmax(lg, T) {
    for (var t = 0; t < T; t++) { var o = t * C, mx = -1e30, k; for (k = 0; k < C; k++) if (lg[o + k] > mx) mx = lg[o + k]; var s = 0; for (k = 0; k < C; k++) s += Math.exp(lg[o + k] - mx); var ls = mx + Math.log(s); for (k = 0; k < C; k++) lg[o + k] -= ls; }
    return lg;
  }
  /* CTC 비터비 강제 정렬. lp: T×31 log 확률, toks: 글자 번호들 → 칸마다 상태(짝수 = 쉼표 blank, 2k+1 = k 번째 글자) 또는 null(칸이 글자보다 적음) */
  function force(lp, T, toks) {
    var N = toks.length * 2 + 1; if (!toks.length || T < toks.length) return null;
    var S = new Int32Array(N); for (var k = 0; k < toks.length; k++) S[2 * k + 1] = toks[k];
    var NEG = -1e30, prev = new Float64Array(N).fill(NEG), cur = new Float64Array(N), B = new Uint8Array(T * N), t, s;
    prev[0] = lp[S[0]]; if (N > 1) prev[1] = lp[S[1]];
    for (t = 1; t < T; t++) {
      var o = t * C, bo = t * N;
      for (s = 0; s < N; s++) {
        var best = prev[s], b = 0;
        if (s >= 1 && prev[s - 1] > best) { best = prev[s - 1]; b = 1; }
        if (s >= 2 && S[s] !== 0 && S[s] !== S[s - 2] && prev[s - 2] > best) { best = prev[s - 2]; b = 2; }
        cur[s] = best + lp[o + S[s]]; B[bo + s] = b;
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    s = N > 1 && prev[N - 2] > prev[N - 1] ? N - 2 : N - 1;
    if (prev[s] <= NEG / 2) return null;
    var path = new Int32Array(T);
    for (t = T - 1; t >= 0; t--) { path[t] = s; s -= B[t * N + s]; }
    return { path: path, score: prev[N > 1 && prev[N - 2] > prev[N - 1] ? N - 2 : N - 1] };
  }
  /* 한 줄 맞추기. lp: 그 구간 소리의 log 확률(T×31), t0: 구간이 시작하는 초, text: 그 줄 가사
     → [{ w, text, t(초), e(끝 초), conf(0~1) }] — 소리로 못 바꾸는 단위는 앞뒤 시각으로 어림(conf 0) */
  function alignLine(lp, T, t0, text) {
    var us = units(text), toks = [], at = [];
    us.forEach(function (u) { at.push(toks.length); for (var q = 0; q < u.toks.length; q++) toks.push(u.toks[q]); });
    var r = force(lp, T, toks); if (!r) return null;
    var first = new Int32Array(toks.length).fill(-1), last = new Int32Array(toks.length).fill(-1);
    for (var t = 0; t < T; t++) { var s = r.path[t]; if (s & 1) { var k = (s - 1) >> 1; if (first[k] < 0) first[k] = t; last[k] = t; } }
    var out = us.map(function (u, i) {
      if (!u.toks.length) return { w: u.w, text: u.text, t: null, e: null, conf: 0 };
      var a = first[at[i]], z = last[at[i] + u.toks.length - 1], c = 0;
      for (var q = 0; q < u.toks.length; q++) { var f = first[at[i] + q]; if (f >= 0) c += Math.exp(lp[f * C + u.toks[q]]); }
      return { w: u.w, text: u.text, t: a >= 0 ? Math.round((t0 + a * FRAME) * 1000) / 1000 : null, e: z >= 0 ? Math.round((t0 + (z + 1) * FRAME) * 1000) / 1000 : null, conf: Math.round(c / u.toks.length * 100) / 100 };
    });
    // 못 잰 단위는 앞 단위 끝 ~ 다음 단위 시작 사이로
    out.forEach(function (o, i) { if (o.t != null) return; var p = null, n = null; for (var a = i - 1; a >= 0; a--) if (out[a].t != null) { p = out[a].e; break; } for (var b = i + 1; b < out.length; b++) if (out[b].t != null) { n = out[b].t; break; } o.t = p != null ? p : n != null ? n : t0; o.e = n != null ? n : o.t; });
    return out;
  }
  var api = { VOCAB: VOCAB, C: C, SR: SR, STRIDE: STRIDE, FRAME: FRAME, roman: roman, units: units, normalize: normalize, logSoftmax: logSoftmax, force: force, alignLine: alignLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlignCore = api;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
