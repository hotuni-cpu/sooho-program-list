/* 공용 AI 도우미 — 수호의 프로그램 1·2·3번이 함께 쓴다 (2026-11-29, Claude).
 *
 * claude.ai 「수호의 프로그램 리스트」 안에서 열면 페이지가 '보고 있는 사람의 Claude'에게 물을 수 있다(sample).
 *  - 주인(수호)이 열면: 인식 엔진이 확실하지 않은 숫자·못 읽은 가사를 그림으로 모아 실시간으로 묻고,
 *    답을 악보에 반영하고, 숫자 모양은 학습 데이터(ScoreLearn)에 넣어 다음부터 엔진이 혼자 맞히게 한다.
 *  - 다른 사람이 열면: 묻지 않고, 확실하지 않았던 부분(작은 그림 + 엔진 추측 + 모양 특징)을 그 사람 칸(usage/<id>)에 기록.
 *  - 주인이 다음에 열면 [다른 사람 기록 검사·학습]으로 Claude가 그 기록을 검사하고, 엔진이 틀린 것은 맞는 답으로 가르친다.
 *  - 모든 질문·답·고침·메모는 기록(journal, 주인만 쓰기)에 남는다. 주인의 고침(ScoreLearn.logAnswer)도 함께 기록.
 * ChatGPT 는 프로그램 안에서 따로 연결하지 않는다. ChatGPT 가 GitHub 에서 프로그램을 고칠 때 ai-journal/ 에 Claude 와 같은 형식으로 기록하고,
 *  학습 데이터는 learned.json(저장소)로 넣는다 — 프로그램이 불러와 쓴다. 이 기기 기록은 [기록 내보내기]로 파일로 꺼낼 수 있다.
 * AI 가 하나도 없으면 아무것도 묻지 않고 기록만 남긴다.
 *
 *   AIHelp.init()                          -> Promise<상태>  {ai, owner, cloud, id}
 *   AIHelp.improve(models, canvases, opt)  인식 결과를 AI로 보강(주인) 또는 기록(다른 사람)
 *   AIHelp.reviewPending(onStatus)         다른 사람 기록 검사·학습 (주인)
 *   AIHelp.note(text, ctx)                 수호의 메모·요청 기록 (+ 그 곡 질문에 함께 전달)
 *   AIHelp.record(kind, data)              기록 남기기
 *   AIHelp.panel(host, opt)                작은 상태·버튼 화면 */
(function (root) {
  'use strict';
  const LOCAL = 'sooho.aihelp.local';           // Claude 밖·연결 실패 때 이 기기에 남기는 기록
  const NOTES = 'sooho.aihelp.notes';           // 곡별 메모 (이 기기)
  const S = { ready: null, sample: null, db: null, user: null, owner: false, id: null, limits: null, listeners: [], asked: 0, taught: 0, recorded: 0 };
  const now = () => Date.now();
  const key = () => now().toString(36) + Math.random().toString(36).slice(2, 7);
  const songKey = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80) || '(제목 없음)';
  const notify = () => S.listeners.forEach(f => { try { f(state()); } catch (e) { /* 무시 */ } });
  const claudeLive = () => !!S.sample && S.owner;
  // 실시간으로 묻고 배우는가: 주인(수호)의 Claude
  function state() { return { archCount: S.archCount || 0, archMsg: S.archMsg || '', ai: claudeLive(), claude: claudeLive(), anyAi: !!S.sample, owner: S.owner, cloud: !!S.db, id: S.id, asked: S.asked, taught: S.taught, recorded: S.recorded }; }

  function use(name) { return root.claude && typeof root.claude.use === 'function' ? root.claude.use(name).catch(() => null) : Promise.resolve(null); }
  function init() {
    if (S.ready) return S.ready;
    S.ready = Promise.all([use('sample'), use('db'), use('user')]).then(([sample, db, user]) => {
      S.sample = sample; S.db = db; S.user = user;
      return user ? Promise.all([user.isOwner().catch(() => false), user.id().catch(() => null)]) : [false, null];
    }).then(([owner, id]) => {
      S.owner = !!owner; S.id = id;
      if (S.sample && S.sample.limits) return S.sample.limits().then(l => { S.limits = l; }).catch(() => {});
    }).then(() => { hookLearn(); notify(); return state(); }).catch(() => state());
    return S.ready;
  }

  // ---------- 기록 ----------
  function localPush(o) {
    try { const a = JSON.parse(localStorage.getItem(LOCAL) || '[]'); a.push(o); while (a.length > 300) a.shift(); localStorage.setItem(LOCAL, JSON.stringify(a)); } catch (e) { /* 무시 */ }
  }
  /** kind: 'ai-digits' | 'ai-lyrics' | 'pending' | 'owner-fix' | 'user-fix' | 'note' | 'review' | 'request' */
  function record(kind, data) {
    const o = Object.assign({ kind, t: now(), who: S.owner ? '수호' : (S.id ? '다른 사용자' : '이 기기'), page: (location.pathname.split('/').pop() || '') }, data || {});
    S.recorded++; notify();
    return init().then(() => {
      if (!S.db) { localPush(o); return; }
      const write = S.owner ? S.db.doc('journal/' + key()).set(o)
        : S.id ? S.db.doc('usage/' + S.id).set({ last: now(), who: '다른 사용자' }, { merge: true }).catch(() => {}).then(() => S.db.doc('usage/' + S.id + '/items/' + key()).set(o)) : Promise.reject(new Error('id'));
      return write.catch(() => localPush(o));
    });
  }
  // 주인이 프로그램에서 고친 것(ScoreLearn.logAnswer)도 기록
  function hookLearn() {
    const L = root.ScoreLearn; if (!L || L.__aihelp || typeof L.logAnswer !== 'function') return;
    const orig = L.logAnswer; L.__aihelp = true;
    L.logAnswer = function (o) { const r = orig.apply(this, arguments); try { record(S.owner ? 'owner-fix' : 'user-fix', { answer: o }); } catch (e) { /* 무시 */ } return r; };
  }
  /* 2026-12-05 수호: 「지금까지 내가 악보 만들면서 수정해 준 점 … 프로그램에 교육해 줘」 — 살펴보니 1번 뷰어의 🛠 오류 수정 기록이 학습 기록(db journal)에
     한 번도 안 올라갔다: learn.js 를 나중에(고칠 때) 불러오는데 이 고리(hookLearn)는 처음 한 번만 걸어서. → 뷰어가 learn.js 를 불러온 뒤 hook() 을 다시 부르고,
     이 기기에 쌓여 있던 오류 수정 기록(sooho.fixlog.v1) 중 아직 안 올린 것도 한 번 올린다(올린 것은 sent 표시) */
  function hook() { hookLearn(); flushFixlog(); }
  function flushFixlog() {
    if (!S.db || !S.owner || S.flushed) return; S.flushed = true;
    try {
      const k = 'sooho.fixlog.v1', a = JSON.parse(localStorage.getItem(k) || '[]'); let n = 0;
      a.forEach(o => { if (o && !o.sent && n < 300) { n++; o.sent = 1; record('owner-fix', { answer: Object.assign({ kind: 'user-fix', src: 'viewer', backlog: true }, o) }); } });
      if (n) localStorage.setItem(k, JSON.stringify(a));
    } catch (e) { /* 무시 */ }
  }

  // ---------- 파일 지문과 고친 답 (같은 파일을 다시 넣으면 고친 답을 그대로) ----------
  /* 악보 그림 지문: 32x32 흑백 평균 해시(1024비트 -> 16진수) + 가로세로 비율. 크기를 바꿔 다시 캡처해도 같게 나오도록 */
  function fingerprint(c) {
    try {
      const t = document.createElement('canvas'); t.width = 32; t.height = 32;
      const x = t.getContext('2d'); x.drawImage(c, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data, g = []; let sum = 0;
      for (let i = 0; i < d.length; i += 4) { const v = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; g.push(v); sum += v; }
      const avg = sum / g.length; let hex = '';
      for (let i = 0; i < g.length; i += 4) hex += ((g[i] < avg ? 8 : 0) | (g[i + 1] < avg ? 4 : 0) | (g[i + 2] < avg ? 2 : 0) | (g[i + 3] < avg ? 1 : 0)).toString(16);
      return 'f' + Math.round(c.width / c.height * 100) + '-' + hex;
    } catch (e) { return null; }
  }
  const FIXES = {};             // 지문 -> {digits:[{x,y,label}]} (x,y 는 그림 폭·높이에 대한 비율)
  /* db 문서 이름은 200바이트까지인데 지문은 260자라 저장이 통째로 실패했음(2026-11-30 journal ai-error 78건).
     16진수 3자리를 글자 2개로 줄인 이름(약 178자)으로 저장하고, 문서 안 fp 에 원래 지문을 적는다. */
  function fixDocId(fp) {
    fp = String(fp); const m = /^(f\d+-)([0-9a-f]+)$/.exec(fp);
    if (!m) return fp.replace(/[^A-Za-z0-9_\-.~:@+]/g, '').slice(0, 190) || 'x';
    if (fp.length <= 190) return fp;
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', h = m[2]; let s = '';
    for (let i = 0; i < h.length; i += 3) { const v = parseInt((h.substr(i, 3) + '00').slice(0, 3), 16); s += A[v >> 6] + A[v & 63]; }
    return m[1] + 'b' + s;
  }
  let fixesP = null;
  function loadFixes() {
    if (fixesP) return fixesP;
    const fromFile = (typeof fetch === 'function' ? fetch((root.TabScan && document.querySelector('script[src*="aihelp.js"]') ? document.querySelector('script[src*="aihelp.js"]').src.replace(/aihelp\.js.*$/, '') : '') + 'learned-fixes.json', { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null).then(j => { if (j && j.fixes) Object.keys(j.fixes).forEach(k => { FIXES[k] = j.fixes[k]; }); }).catch(() => {}) : Promise.resolve());
    fixesP = fromFile.then(() => init()).then(() => S.db ? S.db.collection('fixes').get().then(sn => sn.docs.forEach(d => { const v = d.data && d.data(); if (v && v.digits) FIXES[v.fp || d.id] = v; })).catch(() => {}) : null);
    return fixesP;
  }
  /* 같은 파일이면 전에 고친 답을 그 자리 숫자에 그대로 넣음. 넣은 개수 */
  function applyFixes(m, c, fp) {
    const f = fp && FIXES[fp]; if (!f || !f.digits) return 0;
    let n = 0;
    f.digits.forEach(q => {
      const x = q.x * c.width, y = q.y * c.height, st = (m.staves || []).find(s => y >= s.top - s.gap && y <= s.bot + s.gap), G = st ? st.gap : 12;
      const d = (m.digits || []).filter(d => !d.ignored && !d.merged && Math.abs(d.x - x) < G * .6 && Math.abs(d.y - y) < G * .4).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      if (!d) return;
      if (q.label == null) { d.reject = true; d.ignored = true; } else { d.label = String(q.label); d.verified = true; d.reject = false; d.fixed = true; }
      n++;
    });
    return n;
  }
  function saveFix(fp, list) {
    if (!fp || !list.length) return Promise.resolve();
    /* db·학습 파일에서 읽어 온 답은 바꿀 수 없는(얼어 있는) 객체일 수 있다 — 그대로 고치면 「object is not extensible」로
       비교·질문이 끊겼음(2026-11-30~12-01 journal ai-error 39건). 복사본을 만들어 합친다. */
    const old = FIXES[fp], cur = Object.assign({}, old || {}, { digits: old && Array.isArray(old.digits) ? old.digits.map(o => Object.assign({}, o)) : [] });
    list.forEach(q => { const i = cur.digits.findIndex(o => Math.abs(o.x - q.x) < .004 && Math.abs(o.y - q.y) < .004); if (i >= 0) cur.digits[i] = q; else cur.digits.push(q); });
    cur.t = now(); cur.by = 'Claude 검사'; cur.fp = fp; FIXES[fp] = cur;
    if (!(S.db && S.owner)) return Promise.resolve();
    // 저장이 안 되더라도 비교·기록(ai-compare)은 끝까지 가게 한다
    try { return S.db.doc('fixes/' + fixDocId(fp)).set(cur).catch(e => { record('ai-error', { what: 'save-fix', message: String(e && e.message || e) }); }); }
    catch (e) { record('ai-error', { what: 'save-fix', message: String(e && e.message || e) }); return Promise.resolve(); }
  }

  // ---------- 곡 메모 (수호의 요청·알림) ----------
  function notesFor(title) { try { return (JSON.parse(localStorage.getItem(NOTES) || '{}')[songKey(title)] || []).slice(-8); } catch (e) { return []; } }
  function note(text, ctx) {
    text = String(text || '').trim(); if (!text) return Promise.resolve();
    const title = (ctx && ctx.title) || '';
    try { const all = JSON.parse(localStorage.getItem(NOTES) || '{}'), k = songKey(title); (all[k] = all[k] || []).push(text); all[k] = all[k].slice(-20); localStorage.setItem(NOTES, JSON.stringify(all)); } catch (e) { /* 무시 */ }
    return record('note', { title, text });
  }

  // ---------- 그림 조각 ----------
  function cropCanvas(src, b, padX, padY, h) {
    const x0 = Math.max(0, Math.floor(b[0] - padX)), y0 = Math.max(0, Math.floor(b[1] - padY)), x1 = Math.min(src.width, Math.ceil(b[2] + padX)), y1 = Math.min(src.height, Math.ceil(b[3] + padY));
    const w = Math.max(1, x1 - x0), hh = Math.max(1, y1 - y0), k = h / hh, c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
    x.drawImage(src, x0, y0, w, hh, 0, 0, c.width, c.height);
    return { c, k, x0, y0 };
  }
  /* 숫자 조각들을 번호 붙인 한 장으로: 칸마다 가운데 숫자에 빨간 네모 */
  function digitSheet(items) {
    const CW = 150, CH = 110, cols = Math.min(6, items.length), rows = Math.ceil(items.length / cols);
    const s = document.createElement('canvas'); s.width = cols * CW; s.height = rows * CH;
    const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height);
    items.forEach((it, i) => {
      const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH, G = it.g || 12, cr = cropCanvas(it.src, it.box, G * 1.4, G * 1.6, 86);
      const w = Math.min(CW - 8, cr.c.width), sx = Math.max(0, (cr.c.width - w) / 2 - 0);
      g.drawImage(cr.c, sx, 0, w, cr.c.height, cx + 4, cy + 20, w, cr.c.height);
      g.strokeStyle = '#e53935'; g.lineWidth = 2;
      g.strokeRect(cx + 4 + (it.box[0] - cr.x0) * cr.k - sx - 3, cy + 20 + (it.box[1] - cr.y0) * cr.k - 3, (it.box[2] - it.box[0]) * cr.k + 6, (it.box[3] - it.box[1]) * cr.k + 6);
      g.fillStyle = '#1565c0'; g.font = 'bold 16px sans-serif'; g.fillText('#' + (i + 1), cx + 6, cy + 16);
      g.strokeStyle = '#ccc'; g.lineWidth = 1; g.strokeRect(cx + .5, cy + .5, CW - 1, CH - 1);
    });
    return s;
  }
  function lyricSheet(items) {
    const parts = items.map(it => cropCanvas(it.src, it.box, (it.g || 12) * .6, (it.g || 12) * .5, 44).c);
    const W = Math.min(1400, Math.max(...parts.map(c => c.width)) + 50), s = document.createElement('canvas');
    s.width = W; s.height = parts.length * 54 + 6;
    const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height);
    parts.forEach((c, i) => { g.drawImage(c, 46, 6 + i * 54, Math.min(c.width, W - 50), 44); g.fillStyle = '#1565c0'; g.font = 'bold 16px sans-serif'; g.fillText('#' + (i + 1), 4, 34 + i * 54); });
    return s;
  }
  const toBlob = c => new Promise(r => c.toBlob(b => r(b), 'image/png'));
  const smallPng = (src, b, g) => { try { return cropCanvas(src, b, (g || 12) * 1.2, (g || 12) * 1.2, 48).c.toDataURL('image/png'); } catch (e) { return null; } };
  const packZ = z => z ? Array.from(z, v => Math.round(v * 255)) : null;

  // ---------- Claude에게 묻기 ----------
  function context(opt) {
    const n = notesFor(opt && opt.title);
    return (opt && opt.title ? `곡 제목: ${opt.title}\n` : '') + (n.length ? '수호(악보 주인)가 이 곡에 대해 남긴 메모:\n- ' + n.join('\n- ') + '\n' : '');
  }
  const toDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  /* 연결된 AI 모두에게 묻는다. 결과: [{ai:'Claude'|'ChatGPT', answers}] (실패한 AI 는 빠짐, 실패는 기록) */
  function askAll(prompt, img) {
    const jobs = [];
    if (claudeLive()) jobs.push(S.sample.json(prompt, { images: [img], cache: false }).then(a => ({ ai: 'Claude', answers: Array.isArray(a) ? a : (a && a.items) || [] })));
    return Promise.all(jobs.map(j => j.catch(e => { record('ai-error', { code: e && e.code, message: String(e && e.message || e) }); return null; }))).then(r => r.filter(Boolean));
  }
  /* 두 AI 의 답 합치기: 둘 다 답했으면 같은 값일 때만 sure */
  function merge(results, field) {
    const by = {};
    results.forEach(r => r.answers.forEach(a => { const n = +a.n; if (!n) return; (by[n] = by[n] || []).push({ ai: r.ai, v: a[field], sure: !!a.sure || field === 'text' }); }));
    return Object.keys(by).map(n => { const xs = by[n], v = xs[0].v, same = xs.every(x => String(x.v) === String(v));
      return { n: +n, [field]: v, sure: same && xs.every(x => x.sure), by: xs.map(x => x.ai + ':' + (x.v == null ? '-' : x.v)).join(' / ') }; });
  }
  function askDigits(items, opt) {
    return toBlob(digitSheet(items)).then(img => askAll(
      `기타 TAB 악보의 작은 조각들이에요. 각 칸(#번호)의 빨간 네모 안에 있는 프렛 숫자(0~24)를 읽어 주세요. 가로줄은 기타 줄이에요.\n` +
      `숫자가 아니면(쉼표·기호·얼룩) fret 을 null 로, 확실하지 않으면 sure 를 false 로 주세요.\n${context(opt)}` +
      `참고: 인식 엔진의 추측 = ${items.map((it, i) => '#' + (i + 1) + ':' + (it.guess == null ? '?' : it.guess)).join(', ')} (틀릴 수 있어요)\n` +
      `JSON 배열만 답하세요: [{"n":1,"fret":12,"sure":true}, ...]`, img)).then(rs => ({ who: rs.map(r => r.ai), answers: merge(rs, 'fret') }));
  }
  function askLyrics(items, opt) {
    return toBlob(lyricSheet(items)).then(img => askAll(
      `악보에서 잘라 낸 가사 줄들이에요. 각 줄(#번호)에 쓰인 글자를 그대로 읽어 주세요 (대부분 한국어, 띄어쓰기는 그림대로).\n` +
      `읽을 수 없으면 text 를 "" 로 주세요.\n${context(opt)}JSON 배열만 답하세요: [{"n":1,"text":"눈 내리는 밤"}, ...]`, img)).then(rs => ({ who: rs.map(r => r.ai), answers: merge(rs, 'text') }));
  }

  /* 인식 결과 보강. models[i] 는 canvases[i] 에서 나온 ScoreV4 모델. opt: {title, onStatus, maxDigits} */
  function improve(models, canvases, opt) {
    opt = opt || {};
    const E3 = root.ScoreV3, L = root.ScoreLearn;
    const fps = canvases.map(c => c ? fingerprint(c) : null);
    let fixedByMemory = 0;
    return init().then(() => loadFixes()).then(() => {
      models.forEach((m, mi) => { if (m && canvases[mi]) fixedByMemory += applyFixes(m, canvases[mi], fps[mi]); });
      if (fixedByMemory) record('fix-applied', { title: opt.title || '', n: fixedByMemory, fps: fps.filter(Boolean) });
      const digits = [], lyrics = [];
      models.forEach((m, mi) => {
        if (!m || m.aiDone) return;
        const src = canvases[mi]; if (!src) return;
        (m.digits || []).forEach(d => {
          if (d.ignored || d.merged || d.verified || !d.box) return;
          if (E3 && E3.eligible && E3.eligible(d)) return;
          const st = (m.staves || []).find(s => d.y >= s.top - 1 && d.y <= s.bot + 1);
          digits.push({ d, m, src, box: d.box, g: st ? st.gap : 12, guess: d.reject ? null : d.label, fp: fps[mi], x: d.x / src.width, y: d.y / src.height });
        });
        (m.texts || []).forEach(t => { if (t.kind === 'lyric' && !t.section && !t.value && t.box) { const st = (m.staves || [])[0]; lyrics.push({ t, src, box: t.box, g: st ? st.gap : 12 }); } });
      });
      const max = opt.maxDigits || 36;
      const dq = digits.slice(0, max), lq = lyrics.slice(0, 20), res = { digits: dq.length, lyrics: lq.length, fixed: 0, taught: 0, lyricRead: 0, memory: fixedByMemory, mode: '' };
      if (!dq.length && !lq.length) { models.forEach(m => { if (m) m.aiDone = true; }); res.mode = 'none'; return res; }
      // 다른 사람·Claude 없음: 묻지 않고 기록 (주인이 나중에 검사·학습)
      if (!state().ai) {
        res.mode = 'recorded';
        return record('pending', {
          reviewed: false, title: opt.title || '', engine: root.ScoreV4 && root.ScoreV4.version,
          digits: dq.map(it => ({ fp: it.fp, x: +it.x.toFixed(4), y: +it.y.toFixed(4), guess: it.guess, score: +(it.d.score || 0).toFixed(3), png: smallPng(it.src, it.box, it.g), z: packZ(it.d.z), ratio: (it.box[2] - it.box[0] + 1) / (it.box[3] - it.box[1] + 1) })),
          lyrics: lq.map(it => ({ png: smallPng(it.src, it.box, it.g) }))
        }).then(() => { models.forEach(m => { if (m) m.aiDone = true; }); return res; });
      }
      // 주인 + Claude: 실시간으로 묻고 반영·학습·기록
      res.mode = 'ai';
      let p = Promise.resolve();
      const names = () => '내 Claude';
      if (dq.length) p = p.then(() => { if (opt.onStatus) opt.onStatus(`${names()}에게 확실하지 않은 숫자 ${dq.length}개를 묻는 중…`); return askDigits(dq, opt); }).then(R => {
        S.asked += dq.length;
        const log = [], ans = R.answers;
        ans.forEach(a => {
          const it = dq[(+a.n || 0) - 1]; if (!it) return;
          const v = a.fret == null ? null : String(+a.fret);
          log.push({ guess: it.guess, ai: v, sure: !!a.sure, by: a.by });
          if (!a.sure) return;
          if (v == null || !/^\d{1,2}$/.test(v) || +v > 24) { it.d.reject = true; it.d.aiNo = true; return; }
          if (it.d.label !== v) res.fixed++;
          it.d.label = v; it.d.verified = true; it.d.reject = false; it.d.ai = true;
          if (L && it.d.z) { try { L.add(it.d.z, L.ratioOf ? L.ratioOf(it.d) : 1, v); res.taught++; S.taught++; } catch (e) { /* 무시 */ } }
        });
        const byFp = {};
        ans.forEach(a => { const it = dq[(+a.n || 0) - 1]; if (!it || !a.sure || !it.fp) return; const v = a.fret == null ? null : String(+a.fret); (byFp[it.fp] = byFp[it.fp] || []).push({ x: +it.x.toFixed(4), y: +it.y.toFixed(4), label: v }); });
        return Promise.all(Object.keys(byFp).map(k => saveFix(k, byFp[k]))).then(() => record('ai-digits', { title: opt.title || '', ai: R.who, n: dq.length, fixed: res.fixed, taught: res.taught, answers: log }));
      }).catch(e => record('ai-error', { what: 'digits', code: e && e.code, message: String(e && e.message || e) }));
      if (lq.length) p = p.then(() => { if (opt.onStatus) opt.onStatus(`${names()}에게 가사 ${lq.length}줄을 묻는 중…`); return askLyrics(lq, opt); }).then(R => {
        S.asked += lq.length;
        R.answers.forEach(a => { const it = lq[(+a.n || 0) - 1]; if (it && a.text && a.sure) { it.t.value = String(a.text).trim(); it.t.ai = true; res.lyricRead++; } });
        return record('ai-lyrics', { title: opt.title || '', ai: R.who, n: lq.length, read: res.lyricRead, answers: R.answers });
      }).catch(e => record('ai-error', { what: 'lyrics', code: e && e.code, message: String(e && e.message || e) }));
      return p.then(() => { models.forEach(m => { if (m) m.aiDone = true; }); notify(); return res; });
    }).then(res => {
      // 악보를 만들 때마다: 주인의 Claude 가 원본과 읽은 결과를 통째로 비교해 틀린 숫자를 고치고 기록한다
      if (opt.compare === false || !claudeLive()) return res;
      return compareAll(models, canvases, opt).then(c => { if (c) { res.compare = c; res.fixed += c.fixed; } return res; }).catch(() => res);
    });
  }


  // ---------- 악보 보관함: 원본 악보 + 변환한 악보를 같이 저장, 실행할 때마다 비교·인식 개선 (2026-11-29 수호 요청) ----------
  /* 저장 위치: 이 기기(IndexedDB 'sooho-archive') + 주인이 claude.ai 안에서 열면 클라우드(db data/users/<id>/archive/items, 그림은 assets).
   * 원본 악보 그림은 저장소(GitHub)에 올리지 않는다. 한 악보 = { id, title, at, engine, n(쪽 수), sig(마디별 읽은 내용), ai:{engine,at,fixed} }.
   * 시작할 때(startup): ① 엔진 버전이 바뀐 악보를 새 엔진으로 다시 읽어 예전 결과와 비교 ② 주인의 Claude 가 있으면 원본 그림과 읽은 내용을 Claude 가 비교해
   *   틀린 숫자를 고친 답(fixes)·모양 학습·기록(journal 'ai-compare')으로 남김 → Claude 가 없을 때 시작해도 그 답이 그대로 적용된다. */
  const ARCH_MAX = 30, ARCH_PAGES = 12;
  let archDb = null;
  function adb() {
    if (archDb) return archDb;
    archDb = new Promise((res, rej) => { try { const r = indexedDB.open('sooho-archive', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
    archDb.catch(() => { archDb = null; });
    return archDb;
  }
  const aput = (k, v) => adb().then(db => new Promise(res => { const t = db.transaction('kv', 'readwrite'); if (v == null) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); })).catch(() => false);
  const aget = k => adb().then(db => new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result == null ? null : q.result); q.onerror = () => res(null); })).catch(() => null);
  const engineVer = () => (root.ScoreV4 && root.ScoreV4.version) || '';
  const pageBlob = c => new Promise(r => { try { const k = Math.min(1, 1800 / c.width), t = document.createElement('canvas'); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k); const x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, 0, t.width, t.height); t.toBlob(b => r(b), 'image/jpeg', .85); } catch (e) { r(null); } });
  /** 마디별 읽은 내용(비교용 글자). 가사·코드는 빼고 음만 */
  function sigOf(tab) {
    return ((tab && tab.bars) || []).map(br => (br.beats || []).map(bt => (bt.rest ? 'r' : (bt.notes || []).map(n => n.string + ':' + (n.dead ? 'X' : n.fret) + (n.slide ? (n.slide === 4 ? '↘' : '↗') : '')).join('+')) + '/' + bt.units).join(' '));
  }
  const cloudCol = () => (S.db && S.owner && S.id) ? S.db.collection('data/users/' + S.id + '/archive/items') : null;
  function archList() { return aget('list').then(l => l || []); }
  /** 인식이 끝날 때마다 부름: 원본 쪽 그림 + 변환 결과를 같이 저장 */
  function archive(canvases, tab, opt) {
    opt = opt || {};
    const cs = (canvases || []).filter(Boolean).slice(0, ARCH_PAGES);
    if (!cs.length || !tab) return Promise.resolve(null);
    // 악보 구분: 첫 쪽 그림 지문 + 쪽 수 + 제목 (같은 악보를 다시 인식하면 같은 자리에 덮어씀)
    let th = 2166136261; const tt = String(opt.title || tab.title || ''); for (let i = 0; i < tt.length; i++) th = Math.imul(th ^ tt.charCodeAt(i), 16777619);
    const id = 'a' + String(fingerprint(cs[0]) || key()).replace(/[^a-z0-9]/gi, '').slice(-40) + '-' + cs.length + '-' + (th >>> 0).toString(36);
    const item = { id, title: opt.title || tab.title || '', at: now(), engine: engineVer(), n: cs.length, sig: sigOf(tab), page: (location.pathname.split('/').pop() || ''), report: tab.report ? { key: tab.report.key, measures: tab.report.measures, notes: tab.report.notes, uncertain: tab.report.uncertain } : null, ai: opt.ai || null };
    return Promise.all(cs.map(pageBlob)).then(blobs => {
      blobs = blobs.filter(Boolean); if (!blobs.length) return null;
      return aget('item:' + id).then(old => {
        if (old && old.ai && !item.ai) item.ai = old.ai;
        return aput('item:' + id, Object.assign({}, item, { pages: blobs }));
      }).then(() => archList()).then(list => {
        list = list.filter(x => x.id !== id); list.push({ id, title: item.title, at: item.at, engine: item.engine, n: item.n });
        const drop = list.length > ARCH_MAX ? list.splice(0, list.length - ARCH_MAX) : [];
        return Promise.all(drop.map(x => aput('item:' + x.id, null))).then(() => aput('list', list));
      }).then(() => init()).then(() => {
        const col = cloudCol(); if (!col) return;
        // 클라우드: 같은 악보가 이미 있으면 그림은 다시 올리지 않고 결과만 바꿈
        return col.doc(id).get().then(d => {
          const prev = d.exists ? d.data() : null;
          const body = { title: item.title, at: item.at, engine: item.engine, n: item.n, sig: JSON.stringify(item.sig).slice(0, 180000), page: item.page, ai: item.ai || (prev && prev.ai) || null };
          if (prev && prev.pages && prev.pages.length === blobs.length) { body.pages = prev.pages; return col.doc(id).set(body); }
          return use('assets').then(A => {
            if (!A) return;
            let q = Promise.resolve(); const ids = [];
            blobs.forEach(b => { q = q.then(() => A.upload(b, { type: 'image/jpeg' })).then(r => { ids.push(r.id); }); });
            return q.then(() => { body.pages = ids; return col.doc(id).set(body); });
          });
        }).catch(e => { console.warn('악보 보관함: 클라우드에 저장하지 못했어요', e); });
      }).then(() => { S.archived = (S.archived || 0) + 1; notify(); return id; });
    }).catch(e => { console.warn('악보 보관함', e); return null; });
  }
  // 이 기기에 없고 클라우드에만 있는 악보를 가져온다 (저장이 비워진 기기·다른 기기)
  function archPull() {
    const col = cloudCol(); if (!col) return Promise.resolve(0);
    return Promise.all([archList(), col.limit(ARCH_MAX).get()]).then(([list, sn]) => {
      let q = Promise.resolve(), n = 0;
      sn.docs.forEach(d => {
        const o = d.data() || {}; if (!o.pages || !o.pages.length || list.some(x => x.id === d.id)) return;
        q = q.then(() => Promise.all(o.pages.map(pid => fetch('/_blob/' + pid).then(r => r.ok ? r.blob() : null)))).then(blobs => {
          if (blobs.some(b => !b)) return;
          let sig = []; try { sig = JSON.parse(o.sig || '[]'); } catch (e) { /* 무시 */ }
          list.push({ id: d.id, title: o.title, at: o.at, engine: o.engine, n: o.n }); n++;
          return aput('item:' + d.id, { id: d.id, title: o.title, at: o.at, engine: o.engine, n: o.n, sig, page: o.page, ai: o.ai || null, pages: blobs });
        }).catch(() => {});
      });
      return q.then(() => n ? aput('list', list.sort((a, b) => (a.at || 0) - (b.at || 0))) : null).then(() => n);
    }).catch(() => 0);
  }
  function blobCanvas(b) {
    return createImageBitmap(b).then(bm => { const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0); return c; });
  }
  /* 원본 한 쪽과 엔진이 읽은 내용을 Claude 가 비교. 줄마다 번호를 붙인 그림 1장 + 읽은 숫자 목록을 보내고, 틀린 숫자만 돌려받는다. */
  function compareSheet(m, src) {
    const staves = (m.staves || []).slice(0, 10), rows = [];
    if (!staves.length) return null;
    const W = 1500, pad = 8; let H = pad;
    staves.forEach((s, i) => {
      const G = s.gap, b = [Math.max(0, s.x0 - G * 2), Math.max(0, s.top - G * 1.6), Math.min(src.width - 1, s.x1 + G * 2), Math.min(src.height - 1, s.bot + G * 1.6)];
      const k = (W - 60) / (b[2] - b[0] + 1), h = Math.round((b[3] - b[1] + 1) * k);
      const ds = (m.digits || []).filter(d => !d.ignored && !d.merged && !d.reject && d.y >= s.top - 1 && d.y <= s.bot + 1 && /^(\d{1,2}|X)$/.test(String(d.label))).sort((p, q) => p.x - q.x || p.y - q.y);
      rows.push({ i: i + 1, b, k, h, y: H, ds, s }); H += h + pad;
    });
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
    rows.forEach(r => {
      x.drawImage(src, r.b[0], r.b[1], r.b[2] - r.b[0] + 1, r.b[3] - r.b[1] + 1, 56, r.y, W - 60, r.h);
      x.fillStyle = '#c62828'; x.font = 'bold 26px sans-serif'; x.textBaseline = 'middle'; x.fillText('#' + r.i, 4, r.y + r.h / 2);
    });
    const lines = rows.map(r => {
      const n = r.s.lines.length;
      return `#${r.i}: ` + (r.ds.map((d, j) => { let li = 0; r.s.lines.forEach((l, q) => { if (Math.abs(l.y - d.y) < Math.abs(r.s.lines[li].y - d.y)) li = q; }); return `${j + 1})${d.label}@${li + 1}`; }).join(' ') || '(읽은 숫자 없음)') + `  (줄 ${n}개)`;
    });
    return { c, rows, text: lines.join('\n') };
  }
  function comparePage(m, src, fp, opt) {
    const sh = compareSheet(m, src); if (!sh) return Promise.resolve({ fixed: 0, notes: '' });
    const L = root.ScoreLearn;
    return toBlob(sh.c).then(img => S.sample.json(
      `기타·베이스 TAB 악보의 줄(#번호)들을 잘라 붙인 그림이에요. 아래는 인식 프로그램이 각 줄에서 왼쪽부터 읽은 프렛 숫자예요. 「순번)숫자@몇째 가로줄(위에서부터)」 형식이고 X 는 X 표예요.\n` +
      `그림과 꼼꼼히 비교해서 틀리게 읽은 것만 알려 주세요. 맞는 것은 답하지 마세요. 확실한 것만 답하세요.\n${context(opt)}${sh.text}\n` +
      `JSON 으로만 답하세요: {"fixes":[{"row":1,"n":3,"fret":"7"}],"missing":[{"row":2,"after":4,"fret":"12","line":3}],"notes":"프로그램이 놓친 기호·되풀이되는 실수를 한두 문장으로"}\n` +
      `fixes 의 fret: 올바른 숫자(0~24) 또는 "X", 숫자가 아닌 것을 읽었으면 null. missing 은 그림에 있는데 목록에 없는 숫자(after=그 줄에서 바로 앞 순번, 맨 앞이면 0).`,
      { images: [img], cache: false })).then(a => {
      a = a || {}; S.asked++;
      const list = [], log = [];
      (a.fixes || []).forEach(f => {
        const r = sh.rows[(+f.row || 0) - 1], d = r && r.ds[(+f.n || 0) - 1]; if (!d) return;
        const v = f.fret == null ? null : String(f.fret).toUpperCase() === 'X' ? 'X' : String(+f.fret);
        if (v != null && v !== 'X' && (!/^\d{1,2}$/.test(v) || +v > 24)) return;
        if (v === String(d.label)) return;
        log.push({ row: +f.row, n: +f.n, was: d.label, now: v });
        list.push({ x: +(d.x / src.width).toFixed(4), y: +(d.y / src.height).toFixed(4), label: v });
        if (v == null) { d.reject = true; d.ignored = true; } else { d.label = v; d.verified = true; d.reject = false; d.ai = true; if (L && d.z && v !== 'X') { try { L.add(d.z, L.ratioOf ? L.ratioOf(d) : 1, v); S.taught++; } catch (e) { /* 무시 */ } } }
      });
      return saveFix(fp, list).then(() => ({ fixed: list.length, log, missing: (a.missing || []).slice(0, 20), notes: String(a.notes || '').slice(0, 400) }));
    });
  }
  /** 원본과 읽은 결과를 Claude 가 쪽마다 비교 (주인의 Claude 가 있을 때만). 결과는 고친 답·학습·기록으로 남는다 */
  function compareAll(models, canvases, opt) {
    opt = opt || {};
    if (!claudeLive()) return Promise.resolve(null);
    const res = { pages: 0, fixed: 0, missing: 0, notes: [] }, logs = [];
    let p = Promise.resolve();
    models.slice(0, opt.maxPages || 6).forEach((m, i) => {
      const c = canvases[i]; if (!m || !c) return;
      p = p.then(() => { if (opt.onStatus) opt.onStatus(`내 Claude가 원본과 읽은 악보를 비교하는 중… ${i + 1}쪽`); return comparePage(m, c, fingerprint(c), opt); }).then(r => {
        res.pages++; res.fixed += r.fixed; res.missing += (r.missing || []).length; if (r.notes) res.notes.push(r.notes);
        logs.push({ page: i + 1, fixes: r.log, missing: r.missing, notes: r.notes });
      }).catch(e => { record('ai-error', { what: 'compare', code: e && e.code, message: String(e && e.message || e) }); });
    });
    return p.then(() => record('ai-compare', { title: opt.title || '', engine: engineVer(), pages: res.pages, fixed: res.fixed, missing: res.missing, detail: logs })).then(() => { notify(); return res; });
  }
  /** 프로그램을 시작할 때마다: 보관한 악보를 새 엔진으로 다시 읽어 비교하고, Claude 가 있으면 원본과 비교시켜 고친 답을 남긴다 */
  let startP = null;
  function startup(opt) {
    if (startP) return startP;
    opt = opt || {};
    const say = t => { S.archMsg = t; notify(); if (opt.onStatus) opt.onStatus(t); };
    startP = init().then(() => archPull()).then(() => archList()).then(async list => {
      S.archCount = list.length; notify();
      if (!list.length || !root.TabScan) return { items: 0 };
      await root.TabScan.ready();
      const ver = engineVer(), out = { items: list.length, reread: 0, changedBars: 0, aiFixed: 0, aiItems: 0 };
      const live = claudeLive();
      const todo = list.slice().reverse().filter(x => x.engine !== ver || live).slice(0, opt.max || 3);
      for (const head of todo) {
        const it = await aget('item:' + head.id); if (!it || !it.pages || !it.pages.length) continue;
        const needRead = it.engine !== ver, needAi = live && !(it.ai && it.ai.engine === ver);
        if (!needRead && !needAi) continue;
        say(`보관한 악보 「${it.title || '제목 없음'}」을(를) ${needRead ? '새 엔진(' + ver + ')으로 다시 읽어 ' : ''}비교하는 중…`);
        const files = it.pages.map((b, i) => new File([b], 'p' + (i + 1) + '.jpg', { type: 'image/jpeg' }));
        let r;
        try { r = await root.TabScan.recognize(files, { title: it.title, solfa: false, lyrics: false, chords: false, archive: false, compare: needAi, aiOut: {} }); } catch (e) { console.warn(e); continue; }
        const sig = sigOf(r.tab), old = it.sig || [];
        let changed = 0; for (let i = 0; i < Math.max(sig.length, old.length); i++) if (sig[i] !== old[i]) changed++;
        const cmp = r.report && r.report.aiCompare;
        if (needRead) { out.reread++; out.changedBars += changed; }
        if (cmp) { out.aiItems++; out.aiFixed += cmp.fixed; }
        await record('recheck', { title: it.title || '', from: it.engine, to: ver, bars: sig.length, changed, ai: cmp ? { fixed: cmp.fixed, missing: cmp.missing, notes: cmp.notes } : null });
        it.engine = ver; it.sig = sig; it.checked = now(); if (cmp) it.ai = { engine: ver, at: now(), fixed: cmp.fixed };
        await aput('item:' + it.id, it);
        head.engine = ver;
        const col = cloudCol(); if (col) { try { await col.doc(it.id).update({ engine: ver, sig: JSON.stringify(sig).slice(0, 180000), ai: it.ai || null }); } catch (e) { /* 무시 */ } }
        await new Promise(res => setTimeout(res, 300));
      }
      await aput('list', list);
      say(out.reread || out.aiItems ? `보관한 악보 ${list.length}개 · 이번에 다시 읽은 악보 ${out.reread}개(달라진 마디 ${out.changedBars}개)` + (out.aiItems ? ` · Claude 비교 ${out.aiItems}개(고친 숫자 ${out.aiFixed}개)` : '') : `보관한 악보 ${list.length}개 · 모두 지금 엔진으로 확인돼 있어요`);
      return out;
    }).catch(e => { console.warn('악보 보관함 시작 작업', e); return null; });
    return startP;
  }

  // ---------- 다른 사람 기록 검사·학습 (주인) ----------
  function pendingCount() {
    return init().then(() => {
      if (!S.db || !S.owner) return 0;
      return S.db.collection('usage').get().then(us => Promise.all(us.docs.map(u => S.db.collection('usage/' + u.id + '/items').where('reviewed', '==', false).get().then(s => s.docs.length).catch(() => 0))))
        .then(a => a.reduce((x, y) => x + y, 0)).catch(() => 0);
    });
  }
  function imgFromData(url) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; }); }
  function reviewPending(onStatus) {
    let L = root.ScoreLearn;
    // 학습 엔진(learn.js)이 아직 없으면 먼저 불러옴 (공용 인식 엔진 준비)
    return init().then(() => (root.TabScan && root.TabScan.ready ? root.TabScan.ready().catch(() => {}) : null)).then(() => { L = root.ScoreLearn; }).then(() => {
      if (!S.db || !S.owner || !S.sample) return { reviewed: 0, taught: 0, note: 'claude.ai 안에서 주인이 열었을 때만 다른 사람 기록을 검사할 수 있어요' };
      let reviewed = 0, taught = 0, wrong = 0;
      return S.db.collection('usage').get().then(us => {
        let p = Promise.resolve();
        us.docs.forEach(u => {
          p = p.then(() => S.db.collection('usage/' + u.id + '/items').where('reviewed', '==', false).limit(20).get()).then(snap => {
            let q = Promise.resolve();
            snap.docs.forEach(doc => {
              const it = doc.data() || {}; const ds = (it.digits || []).filter(d => d.png);
              q = q.then(() => {
                if (onStatus) onStatus(`다른 사람 기록 검사 중… ${reviewed + 1}건째`);
                if (!ds.length) return doc.ref.update({ reviewed: true, reviewedAt: now() });
                return Promise.all(ds.map(d => imgFromData(d.png))).then(ims => {
                  const items = ims.map((im, i) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
                    return { src: c, box: [c.width * .3, c.height * .25, c.width * .7, c.height * .75], g: c.height / 3, guess: ds[i].guess }; });
                  return askDigits(items, { title: it.title });
                }).then(R => {
                  const out = [], byFp = {};
                  R.answers.forEach(a => {
                    const d = ds[(+a.n || 0) - 1]; if (!d || !a.sure) return;
                    const v = a.fret == null ? null : String(+a.fret);
                    const ok = v === (d.guess == null ? null : String(d.guess)); if (!ok) wrong++;
                    out.push({ guess: d.guess, ai: v, ok, by: a.by });
                    if (d.fp && d.x != null) (byFp[d.fp] = byFp[d.fp] || []).push({ x: d.x, y: d.y, label: v });
                    if (v != null && /^\d{1,2}$/.test(v) && +v <= 24 && d.z && L) { try { L.add(new Float32Array(d.z.map(x => x / 255)), d.ratio || 1, v); taught++; S.taught++; } catch (e) { /* 무시 */ } }
                  });
                  reviewed++;
                  return Promise.all([doc.ref.update({ reviewed: true, reviewedAt: now(), review: out }), record('review', { from: u.id, title: it.title || '', results: out }), ...Object.keys(byFp).map(k => saveFix(k, byFp[k]))]);
                }).catch(e => record('ai-error', { what: 'review', code: e && e.code, message: String(e && e.message || e) }));
              });
            });
            return q;
          }).catch(() => {});
        });
        return p.then(() => { notify(); return { reviewed, taught, wrong }; });
      });
    });
  }

  // ---------- 기록 내보내기·가져오기 (GitHub 웹사이트·ChatGPT 기록을 claude.ai 쪽으로) ----------
  function exportLocal() {
    let a = []; try { a = JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch (e) { /* 무시 */ }
    const blob = new Blob([JSON.stringify({ schema: 'sooho-ai-journal-1', exported: now(), records: a }, null, 1)], { type: 'application/json' });
    if (root.TabGP && root.TabGP.save && root.claude) return root.claude.use('downloads').then(d => d ? d.save({ filename: 'ai-기록.json', data: blob }) : null).then(() => a.length);
    const u = URL.createObjectURL(blob), el = document.createElement('a'); el.href = u; el.download = 'ai-기록.json'; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
    return Promise.resolve(a.length);
  }
  function importFile(file) {
    return file.text().then(t => { const o = JSON.parse(t); const rs = (o && o.records) || []; let p = Promise.resolve(), n = 0;
      rs.forEach(r => { p = p.then(() => {
        const o = Object.assign({}, r, { importedFrom: r.who || '이 기기', importedAt: now() });
        // 주인이 가져온 '검사 대기' 기록은 다른 사람 기록과 같은 자리(usage/가져온기록)에 두어 [검사·학습]에 들어가게
        if (r.kind === 'pending' && S.db && S.owner) return S.db.doc('usage/imported').set({ last: now(), who: '가져온 기록' }, { merge: true }).then(() => S.db.doc('usage/imported/items/' + key()).set(Object.assign(o, { reviewed: false })));
        return record(r.kind === 'pending' ? 'pending' : 'imported', Object.assign(o, r.kind === 'pending' ? { reviewed: false } : {}));
      }).then(() => { n++; }); });
      return p.then(() => n); });
  }

  // ---------- 작은 화면 ----------
  function panel(host, opt) {
    opt = opt || {};
    const box = document.createElement('div');
    box.className = 'aihelp';
    box.style.cssText = 'border:1px solid #d7cff0;border-radius:12px;padding:8px 12px;margin:8px 0;background:#f8f5ff;color:#222;font:14px/1.5 system-ui,sans-serif';
    box.innerHTML = '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>🤖 AI 도우미</b><span data-st style="color:#5b4a8a"></span>' +
      '<button type="button" data-rv hidden style="margin-left:auto;padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;background:#fff;color:#6a4fc8;font-weight:700;cursor:pointer">다른 사람 기록 검사·학습</button></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><input data-n type="text" maxlength="200" placeholder="AI에게 알려 줄 것·요청 (예: 이 곡은 드롭 D, 가사는 …)" style="flex:1;min-width:180px;padding:7px;border:1px solid #bbb;border-radius:8px">' +
      '<button type="button" data-ns style="padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;background:#6a4fc8;color:#fff;font-weight:700;cursor:pointer">기록·전달</button></div>' +
      '<details style="margin-top:6px"><summary style="cursor:pointer;color:#5b4a8a">기록 내보내기/가져오기</summary>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" data-ex style="padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;background:#fff;color:#6a4fc8;cursor:pointer">이 기기 기록 내보내기</button>' +
      '<label style="padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;color:#6a4fc8;cursor:pointer">기록 가져오기<input data-im type="file" accept=".json,application/json" hidden></label></div>' +
      '<p style="font-size:12px;color:#777;margin:4px 0 0">GitHub 웹사이트 등 Claude 밖에서 쌓인 기록은 내보낸 뒤 Claude 안에서 가져오면 함께 검사·학습해요.</p></details>' +
      '<div data-ar style="font-size:13px;color:#2e6b3a;margin-top:4px"></div>' +
      '<div data-m role="status" style="font-size:13px;color:#5b4a8a;min-height:18px;margin-top:4px"></div>';
    host.appendChild(box);
    const $ = q => box.querySelector(q);
    const paint = st => {
      $('[data-st]').textContent = st.ai ? `내 Claude 연결됨 · 실시간으로 묻고 배워요 (물음 ${st.asked} · 배움 ${st.taught} · 기록 ${st.recorded})`
        : st.anyAi && !st.owner ? '기록만 남겨요 (주인이 나중에 Claude로 검사·학습)'
        : st.cloud ? '기록만 남겨요' : 'Claude 밖에서 열었어요 · 이 기기에만 기록';
      $('[data-rv]').hidden = !st.claude;
      $('[data-ar]').textContent = st.archMsg ? '📚 ' + st.archMsg : st.archCount ? `📚 보관한 악보 ${st.archCount}개 (원본+변환 결과) · 시작할 때마다 다시 읽어 비교해요` : '📚 악보를 인식하면 원본과 변환 결과를 같이 보관하고, 시작할 때마다 비교해요';
    };
    S.listeners.push(paint); paint(state());
    $('[data-ex]').onclick = () => exportLocal().then(n => { $('[data-m]').textContent = `이 기기 기록 ${n}건을 파일로 내보냈어요.`; }).catch(e => { $('[data-m]').textContent = '내보내지 못했어요: ' + (e && e.message || e); });
    $('[data-im]').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; importFile(f).then(n => { $('[data-m]').textContent = `기록 ${n}건을 가져와 합쳤어요.` + (state().claude ? ' [다른 사람 기록 검사·학습]으로 검사할 수 있어요.' : ''); }).catch(() => { $('[data-m]').textContent = '읽을 수 없는 기록 파일이에요.'; }); };
    init().then(st => { paint(st); if (st.claude) pendingCount().then(n => { if (n) $('[data-rv]').textContent = `다른 사람 기록 검사·학습 (${n}건)`; }); });
    $('[data-ns]').onclick = () => { const v = $('[data-n]').value.trim(); if (!v) return; note(v, { title: opt.title ? opt.title() : '' }).then(() => { $('[data-n]').value = ''; $('[data-m]').textContent = '기록했어요. 이 곡을 Claude에게 물을 때 함께 전달해요.'; }); };
    $('[data-rv]').onclick = () => { const b = $('[data-rv]'); b.disabled = true; reviewPending(t => { $('[data-m]').textContent = t; }).then(r => { $('[data-m]').textContent = r.note || `검사 ${r.reviewed}건 · 엔진이 틀린 숫자 ${r.wrong} · 새로 배운 모양 ${r.taught} · 고친 답은 같은 파일에 다음부터 자동 적용 (GitHub 반영은 매일 자동)`; b.textContent = '다른 사람 기록 검사·학습'; }).finally(() => { b.disabled = false; }); };
    return box;
  }

  root.AIHelp = { hook, fixDocId, saveFix, fixesOf: fp => FIXES[fp] || null, init, state, improve, archive, startup, compareAll, sigOf, archList, fingerprint, loadFixes, reviewPending, pendingCount, note, record, panel, exportLocal, importFile, onChange: f => S.listeners.push(f) };
  init();
  // 프로그램을 시작하면(조금 뒤, 화면이 뜬 다음) 보관한 악보 비교·개선 작업을 시작한다
  if (typeof document !== 'undefined') setTimeout(() => { try { startup(); } catch (e) { /* 무시 */ } }, 6000);
})(typeof window !== 'undefined' ? window : globalThis);
