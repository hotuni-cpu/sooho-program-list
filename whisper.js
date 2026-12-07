/* 수호의 프로그램 리스트 — 보컬 받아적기 엔진 (WhisperEngine)
 *
 * 노래의 보컬 소리를 듣고 가사를 시간과 함께 받아 적는다(LRC). 1번 뷰어의 「🎤 가사 자동 맞추기 → 🎧 보컬 받아적기」가 쓴다.
 *   <script src="whisper.js?v=1"></script>   →   window.WhisperEngine
 *
 * 구성
 *   whisper-core.js    소리 → 멜 스펙트럼, 글자 풀기(시간표 규칙), 보컬 구간 찾기, 헛말 거르기
 *   whisper-worker.js  신경망 실행(화면이 멈추지 않게 따로 돎), 실행 부품은 음원 분리기와 같은 stems-ort/
 *   whisper-model/     Whisper large-v3-turbo q4 (MIT) — gzip 이진 조각(깃허브 페이지용)
 *   whisper-assets.json (아티팩트에만) claude.ai 아티팩트 보관함에 올린 글 조각(gzip+base64)의 번호 목록 — R2 로 옮긴 뒤 지울 예정
 *   모델 창고 R2      Cloudflare R2 버킷 sooho-models 의 whisper/ (gzip 이진 조각 90MB씩: wt-enc 4개·wt-dec 3개 + 목록 json, tokenizer, generation_config)
 *                    공유 서버(sooho-sound)의 /m/<이름> 으로 읽는다. 2026-12-08 수호: 「r2를 당장 시작하자」
 *                    (아티팩트 프로그램 파일은 256MB·보관함은 1GB 까지라 536MB 모델을 둘 곳이 없었다)
 *
 * 모델을 구하는 순서: ① 이 기기 보관함(IndexedDB 'sooho-whisper')
 *   ② R2 — Claude 안(아티팩트)에서는 커넥터 sooho-sound 로 4MB씩, 밖(깃허브 페이지 등)에서는 /m/ 주소로 바로
 *   ③ 아티팩트 보관함(whisper-assets.json) ④ 프로그램 폴더 whisper-model/ ⑤ 깃허브 페이지 주소. 한 번 받으면 기기에 저장해 다시 받지 않는다.
 */
(function (root) {
  'use strict';
  var VERSION = '1.7.0';   // 1.7.0 (2026-12-08): 모델을 R2(sooho-sound /m/)에서   // 1.2.0: 쉬었다 부르는 낱말은 목소리가 다시 나오는 곳을 시작으로   // 1.1.0 (2026-12-06): 낱말마다 시작 시각(segs[].words = [[초, 낱말], …])
  var GH = 'https://hotuni-cpu.github.io/sooho-program-list/';
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; if (s) return s.slice(0, s.lastIndexOf('/') + 1); } catch (e) { /* 무시 */ } return ''; })();
  var R2 = 'https://sooho-sound.hotuni.workers.dev/m/';   // 모델 창고 (공유 서버가 R2 에서 읽어 줌)
  var MCP_NAME = 'sooho-sound', MCP_PIECE = 4 * 1024 * 1024, MCP_PAR = 3;   // 커넥터로 한 번에 4MB, 동시에 3개
  var SIZES = { enc: 424942775, dec: 334147222 };   // 원래 크기(바이트) — 다 받았는지 확인용, whisper-model/*.json 의 bytes 와 같다

  /* ---------- 보관함(IndexedDB) ---------- */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      try { var rq = indexedDB.open('sooho-whisper', 1); rq.onupgradeneeded = function () { if (!rq.result.objectStoreNames.contains('kv')) rq.result.createObjectStore('kv'); }; rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error || new Error('보관함을 열 수 없어요')); }; } catch (e) { rej(e); }
    });
    dbP.catch(function () { dbP = null; });
    return dbP;
  }
  function idb(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction('kv', mode), out; try { out = fn(t.objectStore('kv')); } catch (e) { rej(e); return; } t.oncomplete = function () { res(out && 'result' in out ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error || new Error('보관함 오류')); }; }); }); }
  function idbGet(k) { return idb('readonly', function (s) { return s.get(k); }); }
  function idbPut(k, v) { return idb('readwrite', function (s) { s.put(v, k); }); }
  function idbDel(k) { return idb('readwrite', function (s) { s.delete(k); }); }

  /* ---------- 조각 풀기 ---------- */
  var B64 = (function () { var t = new Uint8Array(128), c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (var i = 0; i < 64; i++) t[c.charCodeAt(i)] = i; return t; })();
  function b64bytes(src) {
    var n = src.length; while (n > 0 && (src[n - 1] === 61 || src[n - 1] === 10 || src[n - 1] === 13 || src[n - 1] === 32)) n--;
    var full = Math.floor(n / 4), rem = n % 4, out = new Uint8Array(full * 3 + (rem === 3 ? 2 : rem === 2 ? 1 : 0)), o = 0, i = 0;
    for (var k = 0; k < full; k++, i += 4) { var v = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6) | B64[src[i + 3]]; out[o++] = v >> 16; out[o++] = (v >> 8) & 255; out[o++] = v & 255; }
    if (rem === 3) { var v3 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12) | (B64[src[i + 2]] << 6); out[o++] = v3 >> 16; out[o++] = (v3 >> 8) & 255; }
    else if (rem === 2) { var v2 = (B64[src[i]] << 18) | (B64[src[i + 1]] << 12); out[o++] = v2 >> 16; }
    return out;
  }
  async function gunzip(chunks) {
    if (!root.DecompressionStream) throw new Error('이 브라우저는 압축 풀기를 지원하지 않아요. 크롬·엣지 최신판에서 열어 주세요.');
    return new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  // urls: 조각 주소들, b64: 글 조각이면 true. onPart(i, n)
  async function fetchParts(urls, b64, onPart) {
    var chunks = [];
    for (var i = 0; i < urls.length; i++) {
      var r = await fetch(urls[i]); if (!r.ok) throw new Error('조각을 받지 못했어요 (' + r.status + ')');
      var u = new Uint8Array(await r.arrayBuffer()); chunks.push(b64 ? b64bytes(u) : u);
      if (onPart) onPart(i + 1, urls.length);
    }
    return gunzip(chunks);
  }
  async function getJson(url) { try { var r = await fetch(url, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch (e) { return null; } }

  /* 모델이 어디 있는지 찾는다 → { kind:'asset'|'dir', ... } 또는 null */
  var SRC = null;
  async function findSource() {
    if (SRC) return SRC;
    var r = await findR2(); if (r) return (SRC = r);
    var a = await getJson(BASE + 'whisper-assets.json');   // 아티팩트에만 있는 목록
    if (a && a.enc && a.dec) return (SRC = { kind: 'asset', ids: a });
    return findDirs();
  }

  /* ---------- R2 (공유 서버 /m/) ---------- */
  var inClaude = function () { return !!(root.claude && typeof root.claude.use === 'function'); };
  var mcpNs = null;
  async function mcpGet(name, off, len) {
    if (!mcpNs) {
      mcpNs = root.__whisperTestMcp || await root.claude.use('mcp');   // __whisperTestMcp: 시험에서 가짜 커넥터를 넣는 자리
      try { var P = await root.claude.use('permissions'); if (P && P.request) { var st = P.state ? await Promise.resolve(P.state('mcp:' + MCP_NAME)).catch(function () { return ''; }) : ''; if (st !== 'granted') await Promise.resolve(P.request(['mcp:' + MCP_NAME])).catch(function () { return null; }); } } catch (e) { /* 첫 호출이 묻는다 */ }
    }
    if (!mcpNs) throw new Error('커넥터를 쓸 수 없어요');
    var args = { method: 'GET', path: '/m/' + name }; if (off != null) { args.offset = off; args.length = len; }
    var r = null;
    for (var t = 0; t < 3; t++) {   // 잠깐 끊겨도 두 번 더
      try { r = await mcpNs.callTool(MCP_NAME, 'request', args, { cache: false }); if (r && r.payload && typeof r.payload.status === 'number') break; }
      catch (e) { if (t === 2 || (e && e.retryable === false)) throw e; }
      await new Promise(function (res) { setTimeout(res, 1200 * (t + 1)); });
    }
    var p = r && r.payload;
    if (!p || p.status !== 200) throw new Error('모델 창고에서 받지 못했어요 (' + (p ? p.status : '응답 없음') + ')');
    return p;
  }
  function unB64(b) { var s = atob(String(b || '')), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  async function mcpJson(name) { var p = await mcpGet(name); return JSON.parse(new TextDecoder().decode(unB64(p.body))); }
  async function mcpText(name) { var p = await mcpGet(name); return new TextDecoder().decode(unB64(p.body)); }
  async function findR2() {
    try {
      if (inClaude()) {
        var e = await mcpJson('wt-enc.json'), d = await mcpJson('wt-dec.json');
        if (e && d && e.parts && d.parts) return { kind: 'r2mcp', enc: e, dec: d };
      } else {
        var e2 = await getJson(R2 + 'wt-enc.json'), d2 = e2 && await getJson(R2 + 'wt-dec.json');
        if (e2 && d2 && e2.parts && d2.parts) return { kind: 'dir', dir: R2, enc: e2, dec: d2 };
      }
    } catch (x) { console.warn('모델 창고(R2)를 쓸 수 없어 다른 곳에서 받아요', x); }
    return null;
  }
  // 커넥터로 조각 파일 하나를 4MB씩 받는다. sizes: 조각 파일 크기(모르면 첫 응답의 total)
  async function mcpPart(name, onBytes) {
    var first = await mcpGet(name, 0, MCP_PIECE), total = first.total, out = new Uint8Array(total), b0 = unB64(first.body);
    out.set(b0, 0); if (onBytes) onBytes(b0.length);
    var offs = []; for (var o = b0.length; o < total; o += MCP_PIECE) offs.push(o);
    var next = 0;
    async function lane() {
      while (next < offs.length) {
        var off = offs[next++], p = await mcpGet(name, off, Math.min(MCP_PIECE, total - off)), b = unB64(p.body);
        if (!b.length) throw new Error('모델 조각이 비어 있어요');
        out.set(b, off); if (onBytes) onBytes(b.length);
      }
    }
    var lanes = []; for (var k = 0; k < MCP_PAR; k++) lanes.push(lane());
    await Promise.all(lanes);
    return out;
  }
  async function fromR2mcp(s, onStatus) {
    var all = s.enc.gzip + s.dec.gzip, got = 0, t0 = Date.now();
    var tick = function (n) {
      got += n; if (!onStatus) return;
      var sec = (Date.now() - t0) / 1000, left = got > 0 ? Math.round(sec * (all - got) / got) : 0;
      onStatus('받아적기 모델을 받는 중… ' + Math.round(got / all * 100) + '% (약 ' + Math.round(all / 1048576) + 'MB, 처음 한 번만' + (got > 8e6 ? ' — 남은 시간 약 ' + (left > 90 ? Math.round(left / 60) + '분' : left + '초') : '') + ')', got / all * 0.85);
    };
    var enc = [], dec = [];
    for (var i = 0; i < s.enc.parts.length; i++) enc.push(await mcpPart(s.enc.parts[i], tick));
    for (var j = 0; j < s.dec.parts.length; j++) dec.push(await mcpPart(s.dec.parts[j], tick));
    if (onStatus) onStatus('받아적기 모델을 푸는 중…', 0.86);
    var encB = await gunzip(enc); enc = null;
    var decB = await gunzip(dec); dec = null;
    var tk = await mcpText('tokenizer.json'), gc = await mcpText('generation_config.json');
    return saveFiles(encB, decB, tk, gc);
  }
  async function findDirs() {
    var dirs = [BASE + 'whisper-model/', GH + 'whisper-model/'];
    for (var i = 0; i < dirs.length; i++) {
      var e1 = await getJson(dirs[i] + 'wt-enc.json'), d1 = e1 && await getJson(dirs[i] + 'wt-dec.json');
      if (e1 && d1) return (SRC = { kind: 'dir', dir: dirs[i], enc: e1, dec: d1 });
    }
    return null;
  }
  async function status() {
    var out = { cached: false, source: '', download: 0 };
    try { var e = await idbGet('enc'), d = await idbGet('dec'); out.cached = !!(e && d && e.size === SIZES.enc && d.size === SIZES.dec); } catch (x) { /* 무시 */ }
    if (!out.cached) { var s = await findSource(); out.source = s ? s.kind : ''; out.download = s ? (s.kind === 'asset' ? 675e6 : s.enc && s.enc.gzip ? s.enc.gzip + s.dec.gzip : 506e6) : 0; }
    return out;
  }
  async function modelFiles(onStatus) {
    var e = null, d = null, tk = null, gc = null;
    try { e = await idbGet('enc'); d = await idbGet('dec'); tk = await idbGet('tokenizer'); gc = await idbGet('gencfg'); } catch (x) { /* 무시 */ }
    if (e && d && tk && e.size === SIZES.enc && d.size === SIZES.dec) {
      if (onStatus) onStatus('받아적기 모델을 불러오는 중… (기기에 저장된 것)', 0.5);
      return { enc: await e.arrayBuffer(), dec: await d.arrayBuffer(), tokenizer: tk, gencfg: gc || '{}' };
    }
    var s = await findSource();
    if (!s) throw new Error('받아적기 모델을 찾지 못했어요. 인터넷 연결을 확인해 주세요.');
    var total = s.kind === 'asset' ? s.ids.enc.length + s.ids.dec.length : s.enc.parts.length + s.dec.parts.length, got = 0;
    var tick = function () { got++; if (onStatus) onStatus('받아적기 모델을 받는 중… ' + Math.round(got / total * 100) + '% (약 ' + (s.kind === 'asset' ? 675 : s.enc && s.enc.gzip ? Math.round((s.enc.gzip + s.dec.gzip) / 1048576) : 506) + 'MB, 처음 한 번만 — 몇 분 걸려요)', got / total * 0.85); };
    if (onStatus) onStatus('받아적기 모델을 받는 중… 0% (처음 한 번만)', 0);
    var encB, decB;
    if (s.kind === 'r2mcp') {
      try { return await fromR2mcp(s, onStatus); }
      catch (x) {
        console.warn('모델 창고(R2)에서 받지 못해 아티팩트 보관함에서 받아요', x); SRC = null; got = 0;
        var a2 = await getJson(BASE + 'whisper-assets.json');
        if (a2 && a2.enc && a2.dec) { s = SRC = { kind: 'asset', ids: a2 }; total = a2.enc.length + a2.dec.length; }
        else { s = await findDirs(); if (!s) throw x; total = s.enc.parts.length + s.dec.parts.length; }
      }
    }
    if (s.kind === 'asset') {
      try { return await fromAssets(s, tick); }
      catch (x) { console.warn('아티팩트 보관함에서 받지 못해 깃허브에서 받아요', x); SRC = null; got = 0; s = await findDirs(); if (!s) throw x; total = s.enc.parts.length + s.dec.parts.length; }
    }
    encB = await fetchParts(s.enc.parts.map(function (p) { return s.dir + p; }), s.enc.format !== 'gz', tick);
    decB = await fetchParts(s.dec.parts.map(function (p) { return s.dir + p; }), s.dec.format !== 'gz', tick);
    tk = await (await fetch(s.dir + 'tokenizer.json')).text(); gc = await (await fetch(s.dir + 'generation_config.json')).text();
    return saveFiles(encB, decB, tk, gc);
  }
  async function fromAssets(s, tick) {
    var u = function (id) { return '/_blob/' + id; };
    var encB = await fetchParts(s.ids.enc.map(u), true, tick), decB = await fetchParts(s.ids.dec.map(u), true, tick);
    var tk = await (await fetch(u(s.ids.tokenizer))).text(), gc = await (await fetch(u(s.ids.gencfg))).text();
    return saveFiles(encB, decB, tk, gc);
  }
  async function saveFiles(encB, decB, tk, gc) {
    if (encB.byteLength !== SIZES.enc || decB.byteLength !== SIZES.dec) throw new Error('받은 모델 크기가 달라요. 다시 시도해 주세요.');
    try { await idbPut('enc', new Blob([encB])); await idbPut('dec', new Blob([decB])); await idbPut('tokenizer', tk); await idbPut('gencfg', gc); }
    catch (x) { console.warn('받아적기 모델을 기기에 저장하지 못했어요(다음에 다시 받습니다)', x); }
    return { enc: encB, dec: decB, tokenizer: tk, gencfg: gc };
  }
  async function forget() { stop(); await idbDel('enc'); await idbDel('dec'); await idbDel('tokenizer'); await idbDel('gencfg'); }

  /* ---------- 일꾼 ---------- */
  var W = { w: null, ready: null, info: null, job: null, tk: null, gc: null };
  function stop() { try { if (W.w) W.w.terminate(); } catch (e) { /* 무시 */ } W.w = null; W.ready = null; W.info = null; if (W.job) { var j = W.job; W.job = null; j.reject(Object.assign(new Error('멈췄어요'), { code: 'cancelled' })); } }
  function loadScript(url) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = url; s.onload = function () { res(); }; s.onerror = function () { rej(new Error('불러오지 못했어요: ' + url)); }; document.head.appendChild(s); }); }
  async function inlineRunner() {
    if (!root.WhisperRunner) await loadScript(BASE + 'whisper-worker.js?v=' + VERSION);
    var fake = { inline: true, onmessage: null, onerror: null, terminate: function () {}, postMessage: function (m) { root.WhisperRunner.handle(m, function (msg) { setTimeout(function () { if (fake.onmessage) fake.onmessage({ data: msg }); }, 0); }); } };
    return fake;
  }
  function makeRunner() {
    return new Promise(function (res) {
      var w = null, done = false, fall = function () { if (done) return; done = true; try { if (w) w.terminate(); } catch (e) { /* 무시 */ } res(inlineRunner()); };
      try { w = new Worker(BASE + 'whisper-worker.js?v=' + VERSION); } catch (e) { return fall(); }
      var timer = setTimeout(fall, 8000);
      w.onerror = function () { clearTimeout(timer); fall(); };
      w.onmessage = function (e) { if (done || !e.data || e.data.type !== 'hello') return; done = true; clearTimeout(timer); res(w); };
      w.postMessage({ type: 'hello' });
    });
  }
  async function gpuAvailable() { try { if (!navigator.gpu) return false; return !!(await navigator.gpu.requestAdapter()); } catch (e) { return false; } }
  function packedWasm(gpu) {
    if (root.StemEngine && root.StemEngine.loadPacked) return root.StemEngine.loadPacked(BASE + 'stems-ort/', gpu ? 'ort-jsep' : 'ort-wasm').then(function (r) { return r.buffer; });
    return getJson(BASE + 'stems-ort/' + (gpu ? 'ort-jsep' : 'ort-wasm') + '.json').then(function (m) { return fetchParts(m.parts.map(function (p) { return BASE + 'stems-ort/' + p; }), true); });
  }
  function prepare(opt) {
    opt = opt || {};
    if (W.ready) return W.ready;
    var onStatus = opt.onStatus || function () {};
    W.ready = (async function () {
      var gpu = opt.device === 'cpu' ? false : await gpuAvailable();
      var f = await modelFiles(onStatus); W.tk = f.tokenizer; W.gc = f.gencfg;
      onStatus('신경망 실행 부품을 준비하는 중…', 0.88);
      var wasm = await packedWasm(gpu);
      onStatus('받아적기 신경망을 올리는 중… (' + (gpu ? '그래픽 가속' : 'CPU') + ', 1분쯤 걸릴 수 있어요)', 0.92);
      var w = await makeRunner(); W.w = w;
      var info = await new Promise(function (res, rej) {
        w.onerror = function (e) { rej(new Error('받아적기 일꾼을 시작하지 못했어요: ' + (e.message || ''))); };
        w.onmessage = function (e) { var m = e.data || {}; if (m.type === 'ready') res(m); else if (m.type === 'error') rej(new Error(m.message)); };
        w.postMessage({ type: 'init', enc: f.enc, dec: f.dec, wasm: wasm, gpu: gpu, base: BASE, ver: VERSION }, [f.enc, f.dec, wasm]);
      });
      w.onmessage = onMsg; w.onerror = function (e) { if (W.job) { var j = W.job; W.job = null; j.reject(new Error('받아적는 중 오류: ' + (e.message || ''))); } };
      W.info = info; return info;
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
  /* 16kHz 로 바꾸기 (mono: Float32Array, sr: 원래 표본율) */
  function to16k(mono, sr) {
    if (sr === 16000) return new Float32Array(mono);
    var r = sr / 16000, n = Math.floor(mono.length / r), out = new Float32Array(n), w = Math.max(1, Math.round(r));
    for (var i = 0; i < n; i++) { var c = i * r, a = Math.max(0, Math.floor(c - w / 2)), b = Math.min(mono.length, Math.floor(c + w / 2) + 1), s = 0; for (var k = a; k < b; k++) s += mono[k]; out[i] = s / (b - a); }   // 상자 평균으로 거른 뒤 솎기
    return out;
  }
  var jobId = 0;
  /* 받아적기. mono: Float32Array, sr: 표본율. opt: { lang:'ko'|'en', active, onStatus, onProgress } → { segs, lrc, ms, backend } */
  async function transcribe(mono, sr, opt) {
    opt = opt || {};
    if (W.job) throw new Error('이미 받아적는 중이에요. 끝난 뒤에 다시 해 주세요.');
    await prepare({ onStatus: opt.onStatus, device: opt.device });
    var x = to16k(mono, sr);
    var r = await new Promise(function (resolve, reject) {
      var id = ++jobId; W.job = { id: id, resolve: resolve, reject: reject, onProgress: opt.onProgress };
      W.w.postMessage({ type: 'run', id: id, audio: x.buffer, lang: opt.lang || 'ko', active: opt.active || null, tokenizer: W.tk, gencfg: W.gc }, [x.buffer]);
    });
    var core = root.WhisperCore;
    if (!core) { await loadScript(BASE + 'whisper-core.js?v=' + VERSION); core = root.WhisperCore; }
    r.lrc = core.toLrc(r.segs);
    return r;
  }
  function cancel() { if (W.w && W.job) W.w.postMessage({ type: 'cancel' }); }

  root.WhisperEngine = { VERSION: VERSION, status: status, prepare: prepare, transcribe: transcribe, cancel: cancel, forget: forget, stop: stop, busy: function () { return !!W.job; }, info: function () { return W.info; }, _model: modelFiles };   // _model: 시험용(모델 받기만)
})(typeof self !== 'undefined' ? self : this);
