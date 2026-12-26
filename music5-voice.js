/* 수호의 프로그램 리스트 — 5번 수호 뮤직의 Voice Studio (2026-12-27 수호: 「보이스 스튜디오를 내 그래픽 카드를 돌려서 한번 만들어줘」)
 * 노래의 보컬을 다른 목소리로 바꾼다. 음과 박자는 그대로다. 소리는 이 PC 밖으로 나가지 않는다.
 *   엔진   audio.cpp(Apache-2.0)의 Vulkan 판 + SoulX-Singer-SVC(Apache-2.0). PC 도우미(pchelper.js → sooho-helper.py)가 받고 실행한다
 *   목소리 본인, 허락받은 사람, 사용이 허락된 공개 녹음만. 등록할 때 확인을 받고 그 시각을 같이 적는다. 노래 목록의 보컬은 목소리로 등록할 수 없다
 *   보관   이 브라우저의 IndexedDB sooho-voice (voices: 목소리, takes: 바꾼 보컬). 원래 보컬은 건드리지 않는다
 * 화면은 music5.html 이 Music5Voice.view(도구) 로 부르고, 연습 화면은 Music5Voice.vocal(id) 로 바꾼 보컬을 받는다. 시험: tests/music5-voice.cjs */
(function (root) {
  'use strict';
  const SR = 44100, REL = 'v0.9.9';
  const PACK = { url: 'https://github.com/0xShug0/audio.cpp/releases/download/' + REL + '/audio-' + REL + '-bin-windows-x64-vulkan.zip', name: 'audio.zip', size: 92304926, sha: '5e85e515f4d0e61bc4ed531633ace5c424e9ff502e826f8a1d202cba3dd91d2b' };
  const MODEL = { url: 'https://huggingface.co/audio-cpp/SoulX-Singer-GGUF/resolve/main/SoulX-Singer-SVC-GGUF/soulx-singer-svc-q8_0.gguf', name: 'soulx-singer-svc-q8_0.gguf', size: 1593903776, sha: '1ed47055d338ddaadd7951fd8e19057fb9c367725c91e21b1b3761515db39bbb' };
  const SYS = 'C:\\Windows\\System32\\', wait = ms => new Promise(ok => setTimeout(ok, ms));

  /* ---------- 보관 ---------- */
  let dbP = null;
  const db = () => dbP || (dbP = new Promise((ok, no) => { const q = indexedDB.open('sooho-voice', 1); q.onupgradeneeded = () => { q.result.createObjectStore('voices', { keyPath: 'id' }); q.result.createObjectStore('takes', { keyPath: 'id' }); }; q.onsuccess = () => ok(q.result); q.onerror = () => { dbP = null; no(q.error); }; }));
  const tx = async (s, mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(s, mode), q = fn(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('저장하지 못했어요')); }); };
  const all = s => tx(s, 'readonly', o => o.getAll()), put = (s, v) => tx(s, 'readwrite', o => o.put(v)), del = (s, id) => tx(s, 'readwrite', o => o.delete(id)), one = (s, id) => tx(s, 'readonly', o => o.get(id));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- 소리 ---------- */
  const mono = a => { const n = a.left.length, m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = (a.left[i] + a.right[i]) / 2; return m; };
  const toPcm = m => { const o = new Int16Array(m.length); for (let i = 0; i < m.length; i++) o[i] = Math.round(Math.max(-1, Math.min(1, m[i])) * 32767); return o; };
  function wav(pcm) {   // 한 줄(모노) 16비트
    const b = new Uint8Array(44 + pcm.byteLength), d = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
    w(0, 'RIFF'); d.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, SR, true); d.setUint32(28, SR * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, pcm.byteLength, true);
    b.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 44); return b;
  }
  /* 노래하는 높이: 곡 전체에서 고르게 뽑은 짧은 조각마다 되풀이 간격을 재고 가운데 값을 쓴다(Hz, 못 재면 0) */
  function pitch(m) {
    const D = 4, r = SR / D, W = 700, lo = Math.floor(r / 900), hi = Math.ceil(r / 70), len = Math.floor(m.length / D) - W - hi, got = []; if (len < 1) return 0;
    const at = i => (m[i * D] + m[i * D + 1] + m[i * D + 2] + m[i * D + 3]) / 4, N = 400, x = new Float32Array(W + hi), P = []; let top = 0;
    for (let k = 0; k < N; k++) { const s = Math.floor(len * k / N); let e = 0; for (let i = 0; i < W; i += 4) { const v = at(s + i); e += v * v; } P.push([s, e]); if (e > top) top = e; }
    for (const [s, e0] of P) {
      if (e0 < top * 0.02 || e0 < 1e-4) continue; for (let i = 0; i < x.length; i++) x[i] = at(s + i);
      let a = 0; for (let i = 0; i < W; i++) a += x[i] * x[i]; let b = 0; for (let i = lo; i < lo + W; i++) b += x[i] * x[i]; const c = []; let best = 0;
      for (let L = lo; L < hi; L++) { let v = 0; for (let i = 0; i < W; i++) v += x[i] * x[i + L]; const q = v / Math.sqrt(a * b + 1e-9); c.push(q); if (q > best) best = q; b += x[L + W] * x[L + W] - x[L] * x[L]; }
      if (best < 0.75) continue; let j = 1; while (j < c.length - 1 && !(c[j] > best * 0.92 && c[j] >= c[j - 1] && c[j] >= c[j + 1])) j++; if (j < c.length - 1) got.push(r / (lo + j));
    }
    got.sort((a, b) => a - b); return got.length < 4 ? 0 : got[got.length >> 1];
  }
  // 반주와 어긋나지 않게 옥타브(12반음)로만 옮긴다. 자동: 고른 목소리의 높이에 가장 가까운 옥타브
  const octave = (song, voice) => song && voice ? Math.max(-1, Math.min(1, Math.round(Math.log2(voice / song)))) * 12 : 0;
  const far = (song, voice) => song && voice ? Math.abs(12 * Math.log2(voice / song) - octave(song, voice)) : 99;
  // 등록할 소리: 조용한 곳이 가장 적은 25초를 고른다
  function sample(m) {
    const hop = SR / 10, n = Math.floor(m.length / hop), e = new Float32Array(n); let top = 0; for (let k = 0; k < n; k++) { let s = 0; for (let i = 0; i < hop; i += 3) { const v = m[k * hop + i]; s += v * v; } e[k] = Math.sqrt(s / (hop / 3)); if (e[k] > top) top = e[k]; }
    if (top < 0.004) throw new Error('소리가 거의 들리지 않아요. 마이크나 파일을 확인하세요.'); const on = Array.from(e, v => v > top * 0.08 ? 1 : 0), W = Math.min(n, 250); let s = 0, best = -1, at = 0;
    for (let k = 0; k < n; k++) { s += on[k]; if (k >= W) s -= on[k - W]; if (k >= W - 1 && s > best) { best = s; at = k - W + 1; } }
    if (best < 50) throw new Error('노래하는 소리가 5초보다 짧아요. 30초쯤 넣어 주세요.'); return m.slice(at * hop, (at + W) * hop);
  }
  const rms = m => { let s = 0, n = 0; for (let i = 0; i < m.length; i += 3) { s += m[i] * m[i]; n++; } return n ? Math.sqrt(s / n) : 0; };

  /* ---------- PC 엔진 ---------- */
  const PC = { desk: null, dir: '', state: 'check', note: '', part: null, cp: null };   // state: check · off(도우미 꺼짐) · none(설치 전) · load(받는 중) · ready
  const addScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('불러오지 못했어요: ' + src)); document.head.append(s); });
  function run(exe, args) { return new Promise((ok, no) => { const p = PC.cp = PC.desk.childProcess.spawn(exe, args); let out = ''; const more = t => { out = (out + t).slice(-20000); }; p.stdout.on('data', more); p.stderr.on('data', more); p.on('error', e => { if (PC.cp === p) PC.cp = null; no(e); }); p.on('exit', code => { if (PC.cp === p) PC.cp = null; ok({ code, out }); }); }); }
  const file = n => PC.dir + '\\' + n;
  async function findDir() { const F = PC.desk.fs; try { if (await F.exists('D:\\AI\\AI data')) return 'D:\\AI\\AI data\\sooho-voice'; } catch (e) { /* D 드라이브 없음 */ } return await PC.desk.os.homedir() + '\\.sooho\\voice'; }
  let checking = null;
  function check() { return checking || (checking = (async () => {
    if (PC.state === 'load') return; if (!root.SoohoPC) await addScript('pchelper.js?v=5'); PC.desk = await root.SoohoPC.desktop(); if (!PC.desk) { PC.state = 'off'; return; }
    PC.dir = PC.dir || await findDir(); let ok = false; try { ok = await PC.desk.fs.exists(file('ready.json')) && JSON.parse(await PC.desk.fs.readFile(file('ready.json'), 'utf8')).id === PACK.sha + MODEL.sha && await PC.desk.fs.exists(file('bin\\audiocpp_cli.exe')) && (await PC.desk.fs.stat(file(MODEL.name))).size === MODEL.size; } catch (e) { ok = false; } PC.state = ok ? 'ready' : 'none';
  })().finally(() => { checking = null; })); }
  async function get(p, from, total, say) {
    const F = PC.desk.fs, part = file(p.name + '.part'), size = async f => { try { return (await F.stat(f)).size; } catch (e) { return 0; } }; if (await size(file(p.name)) === p.size) return;
    if (await size(part) > p.size) await F.rm(part, { force: true }); let on = true, code = 0, out = '';
    const watch = (async () => { while (on) { say((from + await size(part)) / total); await wait(1000); } })();
    try { if (await size(part) < p.size) ({ code, out } = await run(SYS + 'curl.exe', ['-L', '--fail', '--silent', '--show-error', '--retry', '3', '-C', '-', '-o', part, p.url])); } finally { on = false; } await watch;
    if (PC.stop) throw new Error('멈췄어요. 다시 누르면 이어서 받아요.'); if (code || await size(part) !== p.size) throw new Error('파일을 다 받지 못했어요. 다시 누르면 이어서 받아요. ' + out.trim().slice(-120));
    const h = await run(SYS + 'certutil.exe', ['-hashfile', part, 'SHA256']); if (!h.out.replace(/\s/g, '').toLowerCase().includes(p.sha)) { await F.rm(part, { force: true }); throw new Error('받은 파일이 온전하지 않아 지웠어요. 다시 눌러 주세요.'); }
    const m = await PC.desk.childProcess.exec('move /Y "' + part + '" "' + file(p.name) + '"'); if (m.code) throw new Error('받은 파일을 제자리에 두지 못했어요.');
  }
  async function install(say) {
    await check(); if (PC.state !== 'none') return; PC.state = 'load'; PC.stop = false; const F = PC.desk.fs, total = PACK.size + MODEL.size;
    try {
      await F.mkdir(file('bin')); await get(PACK, 0, total, say); const z = await run(SYS + 'tar.exe', ['-xf', file(PACK.name), '-C', file('bin')]); if (z.code || !await F.exists(file('bin\\audiocpp_cli.exe'))) throw new Error('프로그램을 풀지 못했어요. ' + z.out.trim().slice(-120));
      await get(MODEL, PACK.size, total, say); await F.rm(file(PACK.name), { force: true }); await F.writeFile(file('ready.json'), JSON.stringify({ id: PACK.sha + MODEL.sha }), 'utf8'); PC.state = 'ready';
    } catch (e) { PC.state = 'none'; throw e; }
  }
  function halt() { PC.stop = true; if (PC.cp) PC.cp.kill().catch(() => {}); }
  const why = t => /OutOfDeviceMemory|out of memory|failed to allocate|bad_alloc/i.test(t) ? '그래픽카드 메모리가 모자라요. 게임이나 영상 프로그램을 닫고 다시 해 주세요.' : /no voiced|requires voiced/i.test(t) ? '이 노래의 보컬에서 음을 찾지 못했어요.' : /vulkan.*(not|fail|unavail)|no.*device/i.test(t) ? '그래픽카드를 쓰지 못했어요. 그래픽카드 드라이버를 새로 받아 주세요.' : '바꾸지 못했어요. ' + t.trim().split('\n').pop().slice(-160);
  // 보컬(모노)과 목소리(모노) → 바뀐 보컬(모노, 같은 길이). 크기는 키우지 않고, 원래 보컬보다 크면 줄이기만 한다
  async function convert(E, src, voice, shift) {
    const F = PC.desk.fs, id = uid(), S = file('work\\' + id + '-song.wav'), W = file('work\\' + id + '-voice.wav'), O = file('work\\' + id + '-out.wav'); PC.stop = false; await F.mkdir(file('work'));
    try {
      await F.writeFile(S, wav(toPcm(src))); await F.writeFile(W, wav(voice));
      const a = ['--task', 'svc', '--family', 'soulx_singer', '--model', file(MODEL.name), '--backend', 'vulkan', '--threads', '6', '--audio', S, '--voice-ref', W, '--request-option', 'seed=2026']; if (shift) a.push('--request-option', 'pitch_shift=' + shift); a.push('--out', O);
      const r = await run(file('bin\\audiocpp_cli.exe'), a); if (PC.stop) throw Object.assign(new Error('멈췄어요.'), { stop: true }); if (r.code || !await F.exists(O)) { console.warn(r.out); throw new Error(why(r.out)); }
      const got = mono(await E.decode(await F.readFile(O))), out = new Float32Array(src.length); out.set(got.subarray(0, src.length)); const k = Math.min(1, (rms(src) || 1) / (rms(out) || 1)); if (k < 1) for (let i = 0; i < out.length; i++) out[i] *= k; return out;
    } finally { for (const f of [S, W, O]) await F.rm(f, { force: true }).catch(() => {}); }
  }

  /* ---------- 듣기: 반주는 하나로 두고 원래 보컬과 바꾼 보컬의 크기만 바꿔 끊기지 않게 견준다 ---------- */
  const A = { cx: null, src: [], id: '', which: 'new', g: {}, at: 0, t0: 0, dur: 0 };
  function silence() { A.src.forEach(s => { try { s.onended = null; s.stop(); } catch (e) { /* 이미 끝남 */ } }); A.src = []; A.id = ''; }
  function sound(list) {   // [이름, AudioBuffer]
    const cx = A.cx = A.cx || new AudioContext({ sampleRate: SR }); cx.resume(); A.g = {}; A.t0 = cx.currentTime + 0.06;
    list.forEach(([n, b]) => { const s = cx.createBufferSource(), g = A.g[n] = cx.createGain(); s.buffer = b; s.connect(g).connect(cx.destination); s.start(A.t0); A.src.push(s); }); pick();
  }
  function pick() { ['old', 'new'].forEach(n => { if (A.g[n]) A.g[n].gain.setTargetAtTime(A.which === n || (n === 'new' && !A.g.old) ? 1 : 0, A.cx.currentTime, 0.01); }); }
  const buffer = (chs) => { const b = new AudioBuffer({ length: chs[0].length, numberOfChannels: chs.length, sampleRate: SR }); chs.forEach((c, i) => b.copyToChannel(c, i)); return b; };
  async function backing(E, key, n) { const L = new Float32Array(n), R = new Float32Array(n); for (const s of E.SOURCES) { if (s === 'vocals') continue; const a = await E.stemInt16(key, s); if (!a) continue; const m = Math.min(n, a.length >> 1); for (let i = 0; i < m; i++) { L[i] += a[i * 2] / 32768; R[i] += a[i * 2 + 1] / 32768; } } return [L, R]; }
  const pcmOf = async t => new Int16Array(await t.pcm.arrayBuffer()), toFloat = p => { const o = new Float32Array(p.length); for (let i = 0; i < p.length; i++) o[i] = p[i] / 32768; return o; };

  /* ---------- 화면 ---------- */
  const S = { song: '', voice: '', shift: 'auto', job: null, msg: '', hz: new Map(), open: [], box: null, T: null };
  async function voices() { if (!S.pub) { try { const r = await fetch('voice5/list.json', { cache: 'no-cache' }); S.pub = r.ok ? await r.json() : { voices: [] }; } catch (e) { return all('voices'); } } return (await all('voices')).sort((a, b) => b.at - a.at).concat(S.pub.voices.map(v => Object.assign({ pub: true }, v))); }
  const voicePcm = async (E, v) => v.pub ? toPcm(mono(await E.decode(await (await fetch('voice5/' + v.file)).arrayBuffer()))) : new Int16Array(await v.pcm.arrayBuffer());
  const OWN = [['me', '내 목소리예요'], ['ok', '허락받은 사람의 목소리예요']];
  function register(T, pcmOrFile, name) {   // 확인을 받아야 저장한다
    const { el, fill, $ } = T, d = $('dlg'), nm = el('input', { type: 'text', maxlength: 20 }), who = el('select', {}, el('option', { value: '' }, '골라 주세요'), OWN.map(([v, t]) => el('option', { value: v }, t))), yes = el('input', { type: 'checkbox' }), msg = el('p', { cls: 'soft', role: 'status', style: 'min-height:44px' }, '노래만 부른 소리여야 해요. 반주가 섞이면 이상하게 바뀌어요. 가수의 음원은 등록할 수 없어요.'); nm.value = name || '';
    const go = el('button', { cls: 'cta', on: async () => { if (!nm.value.trim()) return nm.focus(); if (!who.value || !yes.checked) { msg.textContent = '누구의 목소리인지 고르고, 아래 확인에 표시해 주세요.'; return; } go.disabled = true;
      try { const m = sample(mono(await T.E.decode(pcmOrFile))), v = { id: 'v' + uid(), name: nm.value.trim(), who: who.value, agreed: Date.now(), at: Date.now(), hz: pitch(m), pcm: new Blob([toPcm(m)]) }; await put('voices', v); S.voice = v.id; d.close(); draw(); T.toast('「' + v.name + '」 목소리를 등록했어요.'); } catch (e) { msg.textContent = e.message; go.disabled = false; } } }, '등록');
    fill(d, el('h2', {}, '목소리 등록'), el('label', {}, '이름', nm), el('label', {}, '누구의 목소리인가요?', who), el('label', { cls: 'vs-yes' }, yes, el('span', {}, '본인이거나, 이 목소리로 노래를 만들어도 된다는 허락을 본인에게 받았어요.')), msg, el('div', { cls: 'ft' }, el('button', { cls: 'cta dark', on: () => d.close() }, '취소'), go)); d.showModal(); nm.focus();
  }
  async function record(T) {
    const { el, fill, $ } = T, d = $('dlg'); let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { return T.toast('마이크를 쓸 수 없어요. 주소창 옆에서 마이크를 허락해 주세요.', 6000); }
    const rec = new MediaRecorder(st), parts = [], t0 = Date.now(), clock = el('b', { style: 'font-size:34px;display:block;text-align:center;margin:12px 0' }, '0초'); let keep = false; rec.ondataavailable = e => parts.push(e.data);
    const tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); clock.textContent = s + '초'; if (s >= 60) end(true); }, 250), end = ok => { if (rec.state === 'inactive') return; keep = ok; rec.stop(); };
    rec.onstop = () => { clearInterval(tick); st.getTracks().forEach(x => x.stop()); if (d.open) d.close(); if (keep) register(T, new Blob(parts, { type: rec.mimeType }), ''); };
    fill(d, el('h2', {}, '녹음하는 중'), el('p', { cls: 'soft' }, '반주 없이 30초쯤 노래해 주세요. 낮은 음과 높은 음을 골고루 부르면 좋아요. 이어폰으로 들으면 반주가 섞이지 않아요.'), clock, el('div', { cls: 'ft' }, el('button', { cls: 'cta dark', on: () => end(false) }, '취소'), el('button', { cls: 'cta', on: () => end(true) }, '다 불렀어요'))); d.addEventListener('close', () => end(false), { once: true }); d.showModal(); rec.start();
  }
  const clock = s => { s = Math.round(s); return s < 60 ? s + '초' : Math.floor(s / 60) + '분 ' + s % 60 + '초'; };
  async function make(T) {
    const m = T.songs().find(x => x.key === S.song), v = (await voices()).find(x => x.id === S.voice); if (!m || !v || S.job) return; silence(); await check(); if (PC.state !== 'ready') return draw();
    const t0 = Date.now(), last = T.LS.get('voiceRate', 0); S.job = { t0, title: T.titleOf(m) }; S.msg = ''; draw(); const tick = setInterval(() => { const e = S.box && S.box.querySelector('.vs-say'); if (e) e.textContent = say(); }, 1000), say = S.say = () => '바꾸는 중 · ' + clock((Date.now() - t0) / 1000) + (last ? ' / 약 ' + clock(last * m.dur) : '');
    try {
      const src = await T.E.stemMono(m.key, 'vocals'); if (!src || rms(src) === 0) throw new Error('이 노래에는 보컬이 없어요.'); const hz = songHz(m.key, src), shift = S.shift === 'auto' ? octave(hz, v.hz) : +S.shift, out = await convert(T.E, src, await voicePcm(T.E, v), shift);
      await put('takes', { id: 't' + uid(), key: m.key, song: T.titleOf(m), voice: v.name, shift, at: Date.now(), dur: m.dur, pcm: new Blob([toPcm(out)]) }); T.LS.set('voiceRate', (Date.now() - t0) / 1000 / m.dur); T.toast('「' + T.titleOf(m) + '」을 「' + v.name + '」 목소리로 바꿨어요.');
    } catch (e) { if (!e.stop) { console.warn(e); S.msg = e.message; } } clearInterval(tick); S.job = null; draw();
  }
  function songHz(key, src) { if (!S.hz.has(key)) S.hz.set(key, pitch(src)); return S.hz.get(key); }
  async function listen(T, t) {
    if (A.id === t.id) { silence(); return draw(); } silence(); A.id = t.id; A.which = 'new'; draw(); const p = toFloat(await pcmOf(t)), list = [['new', buffer([p])]], old = await T.E.stemMono(t.key, 'vocals').catch(() => null);
    if (old) { list.push(['old', buffer([old])]); list.push(['back', buffer(await backing(T.E, t.key, p.length))]); } if (A.id !== t.id) return; sound(list); A.src[0].onended = () => { silence(); draw(); };
  }
  async function saveTake(T, t, withBand) {
    const p = toFloat(await pcmOf(t)); let L = p, R = p; if (withBand) { [L, R] = await backing(T.E, t.key, p.length); let top = 1; for (let i = 0; i < p.length; i++) { L[i] += p[i]; R[i] += p[i]; top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); } if (top > 1) for (let i = 0; i < p.length; i++) { L[i] /= top; R[i] /= top; } }
    await T.E.saveFile(t.song + ' - ' + t.voice + (withBand ? '' : ' 보컬만') + '.wav', new Blob([T.E.wavFromFloat(L, R)], { type: 'audio/wav' }));
  }
  let turn = 0;
  async function draw() {
    const T = S.T, box = S.box; if (!T || !box || !box.isConnected) return; const my = ++turn, { el, btn, pop, mi, sure } = T, songs = T.songs(), V = await voices(), takes = (await all('takes')).sort((a, b) => b.at - a.at); if (my !== turn) return; if (!songs.some(m => m.key === S.song)) S.song = '';
    const hz = S.hz.get(S.song) || 0, order = hz ? V.slice().sort((a, b) => far(hz, a.hz) - far(hz, b.hz)) : V; if (!V.some(v => v.id === S.voice)) S.voice = '';
    const load = PC.state === 'load', mb = Math.round((PACK.size + MODEL.size) / 1e8) / 10;
    const engine = PC.state === 'ready' ? null : el('div', { cls: 'vs-card' }, el('div', {}, el('b', {}, { check: 'PC 도우미를 확인하고 있어요', off: 'PC 도우미가 꺼져 있어요', none: '처음 한 번 설치가 필요해요', load: '설치하고 있어요' }[PC.state]), el('div', { cls: 'soft sm' }, { check: '잠시만 기다려 주세요.', off: '목소리는 이 PC의 그래픽카드로 바꿔요. PC 도우미를 켠 뒤 다시 확인을 누르세요.', none: '무료 프로그램과 모델 ' + mb + 'GB를 이 PC에 받아요. 악기 나누기는 그대로예요.', load: '창을 닫지 마세요. 멈췄다가 다시 누르면 이어서 받아요.' }[PC.state]), el('div', { cls: 'vs-bad sm' }, S.bad || '')),
      PC.state === 'none' ? el('button', { cls: 'cta', on: () => { S.bad = ''; install(f => { const e = S.box && S.box.querySelector('.vs-pc'); if (e) e.textContent = Math.floor(f * 100) + '%'; }).catch(e => { S.bad = e.message; }).then(draw); setTimeout(draw, 50); } }, '설치') : load ? el('div', { cls: 'vs-row' }, el('b', { cls: 'vs-pc' }, '0%'), el('button', { cls: 'cta dark', on: halt }, '멈추기')) : PC.state === 'off' ? el('button', { cls: 'cta', on: async () => { PC.state = 'check'; draw(); await check(); draw(); } }, '다시 확인') : null);
    const sel = el('select', { 'aria-label': '노래' }, el('option', { value: '' }, '노래를 고르세요'), songs.map(m => el('option', { value: m.key }, T.titleOf(m)))); sel.value = S.song; sel.addEventListener('change', async () => { S.song = sel.value; draw(); if (S.song && !S.hz.has(S.song)) { const k = S.song, a = await T.E.stemMono(k, 'vocals'); if (a) songHz(k, a); draw(); } });
    const card = v => { const more = v.pub ? null : btn('ib', 'more', v.name + ' 메뉴', e => { e.stopPropagation(); pop(more, [sure('목소리 지우기', '정말 지우기 (바꾼 노래는 남아요)', async () => { await del('voices', v.id); draw(); })]); }), hear = btn('ib', A.id === v.id ? 'stop' : 'play', v.name + ' 들어 보기', async e => { e.stopPropagation(); if (A.id === v.id) { silence(); return draw(); } silence(); A.id = v.id; draw(); const p = await voicePcm(T.E, v); if (A.id !== v.id) return; A.which = 'new'; sound([['new', buffer([toFloat(p)])]]); A.src[0].onended = () => { silence(); draw(); }; });
      return el('div', { cls: 'vs-v' + (v.id === S.voice ? ' on' : '') }, hear, el('button', { cls: 'vs-n', 'aria-pressed': String(v.id === S.voice), on: () => { S.voice = v.id; draw(); } }, el('b', { cls: 't1' }, v.name), el('span', { cls: 'soft sm t1' }, v.pub ? v.note || '공개 목소리' : v.who === 'me' ? '내 목소리' : '허락받은 목소리')), more); };
    const up = el('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.flac,.ogg', hidden: true, 'aria-label': '목소리 파일' }); up.addEventListener('change', () => { const f = up.files[0]; if (f) register(T, f, f.name.replace(/\.[^.]+$/, '').slice(0, 20)); });
    const oct = el('select', { 'aria-label': '음 높이' }, [['auto', '목소리에 맞게 자동'], ['0', '원래 높이'], ['12', '한 옥타브 위'], ['-12', '한 옥타브 아래']].map(([v, t]) => el('option', { value: v }, t))); oct.value = S.shift; oct.addEventListener('change', () => { S.shift = oct.value; });
    const takeRow = t => { const on = A.id === t.id, has = songs.some(m => m.key === t.key), used = T.using(t.key) === t.id, more = btn('ib', 'more', t.song + ' 메뉴', () => pop(more, [has ? mi('반주와 함께 저장', () => saveTake(T, t, true)) : null, mi('보컬만 저장', () => saveTake(T, t, false)), sure('지우기', '정말 지우기', async () => { if (A.id === t.id) silence(); if (used) T.use(t.key, ''); await del('takes', t.id); draw(); })]));
      const side = (k, n) => el('button', { cls: 'vs-ab' + (on && A.which === k ? ' on' : ''), 'aria-pressed': String(on && A.which === k), disabled: !on, on: () => { A.which = k; pick(); draw(); } }, n);
      return el('div', { cls: 'vs-t' }, btn('ib', on ? 'stop' : 'play', on ? '멈추기' : '들어 보기', () => listen(T, t)), el('div', { cls: 'vs-n' }, el('b', { cls: 't1' }, t.song), el('span', { cls: 'soft sm t1' }, t.voice + (t.shift ? t.shift > 0 ? ' · 한 옥타브 위' : ' · 한 옥타브 아래' : ''))), has ? el('div', { cls: 'vs-row' }, side('old', '원래'), side('new', '바꾼 것')) : null, has ? el('button', { cls: 'cta' + (used ? '' : ' dark'), 'aria-pressed': String(used), on: () => { silence(); T.use(t.key, used ? '' : t.id); draw(); } }, used ? '연습 화면에 쓰는 중' : '연습 화면에 쓰기') : null, more); };
    box.replaceChildren(...[engine, el('h2', {}, '1. 노래'), sel, el('h2', {}, '2. 목소리', hz ? el('small', { cls: 'soft' }, '이 노래에 잘 맞는 순서') : null), el('div', { cls: 'vs-row' }, btn('cta dark', 'mic', '', () => record(T), '녹음하기'), btn('cta dark', 'plus', '', () => up.click(), '파일 넣기'), up), el('div', { cls: 'vs-g' }, order.map(card)), S.pub && S.pub.credit ? el('p', { cls: 'soft sm' }, S.pub.credit) : null,
      el('h2', {}, '3. 바꾸기'), el('div', { cls: 'vs-row' }, oct, S.job ? el('button', { cls: 'cta dark', on: halt }, '멈추기') : el('button', { cls: 'cta', disabled: !(S.song && S.voice && PC.state === 'ready'), on: () => make(T) }, '목소리 바꾸기')), el('p', { cls: 'vs-say soft', role: 'status' }, S.job ? S.say ? S.say() : '' : S.msg), el('h2', {}, '바꾼 노래'), takes.length ? takes.map(takeRow) : el('p', { cls: 'soft' }, '아직 없어요.')].flat().filter(Boolean));
  }
  const CSS = '.vs{max-width:860px}.vs h2{font-size:17px;margin:26px 0 10px}.vs h2 small{font-size:13px;font-weight:500;margin-left:10px}.vs-card{display:flex;gap:16px;align-items:center;justify-content:space-between;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px}.vs-bad{color:var(--red);min-height:20px}.vs-row{display:flex;gap:8px;align-items:center}.vs-row select{width:220px}.vs-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin-top:12px}.vs-v,.vs-t{display:flex;gap:10px;align-items:center;background:var(--card);border:2px solid transparent;border-radius:12px;padding:8px}.vs-v.on{border-color:var(--cyan);background:var(--cyan-bg)}.vs-t{margin-bottom:8px}.vs-n{flex:1;min-width:0;text-align:left;display:grid;min-height:40px;align-content:center}.vs-ab{min-height:36px;padding:0 12px;background:var(--box)}.vs-ab.on{background:var(--cyan);color:#00262a}.vs-say{min-height:24px}#dlg .vs-yes{display:flex;gap:10px;align-items:flex-start}#dlg .vs-yes input{width:22px;height:22px;min-height:0;flex:none;margin:0}.vs .t1{display:block}';
  function view(T, at) {   // at: 화면을 넣을 자리
    if (!document.getElementById('vsCss')) { const s = document.createElement('style'); s.id = 'vsCss'; s.textContent = CSS; document.head.append(s); } S.T = T; if (!S.box) { S.box = document.createElement('div'); S.box.className = 'vs'; } at.replaceChildren(S.box); draw(); if (PC.state !== 'load' && !S.job) check().then(draw, e => { console.warn(e); PC.state = 'off'; draw(); });
  }
  // 연습 화면: 바꾼 보컬을 좌우 같은 소리(Int16, 번갈아)로. 없으면 null → 원래 보컬
  async function vocal(id) { try { const t = id && await one('takes', id); if (!t) return null; const p = await pcmOf(t), o = new Int16Array(p.length * 2); for (let i = 0; i < p.length; i++) o[i * 2] = o[i * 2 + 1] = p[i]; return o; } catch (e) { console.warn(e); return null; } }
  const takesOf = async key => { try { return (await all('takes')).filter(t => t.key === key).sort((a, b) => b.at - a.at); } catch (e) { return []; } };
  const api = { view, vocal, takesOf, stop: () => { if (A.id) { silence(); draw(); } }, _: { pitch, octave, far, sample, wav, toPcm, PC, PACK, MODEL } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Music5Voice = api;
})(typeof window !== 'undefined' ? window : globalThis);
