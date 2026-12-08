/* 수호의 프로그램 리스트 — 가사 강제 정렬 엔진 (AlignEngine)
 *
 * 가사를 이미 알 때(받아 적은 뒤 고친 가사, 붙여 넣은 LRC) 그 가사의 글자마다 「언제 부르는지」를 보컬 소리에서 잰다.
 * 1번 뷰어의 「🎤 가사 자동 맞추기」가 받아 적기 뒤와 「맞추기」 때 쓴다 (2026-12-09 수호: 가사 싱크 개선 6번 「6번 하자」).
 *   <script src="align.js?v=1"></script>   →   window.AlignEngine
 *
 * 구성
 *   align-core.js    한글 → 로마자, CTC 비터비 줄 세우기(글자마다 시각) — node 에서도 시험(파이썬 기준과 같은 값)
 *   align-worker.js  신경망 실행(화면이 멈추지 않게 따로 돎), 실행 부품은 음원 분리기와 같은 stems-ort/(CPU)
 *   모델 창고 R2      Cloudflare R2 버킷 sooho-models 의 whisper/mms-fa.json + mms-fa.00~13.bin (gzip 이진 조각 24MB씩, 원래 356MB int8 ONNX)
 *                    MMS-300M forced aligner (MahmoudAshraf/mms-300m-1130-forced-aligner, CC-BY-NC-4.0 — 개인용으로만)
 *                    공유 서버(sooho-sound)의 /m/<이름> 으로 읽는다. Claude 안에서는 커넥터로 4MB씩, 밖에서는 주소로 바로.
 * 한 번 받으면 이 기기 보관함(IndexedDB 'sooho-align')에 두고 다시 받지 않는다.
 */
(function (root) {
  'use strict';
  var VERSION = '1.0.0';
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; if (s) return s.slice(0, s.lastIndexOf('/') + 1); } catch (e) { /* 무시 */ } return ''; })();
  var R2 = 'https://sooho-sound.hotuni.workers.dev/m/';
  var MCP_NAME = 'sooho-sound', MCP_PIECE = 4 * 1024 * 1024, MCP_PAR = 3;
  var SIZE = 356335837;   // 모델 원래 크기(바이트) — 다 받았는지 확인용

  /* ---------- 보관함 ---------- */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      try { var rq = indexedDB.open('sooho-align', 1); rq.onupgradeneeded = function () { if (!rq.result.objectStoreNames.contains('kv')) rq.result.createObjectStore('kv'); }; rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error || new Error('보관함을 열 수 없어요')); }; } catch (e) { rej(e); }
    });
    dbP.catch(function () { dbP = null; });
    return dbP;
  }
  function idb(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction('kv', mode), out; try { out = fn(t.objectStore('kv')); } catch (e) { rej(e); return; } t.oncomplete = function () { res(out && 'result' in out ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error || new Error('보관함 오류')); }; }); }); }
  var idbGet = function (k) { return idb('readonly', function (s) { return s.get(k); }); };
  var idbPut = function (k, v) { return idb('readwrite', function (s) { s.put(v, k); }); };
  var idbDel = function (k) { return idb('readwrite', function (s) { s.delete(k); }); };

  async function gunzip(chunks) {
    if (!root.DecompressionStream) throw new Error('이 브라우저는 압축 풀기를 지원하지 않아요. 크롬·엣지 최신판에서 열어 주세요.');
    return new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  function unB64(b) { var s = atob(String(b || '')), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  var inClaude = function () { return !!(root.claude && typeof root.claude.use === 'function'); };

  /* ---------- R2 (공유 서버 /m/) ---------- */
  var mcpNs = null;
  async function mcpGet(name, off, len) {
    if (!mcpNs) {
      mcpNs = root.__alignTestMcp || await root.claude.use('mcp');   // __alignTestMcp: 시험에서 가짜 커넥터를 넣는 자리
      try { var P = await root.claude.use('permissions'); if (P && P.request) { var st = P.state ? await Promise.resolve(P.state('mcp:' + MCP_NAME)).catch(function () { return ''; }) : ''; if (st !== 'granted') await Promise.resolve(P.request(['mcp:' + MCP_NAME])).catch(function () { return null; }); } } catch (e) { /* 첫 호출이 묻는다 */ }
    }
    if (!mcpNs) throw new Error('커넥터를 쓸 수 없어요');
    var args = { method: 'GET', path: '/m/' + name }; if (off != null) { args.offset = off; args.length = len; }
    var r = null;
    for (var t = 0; t < 3; t++) {
      try { r = await mcpNs.callTool(MCP_NAME, 'request', args, { cache: false }); if (r && r.payload && typeof r.payload.status === 'number') break; }
      catch (e) { if (t === 2 || (e && e.retryable === false)) throw e; }
      await new Promise(function (res) { setTimeout(res, 1200 * (t + 1)); });
    }
    var p = r && r.payload;
    if (!p || p.status !== 200) throw new Error('모델 창고에서 받지 못했어요 (' + (p ? p.status : '응답 없음') + ')');
    return p;
  }
  async function mcpPart(name, onBytes) {
    var first = await mcpGet(name, 0, MCP_PIECE), total = first.total, out = new Uint8Array(total), b0 = unB64(first.body);
    out.set(b0, 0); if (onBytes) onBytes(b0.length);
    var offs = []; for (var o = b0.length; o < total; o += MCP_PIECE) offs.push(o);
    var next = 0;
    async function lane() { while (next < offs.length) { var off = offs[next++], p = await mcpGet(name, off, Math.min(MCP_PIECE, total - off)), b = unB64(p.body); if (!b.length) throw new Error('모델 조각이 비어 있어요'); out.set(b, off); if (onBytes) onBytes(b.length); } }
    var lanes = []; for (var k = 0; k < MCP_PAR; k++) lanes.push(lane());
    await Promise.all(lanes);
    return out;
  }
  var partName = function (i) { return 'mms-fa.' + (i < 10 ? '0' : '') + i + '.bin'; };
  async function listing() {
    if (inClaude()) { var p = await mcpGet('mms-fa.json'); return JSON.parse(new TextDecoder().decode(unB64(p.body))); }
    var r = await fetch(R2 + 'mms-fa.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('정렬 모델 목록을 받지 못했어요 (' + r.status + ')'); return r.json();
  }
  async function cached() { try { var b = await idbGet('model'); return b && b.size === SIZE ? b : null; } catch (e) { return null; } }
  async function status() { return { cached: !!(await cached()), download: 318914196 }; }
  async function modelBytes(onStatus) {
    var b = await cached();
    if (b) { if (onStatus) onStatus('글자 시각 모델을 불러오는 중… (기기에 저장된 것)', 0.5); return b.arrayBuffer(); }
    var L = await listing(), n = typeof L.parts === 'number' ? L.parts : (L.parts || []).length, names = [];
    for (var i = 0; i < n; i++) names.push(Array.isArray(L.parts) ? L.parts[i] : partName(i));
    var all = L.gzip || 318914196, got = 0, t0 = Date.now();
    var tick = function (k) { got += k; if (!onStatus) return; var sec = (Date.now() - t0) / 1000, left = got > 0 ? Math.round(sec * (all - got) / got) : 0;
      onStatus('글자 시각 모델을 받는 중… ' + Math.round(got / all * 100) + '% (약 ' + Math.round(all / 1048576) + 'MB, 처음 한 번만' + (got > 8e6 ? ' — 남은 시간 약 ' + (left > 90 ? Math.round(left / 60) + '분' : left + '초') : '') + ')', got / all * 0.85); };
    var chunks = [];
    for (var j = 0; j < names.length; j++) {
      if (inClaude()) chunks.push(await mcpPart(names[j], tick));
      else { var r = await fetch(R2 + names[j]); if (!r.ok) throw new Error('모델 조각을 받지 못했어요 (' + r.status + ')'); var u = new Uint8Array(await r.arrayBuffer()); tick(u.length); chunks.push(u); }
    }
    if (onStatus) onStatus('글자 시각 모델을 푸는 중…', 0.87);
    var buf = await gunzip(chunks); chunks = null;
    if (buf.byteLength !== SIZE) throw new Error('받은 모델 크기가 달라요. 다시 시도해 주세요.');
    try { await idbPut('model', new Blob([buf])); } catch (x) { console.warn('글자 시각 모델을 기기에 저장하지 못했어요(다음에 다시 받습니다)', x); }
    return buf;
  }
  async function forget() { stop(); await idbDel('model'); }

  /* ---------- 일꾼 ---------- */
  var W = { w: null, ready: null, job: null };
  function stop() { try { if (W.w) W.w.terminate(); } catch (e) { /* 무시 */ } W.w = null; W.ready = null; if (W.job) { var j = W.job; W.job = null; j.reject(Object.assign(new Error('멈췄어요'), { code: 'cancelled' })); } }
  function loadScript(url) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = url; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('불러오지 못했어요: ' + url)); }; document.head.appendChild(s); }); }
  async function inlineRunner() {
    if (!root.AlignRunner) await loadScript(BASE + 'align-worker.js?v=' + VERSION);
    var fake = { inline: true, onmessage: null, onerror: null, terminate: function () {}, postMessage: function (m) { root.AlignRunner.handle(m, function (msg) { setTimeout(function () { if (fake.onmessage) fake.onmessage({ data: msg }); }, 0); }); } };
    return fake;
  }
  function makeRunner() {
    return new Promise(function (res) {
      var w = null, done = false, fall = function () { if (done) return; done = true; try { if (w) w.terminate(); } catch (e) { /* 무시 */ } res(inlineRunner()); };
      try { w = new Worker(BASE + 'align-worker.js?v=' + VERSION); } catch (e) { return fall(); }
      var timer = setTimeout(fall, 8000);
      w.onerror = function () { clearTimeout(timer); fall(); };
      w.onmessage = function (e) { if (done || !e.data || e.data.type !== 'hello') return; done = true; clearTimeout(timer); res(w); };
      w.postMessage({ type: 'hello' });
    });
  }
  async function packedWasm() {
    if (root.StemEngine && root.StemEngine.loadPacked) return (await root.StemEngine.loadPacked(BASE + 'stems-ort/', 'ort-wasm')).buffer;
    var m = await (await fetch(BASE + 'stems-ort/ort-wasm.json')).json(), parts = [];
    for (var i = 0; i < m.parts.length; i++) { var t = await (await fetch(BASE + 'stems-ort/' + m.parts[i])).text(); parts.push(unB64(t.replace(/\s+/g, ''))); }
    return gunzip(parts);
  }
  function prepare(opt) {
    opt = opt || {};
    if (W.ready) return W.ready;
    var onStatus = opt.onStatus || function () {};
    W.ready = (async function () {
      var model = await modelBytes(onStatus);
      onStatus('신경망 실행 부품을 준비하는 중…', 0.9);
      var wasm = await packedWasm();
      onStatus('글자 시각 신경망을 올리는 중…', 0.94);
      var w = await makeRunner(); W.w = w;
      var info = await new Promise(function (res, rej) {
        w.onerror = function (e) { rej(new Error('정렬 일꾼을 시작하지 못했어요: ' + (e.message || ''))); };
        w.onmessage = function (e) { var m = e.data || {}; if (m.type === 'ready') res(m); else if (m.type === 'error') rej(new Error(m.message)); };
        w.postMessage({ type: 'init', model: model, wasm: wasm, base: BASE, ver: VERSION }, [model, wasm]);
      });
      w.onmessage = onMsg; w.onerror = function (e) { if (W.job) { var j = W.job; W.job = null; j.reject(new Error('맞추는 중 오류: ' + (e.message || ''))); } };
      return info;
    })();
    W.ready.catch(function () { W.ready = null; try { if (W.w) W.w.terminate(); } catch (e) { /* 무시 */ } W.w = null; });
    return W.ready;
  }
  function onMsg(e) {
    var m = e.data || {}, j = W.job; if (!j || (m.id != null && m.id !== j.id)) return;
    if (m.type === 'progress') { if (j.onProgress) j.onProgress(m); }
    else if (m.type === 'done') { W.job = null; j.resolve(m); }
    else if (m.type === 'error') { W.job = null; j.reject(Object.assign(new Error(m.cancelled ? '멈췄어요' : m.message), { code: m.cancelled ? 'cancelled' : 'error' })); }
  }
  function to16k(mono, sr) {
    if (sr === 16000) return new Float32Array(mono);
    var r = sr / 16000, n = Math.floor(mono.length / r), out = new Float32Array(n), w = Math.max(1, Math.round(r));
    for (var i = 0; i < n; i++) { var c = i * r, a = Math.max(0, Math.floor(c - w / 2)), b = Math.min(mono.length, Math.floor(c + w / 2) + 1), s = 0; for (var k = a; k < b; k++) s += mono[k]; out[i] = s / (b - a); }
    return out;
  }
  var jobId = 0;
  /* 줄마다 맞추기. lines: [{ t0, t1, text }] (초) → 줄마다 [{ w, text, t, e, conf }] 또는 null(못 맞춤) */
  async function align(mono, sr, lines, opt) {
    opt = opt || {};
    if (W.job) throw new Error('이미 맞추는 중이에요.');
    await prepare({ onStatus: opt.onStatus });
    var x = to16k(mono, sr);
    var r = await new Promise(function (resolve, reject) {
      var id = ++jobId; W.job = { id: id, resolve: resolve, reject: reject, onProgress: opt.onProgress };
      W.w.postMessage({ type: 'run', id: id, audio: x.buffer, lines: lines }, [x.buffer]);
    });
    return r;
  }
  function cancel() { if (W.w && W.job) W.w.postMessage({ type: 'cancel' }); }

  root.AlignEngine = { VERSION: VERSION, status: status, prepare: prepare, align: align, cancel: cancel, forget: forget, stop: stop, busy: function () { return !!W.job; } };
})(typeof self !== 'undefined' ? self : this);
