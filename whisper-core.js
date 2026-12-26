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
    var lastTs = TS0, tt = [], lastTid = TS0;   // tt: 글자 토큰마다 「그 글자를 고르던 순간 가장 그럴듯한 시각 토큰」 → 낱말 시각 (아래 wordsOf)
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
      /* 낱말 단위 시각 (2026-12-06 수호: 「시간을 잴 때 단어 단위로 재야 돼, 문장 단위로 재면 안 돼」).
         Whisper 는 글자를 고르는 걸음마다 시각 토큰의 점수도 같이 낸다 — 그중 가장 높은 것이 「지금 이 글자가 시작하는 시각」에 가깝다(whisper.cpp 의 토큰 시각과 같은 방법).
         그 확률이 1% 를 넘고 앞 낱말 시각보다 뒤일 때만 믿는다. 따로 신경망을 더 돌리지 않으므로 받아적기 시간은 그대로 */
      /* 1.3.0 (2026-12-06): 실제 노래에서 「낱말 164개 중 29개만 잼」 — 모든 토큰 가운데서의 확률(1% 기준)은 글자 걸음에서는 거의 늘 그보다 작았다.
         → 시각 토큰들끼리만 견준 확률로 본다(「시각을 낸다면 어느 시각인가」가 한 곳에 몰려 있으면 믿을 만함, 기준 10%) */
      if (nx < EOT) { try { var bi2 = -1, bv2 = -Infinity, j2, from2 = Math.max(lastTid, lastTs); for (j2 = from2; j2 < V; j2++) { var v2 = lg[off + j2]; if (v2 > bv2) { bv2 = v2; bi2 = j2; } }
          var sA = 0; if (bi2 >= 0) for (j2 = from2; j2 < V; j2++) sA += Math.exp(lg[off + j2] - bv2); var pt2 = bi2 >= 0 && sA > 0 ? 1 / sA : 0;
          /* 1.5.0 (2026-12-06 수호: 「어림값은 절대 안 돼」): 가장 높은 시각 하나만 적으면, 그 값이 구간 밖(엉뚱한 곳)일 때 그 낱말은 잰 값이 없어 어림으로 채워야 했다.
             → 0.2초 칸마다 「그 칸에서 가장 그럴듯한 시각과 점수」를 모두 적어 둔다. 낱말 묶을 때 그 줄 범위 안·순서에 맞는 것 중 가장 점수 높은 시각을 고른다(wordsOf) — 모든 낱말이 엔진이 잰 값을 갖는다 */
          var NB = Math.ceil((V - TS0) / 10), bs = new Float32Array(NB).fill(-1e9), bx = new Uint16Array(NB), mxT2 = -Infinity, sT2 = 0;
          for (j2 = lastTs; j2 < V; j2++) if (lg[off + j2] > mxT2) mxT2 = lg[off + j2];
          for (j2 = lastTs; j2 < V; j2++) sT2 += Math.exp(lg[off + j2] - mxT2); var lse2 = mxT2 + Math.log(sT2);
          for (j2 = lastTs; j2 < V; j2++) { var b3 = ((j2 - TS0) / 10) | 0, s3 = lg[off + j2] - lse2; if (s3 > bs[b3]) { bs[b3] = s3; bx[b3] = j2 - TS0; } }
          tt.push(bi2 >= 0 ? { tid: bi2, pt: pt2, bs: bs, bx: bx } : null); if (bi2 >= 0 && pt2 > 0.1) lastTid = bi2; } catch (e) { tt.push(null); } }
      else tt.push(null);
      toks.push(nx); if (nx >= TS0) { lastTs = nx; if (nx > lastTid) lastTid = nx; }
      // 같은 글이 계속 되풀이되면 멈춘다
      if (toks.length > 40) { var tail = toks.slice(-20).join(','), prev = toks.slice(-40, -20).join(','); if (tail === prev) break; }
    }
    toks.tt = tt;
    return toks;
  }
  /* 한 구간의 글자 토큰들 → 낱말과 그 시작 시각 [[초, 낱말], …]. s0·s1 = 구간 시작·끝(초). 믿을 만한 시각이 없는 낱말은 앞뒤 시각 사이를 글자 수대로 나눈다 */
  /* 목소리가 나는 곳 표(20ms 칸마다 1/0): 가장 큰 소리보다 32dB 아래(최소 -50dB)를 넘는 칸. 0.06초보다 짧은 끊김은 이어 붙임 */
  function voicedOf(x) {
    var hop = Math.round(SR * 0.02), n = Math.floor(x.length / hop), db = new Float32Array(n), peak = -120, i, j;
    for (i = 0; i < n; i++) { var e = 0; for (j = i * hop; j < i * hop + hop; j++) e += x[j] * x[j]; db[i] = 10 * Math.log10(e / hop + 1e-12); if (db[i] > peak) peak = db[i]; }
    var th = Math.max(peak - 32, -50), v = new Uint8Array(n); for (i = 0; i < n; i++) v[i] = db[i] >= th ? 1 : 0;
    for (i = 1; i + 3 < n; i++) if (!v[i] && v[i - 1] && (v[i + 1] || v[i + 2] || v[i + 3])) v[i] = 1;
    v.db = db;   // 세기(dB)도 같이 — 낱말이 실제로 시작하는 곳(소리가 다시 커지는 곳) 찾기에 씀
    return v;
  }
  /* 시각 t 가 조용한 곳(앞으로 0.12초 동안 목소리 없음)이면 그다음 목소리가 시작하는 곳으로 옮긴다(lim 초까지만 찾음).
     까닭: 글자를 고르는 걸음의 시각 토큰은 「앞 낱말이 끝난 시각」에 가깝다. 쉬었다가 부르는 낱말(「Kiss me … out of the」)은 쉰 뒤 목소리가 다시 나오는 곳이 진짜 시작이다 */
  function snapVoiced(vo, t, lim) {
    if (!vo || !vo.length) return t; var i = Math.max(0, Math.floor(t / 0.02)), k;
    for (k = i; k < i + 6 && k < vo.length; k++) if (vo[k]) return t;
    var end = Math.min(vo.length, Math.floor(lim / 0.02)); for (k = i + 6; k < end; k++) if (vo[k]) return k * 0.02;
    return t;
  }
  /* 낱말이 실제로 시작하는 곳 (1.6.0, 2026-12-06): 엔진이 낱말마다 내는 시각은 「앞 낱말이 끝난 때」다. 앞 낱말과 사이에 짧은 틈이 있거나 숨·울림이 남아 있으면 진짜 시작은 그보다 뒤다
     (실제 기록: 셋째 swing 을 32.02초로 재서 9마디에 붙음 — 수호: 10마디 가사).
     a = 앞 낱말이 끝난 때, b = 이 낱말이 끝나는 때. 그 사이 앞쪽 70% 에서 소리가 가장 작은 곳을 찾고, 거기서 다시 6dB 넘게 커지면 그 오르막의 중간을 시작으로 본다. 그런 오르막이 없으면(이어 부름) a 그대로 */
  function onsetIn(vo, a, b) {
    var db = vo && vo.db; if (!db || !(b > a + 0.12)) return a;
    var i0 = Math.max(0, Math.floor(a / 0.02)), i1 = Math.min(db.length - 1, Math.floor(b / 0.02)), lim = i0 + Math.floor((i1 - i0) * 0.7), m = i0, k, pk = -200;
    for (k = i0; k <= lim; k++) if (db[k] < db[m]) m = k;
    for (k = m; k <= i1; k++) if (db[k] > pk) pk = db[k];
    if (pk - db[m] < 6) return a;
    var th = db[m] + 0.5 * (pk - db[m]); for (k = m; k <= i1; k++) if (db[k] >= th) return Math.max(a, k * 0.02);
    return a;
  }
  function wordsOf(ids, tts, tok, off, s0, s1, vo) {
    var words = [], prev = '', pend = false, i;
    for (i = 0; i < ids.length; i++) {
      var full = tok.decode(ids.slice(0, i + 1)).replace(/\ufffd+$/, ''); if (full.indexOf(prev) !== 0) { prev = full; continue; }
      var d = full.slice(prev.length); prev = full; if (!d) continue;
      if (!d.trim()) { pend = true; continue; }
      /* 1.4.0 (2026-12-06): 실제 기록(Kiss Me)을 보니 확률이 1~9% 인 시각도 대부분 맞는 값이었다(예: 셋째 swing 32.04초 5% — 10% 기준에 걸려 버려지고 어림값 32.08초가 쓰여 9마디에 붙음).
         엉뚱한 값(창 끝 50.74초 같은 것)은 확률이 0% 이거나 구간 밖·순서 거꾸로라서 아래에서 걸러진다 → 기준을 0.8% 로 낮춤 */
      var q = tts && tts[i], t = q && q.pt >= 0.008 ? off + (q.tid - TS0) * 0.02 : null;
      if (!words.length || pend || /^\s/.test(d)) words.push({ w: d.trim(), t: t, q: q, p: q ? Math.round(q.pt * 100) : 0, r: q ? Math.round((off + (q.tid - TS0) * 0.02) * 100) / 100 : null }); else words[words.length - 1].w += d;
      pend = /\s$/.test(d);
    }
    if (!words.length) return [];
    var end = s1 != null && s1 > s0 ? s1 : s0 + 0.4 * words.length, last = s0;
    words[0].t = words[0].t != null && words[0].t >= s0 && words[0].t < s0 + 1 ? words[0].t : s0; last = words[0].t; words[0].m = 1;
    /* 낱말마다 시각 고르기: 후보 = 그 낱말을 고르던 걸음에 0.2초 칸마다 적어 둔 시각들 가운데 이 줄 범위(첫 낱말 시각 ~ 줄 끝) 안의 것.
       앞 낱말보다 앞서지 않게(같은 시각은 됨) 하면서 점수 합이 가장 큰 짝을 고른다. 후보가 하나도 없는 낱말만 못 잰 것으로 남는다(아래에서 채움 — 거의 없음) */
    { var st = [{ t: words[0].t, f: 0, back: -1 }], hist = [st], k2, a2;
      for (i = 1; i < words.length; i++) { var q2 = words[i].q, cs = [];
        if (q2 && q2.bs) for (k2 = 0; k2 < q2.bs.length; k2++) { if (!(q2.bs[k2] > -1e8)) continue; var tm = off + q2.bx[k2] * 0.02; if (tm < words[0].t - 0.001 || tm > end + 0.001) continue; cs.push({ t: tm, s: q2.bs[k2] }); }
        var nst = []; cs.forEach(function (cnd) { var best = -Infinity, bk = -1; for (a2 = 0; a2 < st.length; a2++) if (st[a2].t <= cnd.t + 1e-6 && st[a2].f > best) { best = st[a2].f; bk = a2; } if (bk >= 0) nst.push({ t: cnd.t, f: best + cnd.s, s: cnd.s, back: bk }); });
        if (!nst.length) { nst = st.map(function (o, a3) { return { t: o.t, f: o.f, back: a3, none: 1 }; }); }
        st = nst; hist.push(st); }
      var bi3 = 0; for (a2 = 1; a2 < st.length; a2++) if (st[a2].f > st[bi3].f) bi3 = a2;
      for (i = words.length - 1; i >= 1; i--) { var o3 = hist[i][bi3]; if (o3.none) words[i].t = null; else { words[i].t = o3.t; words[i].m = 1; words[i].p = Math.round(Math.exp(o3.s) * 100); words[i].r = Math.round(o3.t * 100) / 100; } bi3 = o3.back; }
      /* 잰 시각(앞 낱말이 끝난 때) → 이 낱말이 실제로 시작하는 때. 첫 낱말도(줄 시작 시각은 조금 이르게 나오는 일이 많다) */
      var raw = words.map(function (w) { return w.t; }), nxt = function (k) { for (var z = k + 1; z < raw.length; z++) if (raw[z] != null && raw[z] > raw[k] + 0.04) return raw[z]; return end; };
      words[0].r = Math.round(words[0].t * 100) / 100; words[0].t = Math.min(end, onsetIn(vo, snapVoiced(vo, raw[0], end), nxt(0))); last = words[0].t;
      for (i = 1; i < words.length; i++) { var w = words[i]; if (w.t == null) continue; w.t = Math.min(end, Math.max(last, onsetIn(vo, snapVoiced(vo, raw[i], end), nxt(i)))); last = w.t; } }
    /* 시각을 못 잰 낱말: 앞뒤 잰 시각 사이를 글자 수로 나누되, 목소리가 나는 시간만 센다(쉬는 동안은 건너뜀) */
    var span = function (ta, tb, fr) { if (vo && vo.length) { var i0 = Math.max(0, Math.floor(ta / 0.02)), i1 = Math.min(vo.length, Math.ceil(tb / 0.02)), tot2 = 0, q; for (q = i0; q < i1; q++) tot2 += vo[q];
        if (tot2 >= 3) { var want = fr * tot2, c2 = 0; for (q = i0; q < i1; q++) { if (vo[q]) { if (c2 >= want) return Math.max(ta, q * 0.02); c2++; } } return tb; } }
      return ta + (tb - ta) * fr; };
    for (i = 1; i < words.length; i++) { if (words[i].t != null) continue; var a = i - 1, b = i; while (b < words.length && words[b].t == null) b++;
      var ta = words[a].t, tb = b < words.length ? words[b].t : end, tot = 0, k; for (k = a; k < b; k++) tot += Math.max(1, words[k].w.length);
      var acc = Math.max(1, words[a].w.length); for (k = i; k < b; k++) { words[k].t = span(ta, tb, acc / tot); acc += Math.max(1, words[k].w.length); } i = b - 1; }
    return words.map(function (w) { return [Math.round(w.t * 100) / 100, w.w, w.m ? 1 : 0, w.p || 0, w.r == null ? null : w.r]; });   // 넷째 = 시각 토큰 확률(%), 다섯째 = 그 걸음의 시각 토큰 그대로(초) — 기록·조정용   // 셋째 값 1 = 직접 잰 시각, 0 = 앞뒤 사이를 나눠 채운 시각
  }
  // 토큰 → 구간들 (창 시작 초 off 기준)
  function segmentsOf(toks, tok, off, vo) {
    var segs = [], cur = null, txt = [], tts = [], TT = toks.tt || [];
    var wof = function (s0, s1) { try { return wordsOf(txt, tts, tok, off, s0, s1, vo); } catch (e) { return []; } };
    toks.forEach(function (t, ti) {
      if (t >= TS0) { var s = off + (t - TS0) * 0.02; if (cur == null) cur = s; else { var text = tok.decode(txt).trim(); if (text) segs.push({ start: cur, end: s, text: text, words: wof(cur, s) }); cur = null; txt = []; tts = []; } }
      else if (t < EOT) { txt.push(t); tts.push(TT[ti] || null); }
    });
    if (txt.length) { var text2 = tok.decode(txt).trim(), st2 = cur == null ? off : cur; if (text2) segs.push({ start: st2, end: null, text: text2, words: wof(st2, null) }); }
    return segs;
  }

  /* ---------- 긴 소리: 목소리가 있는 곳만 30초씩 ----------
   * o: { enc(mel)→encOut, dec(ids, encOut, pastDec, pastEnc, useCache)→{logits, pastDec, pastEnc}, tok, lang, suppress, vocab, active(구간 [[s,e],…] 초, 없으면 전체), onProgress(f, text) } */
  async function transcribe(x, o) {
    var VO = null; try { VO = voicedOf(x); } catch (e) { VO = null; }
    var dur = x.length / SR, ranges = o.active && o.active.length ? o.active : [[0, dur]], out = [];
    var total = ranges.reduce(function (a, r) { return a + (r[1] - r[0]); }, 0), done = 0;
    var saved=o.progress4?await o.progress4.read(0):null;
    if(saved&&Array.isArray(saved.out)&&Number.isFinite(saved.seek)&&Number.isInteger(saved.ri)&&saved.ri>=0&&saved.ri<ranges.length){
      out=saved.out;done=saved.done;
    }else saved=null;
    for (var ri = saved?saved.ri:0; ri < ranges.length; ri++) {
      var seek = Math.max(0, ranges[ri][0] - 0.3), end = Math.min(dur, ranges[ri][1] + 0.3);
      if(saved&&ri===saved.ri)seek=saved.seek;
      while (seek < end - 0.5) {
        if (o.cancelled && o.cancelled()) return out;
        var a = Math.floor(seek * SR), b = Math.min(x.length, a + CHUNK, Math.ceil(end * SR)), seg = x.subarray(a, b);
        var mel = logMel(seg), enc = await o.enc(mel), toks = await decodeWindow(enc, o), segs = segmentsOf(toks, o.tok, seek, VO);
        var winLen = (b - a) / SR, lastEnd = null;
        segs.forEach(function (s) { if (s.end != null) { lastEnd = s.end; out.push(s); } });
        var tail = segs.length && segs[segs.length - 1].end == null ? segs[segs.length - 1] : null;
        // 마지막 구간이 창 끝에서 잘렸으면 그 시작부터 다시, 아니면 마지막 끝 시각(없으면 창 끝)으로
        var next = tail ? tail.start : (lastEnd != null && lastEnd > seek + 1 ? Math.min(lastEnd, seek + winLen) : seek + winLen);
        if (tail && next <= seek + 1) { out.push({ start: tail.start, end: seek + winLen, text: tail.text, words: tail.words }); next = seek + winLen; }
        done += Math.min(next, end) - seek; seek = next;
        if(o.progress4)await o.progress4.save(0,{ri,seek,done,out});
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
      out.push({ start: s.start, end: s.end, text: t, words: s.words || [] });
    });
    return out;
  }
  function toLrc(segs) { var f = function (t) { var m = Math.floor(t / 60), s = t - m * 60; return '[' + String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0') + ']'; }; return segs.map(function (s) { return f(s.start) + ' ' + s.text; }).join('\n'); }
  return { SR: SR, logMel: logMel, makeTokenizer: makeTokenizer, decodeWindow: decodeWindow, segmentsOf: segmentsOf, wordsOf: wordsOf, transcribe: transcribe, activeRanges: activeRanges, cleanSegs: cleanSegs, toLrc: toLrc, LANG: LANG, TS0: TS0, EOT: EOT };
});
