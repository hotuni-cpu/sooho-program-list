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
  function state() { return { ai: claudeLive(), claude: claudeLive(), anyAi: !!S.sample, owner: S.owner, cloud: !!S.db, id: S.id, asked: S.asked, taught: S.taught, recorded: S.recorded }; }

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
  let fixesP = null;
  function loadFixes() {
    if (fixesP) return fixesP;
    const fromFile = (typeof fetch === 'function' ? fetch((root.TabScan && document.querySelector('script[src*="aihelp.js"]') ? document.querySelector('script[src*="aihelp.js"]').src.replace(/aihelp\.js.*$/, '') : '') + 'learned-fixes.json', { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null).then(j => { if (j && j.fixes) Object.keys(j.fixes).forEach(k => { FIXES[k] = j.fixes[k]; }); }).catch(() => {}) : Promise.resolve());
    fixesP = fromFile.then(() => init()).then(() => S.db ? S.db.collection('fixes').get().then(sn => sn.docs.forEach(d => { const v = d.data && d.data(); if (v && v.digits) FIXES[d.id] = v; })).catch(() => {}) : null);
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
    const cur = FIXES[fp] || { digits: [] };
    list.forEach(q => { const i = cur.digits.findIndex(o => Math.abs(o.x - q.x) < .004 && Math.abs(o.y - q.y) < .004); if (i >= 0) cur.digits[i] = q; else cur.digits.push(q); });
    cur.t = now(); cur.by = 'Claude 검사'; FIXES[fp] = cur;
    return S.db && S.owner ? S.db.doc('fixes/' + fp).set(cur).catch(() => {}) : Promise.resolve();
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
    });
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
      '<div data-m role="status" style="font-size:13px;color:#5b4a8a;min-height:18px;margin-top:4px"></div>';
    host.appendChild(box);
    const $ = q => box.querySelector(q);
    const paint = st => {
      $('[data-st]').textContent = st.ai ? `내 Claude 연결됨 · 실시간으로 묻고 배워요 (물음 ${st.asked} · 배움 ${st.taught} · 기록 ${st.recorded})`
        : st.anyAi && !st.owner ? '기록만 남겨요 (주인이 나중에 Claude로 검사·학습)'
        : st.cloud ? '기록만 남겨요' : 'Claude 밖에서 열었어요 · 이 기기에만 기록';
      $('[data-rv]').hidden = !st.claude;
    };
    S.listeners.push(paint); paint(state());
    $('[data-ex]').onclick = () => exportLocal().then(n => { $('[data-m]').textContent = `이 기기 기록 ${n}건을 파일로 내보냈어요.`; }).catch(e => { $('[data-m]').textContent = '내보내지 못했어요: ' + (e && e.message || e); });
    $('[data-im]').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; importFile(f).then(n => { $('[data-m]').textContent = `기록 ${n}건을 가져와 합쳤어요.` + (state().claude ? ' [다른 사람 기록 검사·학습]으로 검사할 수 있어요.' : ''); }).catch(() => { $('[data-m]').textContent = '읽을 수 없는 기록 파일이에요.'; }); };
    init().then(st => { paint(st); if (st.claude) pendingCount().then(n => { if (n) $('[data-rv]').textContent = `다른 사람 기록 검사·학습 (${n}건)`; }); });
    $('[data-ns]').onclick = () => { const v = $('[data-n]').value.trim(); if (!v) return; note(v, { title: opt.title ? opt.title() : '' }).then(() => { $('[data-n]').value = ''; $('[data-m]').textContent = '기록했어요. 이 곡을 Claude에게 물을 때 함께 전달해요.'; }); };
    $('[data-rv]').onclick = () => { const b = $('[data-rv]'); b.disabled = true; reviewPending(t => { $('[data-m]').textContent = t; }).then(r => { $('[data-m]').textContent = r.note || `검사 ${r.reviewed}건 · 엔진이 틀린 숫자 ${r.wrong} · 새로 배운 모양 ${r.taught} · 고친 답은 같은 파일에 다음부터 자동 적용 (GitHub 반영은 매일 자동)`; b.textContent = '다른 사람 기록 검사·학습'; }).finally(() => { b.disabled = false; }); };
    return box;
  }

  root.AIHelp = { init, state, improve, fingerprint, loadFixes, reviewPending, pendingCount, note, record, panel, exportLocal, importFile, onChange: f => S.listeners.push(f) };
  init();
})(typeof window !== 'undefined' ? window : globalThis);
