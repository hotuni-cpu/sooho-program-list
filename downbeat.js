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
  return { run: run, stop: stop, VERSION: VERSION, SR: SR, MODELS: MODELS };
})(window);
