/* 공용 악보 인식 엔진 — 수호의 프로그램 1·2·3번이 함께 쓴다 (2026-11-29, Claude).
 * 악보 그림(사진·캡처) -> V4 인식(score-v3.js + score-v4.js + learn.js) -> 타브 자료(tabgp.js 형식) -> 기타프로 파일
 *
 *   TabScan.ready()                      인식 엔진 파일을 불러온다 (이미 있으면 그대로)
 *   TabScan.recognize(그림들, opt)        그림/파일 목록 -> { models, tab, report }
 *   TabScan.toTab(models, opt)           V4 인식 결과(모델 목록, 위에서 아래 순서) -> 타브 자료
 *   TabScan.mount(상자, opt)              "악보 사진 → 기타프로" 작은 화면을 붙인다 (1·2번에서 사용)
 *
 * 박자: 기둥에 붙은 빔·꼬리 개수로 음 길이를 정한다 (없음=4분, 1개=8분, 2개=16분). 기둥이 없으면 4분음표로 보고,
 * 마디가 박자표보다 짧아도 쉼표를 지어 넣지 않고(쉼표는 그림에서 찾은 것만, 2026-12-02), 길면 음 길이를 반씩 줄여 맞춘다. 줄 번호: 맨 위 줄 = 가장 높은 줄. */
(function (root) {
  'use strict';
  const STD = { 6: [40, 45, 50, 55, 59, 64], 4: [28, 33, 38, 43] };
  const REST_UNITS = { wrest: 16, hrest: 8, qrest: 4, erest: 2, srest: 1, trest: 1 };
  const ALLOWED = [16, 12, 8, 6, 4, 3, 2, 1];

  function base() {
    const s = document.querySelector('script[src*="tabscan.js"]');
    return s ? s.src.replace(/tabscan\.js.*$/, '') : '';
  }
  function load(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src + ' 을(를) 불러오지 못했어요'));
      document.head.appendChild(s);
    });
  }
  let readyP = null;
  function ready() {
    if (root.ScoreV3 && root.ScoreV4 && root.TabGP && root.NoteBeat) return Promise.resolve();
    if (readyP) return readyP;
    const b = base(), v = '?v=4.4.75';
    readyP = (root.ScoreV3 ? Promise.resolve() : load(b + 'score-v3.js?v=3.0.19'))
      .then(() => root.ScoreV4 ? null : load(b + 'score-v4.js' + v))
      .then(() => root.ScoreLearn ? null : load(b + 'learn.js?v=10').catch(() => null))
      .then(() => root.TabGP ? null : load(b + 'tabgp.js' + v))
      .then(() => root.NoteBeat ? null : load(b + 'notebeat.js?v=1.3.4').catch(() => null))   // 오선보 박자 읽기(없어도 나머지는 동작)
      .catch(e => { readyP = null; throw e; });
    return readyP;
  }

  // ---------- 조성 찾기 (Krumhansl 조성 윤곽) ----------
  const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // 장조 으뜸음 -> 조표 개수(+샵, -플랫)
  const ACC_OF = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
  const MAJ_NAME = { 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#', '-1': 'F', '-2': 'Bb', '-3': 'Eb', '-4': 'Ab', '-5': 'Db', '-6': 'Gb', '-7': 'Cb' };
  const MIN_NAME = { 0: 'A', 1: 'E', 2: 'B', 3: 'F#', 4: 'C#', 5: 'G#', 6: 'D#', 7: 'A#', '-1': 'D', '-2': 'G', '-3': 'C', '-4': 'F', '-5': 'Bb', '-6': 'Eb', '-7': 'Ab' };
  function chordRoot(c) {
    const m = /^([A-G])([b#]?)(m(?!aj))?/.exec(String(c || '').replace(/♭/g, 'b').replace(/♯/g, '#'));
    if (!m) return null;
    return { pc: (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, minor: !!m[3], flat: m[2] === 'b', sharp: m[2] === '#' };
  }
  /* 조성 찾기 (결과: {tonic, mode, accidentals, name, korean, doPc})
   * 1) 쓰인 음(길이 가중)·코드 음이 가장 많이 들어가는 장음계 7음 -> 조표(샵·플랫 개수) 결정
   * 2) 그 장조와 나란한조 단조 중: 조성 윤곽(Krumhansl) + 첫·끝 코드 + 마지막 박의 가장 낮은 음으로 고름 */
  function estimateKey(bars) {
    const h = new Array(12).fill(0); let flats = 0, sharps = 0, n = 0;
    const chords = [], lastLow = [];
    bars.forEach(b => b.beats.forEach(bt => {
      bt.notes.forEach(nt => { h[nt.pitch % 12] += bt.units; n++; });
      if (bt.notes.length) lastLow.push(Math.min(...bt.notes.map(x => x.pitch)) % 12);
      const r = chordRoot(bt.chord);
      if (r) { chords.push(r); h[r.pc] += 6; h[(r.pc + (r.minor ? 3 : 4)) % 12] += 3; h[(r.pc + 7) % 12] += 3; if (r.flat) flats++; if (r.sharp) sharps++; n++; }
    }));
    if (!n) return null;
    const MAJ = [0, 2, 4, 5, 7, 9, 11], total = h.reduce((a, b) => a + b, 0) || 1;
    const corr = (prof, t) => { let mx = 0, my = 0; for (let i = 0; i < 12; i++) { mx += h[i]; my += prof[i]; } mx /= 12; my /= 12; let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { const x = h[(i + t) % 12] - mx, y = prof[i] - my; a += x * y; b += x * x; c += y * y; } return a / (Math.sqrt(b * c) || 1); };
    // 1) 장음계 맞춤 (같으면 조성 윤곽이 높은 쪽)
    let doPc = 0, bestFit = -1, bestR = -2;
    for (let k = 0; k < 12; k++) {
      const fit = MAJ.reduce((a, d) => a + h[(k + d) % 12], 0) / total, r = Math.max(corr(KK_MAJ, k), corr(KK_MIN, (k + 9) % 12));
      if (fit > bestFit + 1e-6 || (Math.abs(fit - bestFit) <= 1e-6 && r > bestR)) { doPc = k; bestFit = fit; bestR = r; }
    }
    // 2) 장조 / 나란한조 단조
    const minT = (doPc + 9) % 12;
    let vMaj = corr(KK_MAJ, doPc), vMin = corr(KK_MIN, minT);
    const vote = (r, w) => { if (!r) return; if (r.pc === doPc && !r.minor) vMaj += w; if (r.pc === minT && r.minor) vMin += w; };
    vote(chords[0], .15); vote(chords[chords.length - 1], .3);
    if (lastLow.length) { const z = lastLow[lastLow.length - 1]; if (z === doPc) vMaj += .1; if (z === minT) vMin += .1; }
    const mode = vMin > vMaj ? 'minor' : 'major', tonic = mode === 'major' ? doPc : minT;
    let acc = ACC_OF[doPc];
    if (doPc === 6 && flats > sharps) acc = -6;
    if (doPc === 1 && sharps > flats) acc = 7;
    const name = mode === 'major' ? MAJ_NAME[acc] : MIN_NAME[acc];
    return { tonic, mode, accidentals: acc, name, korean: name.replace('b', '♭').replace('#', '♯') + (mode === 'major' ? '장조' : '단조'), doPc, fit: +bestFit.toFixed(2) };
  }
  const SOLFA_S = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
  const SOLFA_F = ['도', '레b', '레', '미b', '미', '파', '솔b', '솔', '라b', '라', '시b', '시'];
  /** 계이름 (이동 도: 장조 으뜸음 = 도, 단조는 나란한조 장조 으뜸음 = 도) */
  function solfa(pitch, key) { return key ? (key.accidentals < 0 ? SOLFA_F : SOLFA_S)[((pitch - key.doPc) % 12 + 12) % 12] : ''; }

  // 가사 글자 나누기: 한글은 한 글자씩, 영어는 단어씩
  // X 에 슬라이드 아웃 꼬리가 붙으면 높이를 알 수 없는 음이라 가운데쯤(7프렛)에서 시작하는 것으로 적는다
  const X_SLIDE_FRET = 7;
  function syllables(v) { return String(v || '').match(/[가-힣]|[A-Za-z']+|\d+/g) || []; }

  // ---------- 그림 준비 ----------
  function toCanvas(src) {
    if (src && src.getContext) return Promise.resolve(src);
    return createImageBitmap(src).then(bm => {
      const k = Math.min(1, 3840 / Math.max(bm.width, bm.height), Math.sqrt(8000000 / (bm.width * bm.height)));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
      if (bm.close) bm.close();
      return c;
    });
  }

  // PDF 악보: 쪽마다 폭 2400px 그림으로 (1번 뷰어·3번과 같은 pdf.js 3.11.174)
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
  let pdfP = null;
  function pdfjs() {
    if (root.pdfjsLib) return Promise.resolve(root.pdfjsLib);
    if (!pdfP) pdfP = load(PDFJS + 'pdf.min.js').then(() => { root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; return root.pdfjsLib; }).catch(e => { pdfP = null; throw e; });
    return pdfP;
  }
  const isPdf = f => f && !f.getContext && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
  function pdfPages(f, onStatus) {
    return Promise.all([pdfjs(), f.arrayBuffer()]).then(r => r[0].getDocument({ data: new Uint8Array(r[1]) }).promise).then(pdf => {
      const out = []; let p = Promise.resolve();
      for (let n = 1; n <= Math.min(pdf.numPages, 40); n++) p = p.then(() => { if (onStatus) onStatus('PDF ' + n + ' / ' + pdf.numPages + '쪽 그리는 중…'); return pdf.getPage(n); }).then(pg => {
        const v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 2400 / v1.width }), c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        return pg.render({ canvasContext: x, viewport: vp }).promise.then(() => out.push(c));
      });
      return p.then(() => { try { pdf.destroy(); } catch (e) { /* 무시 */ } return out; });
    });
  }
  /** 파일(사진·PDF)·캔버스 목록 -> 쪽 그림 목록 */
  function pages(list, onStatus) {
    const out = []; let p = Promise.resolve();
    Array.from(list || []).forEach(f => { p = p.then(() => isPdf(f) ? pdfPages(f, onStatus).then(cs => cs.forEach(c => out.push(c))) : out.push(f)); });
    return p.then(() => out);
  }

  // ---------- 음 길이 ----------
  function fitUnits(u) { for (const a of ALLOWED) if (a <= u + 1e-6) return a; return 1; }

  /* 기둥만 있는 2분음표 (2026-12-02 자습, 저장된 원본 12마디): 어떤 그림체는 2분음표도 4분음표와 같은 기둥(꼬리·빔 없음)으로 그리고 뒤 간격만 넓게 둔다
     (그 악보: 8분 약 52, 4분 약 75, 2분 약 117 화소). 마디가 정확히 4분 하나만큼 모자라고, 꼬리 없는 기둥 음 가운데 뒤 간격이
     같은 줄 8분음표 간격(가운데값)의 1.85배 이상인 음이 딱 하나면 그 음을 2분음표로 본다. 추측으로 쉼표를 넣는 것이 아니라 그림의 간격이 근거. */
  /* 박자가 오선보에만 있는 악보 (2026-12-06 수호: 「엔진이 박자를 셀 수 있도록 업그레이드 해 줘」):
     타브에 박자 기둥이 하나도 없는 마디는 위 오선보의 음표·쉼표 길이(notebeat.js 가 읽은 것)를 가져온다.
     조건(틀린 박자를 넣지 않게): 오선보 마디의 합이 박자표와 정확히 같고, 타브의 음이 모두 오선보 음표와 가로 자리로 하나씩 짝지어질 때만.
     오선보에만 있고 타브 숫자가 없는 음표는 앞 음에서 이어지는 음(붙임줄 뒤 음 — 타브는 숫자를 안 적는다)으로, 쉼표는 오선보에 그려진 것만 넣는다. */
  /* 오선보 음높이로 타브 숫자 검산 (2026-12-06 수호가 고른 인식률 아이디어 1번):
     오선보 음표 머리가 놓인 자리(줄·칸)와 타브 숫자가 내는 음을 가로 자리로 짝지어 견준다.
     음자리표는 읽지 않는다 — 곡 전체에서 가장 잘 맞는 「맨 아랫줄의 음이름」과 옥타브를 통계로 정한다(85% 넘게 맞을 때만 믿음).
     음이름이 안 맞는(2반음 넘게 다른) 숫자는 같은 줄에서 오선보 음이 나는 프렛으로 고친다. 임시표(♯♭♮)가 붙은 음표는 반음이 달라질 수 있어 고치지 않고 세기만 한다. */
  /* 괄호 친 타브 숫자 「(8)」 찾기 (2026-12-06 수호: 「이음표를 잘 표현해 봐」): 기타프로식 악보는 붙임줄로 이어지는 음을 괄호 숫자로 적는다.
     숫자 왼쪽에 「(」, 오른쪽에 「)」 — 숫자 키만큼 길고 가늘며 가운데가 바깥으로 휜 획 — 이 둘 다 있으면 d.paren. (곧은 획은 1 이므로 휜 정도로 가른다) */
  function markParens(c, m) {
    if (!m || !m.digits || !m.digits.length) return 0;
    const W = c.width, H = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const dark = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const p = (y * W + x) * 4; return (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8 < 120; };
    const arc = (xa, xb, y0, y1, left) => {
      const h = y1 - y0 + 1, xs = []; let rows = 0;
      for (let y = y0; y <= y1; y++) { let a = -1, b = -1; for (let x = xa; x <= xb; x++) if (dark(x, y)) { if (a < 0) a = x; b = x; } if (a < 0) { xs.push(null); continue; } if (b - a + 1 > h * 0.34) return false; xs.push((a + b) / 2); rows++; }
      if (rows < h * 0.72) return false;
      const pick = (f0, f1) => { const v = xs.slice(Math.floor(h * f0), Math.ceil(h * f1)).filter(q => q != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
      const t = pick(0, 0.2), mid = pick(0.4, 0.6), bt = pick(0.8, 1); if (t == null || mid == null || bt == null) return false;
      const bow = left ? (t + bt) / 2 - mid : mid - (t + bt) / 2;     // 「(」는 가운데가 왼쪽으로, 「)」는 오른쪽으로
      return bow >= h * 0.07;
    };
    let n = 0;
    m.digits.forEach(g => {
      if (g.ignored || g.reject || !g.box) return;
      const x0 = Math.round(g.box[0]), y0 = Math.round(g.box[1]), x1 = Math.round(g.box[2]), y1 = Math.round(g.box[3]), h = y1 - y0 + 1, r = Math.max(4, Math.round(h * 0.62)), pad = Math.round(h * 0.12);
      if (h < 7) return;
      if (arc(x0 - r, x0 - 1, y0 - pad, y1 + pad, true) && arc(x1 + 1, x1 + r, y0 - pad, y1 + pad, false)) { g.paren = true; n++; }
    });
    return n;
  }
  function notationPitch(bars, models, report) {
    const NAT = [0, 2, 4, 5, 7, 9, 11], pairs = [];
    bars.forEach(b => {
      const m = models[b.mi], nbAll = m && m.noteBeat; if (!nbAll || !nbAll.systems || !nbAll.systems.length) return;
      const sys = nbAll.systems.filter(q => q.bot < b.sTop).sort((p, q) => q.bot - p.bot)[0]; if (!sys || b.sTop - sys.bot > sys.g * 16) return;
      const tol = Math.max(sys.g * 1.6, b.sG * 0.9), nb = sys.bars.find(q => Math.abs(q.x1 - b.edge) <= tol && (Math.abs(q.x0 - b.x0) <= tol || q === sys.bars[0])); if (!nb) return;
      const N = nb.events.filter(e => !e.rest && e.step != null), lim = Math.max(sys.g * 1.2, b.sG * 0.7);
      b.evs.forEach(t => {
        if (t.notes.length !== 1) return; const n = t.notes[0]; if (n.dead || n.tieDest || n.fret == null || n.pitch == null) return;
        let best = null, bd = 1e9; N.forEach(e => { const d = Math.abs(e.x - t.x); if (d < bd) { bd = d; best = e; } });
        if (best && bd <= lim) pairs.push({ n, step: best.step, acc: best.acc });
      });
    });
    if (pairs.length < 12) return;
    const natOf = (base, step) => { const k = base + step; return 12 * Math.floor(k / 7) + NAT[((k % 7) + 7) % 7]; };
    const agree = (base, p) => { const d = (((p.n.pitch - natOf(base, p.step)) % 12) + 12) % 12; return d === 0 || d === 1 || d === 11; };
    let base = 0, top = -1; for (let b0 = 0; b0 < 7; b0++) { const c = pairs.filter(p => agree(b0, p)).length; if (c > top) { top = c; base = b0; } }
    report.pitchPairs = pairs.length; report.pitchAgree = top;
    if (top < pairs.length * 0.85) return;
    /* 옥타브: 맞는 짝에서 (타브 음 − 오선 자리의 제자리음)을 12로 묶은 값의 가장 흔한 것. 음이름별 보통 변화(조표): 그 음이름의 맞는 짝에서 가장 흔한 반음 차 */
    const octC = {}, altC = {};
    pairs.forEach(p => { if (!agree(base, p)) return; const d = p.n.pitch - natOf(base, p.step), o = Math.round(d / 12) * 12; octC[o] = (octC[o] || 0) + 1; if (!p.acc) { const L = (((base + p.step) % 7) + 7) % 7; (altC[L] = altC[L] || {})[d - o] = ((altC[L] || {})[d - o] || 0) + 1; } });
    const modeOf = o => { let k0 = null, c0 = -1; Object.keys(o || {}).forEach(k => { if (o[k] > c0) { c0 = o[k]; k0 = +k; } }); return k0; };
    const oct = modeOf(octC); if (oct == null) return;
    let fixed = 0, left = 0; const maxFix = Math.max(2, Math.round(pairs.length * 0.15));
    pairs.forEach(p => {
      if (agree(base, p)) return;
      if (p.acc || fixed >= maxFix) { left++; return; }
      const L = (((base + p.step) % 7) + 7) % 7, alt = modeOf(altC[L]) || 0, want = natOf(base, p.step) + oct + alt, open = p.n.pitch - p.n.fret, fret = want - open;
      if (fret < 0 || fret > 24 || fret === p.n.fret) { left++; return; }
      p.n.fretWas = p.n.fret; p.n.fret = fret; p.n.pitch = want; p.n.byNotation = true; fixed++;
    });
    report.pitchFixed = fixed; report.pitchDoubt = left;
  }
  function notationBeats(bars, models, barUnits, report) {
    let lastNote = null; const why = k => { (report.nbWhy = report.nbWhy || {})[k] = (report.nbWhy[k] || 0) + 1; };
    const pieces = u => { const out = []; let left = u, guard = 0; while (left > 1e-6 && guard++ < 6) { const a = ALLOWED.find(v => v <= left + 1e-6); if (!a) return null; out.push(a); left -= a; } return left > 1e-6 ? null : out; };
    bars.forEach(b => {
      const keep = () => { const ne = b.evs.filter(e => e.notes.length); if (ne.length) lastNote = ne[ne.length - 1]; };
      const m = models[b.mi], nbAll = m && m.noteBeat;
      if (!nbAll || !nbAll.systems || !nbAll.systems.length || !b.evs.length || b.evs.some(e => e.timed) || b.evs.some(e => !e.notes.length)) { why('pre:' + (!nbAll ? 'nonb' : !b.evs.length ? 'empty' : b.evs.some(e => e.timed) ? 'timed' : 'rest')); return keep(); }
      const sys = nbAll.systems.filter(q => q.bot < b.sTop).sort((p, q) => q.bot - p.bot)[0];
      if (!sys || b.sTop - sys.bot > sys.g * 16) { why('nosys'); return keep(); }
      const tol = Math.max(sys.g * 1.6, b.sG * 0.9), nb = sys.bars.find(q => Math.abs(q.x1 - b.edge) <= tol && (Math.abs(q.x0 - b.x0) <= tol || q === sys.bars[0]));
      if (!nb || nb.full || nb.units !== barUnits) { why(!nb ? 'nobar' : nb.full ? 'full' : 'units' + nb.units); return keep(); }
      const T = b.evs.slice().sort((p, q) => p.x - q.x), N = nb.events.slice().sort((p, q) => p.x - q.x), used = new Map();
      let from = 0, ok = true;
      T.forEach(t => {
        let best = -1, bd = 1e9;
        for (let k = from; k < N.length; k++) { if (N[k].rest) continue; const d = Math.abs(N[k].x - t.x); if (d < bd) { bd = d; best = k; } }
        if (best < 0 || bd > Math.max(sys.g * 1.5, b.sG * 0.8)) { ok = false; return; }
        used.set(best, t); from = best + 1;
      });
      if (!ok) { why('pair' + T.length + '/' + N.filter(e => !e.rest).length); return keep(); }
      const out = [];
      let prev = lastNote, bad = false;
      N.forEach((n, k) => {
        const ps = pieces(n.units); if (!ps) { bad = true; return; }
        ps.forEach((u, pi) => {
          if (n.rest) { out.push({ x: n.x + pi, notes: [], units: u, timed: true, dot: false }); return; }
          const t = pi === 0 ? used.get(k) : null;
          if (t) { t.units = u; t.timed = true; t.dot = false; out.push(t); prev = t; return; }
          if (!prev) { bad = true; return; }
          prev.notes.forEach(z => { z.tieOrigin = true; });
          const e = { x: n.x + pi, notes: prev.notes.map(z => ({ string: z.string, fret: z.fret, pitch: z.pitch, dead: z.dead, tied: true, tieDest: true, fromNotation: true })), units: u, timed: true, dot: false, tieDest: true, src: prev.src };
          out.push(e); prev = e; report.notationTies = (report.notationTies || 0) + 1;
        });
      });
      if (bad || out.reduce((a, e) => a + e.units, 0) !== barUnits) { T.forEach(t => { t.timed = false; }); return keep(); }
      b.evs = out; report.notationBars = (report.notationBars || 0) + 1; report.timedBeats += out.length; report.guessedBeats = Math.max(0, report.guessedBeats - T.length);
      lastNote = prev;
    });
  }
  function halfByGap(bars, barUnits, report) {
    const gapsOf = b => { const ev = b.evs.slice().sort((p, q) => p.x - q.x); return ev.map((e, i) => ({ e, gap: i + 1 < ev.length ? ev[i + 1].x - e.x : null })); };
    const e8 = {};
    bars.forEach(b => gapsOf(b).forEach(({ e, gap }) => { if (gap && e.timed && e.units === 2 && !e.dot) (e8[b.sid] = e8[b.sid] || []).push(gap); }));
    bars.forEach(b => {
      const sum = b.evs.reduce((a, e) => a + e.units, 0); if (barUnits - sum !== 4) return;
      const g8 = (e8[b.sid] || []).slice().sort((p, q) => p - q); if (g8.length < 3) return;
      const med = g8[g8.length >> 1];
      const cand = gapsOf(b).filter(({ e, gap }) => gap && e.timed && e.units === 4 && !e.dot && e.notes.length && gap >= med * 1.85);
      if (cand.length !== 1) return;
      cand[0].e.units = 8; report.halfByGap = (report.halfByGap || 0) + 1;
    });
    /* 2026-12-06 수호: 「타브에 박이 안 맞을 때는 기둥이 4분음표가 아니라 2분음표일 수 있어, 그러면 2분음표로 표기해야 해」
       위 규칙(딱 4분 하나 모자람 + 후보 하나)을 넓힘: 마디가 4분음표 몇 개만큼(4·8·12칸) 모자라면, 꼬리·빔 없는 기둥 음 가운데 「뒤 간격이 넓은 것」부터 그 수만큼 2분음표로.
       근거는 그림의 간격: 마지막 음은 마디선까지의 거리. 후보가 필요한 수보다 많으면 고른 것의 간격이 남는 것보다 1.35배 넘게 넓을 때만(애매하면 그대로 둠). */
    bars.forEach(b => {
      if (!b.evs.length || b.evs.some(e => !e.timed)) return;
      const sum = b.evs.reduce((a, e) => a + e.units, 0), lack = barUnits - sum; if (lack <= 0 || lack % 4) return;
      const need = lack / 4, ev = b.evs.slice().sort((p, q) => p.x - q.x);
      const cand = ev.map((e, i) => ({ e, gap: i + 1 < ev.length ? ev[i + 1].x - e.x : (b.edge != null ? b.edge - e.x : 0) })).filter(({ e, gap }) => gap > 0 && e.units === 4 && !e.dot && e.notes.length && !e.grace);
      if (cand.length < need) return;
      cand.sort((p, q) => q.gap - p.gap);
      const pick = cand.slice(0, need), rest = cand.slice(need);
      const g8 = (e8[b.sid] || []).slice().sort((p, q) => p - q), q4 = g8.length >= 3 ? g8[g8.length >> 1] * 2 : 0;
      if (rest.length && pick[pick.length - 1].gap < rest[0].gap * 1.35) return;
      if (q4 && pick[pick.length - 1].gap < q4 * 1.35) return;
      pick.forEach(c => { c.e.units = 8; }); report.halfByGap = (report.halfByGap || 0) + need;
    });
  }

  // 한 마디 안의 사건(음·쉼표)들을 박자표 길이에 맞춘다
  function settle(evs, barUnits) {
    /* 쉼표는 그림에서 찾은 것만 (2026-12-02 수호: 「악보 만들 때 박자가 안 맞아도 추측으로 쉼표를 절대 넣지 않는다」):
       빈 마디를 온쉼표로 채우거나, 모자란 마디 끝을 쉼표로 채우던 것을 없앰. 모자란 마디는 그대로 두고(기타프로·alphaTab 은 마디 길이대로 재생), 넘칠 때만 아래에서 줄인다 */
    if (!evs.length) return [];
    const known = evs.some(e => e.timed);
    // 박자 정보가 하나도 없으면 마디를 고르게 나눈다
    if (!known) { const u = fitUnits(barUnits / evs.length); evs.forEach(e => { e.units = u; }); }
    let sum = evs.reduce((a, e) => a + e.units, 0), guard = 0;
    /* 마디가 넘치면 먼저 「꼬리 없는 기둥 하나 = 4분음표」로 읽은 것 중 박의 중간(엇박)에서 시작하는 것을 8분음표로 줄인다.
       (실제 악보: 4분·8분쉼표·8분·8분·8분·4분 에서 쉼표 뒤 8분음표의 꼬리를 못 읽어 4분으로 봄 → 전에는 마디 전체를 반으로 줄여 16분음표가 됐다)
       그래도 넘칠 때만 전체를 반으로 줄인다. */
    /* 점이 스타카토였던 경우(2026-12-01 수호: 「스타카토인데 인식을 못하고 있어 — 스타카토는 음표 최대 거리를 넘지 말고, 음 길이를 쪼개서(짧게)」):
       기둥 옆 점을 점음표로 읽어 마디가 넘치면, 그 점은 늘리는 점이 아니라 스타카토다 → 길이를 원래대로(1.5배 취소) 두고 스타카토 표시(소리는 짧게 끊김). */
    for (let k = 0; k < 8 && sum > barUnits; k++) {
      const e = evs.find(o => o.dot && o.notes.length && o.units % 3 === 0); if (!e) break;
      const u = e.units / 1.5; sum -= e.units - u; e.units = u; e.dot = false; e.dotStaccato = true;
      e.notes.forEach(nt => { if (!nt.dead) nt.staccato = true; });
    }
    let fix = 0;
    while (sum > barUnits && fix++ < 8) {
      let pos = 0, cand = null;
      for (const e of evs) { if (e.units === 4 && e.notes.length && pos % 4 !== 0) { cand = e; break; } pos += e.units; }
      if (!cand) cand = evs.find(e => !e.timed && e.units >= 4);
      if (!cand) break;
      cand.units = 2; sum -= 2;
    }
    while (sum > barUnits && guard++ < 3) { evs.forEach(e => { e.units = Math.max(1, fitUnits(e.units / 2)); }); sum = evs.reduce((a, e) => a + e.units, 0); }
    const out = evs.map(e => ({ units: e.units, notes: e.notes, chord: e.chord, rest: !e.notes.length, lyric: e.lyric, src: e.src, grace: e.grace }));   // 붙임줄은 음마다(n.tieOrigin / n.tieDest) 들어 있음
    return out;
  }

  // ---------- 인식 결과 -> 타브 자료 ----------
  /* models: ScoreV4.analyze 결과 목록 (위에서 아래 순서). opt: { title, artist, bpm, edits(행별 교정 목록, 3번용) } */
  function toTab(models, opt) {
    opt = opt || {};
    const E3 = root.ScoreV3;
    const bars = [], systems = [], report = { staves: 0, measures: 0, notes: 0, uncertain: 0, timedBeats: 0, guessedBeats: 0, rests: 0 };
    let nLines = 0, timeSig = Array.isArray(opt.timeSig) ? opt.timeSig.slice() : null, bpm = +opt.bpm || 0;   // opt.timeSig: 여러 단 악보(partTabs)가 정해 준 박자표
    const lastOn = {};   // 기타 줄(string)별 마지막 음 — 지워진 붙임줄 뒤 음의 프렛을 앞 음에서 가져온다(악보 줄이 바뀌어도 이어짐)
    models.forEach((m, mi) => {
      if (!m || !m.staves) return;
      // 붙임줄 뒤 숫자(다시 치지 않는 음) 표시
      try { if (root.ScoreV4 && root.ScoreV4.markTied) root.ScoreV4.markTied(m); } catch (e) { /* 무시 */ }
      if (!bpm && m.tempo && +m.tempo.value) bpm = +m.tempo.value;
      const staves = m.staves.slice().sort((a, b) => a.top - b.top);
      staves.forEach(s => {
        const G = s.gap, lines = s.lines.map(l => l.y);
        if (!nLines) nLines = lines.length;
        report.staves++;
        if (!timeSig && s.header && s.header.time && +s.header.time.n && +s.header.time.d) timeSig = [+s.header.time.n, +s.header.time.d];
        const inStaff = d => d.y >= s.top - G * .3 && d.y <= s.bot + G * .3;
        /* 오선보의 음자리표·조표·박자표 아래 자리(= 타브의 「TAB」 글자 자리)에 있는 숫자는 음이 아니다 — 음표가 없는 줄에서 TAB 글자를 1·8 로 읽던 것 */
        const hdSys = m.noteBeat && m.noteBeat.systems && m.noteBeat.systems.filter(q => q.bot < s.top && s.top - q.bot < q.g * 16).sort((p, q) => q.bot - p.bot)[0], hdEnd = s.partHead != null ? s.partHead : (hdSys && hdSys.headEnd || 0);   // partHead: 여러 단 악보(partTabs)가 정해 준 머리글 끝
        const digits = (m.digits || []).filter(d => !d.ignored && !d.reject && !d.merged && inStaff(d) && /^(\d{1,2}|X)$/.test(String(d.label)) && !(hdEnd && d.box && (d.box[0] + d.box[2]) / 2 <= hdEnd));
        const rests = (m.rests || []).filter(r => { const y = (r.box[1] + r.box[3]) / 2; return y >= s.top - G && y <= s.bot + G; });
        const chords = (m.texts || []).filter(t => t.kind === 'chord' && !t.section && (t.value || t.guess) &&
          /* 줄 맨 앞(4선 시작 바로 옆)의 글자는 마디 번호다 — 「39」를 「B9」로 읽어 코드로 넣던 실수 (2026-12-01, 퇴사할게여 39·87·95·101마디) */
          !(t.box[0] < s.x0 + G * .8 && t.box[2] < s.x0 + G * 2.2) && !/^\d+$/.test(String(t.value || t.guess)) &&   /* 네모 안 글자(리허설 마크 A·B·E…)는 코드로 읽지 않음 (2026-12-01 수호: 「네모 안의 영어를 모두 인식하지 말자」) */
          t.box[3] <= s.top + G * .2 && t.box[3] >= s.top - G * 4.5);
        const rh = s.rhythm || { stems: [], beams: [], flags: [] };
        // 계이름을 쓸 높이: 줄 아래로 내려간 기둥·빔 끝 중 가장 낮은 곳 (가사가 없는 박용)
        let low = s.bot;
        rh.stems.forEach(t => { if (t.far > low && t.far < s.bot + G * 6) low = t.far; });
        rh.beams.forEach(b => { if (b.y > low && b.y < s.bot + G * 6) low = b.y; });
        // 같은 세로줄(한 박)에 있는 숫자 묶기
        const cols = [], slideXs = [], graces = [];   // slideXs: 음이 아닌 것으로 본 「확신 없는 글자」 자리 = 슬라이드 표시일 가능성 (V4.4.39)
        digits.slice().sort((a, b) => a.x - b.x).forEach(d => {
          const c = cols.find(c => Math.abs(c.x - d.x) < G * .55);
          if (c) { c.ds.push(d); c.x = (c.x * (c.ds.length - 1) + d.x) / c.ds.length; } else cols.push({ x: d.x, ds: [d] });
        });
        /* 리듬(기둥)이 있는 줄에서, 기둥이 없는 숫자 칸은 음이 아닐 가능성이 높다 (실제 악보에서 본 실수):
         *  - 첫 기둥보다 왼쪽·줄 시작 근처 칸 = 박자표(4/4)나 TAB 글자를 숫자로 읽은 것 -> 버림 (위아래로 겹친 두 숫자는 박자표로 읽음)
         *  - 그 밖의 기둥 없는 한 글자 칸이 '1' 이거나 확실하지 않으면 = 쉼표나 마디선을 숫자로 읽은 것 -> 버림 (예전에는 4분쉼표로 바꿨지만, 쉼표는 그림에서 찾은 것만 — 2026-12-02 수호: 「추측으로 쉼표를 절대 넣지 않는다」) */
        const stemXs = rh.stems.map(t => t.x).sort((a, b) => a - b);
        if (stemXs.length >= 4) {
          for (let i = cols.length - 1; i >= 0; i--) {
            const c = cols[i];
            if (stemXs.some(x => Math.abs(x - c.x) < G * .6)) {
              /* 기둥이 가까이 있어도, 그 기둥에 더 가까운 확신한 숫자 칸이 따로 있으면 그 기둥은 그 칸의 것이다.
                 남은 「확신 없는 글자 하나」는 음이 아니라 슬라이드·꾸밈 표시 (2026-12-01 실제 PDF 94마디: 5 와 7 사이의 슬라이드 표시가 4? 로 음이 됨) */
              const d0 = c.ds[0];
              if (c.ds.length === 1 && E3 && E3.eligible && !E3.eligible(d0) && !d0.verified && !d0.pairLead) {
                const sx = stemXs.slice().sort((p, q) => Math.abs(p - c.x) - Math.abs(q - c.x))[0];
                if (cols.some(o => o !== c && Math.abs(o.x - sx) < Math.abs(c.x - sx) - 1 && o.ds.some(e => E3.eligible(e)))) { slideXs.push(c.x); cols.splice(i, 1); report.junkNearStem = (report.junkNearStem || 0) + 1; }
              }
              continue;
            }
            if (c.x < stemXs[0] - G && c.x < s.x0 + G * 6) {
              if (c.ds.length === 2 && !timeSig) { const o = c.ds.slice().sort((a, b) => a.y - b.y); if (/^[248]$/.test(o[1].label) && /^\d{1,2}$/.test(o[0].label)) timeSig = [+o[0].label, +o[1].label]; }
              report.headerJunk = (report.headerJunk || 0) + c.ds.length; cols.splice(i, 1); continue;
            }
            const d = c.ds[0];
            if (rh.beams.some(b => c.x >= b.l - G * .35 && c.x <= b.r + G * .35)) {
              /* 빔 아래에 있으면 기둥을 못 찾았어도 음이다(실제 악보: 빔 아래 1 이 쉼표로 바뀜). 다만 엔진이 확신하지 못한 글자 하나뿐이면 음이 아니라 슬라이드·꾸밈 표시다
                 (2026-12-01 「퇴사할게여」 64마디: 10 뒤의 슬라이드 표시를 4? 로 읽어 음이 하나 늘고 마디가 넘쳐 16분음표 줄이 됨) */
              if (c.ds.length === 1 && E3 && E3.eligible && !E3.eligible(d) && !d.verified && !d.pairLead) { slideXs.push(c.x); cols.splice(i, 1); report.junkUnderBeam = (report.junkUnderBeam || 0) + 1; }
              continue;
            }
            if (c.ds.length === 1 && (String(d.label) === '1' || (E3 && E3.eligible && !E3.eligible(d))) && !d.verified && !rests.some(r => Math.abs((r.box[0] + r.box[2]) / 2 - c.x) < G)) {
              report.stemlessDropped = (report.stemlessDropped || 0) + 1; cols.splice(i, 1);
            }
          }
        }
        // 슬라이드 아웃 꼬리가 붙은 숫자·X 찾기. 꼬리 달린 X 와 붙임줄로 이어진 앞의 X 도 같은 음(뮤트 아님)으로 본다
        const outs = (m.ornaments || []).filter(o => o.kind === 'slide' && o.out && o.near);
        const hasOut = d => outs.find(o => Math.abs(o.near.x - d.x) < 1.5 && Math.abs(o.near.y - d.y) < 1.5);
        const slideOf = d => {
          const o = hasOut(d); if (o) return o;
          if (String(d.label) !== 'X') return null;
          const linked = (m.ties || []).some(t => Math.abs((t.box[1] + t.box[3]) / 2 - d.y) < G * 1.1 && t.box[0] >= d.box[2] - 2 && t.box[0] - d.box[2] < G * .8 &&
            cols.some(c2 => c2.ds.some(e => e !== d && String(e.label) === 'X' && hasOut(e) && Math.abs(e.y - d.y) < 1.5 && e.box[0] >= t.box[2] - 2 && e.box[0] - t.box[2] < G * .8)));
          return linked ? {} : null;
        };
        /* 꾸밈음(2026-11-30 자습, 저장된 원본): 작은 숫자 + 다른 기둥의 절반도 안 되는 짧은 기둥. 박을 차지하지 않으므로 음으로 세지 않는다(세면 마디가 넘쳐 전체 길이가 반으로 줄어듦) */
        const med = a => { const v = a.slice().sort((p, q) => p - q); return v.length ? v[v.length >> 1] : 0; };
        const stemLen = med(rh.stems.map(t => Math.abs(t.b - t.a))), digH = med(cols.reduce((a, c) => a.concat(c.ds.filter(d => d.box).map(d => d.box[3] - d.box[1])), []));
        if (rh.stems.length >= 4 && stemLen && digH) for (let i = cols.length - 1; i >= 0; i--) {
          // (확인된 숫자여도 꾸밈음일 수 있다 — 「확인」은 숫자가 무엇인지에 대한 것이지 박을 차지하는지와는 상관없다. 실제 악보 52마디에서 확인된 꾸밈음 2 가 박으로 세어져 마디가 넘쳤음)
          const c = cols[i], d = c.ds[0]; if (c.ds.length !== 1 || !d.box) continue;
          const st = rh.stems.filter(t => Math.abs(t.x - c.x) < G * .45).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
          // 숫자 키 기준은 0.88배(전에는 0.8배: 쪽 그림을 0.99배로 줄였을 뿐인데 꾸밈음 키가 0.80배로 걸려 박으로 세어짐 — 실제 악보 52마디)
          if (st && !st.half && Math.abs(st.b - st.a) < stemLen * .55 && d.box[3] - d.box[1] < digH * .88) {
            cols.splice(i, 1); report.grace = (report.grace || 0) + 1;
            /* 꾸밈음을 버리지 않고 뒤 음 앞의 꾸밈음으로 붙인다 (2026-12-01 수호: 「이 부분은 인식이 잘못됐어, 꾸밈음을 넣어 줘야지」 — 퇴사할게여 18마디 [2]→4) */
            if (String(d.label) !== 'X' && /^\d+$/.test(String(d.label))) { let li = 0; lines.forEach((y, k) => { if (Math.abs(y - d.y) < Math.abs(lines[li] - d.y)) li = k; }); const string = lines.length - 1 - li, fret = +d.label; graces.push({ x: c.x, notes: [{ string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret }] }); }
          }
        }
        // 기둥 하나의 길이(16분 = 1): 빔/꼬리 개수로 4분·8분·16분, 옆에 점이 있으면 1.5배 (점4분 = 6, 점8분 = 3)
        const stemUnits = st => {
          /* 줄에서 멀리 떨어진 박자 줄(score-v4 ext, 2026-12-08 수호: 「짧은 기둥은 2분음표였네」): 짧은 기둥 = 2분음표(점이 있으면 점2분), 그 줄에서 기둥이 아예 없는 숫자 = 온음표 */
          if (!st) return rh.ext ? { units: 16, timed: true, dot: false } : { units: 4, timed: false, dot: false };
          if (st.half) { const d2 = !!st.dot || (rh.dotted || []).some(x => Math.abs(x - st.x) < G * .25); if (d2) report.dotted = (report.dotted || 0) + 1; report.halfStem = (report.halfStem || 0) + 1; return { units: d2 ? 12 : 8, timed: true, dot: d2 }; }
          const fl = rh.flags.find(f => Math.abs(f.x - st.x) < G * .25 && f.dir === st.dir);
          const nb = rh.beams.filter(b => st.x >= b.l - G * .22 && st.x <= b.r + G * .22 && b.dir === st.dir && Math.abs(b.y - st.far) < G * 1.1).length;
          const n = fl ? fl.n : nb; let units = n >= 2 ? 1 : n === 1 ? 2 : 4, dot = false;
          if (units >= 2 && (rh.dotted || []).some(x => Math.abs(x - st.x) < G * .25)) { units = units * 1.5; report.dotted = (report.dotted || 0) + 1; dot = true; }
          return { units, timed: true, dot };
        };
        const events = cols.map(c => {
          const notes = [], used = {};
          c.ds.forEach(d => {
            let li = 0; lines.forEach((y, i) => { if (Math.abs(y - d.y) < Math.abs(lines[li] - d.y)) li = i; });
            const string = lines.length - 1 - li; if (used[string]) return; used[string] = 1;
            const so = slideOf(d), isX = String(d.label) === 'X';
            const dead = isX && !so, fret = isX ? (so ? X_SLIDE_FRET : 0) : +d.label;
            if (E3 && E3.eligible && !E3.eligible(d)) report.uncertain++;
            if (so) {   // 슬라이드 아웃: X 여도 뮤트가 아니라 소리 나는 음 (GP 슬라이드 4=아래로 나감, 8=위로 나감)
              /* 2026-12-01 수호: 「X 에 슬라이드 아웃이 붙으면 뮤팅이 아니야, 아무 음이야」 → 악보에는 X 그대로 두고(dead 표시 + 슬라이드), 1번 뷰어가 소리를 만들 때 소리 나는 음으로 바꿔 낸다 */
              const nt = isX ? { string, fret: 0, pitch: (STD[lines.length] || STD[6])[string], dead: true, xSlide: true } : { string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret };
              if (so.out) { nt.slide = so.out === 'down' ? 4 : 8; report.slideOut = (report.slideOut || 0) + 1; }
              notes.push(nt); return;
            }
            notes.push(dead ? { string, fret, pitch: (STD[lines.length] || STD[6])[string], dead: true } : { string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret });
            if (d.slideInto && !dead) { notes[notes.length - 1].slide = (notes[notes.length - 1].slide || 0) | (d.slideInto === 'above' ? 32 : 16); report.slideIn = (report.slideIn || 0) + 1; }   /* 슬라이드 인 (V4.4.49) */
            if ((d.tied || d.paren) && !dead) { notes[notes.length - 1].tied = true; if (d.paren) notes[notes.length - 1].paren = true; }   // 붙임줄 뒤 숫자, 괄호 친 숫자 (8) = 앞 음에서 이어지는 음
            if (d.hopo && !dead && !d.tied) notes[notes.length - 1].hopo = true;   // 해머온·풀오프 호 뒤 숫자 (자습 2026-12-03)
            if (dead) report.dead = (report.dead || 0) + 1;
          });
          // 음 길이: 가장 가까운 기둥 + 빔/꼬리 개수
          const st = rh.stems.filter(t => Math.abs(t.x - c.x) < G * .45).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
          const su = stemUnits(st), units = su.units, timed = su.timed, dotFlag = su.dot;
          timed ? report.timedBeats++ : report.guessedBeats++;
          // 스타카토: 이 칸의 기둥 위에 점이 있으면 음마다 표시
          if (st && (rh.staccato || []).some(x => Math.abs(x - st.x) < G * .25)) { notes.forEach(nt => { if (!nt.dead) nt.staccato = true; }); report.staccato = (report.staccato || 0) + 1; }
          return { x: c.x, notes, units, timed, dot: dotFlag, src: { mi, x: c.x, g: G, low } };
        });
        /* 지워진 붙임줄 뒤 음(2026-12-01 수호: 「연음일 때 숫자를 지운 음을 프로그램이 인식을 못하네 … 그 음은 연음이다 라고 알려줘서 gp 로 바꿀 때 실수하지 않도록」).
           3번이 만든 악보는 붙임줄 뒤 숫자를 지우고 흰 빈칸으로 둔다. 전에는 숫자가 없으니 그 박을 통째로 빼먹어 뒤 음들이 앞으로 당겨지고 마디 끝에 쉼표가 붙었다
           (그림: 점4분 4 · [꾸밈음 2] 4 · ⌣(4) 4 4 2 → 점4분 4 · 4 · 4 4 · 2 · 쉼표 로 틀림).
           score-v4 lineGaps 가 찾은 「줄만 끊긴 빈칸」 자리에 기둥이 있으면(리듬이 없는 줄이면 빈칸만으로) 그 줄의 앞 음에 이어지는 음을 넣는다. 프렛은 아래에서 앞 음을 보고 정한다. */
        (s.gaps || []).forEach(gp => {
          const string = lines.length - 1 - gp.line;
          const st = rh.stems.filter(t => Math.abs(t.x - gp.x) < G * .6).sort((a, b) => Math.abs(a.x - gp.x) - Math.abs(b.x - gp.x))[0] || gp.stem;   // 숫자가 지워진 음의 기둥은 빈칸 찾기에서 직접 찾음 (V4.4.49)
          if (rh.stems.length >= 4 && !st) return;                              // 리듬이 있는 줄인데 기둥이 없으면 음 자리가 아니다(줄의 얼룩)
          if (st && !st.half && stemLen && Math.abs(st.b - st.a) < stemLen * .55) return;   // 꾸밈음 기둥
          const x = st ? st.x : gp.x;
          if (slideXs.some(q => Math.abs((typeof q === 'number' ? q : q.x) - x) < G * .5)) return;
          let e = events.find(o => Math.abs(o.x - x) < G * .55);
          if (e && e.notes.some(n => n.string === string)) return;
          if (!e) { const su = st && st.gapStem && !rh.stems.includes(st) ? { units: st.n >= 2 ? 1 : st.n === 1 ? 2 : 4, timed: true, dot: false } : stemUnits(st); e = { x, notes: [], units: su.units, timed: su.timed, dot: su.dot, src: { mi, x, g: G, low } }; events.push(e); su.timed ? report.timedBeats++ : report.guessedBeats++; }
          e.notes.push({ string, fret: -1, pitch: 0, tied: true, ghost: true });
        });
        events.sort((a, b) => a.x - b.x);
        const st0bar = (x0, x1) => (s.bars || []).some(bx => bx > x0 && bx < x1);
        /* 점8분 + 16분(2026-12-01 수호 보고, 「퇴사할게여」 64마디): 16분의 둘째 빔은 짧은 토막이라 빔으로 잡히지 않아 8분으로 읽혔고,
           점을 읽게 된 뒤로는 마디가 넘쳐 전체가 반으로 줄어 16분음표 줄로 바뀌었다. 점8분 바로 뒤의 8분은 16분으로 본다(둘이 합쳐 한 박). */
        /* 슬라이드(2026-12-01 수호: 「슬라이드 기호가 빠져서 아쉽다」): 두 음 사이에서 숫자가 아닌 비스듬한 표시를 찾았으면, 바로 앞 음에 「다음 음으로 미끄러짐」을 단다.
           앞 음과 다음 음이 모두 3칸 안에 있어야 하고, 사이에 마디선이 없어야 한다. */
        { const ne3 = events.filter(e => e.notes && e.notes.length).sort((a, b) => a.x - b.x);
          // 슬라이드 선이 닿아 있던 숫자(score-v4 leadOne 의 slideIn): 그 숫자 바로 왼쪽을 슬라이드 자리로 본다
          cols.forEach(c => { if (c.ds.some(d => d.slideIn)) slideXs.push({ x: c.x - G * .6, lead: true }); });
          slideXs.forEach(q => { const x = typeof q === 'number' ? q : q.x, lead = typeof q !== 'number'; let a = null, b = null; ne3.forEach(e => { if (e.x < x && (!a || e.x > a.x)) a = e; if (e.x > x && (!b || e.x < b.x)) b = e; });
            if (!a || !b || x - a.x > G * 3 || b.x - x > G * 3 || (s.bars || []).some(bx => bx > a.x && bx < b.x)) return;
            if (b.notes.some(n => (n.slide || 0) & 48)) return;   // 뒤 음에 슬라이드 인이 있으면 그 선은 앞 음에서 미끄러지는 선이 아님
            /* 앞 음과 같은 줄·같은 프렛이면 미끄러짐이 아니라 붙임줄(12⌣12)이다 → 뒤 음을 붙임줄 뒤 음으로 */
            const same = b.notes.filter(m2 => a.notes.some(n => n.string === m2.string && n.fret === m2.fret && !n.dead));
            if (same.length) { if (lead) { same.forEach(m2 => { m2.tied = true; }); report.tieFromTouch = (report.tieFromTouch || 0) + 1; } return; }
            let did = false; a.notes.forEach(n => { if (!n.dead && !n.slide) { n.slide = 1; did = true; } }); if (did) report.slide = (report.slide || 0) + 1; }); }
        { const ne2 = events.filter(e => e.notes && e.notes.length).sort((a, b) => a.x - b.x);
          for (let i = 0; i + 1 < ne2.length; i++) { const a = ne2[i], b = ne2[i + 1]; if (a.dot && a.units === 3 && b.units === 2 && !b.dot && b.x - a.x < G * 6 && !st0bar(a.x, b.x)) { b.units = 1; report.dotPair = (report.dotPair || 0) + 1; } } }
        /* 쉼표 정리 (2026-12-01, gpbench 「16분·화음」): ① 숫자 칸과 같은 자리(0.6칸 안)의 쉼표는 숫자를 쉼표로도 읽은 것 → 버림
           ② 한 쉼표를 두 번 찾은 것(1.4칸 안의 같은 종류) → 하나만. 쉼표가 하나 더 생기면 마디가 넘쳐 마디 전체 길이가 반으로 줄었음 */
        { const keep = [];
          rests.slice().sort((p, q) => p.box[0] - q.box[0]).forEach(r => {
            const x = (r.box[0] + r.box[2]) / 2;
            if (cols.some(c => Math.abs(c.x - x) < G * .6)) return;
            const dup = keep.find(k => k.label === r.label && Math.abs((k.box[0] + k.box[2]) / 2 - x) < G * 1.4);
            if (dup) { if ((r.box[3] - r.box[1]) * (r.box[2] - r.box[0]) > (dup.box[3] - dup.box[1]) * (dup.box[2] - dup.box[0])) keep[keep.indexOf(dup)] = r; return; }
            keep.push(r);
          });
          rests.length = 0; keep.forEach(r => rests.push(r)); }
        rests.forEach(r => { const u = REST_UNITS[r.label]; if (!u) return; report.rests++; events.push({ x: (r.box[0] + r.box[2]) / 2, notes: [], units: u, timed: true }); });
        events.sort((a, b) => a.x - b.x);
        // 꾸밈음: 바로 뒤(4칸 안, 마디선 넘지 않음)의 음에 붙임
        /* 숫자가 지워진 붙임줄 뒤 음 (2026-12-01 수호: 「여기서 생략된 2 를 찾아내야 함」 — 퇴사할게여 23마디 4번째 박): 3번이 만든 악보는 붙임줄로 이어지는 음의 숫자를 지운다.
           줄 끊김(lineGaps)을 못 찾았어도, 숫자도 쉼표도 없는 보통 길이 기둥이 있으면 바로 앞 음(8칸 안)이 이어지는 음으로 본다 */
        if (rh.stems.length >= 4 && stemLen) rh.stems.forEach(st => {
          if (Math.abs(Math.abs(st.b - st.a) - stemLen) > stemLen * .2) return;   // 보통 길이 기둥만 (빔 토막·점 기둥 아님)
          if (events.some(o => Math.abs(o.x - st.x) < G * .55) || graces.some(gq => Math.abs(gq.x - st.x) < G * .55) || slideXs.some(q => Math.abs((typeof q === 'number' ? q : q.x) - st.x) < G * .4)) return;
          const prev = events.filter(o => o.notes && o.notes.length && o.x < st.x && st.x - o.x < G * 8).sort((a, b) => b.x - a.x)[0]; if (!prev) return;
          if (events.some(o => !o.notes.length && o.x > prev.x && o.x < st.x)) return;   // 사이에 쉼표가 있으면 이어지는 음이 아님
          const ns = prev.notes.filter(n => !n.dead && n.fret >= 0); if (!ns.length) return;
          const su = stemUnits(st);
          events.push({ x: st.x, notes: ns.map(n => ({ string: n.string, fret: n.fret, pitch: n.pitch, tied: true, tieDest: true, fromStem: true })), units: su.units, timed: su.timed, dot: su.dot, src: { mi, x: st.x, g: G, low } });
          ns.forEach(n => { n.tieOrigin = true; }); report.tieStem = (report.tieStem || 0) + 1; su.timed ? report.timedBeats++ : report.guessedBeats++;
        });
        events.sort((a, b) => a.x - b.x);
        graces.forEach(gr => { const e = events.find(o => o.notes && o.notes.length && o.x > gr.x && o.x - gr.x < G * 4 && !(s.bars || []).some(bx => bx > gr.x && bx < o.x)); if (e) { e.grace = (e.grace || []).concat(gr.notes); report.graceKept = (report.graceKept || 0) + 1; } });
        // 지워진 붙임줄 뒤 음의 프렛: 같은 줄(string)의 바로 앞 음과 같다. 앞 음을 모르면 그 음은 넣지 않는다(박은 쉼표로 남아 뒤가 밀리지 않음)
        const prevOn = Object.assign({}, lastOn);   // 이 줄을 읽기 전, 앞 줄까지의 줄별 마지막 음 (줄 첫머리 괄호 음 잇기용)
        events.forEach(e => {
          e.notes = e.notes.filter(n => {
            if (!n.ghost) return true;
            const o = lastOn[n.string]; if (!o || o.dead) return false;
            n.fret = o.fret; n.pitch = o.pitch; n.tieDest = true; o.tieOrigin = true; if (o.staccato) n.staccato = true;
            report.tieGhost = (report.tieGhost || 0) + 1; return true;
          });
          e.notes.forEach(n => { lastOn[n.string] = n; });
        });
        // 붙임줄: 뒤 음은 앞 음에 이어지는 음(기타프로 Tie) — 숫자를 다시 쓰지 않고 계이름도 붙이지 않음
        { const ne = events.filter(e => e.notes.length);
          ne.forEach((e, i) => e.notes.forEach(n => { if (!n.tied) return;
            // 앞 음: 같은 줄에서 가장 가까운 앞 음이 같은 숫자여야 함 (사이에 다른 줄의 음이 끼어 있어도 됨)
            let found = false;
            for (let k = i - 1; k >= 0 && k >= i - 8; k--) { const o = ne[k].notes.find(z => z.string === n.string); if (!o) continue; found = true; if (o.fret === n.fret && !o.dead) { n.tieDest = true; o.tieOrigin = true; } break; }
            /* 줄 첫머리의 괄호 숫자 「(4)」 (자습 2026-12-06 오후): 붙임줄이 앞 줄 끝에서 넘어온 음 — 이 줄에 앞 음이 없으면 앞 줄의 같은 기타 줄 마지막 음과 잇는다 */
            if (!found && n.paren) { const o = prevOn[n.string]; if (o && o.fret === n.fret && !o.dead) { n.tieDest = true; o.tieOrigin = true; report.parenTie = (report.parenTie || 0) + 1; } }
          }));
          // 해머온·풀오프: 호로 이어진 뒤 음은 같은 줄의 바로 앞 음과 프렛이 달라야 함 (기타프로 HopoOrigin / HopoDestination)
          ne.forEach((e, i) => e.notes.forEach(n => { if (!n.hopo) return; delete n.hopo;
            for (let k = i - 1; k >= 0 && k >= i - 8; k--) { const o = ne[k].notes.find(z => z.string === n.string); if (!o) continue; if (o.fret !== n.fret && !o.dead && !n.dead) { n.hopoDest = true; o.hopoOrigin = true; report.hopo = (report.hopo || 0) + 1; } break; }
          }));
          ne.forEach(e => { if (e.notes.every(n => n.tieDest)) e.tieDest = true; }); }
        // 코드 이름: 왼쪽부터 차례로, 그 자리(또는 바로 뒤)의 박에 붙인다. 그 박에 이미 코드가 있으면 다음 박에(한 마디에 코드가 둘 이상인 경우를 버리지 않음)
        chords.slice().sort((p, q) => p.box[0] - q.box[0]).forEach(t => {
          const v = String(t.value || t.guess).replace(/♭/g, 'b').replace(/♯/g, '#');
          const cand = events.filter(e => e.x >= t.box[0] - G * .6);
          const e = cand.find(e => !e.chord) || (cand.length ? null : events[events.length - 1]);
          if (e && !e.chord) { e.chord = v; report.chords = (report.chords || 0) + 1; }
        });
        // 가사: 이 줄 바로 아래(다음 줄 위)에 있는 가사 글자를, 글자 위치에서 가장 가까운 음에 하나씩 붙임
        let lyRow = 0;
        if (opt.lyrics !== false) {
          const next = staves.find(t => t.top > s.bot);
          const lys = (m.texts || []).filter(t => t.kind === 'lyric' && !t.section && t.value && !t.deleted &&
            (t.box[1] + t.box[3]) / 2 > s.bot && (t.box[1] + t.box[3]) / 2 < (next ? next.top : s.bot + G * 9) &&
            t.box[2] > s.x0 && t.box[0] < s.x1).sort((a, b) => a.box[0] - b.box[0]);
          const noteEvs = events.filter(e => e.notes.length);
          // 음 사이 보통 간격 (가사가 음마다 한 글자씩 놓인 악보인지, 말하듯 한 덩어리로 붙여 쓴 악보인지 가름)
          const gaps = noteEvs.slice(1).map((e, i) => e.x - noteEvs[i].x).filter(d => d > 0).sort((a, b) => a - b);
          const noteGap = gaps.length ? gaps[gaps.length >> 1] : G * 3;
          const put = (e, text, sx, t) => {
            e.lyric = text; e.src.lyric = { x: sx, y: t.box[3], h: t.box[3] - t.box[1], g: G }; report.lyrics = (report.lyrics || 0) + syllables(text).length;
            if (t.box[3] > lyRow) lyRow = t.box[3];
          };
          lys.forEach(t => {
            const syl = syllables(t.value); if (!syl.length) return;
            const w = t.box[2] - t.box[0];
            if (syl.length >= 2 && w / syl.length < noteGap * .7) {
              // 붙여 쓴 가사(예: 「퇴사할게요」가 음 두세 개 폭 안에): 글자를 음마다 나누면 대부분 버려지므로,
              // 띄어쓰기 낱말째로 그 자리에서 가장 가까운 빈 음에(없으면 오른쪽 다음 빈 음에) 붙여 글자를 하나도 버리지 않는다
              const words = String(t.value).trim().split(/\s+/).filter(x => syllables(x).length);
              const total = words.reduce((n, x) => n + x.length, 0) + Math.max(0, words.length - 1);
              let pos = 0, lastIdx = -1;
              words.forEach(wd => {
                const sx = t.box[0] + (pos + wd.length / 2) / Math.max(1, total) * w; pos += wd.length + 1;
                const free = noteEvs.map((e, i) => [e, i]).filter(([e, i]) => !e.lyric && i > lastIdx);
                let pick = free.filter(([e]) => Math.abs(e.x - sx) < Math.max(G * 2.5, noteGap)).sort((a, b) => Math.abs(a[0].x - sx) - Math.abs(b[0].x - sx))[0];
                if (!pick) pick = free.filter(([e]) => e.x >= sx)[0];
                if (!pick) {   // 줄 끝이라 빈 음이 없으면 앞 낱말 뒤에 이어 붙임
                  const prev = lastIdx >= 0 ? noteEvs[lastIdx] : noteEvs[noteEvs.length - 1];
                  if (prev) { prev.lyric = (prev.lyric ? prev.lyric + ' ' : '') + wd; report.lyrics = (report.lyrics || 0) + syllables(wd).length; }
                  return;
                }
                put(pick[0], wd, sx, t); lastIdx = pick[1];
              });
              return;
            }
            syl.forEach((ch, i) => {
              const sx = t.box[0] + (i + .5) * w / syl.length;
              const e = noteEvs.filter(e => !e.lyric && Math.abs(e.x - sx) < Math.max(G * 1.6, w / syl.length)).sort((a, b) => Math.abs(a.x - sx) - Math.abs(b.x - sx))[0];
              if (!e) return;
              put(e, ch, sx, t);
            });
          });
        }
        // 이 줄의 가사 줄 높이(가사가 있으면 계이름을 모두 그 아래 한 줄로 맞춤)
        if (lyRow) events.forEach(e => { if (e.src) e.src.row = lyRow; });
        // 마디 나누기: 마디선 사이. 첫 마디선 앞(머리글 칸)에 아무것도 없으면 건너뜀
        /* 여러 단 악보(partTabs): 한 줄의 모든 단이 같이 쓰는 마디선(partEdges = [시작, 마디 끝…])을 받는다 — 빈 마디도 버리지 않고 온쉼표 마디로 둔다(파트끼리 마디가 밀리면 안 됨) */
        const edges = s.partEdges ? s.partEdges.slice() : [s.x0].concat((s.bars || []).filter(x => x > s.x0 + G * .3 && x < s.x1 - G * .3).sort((a, b) => a - b), [s.x1]);
        let inSys = 0;
        for (let i = 1; i < edges.length; i++) {
          const evs = events.filter(e => e.x > edges[i - 1] && e.x <= edges[i]);
          if (!evs.length && s.partEdges) { bars.push({ evs: [{ x: (edges[i - 1] + edges[i]) / 2, notes: [], units: 16, timed: true, wholeRest: true }], edge: edges[i], x0: edges[i - 1], sTop: s.top, sG: G, sid: report.staves, mi }); inSys++; report.restBars = (report.restBars || 0) + 1; continue; }
          if (!evs.length) {
            /* 타브는 비었지만 오선보에 온쉼표가 그려진 마디(전주의 쉬는 마디)는 버리지 않는다 — 버리면 마디 번호가 밀린다 */
            const nbA = m.noteBeat, sy = nbA && nbA.systems && nbA.systems.filter(q => q.bot < s.top).sort((p, q) => q.bot - p.bot)[0];
            const tl = sy ? Math.max(sy.g * 1.6, G * 0.9) : 0, nbB = sy && s.top - sy.bot < sy.g * 16 && sy.bars.find(q => Math.abs(q.x1 - edges[i]) <= tl && (Math.abs(q.x0 - edges[i - 1]) <= tl || q === sy.bars[0]));
            if (!nbB || !nbB.full) continue;
            bars.push({ evs: [{ x: (edges[i - 1] + edges[i]) / 2, notes: [], units: 16, timed: true, wholeRest: true }], edge: edges[i], x0: edges[i - 1], sTop: s.top, sG: G, sid: report.staves, mi }); inSys++; report.restBars = (report.restBars || 0) + 1;
            continue;
          }
          /* 끝 마디선(굵은 선)을 숫자 1 → 쉼표로 읽어 생긴 헛마디 (gpbench: 마디 수가 맞는 악보 11/22 의 주원인): 줄 끝의 좁은 칸(2.5칸 미만)에 쉼표만 있으면 마디가 아님 */
          if (!s.partEdges && i === edges.length - 1 && edges[i] - edges[i - 1] < G * 2.5 && evs.every(e => !e.notes.length)) continue;
          bars.push({ evs, edge: edges[i], x0: edges[i - 1], sTop: s.top, sG: G, sid: report.staves, mi }); inSys++;
        }
        if (inSys) systems.push(inSys);   // 원본 악보 한 줄의 마디 수 (2026-12-01 수호: 「원본 악보와 비교하려고 한 줄에 몇 마디인지 원본대로」)
      });
    });
    timeSig = timeSig || [4, 4];
    const barUnits = 16 * timeSig[0] / timeSig[1];
    bars.forEach(b => { if (b.evs.length === 1 && b.evs[0].wholeRest) b.evs[0].units = ALLOWED.includes(barUnits) ? barUnits : 16; });
    notationPitch(bars, models, report);
    notationBeats(bars, models, barUnits, report);
    halfByGap(bars, barUnits, report);
    /* at: 이 마디가 어느 그림(page)의 어디(edge = 오른쪽 마디선)에 있었고, 맞추기 전 읽은 길이(raw, 16분음표 단위)가 얼마였나 — 7번 「이어 붙인 곳 박자 검사」가 씀 */
    const tabBars = bars.map(b => { const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length; return { beats: settle(b.evs, barUnits), at: { page: b.mi, edge: b.edge, raw, timed, n: b.evs.length } }; });
    if (!tabBars.length) tabBars.push({ beats: settle([], barUnits) });
    tabBars.forEach(b => b.beats.forEach(bt => { report.notes += bt.notes.length; }));
    // 조성 찾기 -> opt.solfa 를 켰을 때만, 가사가 없어도 음이 있는 모든 박에 멜로디(가장 높은 음)의 계이름
    const key = estimateKey(tabBars);
    if (key) {
      report.key = key.korean;
      if (opt.solfa) tabBars.forEach(b => b.beats.forEach(bt => { if (bt.notes.length && !bt.notes.every(n => n.tieDest)) { bt.solfa = solfa(Math.max(...bt.notes.filter(n => !n.tieDest).map(n => n.pitch)), key); report.solfa = (report.solfa || 0) + 1; } }));
    }
    report.measures = tabBars.length;
    report.systems = systems.slice();
    const tuning = (STD[nLines] || STD[6]).slice();
    return {
      title: opt.title || '인식한 악보', artist: opt.artist || '', bpm: bpm || 90, timeSig, tuning, capo: 0,
      instrument: nLines === 4 ? 'bass4' : 'acoustic', bars: tabBars, key, report, systems: systems.slice(),   // 원본 줄마다 마디 수 → 기타프로 파일의 SystemsLayout
      // 2번 프로그램 화면에서 재생할 때 쓰는 시간표 (16분음표 하나의 초)
      map: { mode: 'fixed', shift: 0, offset: 0, spu: 60 / (bpm || 90) / 4 }, noteCount: report.notes, dropped: 0, simplified: 0, piano: false
    };
  }

  /** 빨간 계이름을 그릴 자리: 모델(줄)별 [{x, y, size, text}] (모델 좌표)
   *  가사가 있는 줄은 가사 줄 아래 한 줄에, 가사가 없는 줄은 기둥·빔 아래에 모든 음표의 계이름을 씀 */
  function solfaMarks(tab, nModels) {
    const out = Array.from({ length: nModels }, () => []);
    tab.bars.forEach(b => b.beats.forEach(bt => {
      const s = bt.src; if (!bt.solfa || !s || out[s.mi] == null) return;
      const l = s.lyric, g = (l && l.g) || s.g || 10;
      const y = s.row ? s.row + g * .75 : (s.low || 0) + g * 1.1;
      /* 가로 자리는 가사 글자가 아니라 음표(숫자) 바로 아래 (2026-11-30 수호 요청) */
      out[s.mi].push({ x: s.x, y, size: g * .9, text: bt.solfa });
    }));
    return out;
  }

  // ---------- 가사 글자 읽기 (3번과 같은 ocr/ 폴더의 Tesseract 한국어) ----------
  let ocrP = null;
  function ocrWorker() {
    if (ocrP) return ocrP;
    const b = base() + 'ocr/';
    ocrP = (root.Tesseract ? Promise.resolve() : load(b + 'tesseract.min.js'))
      .then(() => root.Tesseract.createWorker('kor', 1, { workerPath: b + 'worker-wrap.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false }))
      .catch(e => { ocrP = null; throw e; });
    return ocrP;
  }
  function crop(src, b) {
    const w = Math.max(1, Math.round(b[2] - b[0] + 1)), h = Math.max(1, Math.round(b[3] - b[1] + 1)), k = Math.max(1, Math.min(12, Math.ceil(72 / h), Math.floor(3000 / w))), p = 16;
    const c = document.createElement('canvas'); c.width = w * k + 2 * p; c.height = h * k + 2 * p;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, b[0], b[1], w, h, p, p, w * k, h * k);
    return c;
  }
  /* 가사 글자의 ㅇ↔ㅁ 바로잡기 (자습 2026-12-05). 한글 글자 읽기가 굵은 글꼴의 ㅇ 을 ㅁ 으로 자주 읽음(어→며, 억→먹, 상→삼, 강→감 —
     수호가 고친 가사 8번, 원본 줄 6개에서 5번). 글자 칸마다 닫힌 빈칸(구멍)을 찾아 구멍 상자의 네 모서리가 구멍에 들어가는지 센다:
     네모(ㅁ)는 2~4개, 동그라미(ㅇ)는 0개. 1개는 애매해서 그대로 둔다. 읽은 글자 수와 그림의 글자 칸 수가 같을 때만 바꾼다. */
  function lyricMO(src, b, text) {
    const s = String(text || ''), chars = Array.from(s.replace(/\s+/g, ''));
    if (!chars.length || chars.some(ch => !/[가-힣]/.test(ch)) || !chars.some(ch => { const c = ch.charCodeAt(0) - 0xAC00, i = Math.floor(c / 588), j = c % 28; return i === 6 || i === 11 || j === 16 || j === 21; })) return s;
    const x0 = Math.max(0, Math.floor(b[0])), y0 = Math.max(0, Math.floor(b[1])), W = Math.min(src.width - x0, Math.ceil(b[2] - b[0] + 1)), H = Math.min(src.height - y0, Math.ceil(b[3] - b[1] + 1));
    if (W < 4 || H < 8) return s;
    let d; try { d = src.getContext('2d').getImageData(x0, y0, W, H).data; } catch (e) { return s; }
    const ink = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) ink[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3 < 140 ? 1 : 0;
    let top = H, bot = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x]) { if (y < top) top = y; if (y > bot) bot = y; }
    if (bot - top < 6) return s; const gh = bot - top + 1;
    // 잉크 열로 토막을 나누고, 한 글자 폭(≈ 글자 높이)을 넘지 않는 이웃 토막(예: 「이」의 ㅇ 과 ㅣ)은 합친다
    const col = []; for (let x = 0; x < W; x++) { let n = 0; for (let y = top; y <= bot; y++) n += ink[y * W + x]; col.push(n); }
    const segs = []; let st = -1; for (let x = 0; x <= W; x++) { const on = x < W && col[x] > 0; if (on && st < 0) st = x; if (!on && st >= 0) { segs.push([st, x - 1]); st = -1; } }
    for (let k = 0; k + 1 < segs.length;) { const a = segs[k], c = segs[k + 1]; if (c[1] - a[0] + 1 <= gh * 1.12 && c[0] - a[1] - 1 < gh * 0.3) segs.splice(k, 2, [a[0], c[1]]); else k++; }
    if (segs.length !== chars.length) return s;
    const out = chars.slice();
    segs.forEach((sg, ci) => {
      const code = chars[ci].charCodeAt(0) - 0xAC00; let cho = Math.floor(code / 588); const jung = Math.floor(code % 588 / 28); let jong = code % 28;
      if (cho !== 6 && cho !== 11 && jong !== 16 && jong !== 21) return;
      const sx = sg[0], sw = sg[1] - sg[0] + 1, pw = sw + 2, ph = gh + 2, lab = new Int32Array(pw * ph).fill(-1);
      const isInk = (px, py) => px > 0 && py > 0 && px <= sw && py <= gh && ink[(top + py - 1) * W + sx + px - 1] === 1;
      const holes = []; let id = 0;
      for (let py = 0; py < ph; py++) for (let px = 0; px < pw; px++) {
        if (lab[py * pw + px] >= 0 || isInk(px, py)) continue;
        const q = [py * pw + px]; lab[q[0]] = id; let n = 0, edge = false, mnx = 1e9, mxx = -1, mny = 1e9, mxy = -1;
        while (q.length) {
          const v = q.pop(), vx = v % pw, vy = (v / pw) | 0; n++;
          if (vx === 0 || vy === 0 || vx === pw - 1 || vy === ph - 1) edge = true;
          if (vx < mnx) mnx = vx; if (vx > mxx) mxx = vx; if (vy < mny) mny = vy; if (vy > mxy) mxy = vy;
          for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = vx + ax, ny = vy + ay; if (nx < 0 || ny < 0 || nx >= pw || ny >= ph) continue; const u = ny * pw + nx; if (lab[u] < 0 && !isInk(nx, ny)) { lab[u] = id; q.push(u); } }
        }
        if (!edge && mxx - mnx >= 2 && mxy - mny >= 2 && n >= gh * gh * 0.012) {
          let cn = 0; for (const [qx, qy] of [[mnx, mny], [mxx, mny], [mnx, mxy], [mxx, mxy]]) if (lab[qy * pw + qx] === id) cn++;
          holes.push({ cn, big: mxx - mnx >= 3 && mxy - mny >= 3, cy: (mny + mxy) / 2 / ph, cx: (mnx + mxx) / 2 / pw });
        }
        id++;
      }
      if (!holes.length) return;
      const shape = h => h.cn >= 2 && h.big ? 'M' : h.cn === 0 ? 'O' : '';   // 너무 작은 구멍(3칸 이하)은 네모로 보이기 쉬워 ㅁ 으로는 안 바꿈
      if (jong === 16 || jong === 21) { const h = holes.slice().sort((a, c) => c.cy - a.cy)[0]; if (h.cy > 0.6) { const k = shape(h); if (k) jong = k === 'M' ? 16 : 21; } }
      if (cho === 6 || cho === 11) { const h = holes.filter(o => o.cy < 0.6).sort((a, c) => a.cy - c.cy || a.cx - c.cx)[0]; if (h) { const k = shape(h); if (k) cho = k === 'M' ? 6 : 11; } }
      out[ci] = String.fromCharCode(0xAC00 + cho * 588 + jung * 28 + jong);
    });
    let k = 0; return Array.from(s).map(ch => /\s/.test(ch) ? ch : out[k++]).join('');
  }
  /** 악보 그림의 가사 칸(model.texts kind 'lyric')을 한국어로 읽어 value 에 넣는다. 실패해도 조용히 넘어감 */
  const lyricJunk = s => /www|https?:|\.(com|net|org|kr|co)\b|\bcom\b|@|©|copyright|all rights|musicsheet|coverskills/i.test(String(s || ''));
  function readLyrics(canvas, m, onStatus) {
    const lys = (m.texts || []).filter(t => t.kind === 'lyric' && !t.section && !t.value);
    if (!lys.length) return Promise.resolve(0);
    const wait = new Promise(r => setTimeout(() => r(null), 25000));
    return Promise.race([ocrWorker(), wait]).then(w => {
      if (!w) return 0;
      let n = 0, p = w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' });
      lys.forEach((t, i) => {
        p = p.then(() => { if (onStatus) onStatus(i + 1, lys.length); return w.recognize(crop(canvas, t.box)); }).then(r => {
          const v = String(r.data.text || '').replace(/[^가-힣A-Za-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
          /* 사이트 주소·저작권 같은 글(악보 사이 「www.mymusicsheet.com/coverskills」 워터마크)은 가사가 아님 — 빼고 다시 묻지도 않음 (12-14 02:00 수호: 「이런 것은 좀 빼 줘」) */
          if (lyricJunk(String(r.data.text || '')) || lyricJunk(v)) { t.deleted = true; t.junk = true; return; }
          if (v && (+r.data.confidence || 0) >= 30) {
            /* 배운 가사 반영(2026-12-01): 사용자가 고쳐 준 적 있는 글이면 그 정답으로(lyricRecall), 아니면 배운 글자 바꿈표로 바로잡음(lyricFix) */
            let fixed = v; try { const L = root.ScoreLearn; t.raw = v; const mo = lyricMO(canvas, t.box, v); if (mo !== v) m.lyricMO = (m.lyricMO || 0) + 1; fixed = mo; if (L) { const mem = L.lyricRecall && L.lyricRecall(v); fixed = mem || (L.lyricFix ? L.lyricFix(mo) : mo) || mo; if (fixed !== mo) m.lyricLearned = (m.lyricLearned || 0) + 1; } } catch (e) { fixed = v; }
            t.value = fixed; n++;
          }
        }).catch(() => {});
      });
      return p.then(() => n);
    }).catch(() => 0);
  }

  // ---------- 코드 이름 읽기 (영어 글자 인식 + 흔한 오독 보정). 3번의 v4Chord 와 같은 규칙 ----------
  let engP = null;
  /* 1번 뷰어에서 고친 곡 가사(ScoreLearn 곡 기억의 lyrics, 제목으로 찾음)가 있으면, 읽은 가사 줄마다 그 가사에서 가장 닮은 부분을 찾아
     충분히 닮았으면(글자 60% 이상 같음) 그 부분으로 바꾼다 (2026-12-01 수호: 「1번에서 수정한 가사도 2, 3번에서 변환할 때 참고하도록」). */
  function songLyrics(m, title) {
    const L = root.ScoreLearn, sg = L && L.songGet && title ? L.songGet(title) : null, ref = sg && sg.lyrics;
    if (!ref) return 0;
    const pos = [], rc = [];
    Array.from(String(ref)).forEach((ch, i) => { if (!/\s/.test(ch)) { rc.push(ch); pos.push(i); } });
    const R = Array.from(String(ref));
    const lev = (a, b) => { const n = a.length, mm = b.length; let p = new Array(mm + 1), c = new Array(mm + 1); for (let j = 0; j <= mm; j++) p[j] = j; for (let i = 1; i <= n; i++) { c[0] = i; for (let j = 1; j <= mm; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); const t = p; p = c; c = t; } return p[mm]; };
    let n = 0, ptr = 0;
    (m.texts || []).filter(t => t.kind === 'lyric' && !t.section && t.value && !t.deleted).sort((a, b) => (a.box[1] - b.box[1]) || (a.box[0] - b.box[0])).forEach(t => {
      const v = Array.from(String(t.value).replace(/\s+/g, '')); const k = v.length; if (k < 2 || k > 60) return;
      let best = null;
      for (let s = 0; s + k - 1 <= rc.length; s++) for (let w = Math.max(1, k - 1); w <= k + 1 && s + w <= rc.length; w++) {
        const d = lev(v, rc.slice(s, s + w)), sc = 1 - d / Math.max(k, w) - Math.abs(w - k) * 1e-3 - Math.abs(s - ptr) * 1e-5;
        if (!best || sc > best.sc) best = { s, w, sc };
      }
      if (!best || best.sc < 0.6) return;
      const fixed = R.slice(pos[best.s], pos[best.s + best.w - 1] + 1).join('').replace(/\s+/g, ' ').trim();
      if (fixed && fixed !== t.value) { t.songRaw = t.value; t.value = fixed; n++; }
      ptr = best.s + best.w;
    });
    if (n) m.songLyricFixed = n;
    return n;
  }
  function engWorker() {
    if (engP) return engP;
    const b = base() + 'ocr/';
    engP = (root.Tesseract ? Promise.resolve() : load(b + 'tesseract.min.js'))
      .then(() => root.Tesseract.createWorker('eng', 1, { workerPath: b + 'worker-wrap.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false }))
      .catch(e => { engP = null; throw e; });
    return engP;
  }
  const CHORD_OK = /^[A-G](?:b|#)?(?:m|maj|min|dim|aug|sus|add|M|o|[+])?(?:\d{1,2})?(?:(?:sus|add|maj|b|#)\d{1,2})?(?:\/[A-G](?:b|#)?)?$/;
  function chordFix(raw) {
    let v = String(raw || '').replace(/\s/g, '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/^([A-G])(?:in|rn)$/, '$1m').replace(/^([A-G])>$/, '$1b');
    // 샵(♯)이 H·4·t 로 읽히는 흔한 오독
    v = v.replace(/^([A-G])[H4t](?=m|7|\/|$)/, '$1#').replace(/\/([A-G])[H4t]$/, '/$1#');
    return CHORD_OK.test(v) ? v : null;
  }
  /* 코드 이름 속의 샵(♯) 찾기 (2026-12-01 수호: 「한 마디에 코드가 두 개 … 둘째 코드 C#7/G# 가 기록이 안 된 게 많아」).
     영어 글자 인식기는 음악용 샵 기호를 못 읽는다(실제 악보에서 F♯m → 「F2m」「Fim」, C♯m → 「Cm」「CEm」, C♯7/G♯ → 「C27/GE」 — 그래서 버려지거나 샵이 빠짐).
     그래서 코드 칸을 글자 덩어리로 나눠 샵 모양(세로 막대 둘 + 가로 막대 둘 = 위·아래 끝이 두 갈래, 가운데 구멍 하나)을 직접 찾고,
     샵을 뺀 나머지 글자만 따로 읽어 그 자리에 '#' 을 끼운다.  돌려주는 것: { W, H, ink, lab, sharps:[덩어리], others:[덩어리] } 또는 null */
  function chordParts(canvas, box) {
    const x0 = Math.max(0, Math.floor(box[0] - 2)), y0 = Math.max(0, Math.floor(box[1] - 2)), W = Math.min(canvas.width - x0, Math.ceil(box[2] - box[0] + 5)), H = Math.min(canvas.height - y0, Math.ceil(box[3] - box[1] + 5));
    if (W < 6 || H < 8 || W > 900) return null;
    const d = canvas.getContext('2d').getImageData(x0, y0, W, H).data, ink = new Uint8Array(W * H), lab = new Int32Array(W * H), comps = [];
    for (let i = 0; i < W * H; i++) ink[i] = (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) < 150 ? 1 : 0;
    for (let i = 0; i < W * H; i++) {
      if (!ink[i] || lab[i]) continue;
      const id = comps.length + 1, st = [i], c = { id, x0: W, y0: H, x1: -1, y1: -1, n: 0 }; lab[i] = id;
      while (st.length) { const q = st.pop(), px = q % W, py = (q / W) | 0; c.n++; if (px < c.x0) c.x0 = px; if (px > c.x1) c.x1 = px; if (py < c.y0) c.y0 = py; if (py > c.y1) c.y1 = py;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const r = ny * W + nx; if (ink[r] && !lab[r]) { lab[r] = id; st.push(r); } } }
      comps.push(c);
    }
    if (!comps.length) return null;
    /* 위아래로 포개진 조각은 한 글자로 합친다: 이 크기에서는 샵의 가는 세로 막대가 끊겨 가로 막대 둘이 따로 떨어진 덩어리가 되곤 한다(F♯m7·C♯·D♯ 를 못 읽던 원인) */
    { const cap0 = Math.max.apply(null, comps.map(c => c.y1 - c.y0 + 1)); let again = true, guard = 0;
      while (again && guard++ < 40) { again = false;
        for (let i = 0; i < comps.length && !again; i++) for (let j = 0; j < comps.length && !again; j++) {
          const A = comps[i], B = comps[j]; if (i === j || B.n > A.n) continue;
          const ov = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 1, gap = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
          if (ov < Math.min(A.x1 - A.x0 + 1, B.x1 - B.x0 + 1) * .6 || gap > cap0 * .25 || Math.max(A.x1, B.x1) - Math.min(A.x0, B.x0) + 1 > cap0 * .62) continue;
          for (let y = B.y0; y <= B.y1; y++) for (let x = B.x0; x <= B.x1; x++) if (lab[y * W + x] === B.id) lab[y * W + x] = A.id;
          A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1); A.n += B.n; comps.splice(j, 1); again = true;
        } } }
    const cap = Math.max.apply(null, comps.map(c => c.y1 - c.y0 + 1));
    /* 샵 모양(실제 악보 「퇴사할게여」 글꼴에서 확인): 굵고 조금 비스듬한 가로 막대 두 개 + 그 사이와 위·아래로 삐져나온 가는 세로 막대.
       이 크기(글자 높이 30화소쯤)에서는 세로 막대가 1화소라 한쪽이 끊겨 보이기도 하고 가운데 구멍도 새기 때문에, 믿을 수 있는 것은
       「폭을 거의 다 가로지르는 행의 묶음이 딱 두 곳, 그 사이와 바깥 행은 가는 선뿐」이다. 0·O·D 는 구멍이 크고, H·t·f 는 막대가 하나, B·8·E 는 셋, F·Z·2 는 폭이 넓거나 바깥으로 삐져나온 가는 선이 없다. */
    const isSharp = c => {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (w < 6 || h < 12 || h < cap * .5 || h > cap * 1.15 || w / h < .3 || w / h > .62) { c.why = 'size'; return false; }
      const rowInfo = y => { let n = 0, on = false, lo = W, hi = -1, cnt = 0; for (let x = c.x0; x <= c.x1; x++) { const v = lab[y * W + x] === c.id; if (v) { cnt++; if (x < lo) lo = x; if (x > hi) hi = x; if (!on) n++; } on = v; } return { n, span: hi - lo + 1, cnt }; };
      const rows = []; for (let y = c.y0; y <= c.y1; y++) rows.push(rowInfo(y));
      const wide = r => r.span >= w * .75 && r.cnt >= w * .55, thin = r => r.n >= 1 && r.n <= 2 && r.cnt <= Math.max(2, w * .34);
      const groups = []; let cur = null;
      rows.forEach((r, i) => { if (wide(r)) { if (!cur) { cur = { a: i, b: i }; groups.push(cur); } else cur.b = i; } else cur = null; });
      if (groups.length !== 2) { c.why = 'groups' + groups.length; return false; }
      let mid = 0, midN = 0, out = 0;
      rows.forEach((r, i) => { if (i > groups[0].b && i < groups[1].a) { midN++; if (thin(r)) mid++; } else if ((i < groups[0].a || i > groups[1].b) && thin(r)) out++; });
      if (midN < 2 || mid < Math.max(2, midN * .4) || out < 2) { c.why = 'mid' + mid + '/' + midN + ' out' + out; return false; }
      // 가운데 구멍이 온전히 있으면 작아야 한다(0·O 와 가름). 둘 이상이면 샵이 아니다
      const bw = w + 2, bh = h + 2, seen = new Uint8Array(bw * bh);
      const solid = (x, y) => x >= 1 && y >= 1 && x <= w && y <= h && lab[(c.y0 + y - 1) * W + c.x0 + x - 1] === c.id;
      const fill = start => { let area = 0; const st2 = [start]; seen[start] = 1; while (st2.length) { const q = st2.pop(), px = q % bw, py = (q / bw) | 0; area++; for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = px + dd[0], ny = py + dd[1]; if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue; const r = ny * bw + nx; if (seen[r] || solid(nx, ny)) continue; seen[r] = 1; st2.push(r); } } return area; };
      fill(0);
      let holes = 0, holeArea = 0;
      for (let i = 0; i < bw * bh; i++) { if (seen[i] || solid(i % bw, (i / bw) | 0)) continue; holes++; holeArea += fill(i); }
      return holes === 0 || (holes === 1 && holeArea <= w * h * .22);
    };
    // 사선(/): 키가 크고 가늘며, 위는 오른쪽·아래는 왼쪽으로 기운 한 줄
    const isSlash = c => {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (h < cap * .7 || w < 4 || w / h < .18 || w / h > .7 || c.n > h * Math.max(3, w * .45)) return false;
      let top = null, bot = null, bad = 0;
      for (let y = c.y0; y <= c.y1; y++) { let lo = W, hi = -1, cnt = 0, n = 0, on = false; for (let x = c.x0; x <= c.x1; x++) { const v = lab[y * W + x] === c.id; if (v) { cnt++; if (x < lo) lo = x; if (x > hi) hi = x; if (!on) n++; } on = v; }
        if (!cnt) continue; if (n !== 1 || cnt > Math.max(3, w * .5)) bad++; const cx = (lo + hi) / 2; if (top == null) top = cx; bot = cx; }
      return bad <= h * .15 && top != null && top - bot >= w * .5;
    };
    comps.sort((a, b) => a.x0 - b.x0);
    comps.forEach(c => { c.kind = (c.n < 6 || c.y1 - c.y0 + 1 < H * .2) ? 'bit' : isSharp(c) ? 'sharp' : isSlash(c) ? 'slash' : 'glyph'; });
    // 한 칸에 코드가 둘 이상 붙어 잡힌 경우(예: 「G♯m F♯m」, 「D D♯ E」): 글자 사이가 크게 벌어진 곳에서 나눈다
    const groups = [[]]; let right = -1;
    comps.forEach(c => { if (c.kind === 'bit') return; if (right >= 0 && c.x0 - right > cap * .62) groups.push([]); groups[groups.length - 1].push(c); right = Math.max(right, c.x1); });
    comps.forEach(c => { if (c.kind !== 'bit') return; const g = groups.find(g2 => g2.length && c.x1 >= g2[0].x0 - 2 && c.x0 <= Math.max.apply(null, g2.map(q => q.x1)) + 2); if (g) g.push(c); });
    groups.forEach(g => g.sort((a, b) => a.x0 - b.x0));
    return { x0, y0, W, H, lab, cap, groups: groups.filter(g => g.length), sharps: comps.filter(c => c.kind === 'sharp') };
  }
  // 고른 덩어리만 검게 그린 그림(글자 인식용으로 키우고 여백을 둠)
  function partsCanvas(P, list) {
    const xa = Math.min.apply(null, list.map(c => c.x0)), xb = Math.max.apply(null, list.map(c => c.x1)), w = xb - xa + 1, ids = {}; list.forEach(c => { ids[c.id] = 1; });
    const small = document.createElement('canvas'); small.width = w; small.height = P.H;
    const sx = small.getContext('2d'), im = sx.createImageData(w, P.H);
    for (let y = 0; y < P.H; y++) for (let x = 0; x < w; x++) { const on = ids[P.lab[y * P.W + xa + x]], o = (y * w + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = on ? 0 : 255; im.data[o + 3] = 255; }
    sx.putImageData(im, 0, 0);
    const k = Math.max(1, Math.min(12, Math.ceil(72 / P.H))), pd = 16, c = document.createElement('canvas'); c.width = w * k + 2 * pd; c.height = P.H * k + 2 * pd;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, w, P.H, pd, pd, w * k, P.H * k);
    return c;
  }
  const CH_WHITE = 'ABCDEFGabcdefgmajinsuSUSdimDIMOaugADD#b0123456789+()/♭♯';
  function readChords(canvas, m, onStatus) {
    const cs = (m.texts || []).filter(t => t.kind === 'chord' && !t.section && t.box && !t.confirmed);
    if (!cs.length) return Promise.resolve(0);
    const wait = new Promise(r => setTimeout(() => r(null), 25000));
    return Promise.race([engWorker(), wait]).then(w => {
      if (!w) return 0;
      let n = 0, mode = '', p = Promise.resolve();
      const psm = v => (mode === v ? Promise.resolve() : w.setParameters({ tessedit_pageseg_mode: v, tessedit_char_whitelist: CH_WHITE }).then(() => { mode = v; }));
      cs.forEach((t, i) => {
        p = p.then(() => { if (onStatus) onStatus(i + 1, cs.length); let P = null; try { P = chordParts(canvas, t.box); } catch (e) { P = null; }
          if (P && (P.sharps.length || P.groups.length > 1) && P.groups.length <= 4) {
            // 코드(묶음)마다: 샵·사선 사이의 글자 묶음을 따로 읽어 '#', '/' 로 잇는다. 샵이 없는 묶음은 그 부분만 잘라 통째로 읽는다
            const vals = []; let q = Promise.resolve();
            P.groups.forEach((g, gi) => { q = q.then(() => {
              const gx0 = P.x0 + Math.min.apply(null, g.map(c => c.x0)), gx1 = P.x0 + Math.max.apply(null, g.map(c => c.x1)), sub = [gx0 - 1, t.box[1], gx1 + 1, t.box[3]];
              if (!g.some(c => c.kind === 'sharp')) return psm('8').then(() => w.recognize(crop(canvas, sub))).then(r => { vals[gi] = { v: chordFix(r.data.text), box: sub }; });
              // 위로 올려 쓴 작은 글자(F♯m⁷ 의 7)는 글자 인식기가 놓치므로 따로 읽는다
              const baseY = Math.max.apply(null, g.filter(c => c.kind === 'glyph').map(c => c.y1).concat([0]));
              g.forEach(c => { c.sup = c.kind === 'glyph' && baseY - c.y1 >= P.cap * .22 && c.y1 - c.y0 + 1 <= P.cap * .8; });
              const toks = []; let run = [], lastSup = null;
              g.forEach(c => { if (c.kind === 'sharp' || c.kind === 'slash') { toks.push(run); toks.push(c.kind === 'sharp' ? '#' : '/'); run = []; lastSup = null; return; }
                if (c.kind === 'glyph') { if (lastSup != null && lastSup !== c.sup && run.some(q => q.kind === 'glyph')) { toks.push(run); toks.push(''); run = []; } lastSup = c.sup; }
                run.push(c); }); toks.push(run);
              let q2 = Promise.resolve(); const out = [];
              toks.forEach((tk, k) => { q2 = q2.then(() => { if (typeof tk === 'string') { out[k] = tk; return null; } const real = tk.filter(c => c.kind === 'glyph'); if (!real.length) { out[k] = ''; return null; }
                return psm(real.length === 1 ? '10' : '8').then(() => w.recognize(partsCanvas(P, tk))).then(r => { out[k] = String(r.data.text || '').replace(/\s/g, ''); }); }); });
              return q2.then(() => {
                const j = out.join('').replace(/^([A-G][#b]?)(?:in|rn|nn|rm)(?=\d|\/|$)/, '$1m');
                if (root.__chordDbg) root.__chordDbg.push(j + ' @' + Math.round(gx0) + ',' + Math.round(t.box[1]));
                // 사선을 못 찾았는데 뒤에 또 근음이 붙어 있으면(「C#7G#」) 사선 코드로 본다
                vals[gi] = { v: chordFix(j) || chordFix(j.replace(/([A-G][#b]?)$/, '/$1')), box: sub, sharp: true };
              });
            }); });
            return q.then(() => {
              const good = vals.filter(o => o && o.v);
              if (!good.length) return psm('8').then(() => w.recognize(crop(canvas, t.box))).then(r => { const v2 = chordFix(r.data.text), conf = +r.data.confidence || 0; if (v2 && (conf >= 55 || !t.value)) { t.value = v2; t.ocr = true; n++; } });
              good.forEach((o, k) => {
                if (k === 0) { t.value = o.v; t.ocr = true; if (o.sharp) t.sharp = 1; if (P.groups.length > 1) t.box = o.box; n++; }
                else { m.texts.push({ kind: 'chord', box: o.box, value: o.v, guess: '', ocr: true, split: true }); n++; }
              });
              return null;
            });
          }
          return psm('8').then(() => w.recognize(crop(canvas, t.box))).then(r => {
            const v = chordFix(r.data.text), conf = +r.data.confidence || 0;
            // 글자 인식이 믿을 만하면 그것을, 아니면 모양 비교 추측을 그대로 둠
            if (v && (conf >= 55 || !t.value)) { t.value = v; t.ocr = true; n++; }
          });
        }).catch(() => {});
      });
      return p.then(() => n);
    }).catch(() => 0);
  }

  /** 그림 목록 -> 인식 -> 타브 자료. onProgress(i, n). opt.lyrics === false 면 가사를 읽지 않음. opt.solfa 면 모든 음표에 계이름 */
  /* 빨간 글자 지우기(2026-11-30 수호 보고: 3번이 만든 PDF 를 다시 읽으면 거기 찍힌 빨간 계이름을 가사로 읽어 계이름이 두 번 나옴).
     이 프로그램이 넣는 계이름은 빨간색이므로, 읽기 전에 빨간 잉크를 흰색으로 지운다. 악보의 검은 잉크는 그대로다. 지운 화소 수를 돌려준다. */
  function stripRed(c) {
    const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), d = im.data; let n = 0;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (r > 120 && r - (g > b ? g : b) > 45) { d[i] = d[i + 1] = d[i + 2] = 255; n++; } }
    if (n) x.putImageData(im, 0, 0);
    return n;
  }
  function recognize(list, opt) {
    opt = opt || {};
    let files = [];
    const canvases = [];
    return ready().then(() => pages(list, opt.onStatus)).then(fs => { files = fs; }).then(() => {
      const models = [];
      let p = Promise.resolve();
      files.forEach((f, i) => {
        p = p.then(() => toCanvas(f)).then(c => new Promise(r => setTimeout(() => r(c), 0))).then(c => {
          if (opt.onProgress) opt.onProgress(i + 1, files.length);
          try { const nr = stripRed(c); if (nr) opt.redRemoved = (opt.redRemoved || 0) + nr; } catch (e) { /* 무시 */ }
          const m = root.ScoreV4.analyze(c, { first: i === 0, tempo: opt.bpm || 0 });
          /* 오선보의 박자(notebeat.js): 타브에 박자 기둥이 없는 악보용 */
          try { markParens(c, m); } catch (e) { /* 무시 */ }
          if (root.NoteBeat && opt.noteBeat !== false) { try { m.noteBeat = root.NoteBeat.readAll(c); } catch (e) { m.noteBeat = null; } }
          models.push(m); canvases.push(c);
          let q = Promise.resolve();
          if (opt.chords !== false) q = q.then(() => readChords(c, m, (k, n) => { if (opt.onStatus) opt.onStatus('코드 이름 읽는 중… ' + (i + 1) + '쪽 ' + k + ' / ' + n); }));
          if (opt.lyrics !== false) q = q.then(() => readLyrics(c, m, (k, n) => { if (opt.onStatus) opt.onStatus('가사 읽는 중… ' + (i + 1) + '쪽 ' + k + ' / ' + n); })).then(() => { try { const k = opt.fresh ? 0 : songLyrics(m, opt.title); if (k) opt.songLyricFixed = (opt.songLyricFixed || 0) + k; } catch (e) { /* 무시 */ } });
          return q;
        });
      });
      // AI 도우미(aihelp.js): 주인의 Claude·ChatGPT 가 있으면 확실하지 않은 숫자·가사를 묻고 배움, 없으면 기록만
      if (root.AIHelp && opt.ai !== false) p = p.then(() => root.AIHelp.improve(models, canvases, { title: opt.title, onStatus: opt.onStatus, compare: opt.compare, fresh: !!opt.fresh }).then(r => { opt.aiResult = r; }).catch(() => {}));
      return p.then(() => {
        // 반복 마디끼리 맞춰 보고 확신 없는 숫자를 다수 쪽으로 고침
        try { if (root.ScoreV4.repeatFix) opt.repeatFixed = root.ScoreV4.repeatFix(models); } catch (e) { /* 무시 */ }
        // 그림체 사전: 확신한 기호 모양을 저장하고, 확신 못 한 숫자를 저장된 모양과 견주어 읽음
        try { if (root.ScoreLearn && root.ScoreLearn.styleHarvest) { const hv = root.ScoreLearn.styleHarvest(models, opt.title || '', canvases); opt.styleInfo = { added: hv.added, fixed: root.ScoreLearn.styleApply(models, opt.title || '', root.ScoreV3 && root.ScoreV3.eligible) }; } } catch (e) { /* 무시 */ }
        const tab = toTab(models, opt);
        if (opt.aiResult) { tab.report.ai = opt.aiResult; if (opt.aiResult.compare) tab.report.aiCompare = opt.aiResult.compare; }
        // 악보 보관함: 원본 쪽 그림과 변환 결과를 같이 저장 (시작할 때마다 다시 읽어 비교)
        if (root.AIHelp && root.AIHelp.archive && opt.archive !== false) { try { root.AIHelp.archive(canvases, tab, { title: opt.title, ai: opt.aiResult && opt.aiResult.compare ? { engine: root.ScoreV4.version, at: Date.now(), fixed: opt.aiResult.compare.fixed } : null }); } catch (e) { /* 무시 */ } }
        return { models, tab, report: tab.report, canvases };
      });
    });
  }


  /* ---------- 여러 단 악보를 파트별로 (2026-12-15 19:24 수호, 퇴사할게여기타.pdf: 「젤 윗줄 기준으로 멜로디 악보가 있고 2단은 기타1 악보고 3단은 기타2 악보야
       이 세 악보를 동시에 파트를 그려줘야해 마디앞 숫자도 인식해야 하고 … 3가지 파트가 맞는지 질문을 먼저하고 맞다고 하면 3가지 파일이 나와야해」, 19:28 「초록 테두리로 해'고고'」) ----------
     전에는 타브 단을 위에서부터 차례로 읽어 한 트랙으로 이었다(그 PDF: 타브 34단 → 156마디 한 트랙. 맞는 것은 파트마다 같은 마디 수).
     partLayout: 쪽마다 오선(noteBeat 가 찾은 5선) 하나와 그 아래 다음 오선 전까지의 타브 단들을 한 줄(시스템)로 묶는다. 한 줄에 타브가 둘 이상인 악보면 「멜로디 + 타브 파트들」로 본다.
     partTabs: ① 줄 앞의 마디 번호를 읽어(영어 글자 인식기, 숫자만) 줄마다 마디 수를 안다 ② 한 줄의 단들이 찾은 마디선을 모아 같이 쓰는 마디선을 정한다(한 단이 놓친 선은 다른 단이 채움)
       ③ 타브 파트마다 그 파트의 단만 남긴 모델로 toTab 을 돌린다 — 오선(멜로디)의 박자·음높이를 타브에 빌려 주던 것은 끈다(멜로디는 기타 음이 아님), 가사도 타브에는 안 붙인다
       ④ 그 줄에 그 파트의 단이 없으면(쉬는 줄은 단을 안 그리는 악보) 온쉼표 마디로 채운다 ⑤ 멜로디 파트는 1단계로 마디마다 쉼표 + 가사 + 코드(음은 2단계) */
  function partLayout(models) {
    const systems = []; let maxTabs = 0, withNb = 0;
    (models || []).forEach((m, mi) => { if (!m || !m.staves) return;
      const nbs = ((m.noteBeat && m.noteBeat.systems) || []).slice().sort((a, b) => a.top - b.top), tabs = m.staves.slice().sort((a, b) => a.top - b.top);
      const head = tabs.filter(t => !nbs.length || t.top < nbs[0].top); if (head.length) systems.push({ mi, nb: null, tabs: head });
      nbs.forEach((q, k) => { const nx = nbs[k + 1], ts = tabs.filter(t => t.top > q.bot && (!nx || t.top < nx.top)); systems.push({ mi, nb: q, tabs: ts }); withNb++; if (ts.length > maxTabs) maxTabs = ts.length; }); });
    return { systems, tabParts: maxTabs, melody: withNb > 0, multi: withNb > 0 && maxTabs >= 2 && withNb >= systems.length * 0.6 };
  }
  function partEdgeList(xs, D) { const a = xs.slice().sort((p, q) => p - q), out = []; a.forEach(x => { if (out.length && x - out[out.length - 1] <= D) out[out.length - 1] = x; else out.push(x); }); return out; }
  function partNumbers(canvases, models, L, onStatus) {
    const jobs = []; L.systems.forEach((sy, k) => { sy.no = null; if (!sy.nb) return; const m = models[sy.mi], q = sy.nb, g = q.g || 17, left = sy.tabs.length ? Math.min.apply(null, sy.tabs.map(t => t.x0)) : 140;
      const c = (m.texts || []).filter(t => t.box && t.box[2] < left + g * 6 && t.box[3] <= q.top - 2 && t.box[3] >= q.top - g * 5.5 && t.box[3] - t.box[1] <= g * 2.4 && t.box[2] - t.box[0] <= g * 4).sort((a, b) => b.box[3] - a.box[3])[0];
      if (c) jobs.push({ k, box: [c.box[0] - 4, c.box[1] - 4, c.box[2] + 4, c.box[3] + 4], mi: sy.mi });
      /* 빠르기(♩= 120): 첫 줄의 코드 줄 위, 왼쪽에 있는 숫자 */
      if (!L.tempoAsked) { L.tempoAsked = 1; (m.texts || []).filter(t => t.box && t.box[3] <= q.top - g * 4.2 && t.box[3] >= q.top - g * 9 && t.box[0] < left + g * 16 && t.box[0] > left + g * 6 && t.box[2] - t.box[0] <= g * 6 && t.box[3] - t.box[1] <= g * 2.4).forEach(t => jobs.push({ tempo: 1, box: [t.box[0] - 4, t.box[1] - 4, t.box[2] + 4, t.box[3] + 4], mi: sy.mi })); } });
    if (!jobs.length) return Promise.resolve(0);
    const wait = new Promise(r => setTimeout(() => r(null), 25000));
    return Promise.race([engWorker(), wait]).then(w => { if (!w) return 0; let p = w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' }), n = 0;
      jobs.forEach((j, i) => { p = p.then(() => { if (onStatus) onStatus('마디 번호 읽는 중… ' + (i + 1) + ' / ' + jobs.length); return w.recognize(crop(canvases[j.mi], j.box)); }).then(r => { const v = /\d{1,3}/.exec(String(r.data.text || '').replace(/\s/g, '')); if (!v) return; if (j.tempo) { if (+v[0] >= 40 && +v[0] <= 260 && !L.bpm) L.bpm = +v[0]; return; } L.systems[j.k].no = +v[0]; n++; }).catch(() => {}); });
      return p.then(() => n); }).catch(() => 0).then(n => {
      /* 앞뒤가 안 맞는 번호는 버린다: 앞 번호보다 커야 하고 한 줄에 12마디를 넘지 않는다. 첫 줄은 번호가 없으면 1 */
      let prev = null; L.systems.forEach((sy, k) => { if (k === 0 && sy.no == null) sy.no = 1; if (sy.no != null) { if (prev != null && !(sy.no > prev.no && sy.no - prev.no <= 12 * (k - prev.k))) sy.no = null; else prev = { no: sy.no, k }; } });
      return n; });
  }
  /* 되돌이표 찾기: 오선의 마디선 옆, 셋째 줄 위·아래 칸에 점 두 개가 있으면 되돌이표(선 오른쪽 = 시작, 왼쪽 = 끝). 점 = 칸 높이의 0.45배쯤 되는 검은 덩어리이고 둘레가 비어 있어야 한다(음표 머리는 더 크고 줄에 붙음) */
  function partDots(canvas, q, xa, xb) {
    const g = q.g || (q.bot - q.top) / 4, x0 = Math.max(0, Math.floor(xa - g)), x1 = Math.min(canvas.width, Math.ceil(xb + g)), y0 = Math.max(0, Math.floor(q.top)), W = x1 - x0, H = Math.min(canvas.height - y0, Math.ceil(q.bot - q.top) + 1); if (W < 4 || H < 8) return false;
    const d = canvas.getContext('2d').getImageData(x0, y0, W, H).data, dk = (x, y) => { x = Math.round(x) - x0; y = Math.round(y) - y0; return x >= 0 && y >= 0 && x < W && y < H && (d[(y * W + x) * 4] * .299 + d[(y * W + x) * 4 + 1] * .587 + d[(y * W + x) * 4 + 2] * .114) < 128; };
    const r = g * .17, blob = (xc, yc) => { let a = 0, an = 0, b = 0, bn = 0; for (let y = yc - r * 2.2; y <= yc + r * 2.2; y++) for (let x = xc - r * 2.2; x <= xc + r * 2.2; x++) { const inn = Math.abs(x - xc) <= r && Math.abs(y - yc) <= r, mid = Math.abs(x - xc) <= r * 1.5 && Math.abs(y - yc) <= r * 1.5; if (inn) { an++; if (dk(x, y)) a++; } else if (!mid) { bn++; if (dk(x, y)) b++; } } return an && a / an >= .5 && b / bn <= .12; };
    for (let xc = xa; xc <= xb; xc++) if (blob(xc, q.top + g * 1.5) && blob(xc, q.top + g * 2.5)) return true;
    return false;
  }
  /* 연주 순서(되돌이표·1번 2번 끝을 푼 마디 순서). st[i] = 되돌이 시작, en[i] = 되돌이 끝, alt[i] = 몇 번째에 치는 마디인지(비트: 1 = 첫 번째만, 2 = 두 번째만, 0 = 늘) */
  function partOrder(n, st, en, alt) { const order = []; let i = 0, rs = 0, it = 1, fin = false, guard = 0;
    while (i < n && guard++ < 20000) { if (fin && !alt[i]) { fin = false; it = 1; rs = i; } if (st[i] && rs !== i) { rs = i; it = 1; fin = false; }
      const skip = alt[i] && !((alt[i] >> (it - 1)) & 1); if (!skip) order.push(i);
      if (en[i]) { if (!skip && it < 2) { it++; i = rs; continue; } if (alt[i] || skip) fin = true; else { it = 1; rs = i + 1; } } i++; }
    return order; }
  /* 타브 파트의 박자 다시 읽기 (12-15 21:24 수호: 「악보를 읽는 엔진부터 고쳐야해」, 21:26 「엔진+아이디어'」).
     그 PDF 의 기타 1: 엔진이 기둥 0 · 빔 0 을 찾았다 — 이 그림체는 기둥·빔·꼬리를 타브 줄 「안」(숫자 바로 위)에 그리는데 엔진은 줄 밖만 본다.
     여기서는 숫자(박)마다 그 가로 자리에서 숫자 위·아래로 이어진 세로 획(기둥)을 그림에서 직접 찾고, 기둥 끝에서 옆으로 뻗은 굵은 가로 획(빔 — 한 줄 8분, 두 줄 16분)이나 꼬리(8분)를 본다. 기둥만 있으면 4분.
     한 마디의 합이 박자표와 딱 맞을 때만 그 길이로 바꾼다(아이디어 5 「한 마디 길이로 검산」). 쉼표 길이를 몰라 안 맞으면 남는 길이를 쉼표들이 똑같이 나눠 가져 맞는지 본다.
     기둥이 없는 한 음짜리 「3」·「7」은 쉼표를 숫자로 읽은 것일 수 있어(그 PDF: 8분쉼표 → 3), 쉼표로 바꾸면 합이 맞을 때 쉼표로 바꾼다 */
  function partRhythm(canvas, s, bars, unit, st) {
    if (!canvas || !s || !bars.length) return;
    const G = s.gap, ys = s.lines.map(l => l.y), nL = ys.length, y0 = Math.max(0, Math.floor(s.top - G * 5)), y1 = Math.min(canvas.height, Math.ceil(s.bot + G * 5)), W = canvas.width, H = y1 - y0; if (H < 10) return;
    const d = canvas.getContext('2d').getImageData(0, y0, W, H).data, dk = (x, y) => { x = Math.round(x); y = Math.round(y) - y0; return x >= 0 && y >= 0 && x < W && y < H && (d[(y * W + x) * 4] * .299 + d[(y * W + x) * 4 + 1] * .587 + d[(y * W + x) * 4 + 2] * .114) < 140; };
    const col = (x, y) => dk(x - 1, y) || dk(x, y) || dk(x + 1, y);
    const stemAt = (bx, yFrom, dir) => { let best = null; for (let x = bx - 5; x <= bx + 5; x++) { let y = yFrom, gap = 0, len = 0, end = yFrom, started = false; for (let k = 0; k < G * 5; k++, y += dir) { if (col(x, y)) { len++; gap = 0; end = y; started = true; } else if (started && ++gap > 2) break; else if (!started && k > G * .9) break; } if (len >= G * 1.1 && (!best || len > best.len)) best = { x, len, end }; } return best; };
    const hrun = (x, y, dir) => { let n = 0, gap = 0; for (let k = 0; k < G * 6; k++) { const xx = x + dir * (3 + k); if (dk(xx, y) || dk(xx, y + 1) || dk(xx, y - 1)) { n = k + 1; gap = 0; } else if (++gap > 1) break; } return n; };
    const thick = (x, y) => { let n = 0; for (let k = -Math.ceil(G * .4); k <= Math.ceil(G * .4); k++) if (dk(x, y + k)) n++; return n; };
    bars.forEach(bar => { const bts = bar.beats || []; if (!bts.length || bts.some(b => !b.src && b.notes.length)) return; st.bars++;
      const info = bts.map(bt => { if (!bt.notes.length) return { rest: true, u: bt.units };
        const top = Math.min.apply(null, bt.notes.map(n => ys[nL - 1 - n.string] != null ? ys[nL - 1 - n.string] : s.top)), bot = Math.max.apply(null, bt.notes.map(n => ys[nL - 1 - n.string] != null ? ys[nL - 1 - n.string] : s.bot)), bx = Math.round(bt.src.x);
        let up = stemAt(bx, top - G * .55, -1), dn = stemAt(bx, bot + G * .55, 1);
        /* 기둥이 안 보이는데 맨 위 숫자가 3·7 이고 그 아래에 다른 음이 있으면: 위 숫자는 옆 음의 꼬리·쉼표를 숫자로 읽은 것일 수 있다 → 그 숫자를 빼고 다시 찾아 기둥이 나오면 그 숫자를 지운다 (그 PDF 1마디: 4 위의 「3」) */
        if (!up && !dn && bt.notes.length >= 2) { const hi = bt.notes.slice().sort((a, b) => b.string - a.string)[0]; if (hi.fret === 3 || hi.fret === 7) { const rest2 = bt.notes.filter(n => n !== hi), top2 = Math.min.apply(null, rest2.map(n => ys[nL - 1 - n.string] != null ? ys[nL - 1 - n.string] : s.top)), up2 = stemAt(bx, top2 - G * .55, -1); if (up2) { bt.notes = rest2; up = up2; st.rest3++; } } }
        const sm = up && dn ? (up.len >= dn.len ? up : dn) : (up || dn), dir = sm === up ? -1 : 1; if (!sm) { if (st.dbg && st.dbg.length < 40) st.dbg.push({ x: bx, top: Math.round(top), none: 1, fr: bt.notes.map(n => n.fret).join('+') }); return { rest: false, u: 0 }; }
        /* 기둥 끝: 빔(옆으로 길게 뻗은 굵은 띠) 몇 줄인지 · 꼬리. 띠는 기둥 옆 칸 0.9 자리의 세로줄을 기둥 끝에서 숫자 쪽으로 훑어 굵기 4화소 넘는 검은 토막을 센다(타브 줄은 가늘어서 안 세어짐) */
        const ye = sm.end, r1 = Math.max(hrun(sm.x, ye, 1), hrun(sm.x, ye - dir, 1), hrun(sm.x, ye - 2 * dir, 1)), l1 = Math.max(hrun(sm.x, ye, -1), hrun(sm.x, ye - dir, -1), hrun(sm.x, ye - 2 * dir, -1));
        const bands = sd => { const xp = sm.x + sd * Math.round(G * .9), minT = Math.max(4, Math.round(G * .22)); let n = 0, run = 0; for (let k = -3; k <= G * 1.7; k++) { const y = ye - dir * k; if (dk(xp, y) && dk(xp + sd * 3, y)) run++; else { if (run >= minT) n++; run = 0; } } if (run >= minT) n++; return n; };
        const nb = Math.max(r1 >= G * 1.2 ? bands(1) : 0, l1 >= G * 1.2 ? bands(-1) : 0);
        let u = 4; if (nb >= 2) u = 1; else if (nb === 1) u = 2;
        else { let ink = 0, tot = 0; for (let yy = 0; yy < G * 1.3; yy++) for (let xx = 3; xx < G * .9; xx++) { tot++; if (dk(sm.x + xx, ye - dir * yy)) ink++; } if (tot && ink / tot >= .16) u = 2; }
        if (st.dbg && st.dbg.length < 40) st.dbg.push({ x: bx, top: Math.round(top), sx: sm.x, len: sm.len, end: Math.round(sm.end), dir, r1, l1, nb, u, fr: bt.notes.map(n => n.fret).join('+') });
        bt._u = u; return { rest: false, u, stem: 1 }; });
      const tryFit = (inf, exact) => { let notes = 0, k = 0, rs = 0, ok = true; inf.forEach(o => { if (o.rest) { k++; rs += o.u; } else if (!o.u) ok = false; else notes += o.u; }); if (!ok) return null; if (notes + rs === unit) return inf.map(o => o.u); if (!exact && k && notes < unit) { const each = (unit - notes) / k; if (ALLOWED.includes(each)) return inf.map(o => o.rest ? each : o.u); } return null; };
      let fit = tryFit(info, true), asRest = [];
      if (!fit && tryFit(info) && false) fit = null;
      const lateShare = () => { if (!fit) { /* 기둥 없는 한 음짜리 3·7 → 쉼표로 보면 맞는지 */ const cand = info.map((o, i) => (!o.rest && !o.stem && bts[i].notes.length === 1 && (bts[i].notes[0].fret === 3 || bts[i].notes[0].fret === 7)) ? i : -1).filter(i => i >= 0);
        if (cand.length && cand.length <= 3) { const inf2 = info.map((o, i) => cand.indexOf(i) >= 0 ? { rest: true, u: 2 } : o); fit = tryFit(inf2); if (!fit) { const inf3 = inf2.map((o, i) => cand.indexOf(i) >= 0 ? { rest: true, u: 0 } : o), notes = inf3.reduce((n, o) => n + (o.rest ? 0 : o.u), 0), kk = inf3.filter(o => o.rest).length; if (inf3.every(o => o.rest || o.u) && kk && ALLOWED.includes((unit - notes) / kk)) fit = inf3.map(o => o.rest ? (unit - notes) / kk : o.u); } if (fit) asRest = cand; } } };
      /* 쉼표를 엔진이 놓친 마디: 박 사이 가로 간격이 길이에 견줘 남는 자리에 쉼표를 넣어 한 마디가 딱 맞으면 그렇게 (그 PDF 1마디: 5 5 [쉼표] 5 4 4 — 첫 쉼표를 엔진이 못 찾음) */
      let ins = null;
      if (!fit && info.every(o => o.rest || o.u) && bts.length >= 3) { const us = info.map(o => o.u), tot = us.reduce((a2, b2) => a2 + b2, 0);
        if (tot < unit) { const xs = bts.map(b => (b.src && b.src.x != null ? b.src.x : null)); for (let i = 0; i < xs.length; i++) if (xs[i] == null) { let p0 = i - 1, n0 = i + 1; while (n0 < xs.length && xs[n0] == null) n0++; const xa = p0 >= 0 ? xs[p0] : (bar.at && bar.at.edge ? null : null), xb = n0 < xs.length ? xs[n0] : (bar.at && bar.at.edge ? bar.at.edge - G : null); xs[i] = xa != null && xb != null ? xa + (xb - xa) / (n0 - p0) : xa != null ? xa + G * 2.3 : xb != null ? xb - G * 2.3 : 0; }
          const rate = []; for (let i = 0; i + 1 < xs.length; i++) if (us[i] > 0 && xs[i + 1] > xs[i]) rate.push((xs[i + 1] - xs[i]) / us[i]); rate.sort((a2, b2) => a2 - b2);
          const per = rate.length ? rate[0] : 0; let miss = unit - tot; const add = [];
          if (per > 2) { const gaps = []; for (let i = 0; i < xs.length; i++) { const nx = i + 1 < xs.length ? xs[i + 1] : (bar.at && bar.at.edge ? bar.at.edge - G * .8 : xs[i] + per * us[i]); gaps.push({ i, sur: (nx - xs[i]) / per - us[i], x: xs[i] + per * us[i] }); }
            gaps.sort((a2, b2) => b2.sur - a2.sur); for (const g2 of gaps) { if (miss <= 0) break; const want = Math.round(g2.sur); if (want < 1) continue; const u2 = ALLOWED.find(v => v <= Math.min(miss, want)); if (!u2) continue; add.push({ after: g2.i, u: u2, x: g2.x }); miss -= u2; } }
          if (miss === 0 && add.length) { ins = add; fit = us.slice(); } } }
      if (!fit) fit = tryFit(info);   /* 간격으로도 안 맞으면: 남는 길이를 쉼표들이 똑같이 나눠 가져 맞는지 */
      if (!fit) lateShare();
      if (!fit) { st.miss++; return; }
      bar._fit = 1;
      if (ins) { ins.sort((a2, b2) => b2.after - a2.after).forEach(o => { bts.splice(o.after + 1, 0, { units: o.u, notes: [], rest: true, src: { mi: (bts[o.after].src || {}).mi, x: o.x, g: G } }); fit.splice(o.after + 1, 0, o.u); st.restAdd = (st.restAdd || 0) + 1; }); }
      let chg = !!ins; bts.forEach((bt, i) => { if (asRest.indexOf(i) >= 0) { bt.notes = []; bt.rest = true; st.rest3++; chg = true; } if (bt.units !== fit[i]) { bt.units = fit[i]; chg = true; } }); st.fit++; if (chg) st.changed++; });
  }
  function partTabs(models, canvases, opt) {
    opt = opt || {}; const L = partLayout(models); if (!L.multi) return Promise.resolve(null);
    /* 오선 둘레의 글자는 엔진이 「머리글」로 보고 읽지 않는다(코드·가사는 타브 둘레 것만 읽음) → 오선 위(코드)·오선 바로 아래(가사) 글자를 여기서 따로 읽는다. 원래 글자 목록은 건드리지 않고 복사본을 읽힌다 */
    const readMel = () => { let p = Promise.resolve(); const pages = {};
      L.systems.forEach(sy => { sy.chT = []; sy.lyT = []; if (!sy.nb) return; const m = models[sy.mi], q = sy.nb, g = q.g || 17, left = sy.tabs.length ? Math.min.apply(null, sy.tabs.map(t => t.x0)) : 140;
        const yHi = Math.min(q.bot + g * 5.5, sy.tabs.length ? sy.tabs[0].top - g * 2 : 1e9);
        (m.texts || []).forEach(t => { if (!t.box || t.web || t.junk) return; const cy = (t.box[1] + t.box[3]) / 2, wd = t.box[2] - t.box[0];
          if (t.box[3] <= q.top - 2 && t.box[3] >= q.top - g * 6 && !(t.box[2] < left + g * 6 && wd <= g * 4 && t.box[0] < left + g * 3)) sy.chT.push({ kind: 'chord', box: t.box.slice() });
          else if (cy > q.bot + g * 1.2 && cy < yHi && t.box[3] - t.box[1] >= g * .9) sy.lyT.push({ kind: 'lyric', box: t.box.slice() }); });
        const pg = pages[sy.mi] = pages[sy.mi] || { ch: [], ly: [] }; sy.chT.forEach(t => pg.ch.push(t)); sy.lyT.forEach(t => pg.ly.push(t)); });
      Object.keys(pages).forEach(mi => { const pg = pages[mi], c = canvases[+mi]; if (!c) return;
        p = p.then(() => readChords(c, { texts: pg.ch }, (k, n) => { if (opt.onStatus) opt.onStatus('멜로디 코드 읽는 중… ' + (+mi + 1) + '쪽 ' + k + ' / ' + n); })).catch(() => 0)
             .then(() => readLyrics(c, { texts: pg.ly }, (k, n) => { if (opt.onStatus) opt.onStatus('멜로디 가사 읽는 중… ' + (+mi + 1) + '쪽 ' + k + ' / ' + n); })).catch(() => 0); });
      return p; };
    return partNumbers(canvases, models, L, opt.onStatus).then(nRead => opt.melodyText === false ? nRead : readMel().then(() => nRead)).then(nRead => {
      const info = { systems: L.systems.length, tabParts: L.tabParts, numbers: nRead, bad: [], fixed: 0, counts: [] };
      L.systems.forEach((sy, k) => {
        const G = sy.tabs.length ? sy.tabs[0].gap : (sy.nb.g || 17), D = G * 2.5, nx = L.systems[k + 1];
        const exp = sy.no != null && nx && nx.no != null ? nx.no - sy.no : 0;
        const left0 = sy.tabs.length ? Math.min.apply(null, sy.tabs.map(t => t.x0)) : 0, hEnd = sy.nb ? (sy.nb.headEnd || 0) : left0 + G * 6;
        const lists = []; if (sy.nb) { const nbB = (sy.nb.bars || []).slice(); while (nbB.length > 1 && !nbB[nbB.length - 1].units && !(nbB[nbB.length - 1].events || []).length) nbB.pop();   /* 끝 마디선 뒤의 빈 여백은 마디가 아님 */ lists.push(partEdgeList(nbB.map(b => b.x1).filter(x => x > 0), D)); }
        sy.tabs.forEach(t => { const xs = (t.bars || []).slice(); if (!xs.some(x => Math.abs(x - t.x1) <= D)) xs.push(t.x1); lists.push(partEdgeList(xs, D)); });
        /* 줄 맨 앞의 마디선(되돌이 시작 등)은 마디 끝이 아니라 첫 마디의 시작 */
        let left = left0; const body = lists.map(a => a.filter(x => { if (x <= hEnd + D) { if (x > left) left = x; return false; } return true; }));
        const pool = []; body.forEach((a, si) => a.forEach(x => pool.push({ x, si }))); pool.sort((a, b) => a.x - b.x);
        const cl = []; pool.forEach(o => { const c = cl[cl.length - 1]; if (c && o.x - c.x0 <= G * 1.3) { c.xs.push(o.x); c.st.add(o.si); } else cl.push({ x0: o.x, xs: [o.x], st: new Set([o.si]) }); });
        cl.forEach(c => { c.xs.sort((a, b) => a - b); c.x = c.xs[c.xs.length >> 1]; });
        const strong = lists.length >= 2 ? cl.filter(c => c.st.size >= 2) : cl;
        let use = strong.slice();
        if (exp && use.length !== exp) {   /* 마디 번호로 안 마디 수와 다르면: 모자라면 한 단만 찾은 선 중 마디를 가장 고르게 나누는 선을 더하고, 남으면 가장 덜 믿을 선(찾은 단이 적고 좁은 마디를 만드는 선)을 뺀다 */
          const weak = cl.filter(c => use.indexOf(c) < 0), xsOf = a => [left].concat(a.map(c => c.x));
          while (use.length < exp && weak.length) { let bi = -1, bw = -1; weak.forEach((c, i) => { const xs = xsOf(use.concat([c]).sort((p, q) => p.x - q.x)), j = xs.indexOf(c.x), w = Math.min(c.x - xs[j - 1], (xs[j + 1] != null ? xs[j + 1] : c.x + 1e9) - c.x); if (w > bw) { bw = w; bi = i; } }); if (bi < 0 || bw < G * 3) break; use.push(weak.splice(bi, 1)[0]); use.sort((p, q) => p.x - q.x); }
          while (use.length > exp && use.length > 1) { let bi = -1, bs = 1e9; for (let i = 0; i < use.length - 1; i++) { const xs = xsOf(use), w = Math.min(use[i].x - xs[i], use[i + 1].x - use[i].x), sc = use[i].st.size * 1e6 + w; if (sc < bs) { bs = sc; bi = i; } } if (bi < 0) break; use.splice(bi, 1); }
          if (use.length !== exp) info.bad.push({ line: k + 1, no: sy.no, want: exp, got: use.length });
        }
        /* 박자 기호(C) 조각이 숫자로 읽힌 것 (그 PDF 첫 줄: 두 타브 단의 같은 자리 x=364 에 8·0): TAB 글자가 있는 줄에서, 머리글 바로 뒤(칸 4개 안)에 모든 타브 단이 같은 가로 자리에 「숫자」를 가지면 음이 아니라 박자 기호 → 머리글 끝을 그 뒤로 민다 */
        let head = hEnd; if (sy.tabs.length >= 2 && sy === L.systems.find(q => q.tabs.length) /* 박자 기호는 타브가 처음 나오는 줄에만 */ && sy.tabs.every(t => t.header && t.header.tab)) { const m = models[sy.mi], zone = t => (m.digits || []).filter(d => !d.ignored && !d.reject && d.y >= t.top - G * .3 && d.y <= t.bot + G * .3 && d.x > hEnd && d.x <= hEnd + G * 4);
          zone(sy.tabs[0]).forEach(d => { if (sy.tabs.slice(1).every(t => zone(t).some(e => Math.abs(e.x - d.x) <= 3)) && d.x + G * .6 > head) head = d.x + G * .6; }); }
        sy.edges = [left].concat(use.map(c => c.x)); sy.count = use.length; sy.head = head; info.counts.push(sy.count);
        body.forEach((a, si) => { if (a.length !== use.length) info.fixed++; });
      });
      /* 박자표: 이 그림체는 타브의 박자 기호(C)를 숫자로 못 읽는다(그 PDF: 1/8 로 읽음) → 오선에서 박자가 다 읽힌 마디들의 길이(16분음표 수)가 가장 흔한 값으로 정한다. 그것도 없으면 타브가 읽은 값(분자가 2 이상일 때만), 아니면 4/4 */
      let ts = null; { const cnt = {}; L.systems.forEach(sy => { if (sy.nb) (sy.nb.bars || []).forEach(b => { if (b.full && b.units > 0) cnt[b.units] = (cnt[b.units] || 0) + 1; }); }); const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], u = +top || 0;
        if (u && cnt[top] >= 3) ts = u === 16 ? [4, 4] : u === 12 ? [3, 4] : u === 8 ? [2, 4] : u === 24 ? [6, 4] : u === 20 ? [5, 4] : null;
        if (!ts) { let h = null; L.systems.some(sy => sy.tabs.some(t => { const tm = t.header && t.header.time; if (tm && +tm.n >= 2 && [2, 4, 8].indexOf(+tm.d) >= 0) { h = [+tm.n, +tm.d]; return true; } return false; })); ts = h || [4, 4]; } }
      info.timeSig = ts; info.bpm = L.bpm || 0;
      /* 타브 파트 */
      const parts = [];
      const run = (k) => { const ms = models.map((m, mi) => !m || !m.staves ? m : Object.assign({}, m, { noteBeat: null, staves: L.systems.filter(sy => sy.mi === mi && sy.tabs[k]).map(sy => Object.assign({}, sy.tabs[k], { partEdges: sy.edges, partHead: sy.head })) }));
        const tab = toTab(ms, Object.assign({}, opt, { lyrics: false, timeSig: ts, bpm: L.bpm || opt.bpm || 0 })), unit = 16 * tab.timeSig[0] / tab.timeSig[1], out = []; let ptr = 0;
        const rst = { bars: 0, fit: 0, changed: 0, miss: 0, rest3: 0 }; if (opt.rhythmDebug) rst.dbg = [];
        L.systems.forEach(sy => { if (sy.tabs[k]) { const mine = []; for (let i = 0; i < sy.count; i++) { const b = tab.bars[ptr++] || { beats: settle([], unit) }; b._x = [i === 0 ? Math.max(sy.edges[0], sy.head || 0) : sy.edges[i], sy.edges[i + 1]]; out.push(b); mine.push(b); } if (opt.rhythm !== false) { try { partRhythm(canvases[sy.mi], sy.tabs[k], mine, unit, rst); } catch (e) { /* 그림을 못 읽으면 엔진이 읽은 대로 */ } } } else for (let i = 0; i < sy.count; i++) out.push({ beats: [{ units: ALLOWED.includes(unit) ? unit : 16, notes: [], rest: true }], at: { page: sy.mi, edge: sy.edges[i + 1], raw: unit, timed: 1, n: 1 } }); });
        tab.report.rhythm = rst; tab.report.notes = out.reduce((a, b) => a + b.beats.reduce((c, bt) => c + bt.notes.length, 0), 0);
        tab.bars = out; tab.systems = info.counts.slice(); tab.report.measures = out.length; tab.report.systems = info.counts.slice(); return tab; };
      for (let k = 0; k < L.tabParts; k++) parts.push({ kind: 'tab', index: k + 1, tab: run(k), lines: L.systems.filter(sy => sy.tabs[k]).length });
      /* 멜로디 파트 (2단계, 12-15 21:02 수호: 「보컬 멜로디 악보를 만들지 못했어」 — 19:51 판은 마디마다 쉼표 + 가사 + 코드뿐이었다):
         오선 읽기(notebeat.js)가 찾은 음표·쉼표를 그대로 옮긴다 — 음높이 = 자리(step, 맨 아랫줄 = 0 = 높은음자리표의 미) + 조표, 길이 = 읽은 길이.
         확실하지 않은 마디(doubt)는 읽은 대로 그리고 초록 테두리로 알린다(19:28 수호: 「초록 테두리로 해」): 길이의 합이 한 마디와 다름 · 못 쓰는 길이(32분 등) · 임시표(♯인지 ♮인지 모름 → 조표에 걸린 음이면 제자리, 아니면 반음 올림으로 봄) · x 표 음(높이 없음) · 가사는 있는데 음을 하나도 못 읽음.
         가사는 글자마다 가장 가까운 음에, 코드는 그 자리(또는 바로 뒤)의 박에 붙인다. 붙임줄은 아직 못 읽는다(이은 음도 다시 부르는 음으로 그려짐) */
      const t0 = parts[0].tab, unit = 16 * t0.timeSig[0] / t0.timeSig[1], whole = ALLOWED.includes(unit) ? unit : 16, mel = [], melRaw = [], doubt = new Set(); let words = 0, chordsN = 0, melNotes = 0, melFix = 0;
      const NATP = [0, 2, 4, 5, 7, 9, 11], kAcc = (t0.key && +t0.key.accidentals) || 0, keyAlt = [0, 0, 0, 0, 0, 0, 0];
      [3, 0, 4, 1, 5, 2, 6].slice(0, Math.max(0, kAcc)).forEach(L2 => { keyAlt[L2] = 1; }); [6, 2, 5, 1, 4, 0, 3].slice(0, Math.max(0, -kAcc)).forEach(L2 => { keyAlt[L2] = -1; });
      const tun = (t0.tuning || STD[6]).slice(), place = p => { let sI = 0; for (let k = 0; k < tun.length; k++) if (tun[k] <= p && p - tun[k] <= 24) sI = k; return { string: sI, fret: Math.max(0, p - tun[sI]), pitch: p }; };
      let lastP = 71;
      L.systems.forEach(sy => { const q = sy.nb, g = q ? q.g || 17 : 17;
        const lys = (sy.lyT || []).filter(t => t.value && !t.deleted), chs = (sy.chT || []).filter(t => t.value), allEv = []; if (q) (q.bars || []).forEach(nbB => (nbB.events || []).forEach(e => allEv.push(e)));
        for (let i = 0; i < sy.count; i++) { const a = sy.edges[i], b = sy.edges[i + 1], cx = t => (t.box[0] + t.box[2]) / 2, bi = mel.length, barAlt = {}; let bad = false, badR = false, badP = false;
          const src = allEv.filter(e => e.x > a + 1 && e.x <= b - 1).sort((p2, q2) => p2.x - q2.x);
          const evs = src.map(e => { let u = e.units; if (!ALLOWED.includes(u)) { bad = true; badR = true; u = fitUnits(Math.max(1, u)); }
            if (e.rest) return { x: e.x, units: u, notes: [], timed: true };
            let p; if (e.step == null) { p = lastP; bad = true; badP = true; } else { const k = 2 + e.step, L2 = ((k % 7) + 7) % 7; let alt = barAlt[e.step] != null ? barAlt[e.step] : keyAlt[L2]; if (e.acc) { alt = keyAlt[L2] ? 0 : (kAcc < 0 ? -1 : 1); barAlt[e.step] = alt; bad = true; badP = true; } p = 60 + 12 * Math.floor(k / 7) + NATP[L2] + alt; }
            lastP = p; melNotes++; return { x: e.x, units: u, notes: [place(p)], timed: true }; });
          const C = chs.filter(t => t.box[0] >= a - g * .8 && t.box[0] < b - g * .8).sort((p2, q2) => p2.box[0] - q2.box[0]).map(t => ({ x: t.box[0], v: String(t.value || t.guess).replace(/♭/g, 'b').replace(/♯/g, '#') }));
          const W = lys.filter(t => cx(t) > a && cx(t) <= b).sort((p2, q2) => p2.box[0] - q2.box[0]);
          if (!evs.length) { evs.push({ x: (a + b) / 2, units: whole, notes: [], timed: true, wholeRest: true }); if (W.length) { bad = true; badP = true; } }
          else { const sum0 = evs.reduce((n, e) => n + e.units, 0);
            /* 이 그림체는 오선 읽기가 묶인 8분음표를 16분음표로 읽을 때가 있다(그 PDF 4·6마디: 쉼표는 맞고 음표만 절반 길이). 음표 길이를 모두 두 배로 하면 한 마디가 딱 맞을 때만 그렇게 고친다 — 맞지 않으면 읽은 대로 두고 초록 */
            if (sum0 !== unit) { const nt = evs.filter(e => e.notes.length), dbl = sum0 + nt.reduce((n, e) => n + e.units, 0); if (nt.length && dbl === unit && nt.every(e => ALLOWED.includes(e.units * 2))) { nt.forEach(e => { e.units *= 2; }); melFix++; } else { bad = true; badR = true; } } }
          C.forEach(c => { const cand = evs.filter(e => e.x >= c.x - g * .6), e = cand.find(e2 => !e2.chord) || evs[evs.length - 1]; e.chord = e.chord ? e.chord + ' ' + c.v : c.v; chordsN++; });
          const ne = evs.filter(e => e.notes.length); let lastE = null;
          W.forEach(t => { const syl = syllables(t.value), wd = t.box[2] - t.box[0]; if (!syl.length) return; words++;
            syl.forEach((ch, k) => { const sx = t.box[0] + (k + .5) * wd / syl.length; let e = ne.filter(e2 => !e2.lyric && Math.abs(e2.x - sx) < Math.max(g * 2.2, wd / syl.length)).sort((p2, q2) => Math.abs(p2.x - sx) - Math.abs(q2.x - sx))[0];
              if (e) { e.lyric = ch; lastE = e; } else { const e3 = lastE || ne[0] || evs[0]; e3.lyric = (e3.lyric || '') + ch; lastE = e3; } }); });
          melRaw.push({ evs, bad, badR, badP, at: { page: sy.mi, edge: b, raw: evs.reduce((n, e) => n + e.units, 0), timed: evs.length, n: evs.length } }); mel.push(null); } });
      /* 같은 줄의 단끼리 박 자리 맞추기 (아이디어 2, 12-15 21:44 수호: 「나머지도 한번에 시작해'」): 한 줄의 단들은 같은 박이 같은 가로 자리에 그려진다.
         박자가 한 마디 딱 맞게 읽힌 단(타브: partRhythm 이 맞춘 마디, 멜로디: 길이 합이 맞은 마디)의 「가로 자리 → 마디 안 시각」을 모아, 안 맞은 단의 박을 그 시각에 놓는다.
         박 사이의 칸이 그 박의 길이가 되고(기둥으로 읽은 길이가 더 짧으면 그 길이 + 쉼표), 합은 늘 한 마디가 된다 */
      const cross = { tab: 0, mel: 0, skip: 0 };
      if (opt.cross !== false) { const pieces = u => { const o = []; let left = u, gd = 0; while (left > 0 && gd++ < 8) { const a2 = ALLOWED.find(v => v <= left); if (!a2) break; o.push(a2); left -= a2; } return left > 0 ? null : o; };
        for (let bi = 0; bi < melRaw.length; bi++) { const A = [], addA = (x, t) => { if (x == null) return; const q2 = A.find(o => Math.abs(o.x - x) <= 4); if (q2) { if (Math.abs(q2.t - t) > .01) q2.bad = 1; } else A.push({ x, t }); };
          const mr = melRaw[bi]; if (!mr.badR && mr.evs.length > 1) { let t = 0; mr.evs.forEach(e => { addA(e.x, t); t += e.units; }); }
          parts.forEach(pt => { const b = pt.tab.bars[bi]; if (!b || !b._fit || !b._x) return; let t = 0; b.beats.forEach(bt => { if (bt.src && bt.src.x != null && bt.notes.length) addA(bt.src.x, t); t += bt.units; }); });
          const An = A.filter(o => !o.bad).sort((p2, q2) => p2.x - q2.x); for (let i = 1; i < An.length; i++) if (An[i].t <= An[i - 1].t) { An.length = 0; break; }
          if (An.length < 2) continue;
          const tOf = x => { const n = An.length; if (x <= An[0].x) { const per = (An[1].x - An[0].x) / (An[1].t - An[0].t); return Math.max(0, An[0].t - (An[0].x - x) / per); } if (x >= An[n - 1].x) { const per = (An[n - 1].x - An[n - 2].x) / (An[n - 1].t - An[n - 2].t); return Math.min(unit - 1, An[n - 1].t + (x - An[n - 1].x) / per); } for (let i = 1; i < n; i++) if (x <= An[i].x) return An[i - 1].t + (x - An[i - 1].x) / (An[i].x - An[i - 1].x) * (An[i].t - An[i - 1].t); return 0; };
          const lay = (items) => { /* items: [{x, u(읽은 길이, 0 = 모름), make(units) → 박}] → 새 박 목록 또는 null */ const ts = items.map(o => Math.round(tOf(o.x))); for (let i = 1; i < ts.length; i++) if (ts[i] <= ts[i - 1]) ts[i] = ts[i - 1] + 1; if (!ts.length || ts[ts.length - 1] >= unit || ts[0] < 0) return null;
            const out = []; if (ts[0] > 0) { const pc = pieces(ts[0]); if (!pc) return null; pc.forEach(u => out.push({ units: u, notes: [], rest: true })); }
            for (let i = 0; i < items.length; i++) { const slot = (i + 1 < ts.length ? ts[i + 1] : unit) - ts[i]; let u = items[i].u && items[i].u <= slot ? items[i].u : slot; if (!ALLOWED.includes(u)) u = ALLOWED.find(v => v <= slot); out.push(items[i].make(u)); const rem = slot - u; if (rem > 0) { const pc = pieces(rem); if (!pc) return null; pc.forEach(u2 => out.push({ units: u2, notes: [], rest: true })); } }
            return out; };
          parts.forEach(pt => { const b = pt.tab.bars[bi]; if (!b || b._fit || !b._x) return; const nts = b.beats.filter(bt => bt.notes.length); if (!nts.length || nts.some(bt => !bt.src || bt.src.x == null)) return;
            const nb2 = lay(nts.map(bt => ({ x: bt.src.x, u: bt._u || 0, make: u => { bt.units = u; return bt; } }))); if (nb2) { b.beats = nb2; b._fit = 2; cross.tab++; pt.tab.report.rhythm.cross = (pt.tab.report.rhythm.cross || 0) + 1; } else cross.skip++; });
          if (mr.badR && mr.evs.length && !mr.evs[0].wholeRest) { const ne2 = mr.evs.filter(e => e.notes.length); if (ne2.length) { const nb2 = lay(ne2.map(e => ({ x: e.x, u: 0, make: u => { e.units = u; return e; } }))); if (nb2) { mr.evs = nb2.map(o => o.timed ? o : Object.assign({ timed: true, x: 0 }, o)); mr.badR = false; mr.bad = mr.badP; cross.mel++; } } } } }
      info.cross = cross;
      melRaw.forEach((mr, bi) => { if (mr.bad) doubt.add(bi); mel[bi] = { beats: settle(mr.evs, unit), at: mr.at }; });
      const melTab = Object.assign({}, t0, { bars: mel, systems: info.counts.slice(), key: t0.key, report: { staves: L.systems.filter(sy => sy.nb).length, measures: mel.length, notes: melNotes, lyrics: words, chords: chordsN, doubt: doubt.size, doubled: melFix, systems: info.counts.slice() }, noteCount: melNotes, doubt: Array.from(doubt) });
      parts.unshift({ kind: 'melody', index: 0, tab: melTab });
      info.measures = mel.length; info.lines = L.systems.map(sy => ({ page: sy.mi + 1, no: sy.no, bars: sy.count, tabs: sy.tabs.length, melody: !!sy.nb }));
      /* 되돌이표·1번 2번 끝 (12-15 07:19 수호: 「되돌이표가 있는 악보는 기타파일로 풀때 되돌이표 없는 악보로 변환한다」): 오선 마디선 옆의 점으로 되돌이 시작·끝을 찾고, 마디선 바로 오른쪽 위의 작은 숫자 1·2 를 읽는다 → 연주 순서대로 마디를 늘어놓는다 */
      const N0 = mel.length, st = new Uint8Array(N0), en = new Uint8Array(N0), alt = new Uint8Array(N0), vj = []; let base = 0;
      L.systems.forEach(sy => { const q = sy.nb, c = canvases[sy.mi]; if (q && c && opt.repeats !== false) { const g = q.g || 17;
          try { for (let e = 0; e <= sy.count; e++) { const x = sy.edges[e]; if (e < sy.count && partDots(c, q, x + g * .3, x + g * 1.5)) st[base + e] = 1; if (e >= 1 && partDots(c, q, x - g * 2.6, x - g * .4)) en[base + e - 1] = 1; } } catch (e2) { /* 그림을 못 읽으면 되돌이 없음으로 */ }
          (sy.chT || []).forEach(t => { if (t.value) return; const w = t.box[2] - t.box[0], h = t.box[3] - t.box[1]; if (w > g * 1.6 || h > g * 2.2 || h < g * .7) return; for (let e = 0; e < sy.count; e++) { const dx = t.box[0] - sy.edges[e]; if (dx >= -g * .3 && dx <= g * 2.2) { vj.push({ bar: base + e, mi: sy.mi, box: [t.box[0] - 4, t.box[1] - 4, t.box[2] + 4, t.box[3] + 4] }); break; } } }); }
        base += sy.count; });
      const readV = !vj.length ? Promise.resolve([]) : Promise.race([engWorker(), new Promise(r => setTimeout(() => r(null), 25000))]).then(w => { if (!w) return []; const out = []; let p = w.setParameters({ tessedit_pageseg_mode: '10', tessedit_char_whitelist: '123' });
          vj.forEach(j => { p = p.then(() => w.recognize(crop(canvases[j.mi], j.box))).then(r => { const v = /^[123]$/.exec(String(r.data.text || '').replace(/[\s.]/g, '')); if (v) out.push({ bar: j.bar, n: +v[0] }); }).catch(() => {}); }); return p.then(() => out); }).catch(() => []);
      return readV.then(V => {
        const ends = []; for (let i = 0; i < N0; i++) if (en[i]) ends.push(i);
        /* 1번 끝: 숫자 1 이 있는 마디부터 그 뒤 첫 되돌이 끝까지. 2번 끝: 그 되돌이 끝 다음에 있는 숫자 2 의 마디 */
        V.filter(v => v.n === 1).forEach(v => { const e = ends.find(x => x >= v.bar); if (e == null) return; const v2 = V.find(u => u.n === 2 && u.bar > e && u.bar <= e + 2); if (!v2) return; for (let i = v.bar; i <= e; i++) alt[i] = 1; alt[v2.bar] = 2; });
        const order = ends.length ? partOrder(N0, st, en, alt) : null;
        info.repeat = { starts: Array.from(st).map((v, i) => v ? i + 1 : 0).filter(Boolean), ends: ends.map(i => i + 1), voltas: V.map(v => v.n + '번=' + (v.bar + 1) + '마디'), from: N0, to: order ? order.length : N0 };
        if (order && order.length > N0 && order.length <= 2000) { parts.forEach(x => { const src = x.tab.bars; if (x.tab.doubt) { const dS = new Set(x.tab.doubt); x.tab.doubt = order.map((j, p2) => dS.has(j) ? p2 : -1).filter(v => v >= 0); } x.tab.bars = order.map(j => JSON.parse(JSON.stringify(src[j]))); const n = x.tab.bars.length, sys = []; for (let k = 0; k < n; k += 4) sys.push(Math.min(4, n - k)); x.tab.systems = sys; x.tab.report.measures = n; x.tab.report.systems = sys.slice(); x.tab.report.notes = x.tab.bars.reduce((a, b) => a + b.beats.reduce((c, bt) => c + bt.notes.length, 0), 0); });
          info.measures = order.length; info.order = order.map(j => j + 1); }
        return { layout: info, parts };
      });
    });
  }

  function summary(r) {
    return (r.key ? r.key + ' · ' : '') + `${r.staves}줄 · ${r.measures}마디 · 음 ${r.notes}개` + (r.lyrics ? ` · 가사 ${r.lyrics}개` : '') + (r.solfa ? ` · 계이름 ${r.solfa}개` : '') + (r.rests ? ` · 쉼표 ${r.rests}` : '') +
      (r.guessedBeats ? ` · 박자를 못 읽은 박 ${r.guessedBeats}개(4분음표로 둠)` : '') + (r.uncertain ? ` · 확실하지 않은 숫자 ${r.uncertain}개` : '') +
      (r.ai && r.ai.memory ? ` · 전에 고친 답 적용 ${r.ai.memory}개` : '') +
      (r.ai && r.ai.mode === 'ai' ? ` · AI가 고친 숫자 ${r.ai.fixed} · 배운 모양 ${r.ai.taught}` + (r.ai.lyricRead ? ` · AI가 읽은 가사 ${r.ai.lyricRead}줄` : '') : r.ai && r.ai.mode === 'recorded' ? ' · 확실하지 않은 부분은 기록해 뒀어요(나중에 AI가 검사)' : '');
  }

  /* 작은 화면: 사진 고르기 -> 인식 -> [기타프로 파일 저장] (+ opt.actions: [{label, run(tab, bytes, name)}]) */
  function mount(host, opt) {
    opt = opt || {};
    const box = document.createElement('div');
    box.className = 'tabscan';
    box.style.cssText = 'border:1px solid #cfd8e3;border-radius:12px;padding:10px 12px;margin:8px 0;background:#f7fafd;color:#111;font:14px/1.5 system-ui,sans-serif';
    box.innerHTML = '<b>📷 악보 사진 → 기타프로 파일</b> <span style="color:#596579">' + (opt.hint || '타브 악보 사진(여러 장 가능)이나 PDF를 고르면 숫자·마디·박자·가사를 읽어 .gp 파일로 만들어요.') + '</span>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">' +
      '<label style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:8px;background:#1565c0;color:#fff;cursor:pointer;font-weight:700">사진·PDF 고르기<input type="file" accept="image/*,.pdf,application/pdf" multiple hidden data-f></label>' +
      '<input data-t type="text" placeholder="곡 제목" style="padding:7px;border:1px solid #bbb;border-radius:8px;width:150px">' +
      '<input data-b type="number" min="20" max="300" placeholder="템포" style="padding:7px;border:1px solid #bbb;border-radius:8px;width:80px">' +
      '<span data-acts style="display:inline-flex;gap:8px;flex-wrap:wrap"></span></div>' +
      '<label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-weight:600"><input data-solfa type="checkbox"> 모든 음표에 멜로디 계이름 넣기 <span style="color:#d32f2f">(빨간 글씨)</span> <span style="font-weight:400;color:#596579">· 가사가 없어도 넣어요. 체크하지 않으면 넣지 않아요.</span></label>' +
      '<div data-s role="status" style="margin-top:6px;color:#2e4a66;min-height:20px"></div>';
    host.appendChild(box);
    const $ = q => box.querySelector(q), status = t => { $('[data-s]').textContent = t; };
    let last = null;
    // 계이름 체크: 1·2번이 같은 설정(sooho.solfa)을 씀, 처음엔 켜짐(끄면 꺼짐)
    try { $('[data-solfa]').checked = localStorage.getItem('sooho.solfa') !== '0'; } catch (e) { $('[data-solfa]').checked = true; }
    $('[data-solfa]').addEventListener('change', e => { try { localStorage.setItem('sooho.solfa', e.target.checked ? '1' : '0'); } catch (er) { /* 무시 */ } });
    const acts = [{ label: '💾 기타프로 파일 저장', run: (tab, bytes, name) => root.TabGP.save(bytes, name).then(r => { status(root.TabGP.savedText(r)); if (opt.viewer !== false) root.TabGP.openInViewer(bytes, name, box); }).catch(e => { if (!e || e.code !== 'declined') throw e; status('저장을 취소했어요.'); }) }].concat(opt.actions || []);
    const btns = acts.map(a => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = a.label; b.disabled = true;
      b.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid #1565c0;background:#fff;color:#1565c0;font-weight:700;cursor:pointer';
      b.onclick = () => { if (!last) return; Promise.resolve(a.run(last.tab, last.bytes, last.name)).catch(e => status('실패: ' + (e && e.message || e))); };
      $('[data-acts]').appendChild(b); return b;
    });
    $('[data-f]').addEventListener('change', e => {
      const files = Array.from(e.target.files || []); e.target.value = '';
      if (!files.length) return;
      const title = $('[data-t]').value.trim() || files[0].name.replace(/\.[^.]+$/, '');
      status('인식 엔진을 준비하는 중…'); btns.forEach(b => { b.disabled = true; });
      recognize(files, { title, bpm: +$('[data-b]').value || 0, solfa: $('[data-solfa]').checked, onProgress: (i, n) => status(`악보를 읽는 중… ${i} / ${n}`), onStatus: t => status(t) }).then(r => {
        const bytes = root.TabGP.writeGp(r.tab), name = title.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) + '.gp';
        last = { tab: r.tab, bytes, name };
        btns.forEach(b => { b.disabled = false; });
        status('다 읽었어요: ' + summary(r.report));
        if (opt.onResult) opt.onResult(r.tab, bytes, name);
      }).catch(err => { console.error(err); status('읽지 못했어요: ' + (err && err.message || err)); });
    });
    return box;
  }

  root.TabScan = { engine: '4.4.85', partLayout, partTabs, ready, recognize, readChords, pages, toTab, mount, summary, estimateKey, solfa, solfaMarks, readLyrics, lyricMO, chordParts, songLyrics };
})(typeof window !== 'undefined' ? window : globalThis);
