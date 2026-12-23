/* 수호의 프로그램 리스트 — 첫 박자 찾기 엔진 (공용)
 * 2026-12-08 수호: 「마디의 첫 박자를 잘 못 잡고 있어, 사람은 첫 박자를 잡는 느낌이 뛰어난데 … 첫 박자 잘 잡는 방법」 → 아이디어 6번 「첫 박자 전용 AI 모델」을 가져옴.
 * 모델: Beat This! final0(큰 모델, 못 쓰면 small0) (Foscarin·Schlüter·Widmer, ISMIR 2024, MIT — db-model/README.txt). 음악을 듣고 0.02초마다 「박」과 「마디 첫 박」 점수를 낸다.
 * 쓰는 법: Downbeat.run(mono, sampleRate, { onProgress(p) }) → { beats:[초…], downs:[초…], ms }   (downs = 마디 첫 박, beats 위에 있음)
 * 신경망 실행 부품은 음원 분리와 같은 것(stems-ort/, onnxruntime-web CPU)을 쓴다. 일꾼(Web Worker)에서 돌고, 못 만들면 화면 쪽에서 돈다.
 * 너무 느린 기기(전체가 opt.maxSec 초를 넘길 것 같으면)는 그만두고 code 'slow' 로 알린다 — 부르는 쪽은 예전 방법으로 계속한다. */
window.Downbeat = (function (root) {
  'use strict';
  var VERSION = '1.1.0', SR = 22050;
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; return s ? s.slice(0, s.lastIndexOf('/') + 1) : ''; } catch (e) { return ''; } })();
  var W = { w: null, files: null, job: null }, jobId = 0;
  var B64 = (function () { var t = new Uint8Array(128), c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (var i = 0; i < 64; i++) t[c.charCodeAt(i)] = i; return t; })();
  function b64bytes(src) {
    var n = src.length; while (n > 0 && (src[n - 1] === 61 || src[n - 1] === 10 || src[n - 1] === 13 || src[n - 1] === 32)) n--;
    var full = Math.floor(n / 4), rem = n % 4, out = new Uint8Array(full * 3 + (rem === 3 ? 2 : rem === 2 ? 1 : 0)), o = 0, i = 0;
    for (var k = 0; k < full; k++, i += 4) { var v = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6) | B64[src[i + 3]]; out[o++] = v >> 16; out[o++] = (v >> 8) & 255; out[o++] = v & 255; }
    if (rem === 3) { var v3 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6); out[o++] = v3 >> 16; out[o++] = (v3 >> 8) & 255; }
    else if (rem === 2) { var v2 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12); out[o++] = v2 >> 16; }
    return out;
  }
  /* tools/pack-bin.js 로 싸 둔 파일(gzip → base64 글 조각) 풀기 — stems.js 의 loadPacked 와 같음 */
  async function loadPacked(dir, name) {
    var mr = await fetch(dir + name + '.json'); if (!mr.ok) throw new Error('없음: ' + name);
    var meta = await mr.json(), chunks = [];
    if (!root.DecompressionStream) throw new Error('이 브라우저는 압축 풀기를 지원하지 않아요');
    for (var i = 0; i < meta.parts.length; i++) { var r = await fetch(dir + meta.parts[i]); if (!r.ok) throw new Error('조각을 받지 못했어요: ' + meta.parts[i]); chunks.push(b64bytes(new Uint8Array(await r.arrayBuffer()))); }
    var buf = await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (meta.bytes && buf.byteLength !== meta.bytes) throw new Error('받은 파일 크기가 달라요');
    return buf;
  }
  /* 모델: 큰 모델 final0(2천만 매개변수 — 2026-12-08 수호: 「큰 모델을 이식하자」)을 먼저 쓰고, 못 받거나 못 돌리면 작은 모델 small0 */
  var MODELS = ['final0', 'small0'];
  function modelFile(tag) { W.mf = W.mf || {}; if (!W.mf[tag]) { W.mf[tag] = loadPacked(BASE + 'db-model/', 'beat-' + tag); W.mf[tag].catch(function () { W.mf[tag] = null; }); } return W.mf[tag]; }
  function wasmFile() { if (!W.files) { W.files = loadPacked(BASE + 'stems-ort/', 'ort-wasm'); W.files.catch(function () { W.files = null; }); } return W.files; }
  function loadScript(url) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = url; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('불러오지 못했어요: ' + url)); }; document.head.appendChild(s); }); }
  async function inlineRunner() {
    if (!root.DownbeatRunner) await loadScript(BASE + 'downbeat-worker.js?v=' + VERSION);
    var fake = { onmessage: null, inline: true, terminate: function () {}, postMessage: function (m) { root.DownbeatRunner.handle(m, function (msg) { setTimeout(function () { if (fake.onmessage) fake.onmessage({ data: msg }); }, 0); }); } };
    return fake;
  }
  function makeRunner() {
    return new Promise(function (res) {
      var w = null, done = false, fall = function () { if (done) return; done = true; try { if (w) w.terminate(); } catch (e) { /* 무시 */ } res(inlineRunner()); };
      try { w = new Worker(BASE + 'downbeat-worker.js?v=' + VERSION); } catch (e) { return fall(); }
      var timer = setTimeout(fall, 6000);
      w.onerror = function () { clearTimeout(timer); fall(); };
      w.onmessage = function (e) { if (done || !e.data || e.data.type !== 'hello') return; done = true; clearTimeout(timer); res(w); };
      w.postMessage({ type: 'hello' });
    });
  }
  /* 소리를 22,050Hz 한 채널로 */
  async function resample(mono, sr) {
    if (sr === SR) return new Float32Array(mono);
    var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext; if (!OAC) throw new Error('이 브라우저는 소리 바꾸기를 지원하지 않아요');
    var len = Math.max(1, Math.round(mono.length * SR / sr)), ctx = new OAC(1, len, SR), b = ctx.createBuffer(1, mono.length, sr); b.getChannelData(0).set(mono);
    var s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
    return new Float32Array((await ctx.startRendering()).getChannelData(0));
  }
  function stop() { try { if (W.w) W.w.terminate(); } catch (e) { /* 무시 */ } W.w = null; }
  async function runWith(tag, pcm, opt) {
      var model0 = await modelFile(tag), wasm0 = await wasmFile();
      if (!W.w) W.w = await makeRunner();
      var w = W.w, id = ++jobId, maxSec = opt.maxSec || 150;
      return await new Promise(function (resolve, reject) {
        var fail = function (e) { stop(); reject(e); };
        var guard = setTimeout(function () { fail(Object.assign(new Error('첫 박자 찾기가 너무 오래 걸려요'), { code: 'slow' })); }, (maxSec + 30) * 1000);
        w.onerror = function (e) { clearTimeout(guard); fail(new Error('첫 박자 일꾼 오류: ' + ((e && e.message) || ''))); };
        w.onmessage = function (e) { var m = e.data || {}; if (m.id !== id) return;
          if (m.type === 'progress') { if (opt.onProgress) { try { opt.onProgress(m.total ? m.done / m.total : 0, m); } catch (e2) { /* 무시 */ } }
            /* 처음 한 조각이 걸린 시간으로 전체를 어림 — 너무 느리면 그만둔다 */
            if (m.done >= 1 && m.done < m.total && m.ms / m.done * m.total > maxSec * 1000) { clearTimeout(guard); fail(Object.assign(new Error('이 기기에서는 첫 박자 찾기가 너무 느려요'), { code: 'slow' })); } }
          else if (m.type === 'done') { clearTimeout(guard); resolve({ beats: m.beats, downs: m.downs, raw: m.raw, ms: m.ms, inline: !!w.inline, v: VERSION, model: tag }); }
          else if (m.type === 'error') { clearTimeout(guard); fail(new Error(m.message)); } };
        /* 모델·실행 부품·소리는 복사본을 넘긴다(다음 곡·다시 해 보기에 쓰게 원본은 남김) */
        var model = model0.slice(0), wasm = wasm0.slice(0), buf = pcm.buffer.slice(0);
        w.postMessage({ type: 'run', id: id, tag: tag, model: model, wasm: wasm, pcm: buf, base: BASE, ver: VERSION }, w.inline ? [] : [model, wasm, buf]);
      });
  }
  async function run(mono, sr, opt) {
    opt = opt || {};
    if (W.job) throw new Error('이미 다른 곡의 첫 박자를 찾고 있어요');
    W.job = true;
    try {
      var pcm = await resample(mono, sr), last = null;
      for (var i = 0; i < MODELS.length; i++) {
        if (opt.model && MODELS[i] !== opt.model) continue;
        try { return await runWith(MODELS[i], pcm, opt); }
        catch (e) { last = e; if (e && (e.code === 'slow' || /cancelled/.test(String(e.message)))) throw e; try { console.warn('첫 박 모델 ' + MODELS[i] + ' 실패 — 다음 모델로', e); } catch (e2) { /* 무시 */ } }
      }
      throw last || new Error('첫 박 모델이 없어요');
    } finally { W.job = null; }
  }
  /* 박 시각 다듬기 (2026-12-23 수호: 「마디 첫 박을 체크하는 기능이 문제가 있는 것 같아」 — 곡 가운데만 첫 박이 어긋남).
     신경망은 시각을 0.02초 칸으로만 낸다. 「흔들리는 시간 속에」는 드럼이 처음부터 끝까지 ♩120 으로 곧은데(차이 0.005초쯤) 마디 줄은 0.015~0.02초씩 흔들렸고, 맞출 때마다 달라졌다.
     박마다 실제 소리가 커지는 순간을 0.003초 칸으로 다시 재고, ① 빠르기가 고른 곡은 곧은 줄 하나로 ② 빠르기가 바뀌는 곡은 둘레 10박의 줄로 다듬는다.
     소리가 뚜렷하지 않거나 줄이 잘 안 서면 AI 시각을 그대로 둔다. 고르지 않은 곡은 처음 자리에서 0.03초 넘게 옮기지 않는다. */
  function sharpen(D, mono, sr) {
    var B = D && D.beats, n = B ? B.length : 0; if (!mono || n < 16) return D;
    var hop = sr * .003, F = Math.floor(mono.length / hop), on = new Float32Array(F), a = Math.exp(-2 * Math.PI * 160 / sr), low = 0, prev = 0, eh = new Float32Array(F), el = new Float32Array(F), f, i, k;
    for (f = 0; f < F; f++) { var h = 0, l = 0, z = Math.min(mono.length, Math.floor((f + 1) * hop)), s = Math.floor(f * hop);
      for (i = s; i < z; i++) { var x = mono[i], d = x - prev; prev = x; low = low * a + x * (1 - a); h += d * d; l += low * low; }
      eh[f] = Math.log(1e-7 + h / (z - s)); el[f] = Math.log(1e-7 + l / (z - s)); }
    var hi1 = new Float32Array(F);
    for (f = 5; f < F; f++) { hi1[f] = Math.max(0, eh[f] - (eh[f - 3] + eh[f - 4] + eh[f - 5]) / 3); on[f] = Math.max(0, Math.max(eh[f], eh[Math.min(F - 1, f + 1)]) - (eh[f - 3] + eh[f - 4] + eh[f - 5]) / 3) + .6 * Math.max(0, el[f] - (el[f - 3] + el[f - 4] + el[f - 5]) / 3); }
    var gap = []; for (k = 1; k < n; k++) gap.push(B[k] - B[k - 1]);
    var med = function (v) { var c = v.slice().sort(function (p, q) { return p - q; }); return c.length ? c[c.length >> 1] : 0; }, beat = med(gap);
    if (!(beat > .2)) return D;
    // 박마다 둘레 0.045초에서 가장 크게 커지는 곳
    var T = new Array(n), W = new Array(n), sample = [];
    for (k = 0; k < n; k++) { var c0 = Math.round(B[k] / .003), top = 0, at = -1; for (f = Math.max(5, c0 - 15); f <= Math.min(F - 1, c0 + 15); f++) if (on[f] > top) { top = on[f]; at = f; } T[k] = at < 0 ? B[k] : at * .003; W[k] = top; if (top) sample.push(top); }
    var strong = med(sample) * .5; for (k = 0; k < n; k++) W[k] = W[k] >= strong && W[k] > .4 ? Math.min(2, W[k] / (strong * 2 || 1)) : 0;
    // 번호 x 에 대한 곧은 줄(벗어난 것은 가볍게)
    function line(X, lo, hi) { var w = [], r, p = null; for (var j = lo; j <= hi; j++) w.push(W[j]);
      for (var it = 0; it < 12; it++) { var sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (j = lo; j <= hi; j++) { var q = w[j - lo]; sw += q; sx += q * X[j]; sy += q * T[j]; }
        if (sw < 5) return null; sx /= sw; sy /= sw; for (j = lo; j <= hi; j++) { q = w[j - lo]; sxx += q * (X[j] - sx) * (X[j] - sx); sxy += q * (X[j] - sx) * (T[j] - sy); } if (!sxx) return null;
        p = { b: sxy / sxx }; p.a = sy - p.b * sx; for (j = lo; j <= hi; j++) { r = Math.abs(T[j] - p.a - p.b * X[j]) / .009; w[j - lo] = r > 5 ? 0 : W[j] / (1 + r * r); } }
      return p; }
    // ① 고른 곡: AI 박들이 처음부터 끝까지 한 줄 위에 있는가. 박 하나는 0.02초씩 튀어도 수백 박을 모으면 빠르기는 정확하다
    var X = [0]; for (k = 1; k < n; k++) X.push(X[k - 1] + Math.max(1, Math.round(gap[k - 1] / beat)));
    function fit(Y, V, sc) { var w = V.slice(), p = null; for (var it = 0; it < 15; it++) { var sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, j; for (j = 0; j < n; j++) { sw += w[j]; sx += w[j] * X[j]; sy += w[j] * Y[j]; }
        if (!(sw > 0)) return p; sx /= sw; sy /= sw; for (j = 0; j < n; j++) { sxx += w[j] * (X[j] - sx) * (X[j] - sx); sxy += w[j] * (X[j] - sx) * (Y[j] - sy); } if (!sxx) return p; p = { b: sxy / sxx }; p.a = sy - p.b * sx;
        for (j = 0; j < n; j++) { var r = (Y[j] - p.a - p.b * X[j]) / sc; w[j] = V[j] / (1 + r * r); } } return p; }
    var ones = B.map(function () { return 1; }), P = fit(B, ones, .012), even = !!P && n >= 48, out = B.slice(), i2;
    if (even) { var all = B.map(function (t, q) { return Math.abs(t - P.a - P.b * X[q]); }); if (med(all) > .014) even = false;
      for (k = 0; k + 12 <= n && even; k += 12) { var e1 = []; for (i2 = k; i2 < Math.min(n, k + 24); i2++) e1.push(B[i2] - P.a - P.b * X[i2]); if (Math.abs(med(e1)) > .024) even = false; } }
    if (even) { // 줄의 자리: AI 시각은 0.02초 칸의 한쪽으로 치우친다. 모든 박의 소리를 겹쳐 평균 내면 노래·기타는 흩어지고 타격만 남는다(±0.036초 안)
      var acc = new Float64Array(25), used = 0, tot = 0, bi = -1, bv = 0, u;
      for (k = 0; k < n; k++) { var q0 = (P.a + P.b * X[k]) / .003; if (q0 < 20 || q0 > F - 20) continue; used++;
        for (u = -12; u <= 12; u++) { var p0 = Math.floor(q0 + u), fr = q0 + u - p0; acc[u + 12] += Math.min(3, hi1[p0]) * (1 - fr) + Math.min(3, hi1[p0 + 1]) * fr; } }
      for (u = 1; u < 24; u++) { var v = (acc[u - 1] + acc[u] * 2 + acc[u + 1]) / 4; tot += acc[u]; if (v > bv) { bv = v; bi = u; } }
      if (used >= 40 && bi > 1 && bi < 23 && bv > used * .12 && bv > tot / 23 * 1.35) { var sw2 = 0, su = 0, fl = tot / 23; for (u = Math.max(0, bi - 2); u <= Math.min(24, bi + 2); u++) { var g2 = Math.max(0, acc[u] - fl); sw2 += g2; su += g2 * (u - 12); } if (sw2) P = { a: P.a + su / sw2 * .003, b: P.b }; } }
    // 줄 위(0.01초 안)에 올라온 소리의 비율. 우연히 난 소리에 끌려가지 않게 한다
    function share(p, X, lo, hi) { var a = 0, c = 0; for (var j = lo; j <= hi; j++) if (W[j]) { c++; if (Math.abs(T[j] - p.a - p.b * X[j]) < .01) a++; } return { n: a, r: c ? a / c : 0 }; }
    if (even) for (k = 0; k < n; k++) out[k] = P.a + P.b * X[k];
    // ② 빠르기가 바뀌는 곡: 둘레 10박
    else { var I = []; for (k = 0; k < n; k++) I.push(k); for (k = 0; k < n; k++) { var lo = k, hi = k; while (hi - lo < 10) { var L = lo > 0 && Math.abs(gap[lo - 1] - beat) < beat * .25, R = hi < n - 1 && Math.abs(gap[hi] - beat) < beat * .25; if (!L && !R) break; if (R && (hi - k <= k - lo || !L)) hi++; else lo--; }
        var Q = hi - lo >= 6 ? line(I, lo, hi) : null; if (!Q) continue; var sq = share(Q, I, lo, hi); if (sq.n >= 6 && sq.r >= .7) out[k] = Q.a + Q.b * k; } }
    var moved = 0; for (k = 0; k < n; k++) { if (!(Math.abs(out[k] - B[k]) <= (even ? .06 : .03))) { if (even) return D; out[k] = B[k]; } if (Math.abs(out[k] - B[k]) > .002) moved++; }
    for (k = 1; k < n; k++) if (!(out[k] > out[k - 1] + beat * .3)) return D;
    var rd = function (v) { return Math.round(v * 1000) / 1000; }, j = 0;
    var downs = D.downs.map(function (t) { while (j < n - 1 && Math.abs(B[j + 1] - t) <= Math.abs(B[j] - t)) j++; return Math.abs(B[j] - t) < .05 ? rd(out[j]) : t; });
    return Object.assign({}, D, { beats: out.map(rd), downs: downs, v: 2, even: even ? 1 : 0, line: even ? [Math.round(P.a * 1e5) / 1e5, Math.round(P.b * 1e7) / 1e7] : undefined, moved: moved });
  }
  return { run: run, sharpen: sharpen, stop: stop, VERSION: VERSION, SR: SR, MODELS: MODELS };
})(window);
