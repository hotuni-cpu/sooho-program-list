/* 노래 받아적기 엔진 (Whisper) — 브라우저 일꾼과 시험(node)에서 함께 쓰는 계산 부분 (2026-12-02 수호: 「가사가 없어도 소리 나는 대로 가사를 만들어 주는 것」)
 * 모델(OpenAI Whisper large-v3-turbo, MIT License, onnx-community 의 4비트 ONNX)은 저장소에 넣지 않고 수호의 아티팩트 보관함에만 둔다.
 *  - logMel(소리 16kHz) → 128 × 3000 멜 스펙트럼(30초)
 *  - transcribe(소리, {enc, dec, tok, lang}) → [{start, end, text}] (초)
 *    enc(mel) → 인코더 결과,  dec(feeds) → 디코더 결과 — 실행 도구(onnxruntime)를 감싼 함수를 밖에서 넘긴다
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.WhisperCore = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SR = 16000, NFFT = 400, HOP = 160, NMEL = 128, CHUNK = 30 * SR, FRAMES = 3000;
  var SOT = 50258, EOT = 50257, TRANSCRIBE = 50360, NOTS = 50364, TS0 = 50365, LANG = { ko: 50264, en: 50259, ja: 50266 };

  /* ---------- 멜 스펙트럼 (Whisper 와 같은 방법: 한 창 400, 간격 160, 반사 덧대기, 슬레이니 멜 128) ---------- */
  var MEL = null, WIN = null, COS = null, SIN = null;
  function hz2mel(f) { var fmin = 0, fsp = 200 / 3, mel = (f - fmin) / fsp, minLogHz = 1000, minLogMel = (minLogHz - fmin) / fsp, logstep = Math.log(6.4) / 27; return f >= minLogHz ? minLogMel + Math.log(f / minLogHz) / logstep : mel; }
  function mel2hz(m) { var fsp = 200 / 3, minLogHz = 1000, minLogMel = minLogHz / fsp, logstep = Math.log(6.4) / 27; return m >= minLogMel ? minLogHz * Math.exp(logstep * (m - minLogMel)) : fsp * m; }
  function init() {
    if (MEL) return;
    var nb = NFFT / 2 + 1, i, k;
    WIN = new Float32Array(NFFT); for (i = 0; i < NFFT; i++) WIN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NFFT);   // 주기 해닝 창
    COS = new Float32Array(nb * NFFT); SIN = new Float32Array(nb * NFFT);
    for (k = 0; k < nb; k++) for (i = 0; i < NFFT; i++) { var a = 2 * Math.PI * k * i / NFFT; COS[k * NFFT + i] = Math.cos(a); SIN[k * NFFT + i] = Math.sin(a); }
    var fft = new Float32Array(nb); for (k = 0; k < nb; k++) fft[k] = k * SR / NFFT;
    var mmin = hz2mel(0), mmax = hz2mel(SR / 2), pts = new Float32Array(NMEL + 2);
    for (i = 0; i < NMEL + 2; i++) pts[i] = mel2hz(mmin + (mmax - mmin) * i / (NMEL + 1));
    MEL = new Float32Array(NMEL * nb);
    for (var m = 0; m < NMEL; m++) {
      var lo = pts[m], c = pts[m + 1], hi = pts[m + 2], en = 2 / (hi - lo);
      for (k = 0; k < nb; k++) { var f = fft[k], w = Math.max(0, Math.min((f - lo) / (c - lo), (hi - f) / (hi - c))); MEL[m * nb + k] = w * en; }
    }
  }
  function logMel(x) {   // x: Float32Array (최대 30초, 짧으면 0 으로 채움) → Float32Array(128*3000)
    init();
    var nb = NFFT / 2 + 1, pad = NFFT / 2, N = CHUNK, buf = new Float32Array(N + 2 * pad), i, t, k;
    for (i = 0; i < N; i++) buf[pad + i] = i < x.length ? x[i] : 0;
    for (i = 1; i <= pad; i++) { buf[pad - i] = buf[pad + i]; buf[pad + N - 1 + i] = buf[pad + N - 1 - i]; }   // 반사 덧대기
    var out = new Float32Array(NMEL * FRAMES), fr = new Float32Array(NFFT), pw = new Float32Array(nb), mx = -1e9;
    for (t = 0; t < FRAMES; t++) {
      var o = t * HOP; for (i = 0; i < NFFT; i++) fr[i] = buf[o + i] * WIN[i];
      for (k = 0; k < nb; k++) { var re = 0, im = 0, b = k * NFFT; for (i = 0; i < NFFT; i++) { re += fr[i] * COS[b + i]; im -= fr[i] * SIN[b + i]; } pw[k] = re * re + im * im; }
      for (var m = 0; m < NMEL; m++) { var s = 0, mb = m * nb; for (k = 0; k < nb; k++) s += MEL[mb + k] * pw[k]; var v = Math.log10(Math.max(s, 1e-10)); out[m * FRAMES + t] = v; if (v > mx) mx = v; }
    }
    for (i = 0; i < out.length; i++) out[i] = (Math.max(out[i], mx - 8) + 4) / 4;
    return out;
  }

  /* ---------- 글자 풀기 (GPT-2 바이트 BPE) ---------- */
  function makeTokenizer(tj) {   // tokenizer.json 내용(객체)
    var id2 = []; Object.keys(tj.model.vocab).forEach(function (s) { id2[tj.model.vocab[s]] = s; });
    (tj.added_tokens || []).forEach(function (a) { id2[a.id] = a.content; });
    var bs = [], cs = [], n = 0, b; for (b = 33; b <= 126; b++) bs.push(b); for (b = 161; b <= 172; b++) bs.push(b); for (b = 174; b <= 255; b++) bs.push(b);
    cs = bs.slice(); for (b = 0; b < 256; b++) if (bs.indexOf(b) < 0) { bs.push(b); cs.push(256 + n); n++; }
    var dec = {}; bs.forEach(function (bb, i) { dec[String.fromCharCode(cs[i])] = bb; });
    var td = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    return {
      decode: function (ids) {
        var bytes = []; ids.forEach(function (id) { if (id >= EOT) return; var s = id2[id] || ''; for (var i = 0; i < s.length; i++) { var v = dec[s[i]]; if (v != null) bytes.push(v); } });
        return td ? td.decode(new Uint8Array(bytes)) : Buffer.from(bytes).toString('utf8');
      }
    };
  }

  /* ---------- 한 창(30초) 받아적기: 시각 토큰 규칙을 지키는 탐욕 디코딩 ---------- */
  function argmaxRow(lg, off, n, mask) { var bi = -1, bv = -Infinity; for (var i = 0; i < n; i++) { if (mask && mask[i]) continue; var v = lg[off + i]; if (v > bv) { bv = v; bi = i; } } return bi; }
  async function decodeWindow(encOut, o) {
    var lang = o.lang && LANG[o.lang] ? LANG[o.lang] : LANG.ko;
    var prompt = [SOT, lang, TRANSCRIBE], toks = [], past = null, encKV = null, V = o.vocab || 51866;
    var suppress = new Uint8Array(V); (o.suppress || []).forEach(function (t) { if (t < V) suppress[t] = 1; }); suppress[NOTS] = 1;
    var lastTs = TS0;
    for (var step = 0; step < 224; step++) {
      var ids = step === 0 ? prompt : [toks[toks.length - 1]];
      var r = await o.dec(ids, encOut, past, encKV, step > 0);
      past = r.pastDec; if (!encKV) encKV = r.pastEnc;
      var lg = r.logits, off = (ids.length - 1) * V, mask = new Uint8Array(V), i;
      for (i = 0; i < V; i++) mask[i] = suppress[i];
      if (step === 0) { mask[220] = 1; mask[EOT] = 1; for (i = 0; i < TS0; i++) mask[i] = 1; for (i = TS0 + 51; i < V; i++) mask[i] = 1; }   // 처음은 0~1초 시각 토큰
      else {
        var last = toks[toks.length - 1], pen = toks.length > 1 ? toks[toks.length - 2] : TS0;
        if (last >= TS0) { if (pen >= TS0) { for (i = TS0; i < V; i++) mask[i] = 1; } else { for (i = 0; i < EOT; i++) mask[i] = 1; } }
        for (i = TS0; i < lastTs; i++) mask[i] = 1;   // 시각은 되돌아가지 않는다
        // 시각 토큰들의 확률 합이 글자 하나보다 크면 시각을 고른다
        var mxT = -Infinity, mxX = -Infinity; for (i = 0; i < V; i++) { if (mask[i]) continue; var v = lg[off + i]; if (i >= TS0) { if (v > mxT) mxT = v; } else if (v > mxX) mxX = v; }
        if (mxT > -Infinity) { var sT = 0; for (i = TS0; i < V; i++) if (!mask[i]) sT += Math.exp(lg[off + i] - mxT); var lse = mxT + Math.log(sT); if (lse > mxX) for (i = 0; i < TS0; i++) mask[i] = 1; }
      }
      var nx = argmaxRow(lg, off, V, mask); if (nx < 0 || nx === EOT) break;
      toks.push(nx); if (nx >= TS0) lastTs = nx;
      // 같은 글이 계속 되풀이되면 멈춘다
      if (toks.length > 40) { var tail = toks.slice(-20).join(','), prev = toks.slice(-40, -20).join(','); if (tail === prev) break; }
    }
    return toks;
  }
  // 토큰 → 구간들 (창 시작 초 off 기준)
  function segmentsOf(toks, tok, off) {
    var segs = [], cur = null, txt = [];
    toks.forEach(function (t) {
      if (t >= TS0) { var s = off + (t - TS0) * 0.02; if (cur == null) cur = s; else { var text = tok.decode(txt).trim(); if (text) segs.push({ start: cur, end: s, text: text }); cur = null; txt = []; } }
      else if (t < EOT) txt.push(t);
    });
    if (txt.length) { var text2 = tok.decode(txt).trim(); if (text2) segs.push({ start: cur == null ? off : cur, end: null, text: text2 }); }
    return segs;
  }

  /* ---------- 긴 소리: 목소리가 있는 곳만 30초씩 ----------
   * o: { enc(mel)→encOut, dec(ids, encOut, pastDec, pastEnc, useCache)→{logits, pastDec, pastEnc}, tok, lang, suppress, vocab, active(구간 [[s,e],…] 초, 없으면 전체), onProgress(f, text) } */
  async function transcribe(x, o) {
    var dur = x.length / SR, ranges = o.active && o.active.length ? o.active : [[0, dur]], out = [];
    var total = ranges.reduce(function (a, r) { return a + (r[1] - r[0]); }, 0), done = 0;
    for (var ri = 0; ri < ranges.length; ri++) {
      var seek = Math.max(0, ranges[ri][0] - 0.3), end = Math.min(dur, ranges[ri][1] + 0.3);
      while (seek < end - 0.5) {
        if (o.cancelled && o.cancelled()) return out;
        var a = Math.floor(seek * SR), b = Math.min(x.length, a + CHUNK, Math.ceil(end * SR)), seg = x.subarray(a, b);
        var mel = logMel(seg), enc = await o.enc(mel), toks = await decodeWindow(enc, o), segs = segmentsOf(toks, o.tok, seek);
        var winLen = (b - a) / SR, lastEnd = null;
        segs.forEach(function (s) { if (s.end != null) { lastEnd = s.end; out.push(s); } });
        var tail = segs.length && segs[segs.length - 1].end == null ? segs[segs.length - 1] : null;
        // 마지막 구간이 창 끝에서 잘렸으면 그 시작부터 다시, 아니면 마지막 끝 시각(없으면 창 끝)으로
        var next = tail ? tail.start : (lastEnd != null && lastEnd > seek + 1 ? Math.min(lastEnd, seek + winLen) : seek + winLen);
        if (tail && next <= seek + 1) { out.push({ start: tail.start, end: seek + winLen, text: tail.text }); next = seek + winLen; }
        done += Math.min(next, end) - seek; seek = next;
        if (o.onProgress) o.onProgress(Math.min(1, done / Math.max(1, total)), out.length ? out[out.length - 1].text : '');
      }
    }
    return o.active && o.active.length ? cleanSegs(out, o.active) : cleanSegs(out, null);
  }
  /* 보컬이 실제로 나는 구간 찾기: 20ms 마다 세기(dB) → 가장 큰 소리보다 35dB 아래(최소 -50dB)를 넘는 곳.
   * 3초보다 짧은 틈은 이어 붙이고, 0.25초보다 짧은 소리는 버린다. 결과 [[시작초, 끝초], …] */
  function activeRanges(x, o) {
    o = o || {}; var hop = Math.round(SR * 0.02), n = Math.floor(x.length / hop), db = new Float32Array(n), peak = -120;
    for (var i = 0; i < n; i++) { var e = 0; for (var j = i * hop, k = j + hop; j < k; j++) e += x[j] * x[j]; db[i] = 10 * Math.log10(e / hop + 1e-12); if (db[i] > peak) peak = db[i]; }
    var th = Math.max(peak - (o.range || 35), o.floor || -50), gap = (o.gap || 3) / 0.02, minLen = (o.minLen || 0.25) / 0.02, out = [], st = -1, last = -1;
    for (i = 0; i < n; i++) { if (db[i] >= th) { if (st < 0) st = i; else if (i - last > gap) { if (last - st >= minLen) out.push([st * 0.02, (last + 1) * 0.02]); st = i; } last = i; } }
    if (st >= 0 && last - st >= minLen) out.push([st * 0.02, (last + 1) * 0.02]);
    return out;
  }
  // 조용한 곳에서 지어내는 흔한 말(유튜브 자막 버릇)
  var GHOST = /^(감사합니다|고맙습니다|시청해\s*주셔서\s*감사합니다|구독과\s*좋아요.*|MBC\s*뉴스.*|자막.*|thank you\.?|thanks for watching.*|you)[.!\s]*$/i;
  function cleanSegs(segs, act) {
    function cover(s) { if (!act) return 1; var len = Math.max(0.01, s.end - s.start), c = 0; act.forEach(function (r) { c += Math.max(0, Math.min(r[1], s.end) - Math.max(r[0], s.start)); }); return c / len; }
    function nearEdge(s) { return !!act && act.some(function (r) { return s.end > r[1] - 4 && s.start < r[1] + 1; }); }
    var out = [];
    segs.forEach(function (s) {
      var t = (s.text || '').trim(); if (!t) return;
      var cv = cover(s);
      if (cv < 0.15) return;                       // 소리가 거의 없는 곳의 글자는 버림
      if (GHOST.test(t) && (cv < 0.6 || nearEdge(s))) return;   // 흔한 헛말: 소리가 모자라거나 보컬 구간 끝자락이면 버림
      var p = out[out.length - 1];
      if (p && p.text === t && s.start - p.end < 0.5 && GHOST.test(t)) return;
      out.push({ start: s.start, end: s.end, text: t });
    });
    return out;
  }
  function toLrc(segs) { var f = function (t) { var m = Math.floor(t / 60), s = t - m * 60; return '[' + String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0') + ']'; }; return segs.map(function (s) { return f(s.start) + ' ' + s.text; }).join('\n'); }
  return { SR: SR, logMel: logMel, makeTokenizer: makeTokenizer, decodeWindow: decodeWindow, transcribe: transcribe, activeRanges: activeRanges, cleanSegs: cleanSegs, toLrc: toLrc, LANG: LANG, TS0: TS0, EOT: EOT };
});
