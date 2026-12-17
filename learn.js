/* 수호의 프로그램 리스트 — TAB 숫자 학습 저장소 (ScoreLearn)
   사용자가 알려 준 숫자 모양을 저장해 두었다가, 다음 인식 때 V4 엔진의 결과에 반영한다.
   - 브라우저 저장소(localStorage)에 자동 저장
   - learned.json 파일(같은 폴더)이 있으면 시작할 때 합쳐서 불러옴 → GitHub에 올려 모든 기기에서 공유
*/
(function (root) {
  'use strict';
  var KEY = 'sooho.tabLearn.v1', MAX = 1600, PER_LABEL = 220, DIM = 16 * 24;
  var samples = [], listeners = [], lastApplied = 0, DEL = '__del';
  // 답은 주관식: 숫자뿐 아니라 x, (7), 5h7 같은 글자도 8자까지 허용. DEL은 '숫자 아님(지우기)'
  function okLabel(l) { return typeof l === 'string' && l.length >= 1 && l.length <= 12 && !/[\u0000-\u001f<>]/.test(l); }

  // ---------- 모양 정보(z: 16×24 농도 격자) 압축·복원 ----------
  function pack(z) {
    var b = new Uint8Array(DIM), s = '';
    for (var i = 0; i < DIM; i++) b[i] = Math.max(0, Math.min(255, Math.round((z[i] || 0) * 255)));
    for (var j = 0; j < DIM; j += 0x2000) s += String.fromCharCode.apply(null, b.subarray(j, j + 0x2000));
    return btoa(s);
  }
  function unpack(s) {
    var t = atob(s), z = new Float32Array(DIM);
    for (var i = 0; i < DIM && i < t.length; i++) z[i] = t.charCodeAt(i) / 255;
    return z;
  }
  function norm(z) { var n = 0; for (var i = 0; i < DIM; i++) n += z[i] * z[i]; return Math.sqrt(n) || 1; }
  function prep(z) { var a = z instanceof Float32Array ? z : Float32Array.from(z); return { z: a, n: norm(a) }; }

  // 템플릿 비교(classify)와 같은 방식: 모양 코사인 유사도 − 가로세로 비율 차이 벌점
  function sim(a, ar, b, br) {
    var v = 0;
    for (var i = 0; i < DIM; i++) v += a.z[i] * b.z[i];
    return v / (a.n * b.n) - 0.16 * Math.abs(Math.log((ar || 1) / (br || 1)));
  }

  // ---------- 저장 ----------
  function load() {
    try {
      var raw = localStorage.getItem(KEY); if (!raw) return;
      samples = parse(JSON.parse(raw));
    } catch (e) { samples = []; }
  }
  function parse(o) {
    var out = [];
    (o && o.samples || []).forEach(function (s) {
      if (!s || typeof s.l !== 'string' || typeof s.z !== 'string') return;
      if (!okLabel(s.l)) return;
      try { var p = prep(unpack(s.z)); out.push({ l: s.l, r: +s.r || 1, n: Math.max(1, +s.n || 1), t: +s.t || 0, z: p.z, zn: p.n, zs: s.z }); } catch (e) {}
    });
    return out;
  }
  function save() {
    try { localStorage.setItem(KEY, exportText()); } catch (e) { /* 저장 공간 부족 등: 이번 화면에서는 계속 사용 */ }
    listeners.forEach(function (f) { try { f(samples.length); } catch (e) {} });
    cloudSoon();
  }
  function exportText() {
    return JSON.stringify({ app: 'sooho-tab-learn', v: 1, saved: new Date().toISOString(), lyric: ly, songs: songs, symbols: syms,
      samples: samples.map(function (s) { return { l: s.l, r: Math.round(s.r * 1000) / 1000, n: s.n, t: s.t, z: s.zs }; }) });
  }
  function trim() {
    if (samples.length <= MAX && !overLabel()) return;
    // 라벨마다 오래되고 덜 쓰인 모양부터 정리
    var by = {};
    samples.forEach(function (s) { (by[s.l] || (by[s.l] = [])).push(s); });
    var keep = [];
    Object.keys(by).forEach(function (l) {
      by[l].sort(function (a, b) { return (b.n - a.n) || (b.t - a.t); });
      keep = keep.concat(by[l].slice(0, PER_LABEL));
    });
    keep.sort(function (a, b) { return (b.n - a.n) || (b.t - a.t); });
    samples = keep.slice(0, MAX);
  }
  function overLabel() { var c = {}; for (var i = 0; i < samples.length; i++) if ((c[samples[i].l] = (c[samples[i].l] || 0) + 1) > PER_LABEL) return true; return false; }

  // 새 모양 저장. 거의 똑같은 모양이 이미 같은 답으로 있으면 횟수만 올림.
  // 같은 모양인데 다른 답으로 저장돼 있으면 새 답이 이긴다(사용자가 고친 것).
  function add(z, ratio, label, noSave) {
    if (!z || !okLabel(label)) return null;
    var p = prep(z), r = ratio || 1, now = Date.now(), hit = null;
    for (var i = samples.length - 1; i >= 0; i--) {
      var s = samples[i], v = sim(p, r, { z: s.z, n: s.zn }, s.r);
      if (v >= 0.985 && ((s.l.match(/^[A-Z]:/) || [''])[0] === (label.match(/^[A-Z]:/) || [''])[0])) {
        if (s.l === label) { if (!hit) hit = s; }
        else samples.splice(i, 1);
      }
    }
    var rec;
    if (hit) { hit.n++; hit.t = now; rec = { id: hit, bumped: true }; }
    else {
      var zs = pack(p.z), q = prep(unpack(zs));
      var s2 = { l: label, r: r, n: 1, t: now, z: q.z, zn: q.n, zs: zs };
      samples.push(s2); rec = { id: s2, bumped: false };
    }
    trim();
    if (!noSave) save();
    return rec;
  }
  function undo(rec) {
    if (!rec) return;
    var i = samples.indexOf(rec.id); if (i < 0) return;
    if (rec.bumped) { samples[i].n = Math.max(1, samples[i].n - 1); } else samples.splice(i, 1);
  }

  // ---------- 비교 ----------
  // 라벨마다 가장 비슷한 모양 점수 + 비슷한 모양 표(0.90 이상)를 모아 결정
  // ns: 'C:'(코드 이름) 같은 종류 구분. 없으면 TAB 숫자 모양만 비교
  function inNs(l, ns) { return ns ? l.indexOf(ns) === 0 : !/^[A-Z]:/.test(l); }
  function match(z, ratio, ns) {
    if (!samples.length || !z) return null;
    var p = prep(z), r = ratio || 1, best = {}, votes = {};
    for (var i = 0; i < samples.length; i++) {
      var s = samples[i];
      if (!inNs(s.l, ns)) continue;
      var v = sim(p, r, { z: s.z, n: s.zn }, s.r);
      if (best[s.l] == null || v > best[s.l]) best[s.l] = v;
      if (v >= 0.90) votes[s.l] = (votes[s.l] || 0) + Math.min(3, s.n);
    }
    var a = Object.keys(best).map(function (l) { return [l, best[l]]; }).sort(function (x, y) { return y[1] - x[1]; });
    if (!a.length) return null;
    if (ns) a = a.map(function (x) { return [x[0].slice(ns.length), x[1]]; });
    return { label: a[0][0], score: a[0][1], margin: a[0][1] - (a[1] ? a[1][1] : 0), votes: votes[(ns || '') + a[0][0]] || 0, rival: a[1] ? a[1][0] : null };
  }
  function ratioOf(d) { var b = d.box; return b ? (b[2] - b[0] + 1) / (b[3] - b[1] + 1) : 1; }

  // V4 모델에 배운 내용 적용. eligible: ScoreV3.eligible
  function apply(model, eligible) {
    if (!model || !model.digits || !samples.length) return 0;
    var n = 0, keep = [];
    model.digits.forEach(function (d) {
      if (d.taught) { if (!d.ignored) keep.push(d); return; }
      if (!d.z) { keep.push(d); return; }
      var m = match(d.z, ratioOf(d)), ok = eligible ? eligible(d) : false;
      if (m) {
        // 전에 답한 것과 거의 똑같은 모양이면 무조건 그 답 (다시 묻지 않음)
        var same = m.score >= 0.95 && (!ok || m.label !== d.label),
            strong = same || (m.score >= 0.93 && m.margin >= 0.03),
            agree = !ok && m.label === d.label && m.score >= 0.89 && m.margin >= 0.04,
            correct = ok && m.label !== d.label && m.score >= 0.955 && m.margin >= 0.05 && m.votes >= 2;
        if ((!ok && (strong || agree)) || correct || (ok && same && m.votes >= 2 && m.score >= 0.975)) {
          if (m.label === DEL) { d.ignored = true; d.learned = true; n++; return; }
          if (m.label.charAt(0) === '\u270e' && !draws[m.label]) { keep.push(d); return; }
          if (m.label.charAt(0) === '@') { toRest(model, d, m.label.slice(1)); d.learned = true; n++; return; }
          if (m.label.charAt(0) === '✎' && draws[m.label]) { toDrawing(model, d, m.label); d.learned = true; n++; return; }
          d.label = m.label; d.verified = true; d.reject = false; d.learned = true; d.learnScore = m.score; n++;
        }
      }
      keep.push(d);
    });
    model.digits = keep;
    lastApplied = n;
    return n;
  }
  // 숫자로 잘못 읽힌 쉼표를 진짜 쉼표 기호로 바꿈 (오선 가운데에 쉼표 모양으로 그림)
  var RESTS = { '@wrest': '온쉼표', '@hrest': '2분쉼표', '@qrest': '4분쉼표', '@erest': '8분쉼표', '@srest': '16분쉼표', '@trest': '32분쉼표' };
  function toRest(model, d, type) {
    d.ignored = true;
    var s = staffOf(model, d), G = s ? s.gap : 10, y = s ? (s.top + s.bot) / 2 : d.y;
    var r = { label: type, box: [d.x - G * 0.3, y - G * 0.6, d.x + G * 0.3, y + G * 0.6], kind: 'rest', fromDigit: true };
    (model.rests || (model.rests = [])).push(r);
    return r;
  }
  // 그림으로 답한 것 기억: 숫자 자리 기준 상대 위치(G 단위)로 저장
  var DRKEY = 'sooho.drawLearn.v1', draws = {};
  try { draws = JSON.parse(localStorage.getItem(DRKEY) || '{}') || {}; } catch (e) { draws = {}; }
  function drawSave() { var ks = Object.keys(draws); while (ks.length > 300) delete draws[ks.shift()]; try { localStorage.setItem(DRKEY, JSON.stringify(draws)); } catch (e) {} cloudSoon(); }
  function learnDrawing(d, G, strokesAbs) {
    var id = '\u270e' + Date.now().toString(36).slice(-6) + Math.floor(Math.random() * 36).toString(36);
    draws[id] = strokesAbs.map(function (st) { return { w: st.w, p: st.p.map(function (q) { return [Math.round((q[0] - d.x) / G * 1000) / 1000, Math.round((q[1] - d.y) / G * 1000) / 1000]; }) }; });
    drawSave(); return id;
  }
  function toDrawing(model, d, id) {
    d.ignored = true;
    var s = staffOf(model, d), G = s ? s.gap : 10;
    var dr = { g: G, strokes: draws[id].map(function (st) { return { w: st.w, p: st.p.map(function (q) { return [d.x + q[0] * G, d.y + q[1] * G]; }) }; }) };
    (model.drawings || (model.drawings = [])).push(dr); return dr;
  }
  // 두 모양끼리 비교(같은 악보 안에서 비슷한 '?' 묶기)
  function same(d1, d2) { return d1.z && d2.z ? sim(prep(d1.z), ratioOf(d1), prep(d2.z), ratioOf(d2)) : 0; }

  // ---------- 같은 마디 옆 숫자 ----------
  // TAB에서는 모르는 숫자가 같은 마디 안 옆 숫자와 같은 경우가 아주 많다.
  function staffOf(model, d) { return (model.staves || []).find(function (s) { return d.y >= s.top - 0.1 && d.y <= s.bot + 0.1; }); }
  function measureOf(model, d) {
    var s = staffOf(model, d); if (!s) return null;
    var edges = [s.x0].concat((s.bars || []).filter(function (x) { return x > s.x0 && x < s.x1; })).concat([s.x1]).sort(function (a, b) { return a - b; });
    for (var i = 1; i < edges.length; i++) if (d.x >= edges[i - 1] && d.x <= edges[i]) return { s: s, x0: edges[i - 1], x1: edges[i] };
    return { s: s, x0: s.x0, x1: s.x1 };
  }
  // 같은 마디의 확실한 숫자들: 가까운 순, 같은 줄(현)이면 앞쪽
  function neighborsOf(model, d, eligible) {
    var m = measureOf(model, d); if (!m) return [];
    var G = m.s.gap || 10;
    return model.digits.filter(function (e) {
      return e !== d && !e.ignored && (eligible ? eligible(e) : true) && e.x >= m.x0 && e.x <= m.x1 && e.y >= m.s.top - 0.1 && e.y <= m.s.bot + 0.1;
    }).map(function (e) {
      return { d: e, sameLine: Math.abs(e.y - d.y) < Math.max(0.6, G * 0.2), dist: Math.abs(e.x - d.x) };
    }).sort(function (a, b) { return (b.sameLine - a.sameLine) || (a.dist - b.dist); });
  }
  // 모르는 숫자를 같은 마디의 옆 숫자와 모양으로 비교해 채움
  function fillFromNeighbors(model, eligible) {
    var n = 0;
    model.digits.forEach(function (d) {
      if (d.taught || d.ignored || !d.z || (eligible && eligible(d))) return;
      var best = {}, nb = neighborsOf(model, d, eligible);
      nb.forEach(function (q) {
        if (!q.d.z) return;
        var v = same(d, q.d) + (q.sameLine ? 0.015 : 0);
        if (best[q.d.label] == null || v > best[q.d.label]) best[q.d.label] = v;
      });
      var a = Object.keys(best).map(function (l) { return [l, best[l]]; }).sort(function (x, y) { return y[1] - x[1]; });
      if (!a.length) return;
      var top = a[0], margin = top[1] - (a[1] ? a[1][1] : 0);
      // 엔진의 첫 추측과 같으면 조금 낮은 점수로도 인정, 다르면 더 비슷해야 인정
      var bonus = nbBonus(), need = (top[0] === d.label ? 0.86 : 0.91) - bonus;
      if (top[1] >= need && margin >= 0.03) { d.label = top[0]; d.verified = true; d.reject = false; d.neighbor = true; n++; }
    });
    return n;
  }
  // 사용자의 답이 '옆 숫자 추천'과 얼마나 자주 같았는지 기억해, 자주 맞으면 옆 숫자를 더 믿는다
  var NBKEY = 'sooho.tabLearn.nb.v1', nbStat = { hit: 0, total: 0 };
  try { var nbRaw = JSON.parse(localStorage.getItem(NBKEY) || 'null'); if (nbRaw && nbRaw.total >= 0) nbStat = nbRaw; } catch (e) {}
  function nbBonus() {
    if (nbStat.total < 8) return 0;
    var rate = nbStat.hit / nbStat.total;
    return Math.max(0, Math.min(0.04, (rate - 0.55) * 0.1));
  }
  function noteNeighbor(answer, suggestions) {
    var nb = (suggestions || []).filter(function (s) { return s.why.indexOf('같은 마디') === 0; });
    if (!nb.length || !okLabel(answer) || answer === DEL || /^[@\u270e]/.test(answer)) return;
    nbStat.total++; if (nb[0].label === answer) nbStat.hit++;
    if (nbStat.total > 400) { nbStat.hit = Math.round(nbStat.hit / 2); nbStat.total = Math.round(nbStat.total / 2); }
    try { localStorage.setItem(NBKEY, JSON.stringify(nbStat)); } catch (e) {}
    cloudSoon();
  }

  // 물어볼 때 보여 줄 추천 답: 같은 마디 옆 숫자(모양이 비슷한 순) + 배운 모양 + 엔진 추측
  function suggest(model, d, eligible) {
    var out = [], seen = {};
    function push(l, why) { if (l == null || seen[l] || !okLabel(l) || l === DEL || /^[@\u270e]/.test(l)) return; seen[l] = 1; out.push({ label: l, why: why }); }
    var nb = neighborsOf(model, d, eligible).map(function (q) { return { q: q, v: q.d.z ? same(d, q.d) + (q.sameLine ? 0.015 : 0) : 0 }; })
      .sort(function (a, b) { return b.v - a.v; });
    nb.forEach(function (o) { push(o.q.d.label, o.q.sameLine ? '같은 마디·같은 줄' : '같은 마디'); });
    var m = match(d.z, ratioOf(d)); if (m && m.score >= 0.80) push(m.label, '배운 모양');
    push(d.label, '엔진 추측');
    return out.slice(0, 4);
  }

  // ---------- 가사 글자 교정 배우기 ----------
  // 읽은 가사와 사용자가 고친 가사를 글자끼리 맞춰, 자주 틀리는 글자(예: 늘→는)를 기억한다.
  var LYKEY = 'sooho.lyricLearn.v1', ly = { sub: {}, ok: {}, lines: 0 };
  try { var lyRaw = JSON.parse(localStorage.getItem(LYKEY) || 'null'); if (lyRaw && lyRaw.sub) ly = lyRaw; } catch (e) {}
  function lySave() { try { localStorage.setItem(LYKEY, JSON.stringify(ly)); } catch (e) {} listeners.forEach(function (f) { try { f(samples.length); } catch (e) {} }); cloudSoon(); }
  function chars(t) { return Array.from(String(t || '').replace(/\s+/g, '')); }
  // 두 글자열을 맞춰 보기 (편집 거리 역추적) → [[읽은 글자, 맞는 글자], ...]
  function align(a, b) {
    var n = a.length, m = b.length; if (n * m > 40000) return [];
    var D = []; for (var i = 0; i <= n; i++) { D.push(new Array(m + 1)); D[i][0] = i; } for (var j = 0; j <= m; j++) D[0][j] = j;
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    var out = []; i = n; j = m;
    while (i > 0 && j > 0) {
      if (D[i][j] === D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { out.push([a[i - 1], b[j - 1]]); i--; j--; }
      else if (D[i][j] === D[i - 1][j] + 1) i--; else j--;
    }
    return out;
  }
  function memoryId(text) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < text.length; ++i) {
      a = Math.imul(a ^ text.charCodeAt(i), 16777619);
      b = Math.imul(b, 33) ^ text.charCodeAt(i);
    }
    return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
  }
  // 같은 악보의 같은 마디를 다시 열고 저장한 것은 새 학습 표본이 아니다.
  // 다른 마디에서 같은 오독을 고친 경우에는 기존처럼 독립된 한 표를 더한다.
  function mergeLyricVotes(ids) {
    if (!Array.isArray(ids)) return;
    const previous = Array.isArray(ly.votes) ? ly.votes : [];
    ly.votes = [...new Set(ids.concat(previous).filter(k => typeof k === 'string' &&
      /^[a-z0-9]{1,7}-[a-z0-9]{1,7}$/.test(k)))].slice(-2500);
  }
  function lyricLearn(recognized, answer, source) {
    var a = chars(recognized), b = chars(answer); if (!a.length || !b.length) return;
    // 너무 다르면(다른 줄을 쓴 경우) 배우지 않음
    var pairs = align(a, b), same = pairs.filter(function (p) { return p[0] === p[1]; }).length;
    if (!pairs.length || same < Math.min(a.length, b.length) * 0.4) return;
    if (Array.isArray(source) && source[0] && Number.isInteger(source[1])) {
      const vote = memoryId(JSON.stringify([source[0],source[1],a,b]));
      if (!Array.isArray(ly.votes)) ly.votes = [];
      if (ly.votes.includes(vote)) return;
      ly.votes.push(vote);
      if (ly.votes.length > 2500) ly.votes.shift();
    }
    pairs.forEach(function (p) {
      if (p[0] === p[1]) ly.ok[p[0]] = (ly.ok[p[0]] || 0) + 1;
      else { var t = ly.sub[p[0]] || (ly.sub[p[0]] = {}); t[p[1]] = (t[p[1]] || 0) + 1;
        // 첫소리만 다르게 읽은 경우(예: 요→묘, ㅇ 을 네모난 ㅁ 으로)는 글자 모양 실수라 다른 글자에도 통하게 따로 센다
        var j0 = jamo(p[0]), j1 = jamo(p[1]);
        if (j0 && j1 && j0[0] !== j1[0] && j0[1] === j1[1] && j0[2] === j1[2]) { ly.ini = ly.ini || {}; var k = j0[0] + '>' + j1[0]; ly.ini[k] = (ly.ini[k] || 0) + 1; }
      }
    });
    ly.lines++; lySave();
  }
  // 두 번 이상 같은 방향으로 고쳤고, 그 글자가 맞게 읽힌 적보다 고친 적이 훨씬 많을 때만 바꿈
  // 한글 한 글자 → [첫소리, 가운데소리, 끝소리] 번호
  function jamo(c) { var u = String(c).charCodeAt(0) - 0xAC00; if (!(u >= 0 && u < 11172)) return null; return [Math.floor(u / 588), Math.floor(u % 588 / 28), u % 28]; }
  function fromJamo(i, m, f) { return String.fromCharCode(0xAC00 + i * 588 + m * 28 + f); }
  function lyricFix(text) {
    if (!text) return text;
    var out = Array.from(text).map(function (c) {
      var t = ly.sub[c];
      if (t) {
        var best = null; Object.keys(t).forEach(function (k) { if (!best || t[k] > t[best]) best = k; });
        if (best && t[best] >= 2 && t[best] > 2 * (ly.ok[c] || 0)) return best;
      }
      // 배운 첫소리 실수(예: ㅇ→ㅁ 로 두 번 넘게 고침): 바꾼 글자가 맞는 글자로 훨씬 자주 나왔으면 바꿈
      var j = jamo(c); if (!j || !ly.ini) return c;
      var bestC = c, bestN = 0;
      Object.keys(ly.ini).forEach(function (k) { var a = k.split('>'); if (+a[0] !== j[0] || ly.ini[k] < 2 || (ly.ok[c] || 0) > 0) return; var c2 = fromJamo(+a[1], j[1], j[2]), n2 = ly.ok[c2] || 0; if (n2 >= 3 && n2 > bestN) { bestC = c2; bestN = n2; } });
      return bestC;
    }).join('');
    /* 처음부터 아는 실수: 「퇴사할게요」의 「요」처럼 동그라미 ㅇ 이 네모나게 인쇄되면 「묘」로 읽힌다 (2026-12-01 수호 알려 줌).
       낱말 끝의 「묘」는 가사에 거의 없고 「~요」는 아주 흔하므로, 한글 뒤 낱말 끝의 「묘」는 「요」로. (「~하며」처럼 흔한 끝말은 건드리지 않음) */
    out = out.replace(/([가-힣])묘(?=$|[\s.,!?~'")\]])/g, '$1요');
    return out;
  }
  // 가사 칸 기억: 읽은 글자 그대로 → 사용자가 확정한 글자 (같은 곡을 다시 읽으면 바로 채움)
  function lyricRemember(raw, answer) {
    var k = String(raw || '').replace(/\s+/g, ''); if (k.length < 1 || !answer) return;
    ly.mem = ly.mem || {}; ly.mem[k] = answer;
    var keys = Object.keys(ly.mem); if (keys.length > 2500) delete ly.mem[keys[0]];
    lySave();
  }
  function lyricRecall(raw) { var k = String(raw || '').replace(/\s+/g, ''); return ly.mem && ly.mem[k] || null; }

  // 곡마다 기억: 박자표, 템포 (제목으로 찾음)
  var SGKEY = 'sooho.songLearn.v1', songs = {};
  try { songs = JSON.parse(localStorage.getItem(SGKEY) || '{}') || {}; } catch (e) { songs = {}; }
  function songKey(t) { return String(t || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function songSet(title, o) { var k = songKey(title); if (!k) return; var c = songs[k] || (songs[k] = {}); Object.keys(o).forEach(function (f) { c[f] = o[f]; }); c.t = Date.now();
    try { localStorage.setItem(SGKEY, JSON.stringify(songs)); } catch (e) {} cloudSoon(); }
  function songGet(title) { return songs[songKey(title)] || null; }

  // 모든 대답 기록 (날짜별로 묶어 저장)
  var LGKEY = 'sooho.answerLog.v1', logs = {};
  try { logs = JSON.parse(localStorage.getItem(LGKEY) || '{}') || {}; } catch (e) { logs = {}; }
  function day() { var d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); }
  var curArtist = '';
  function setSongInfo(title, artist) { curArtist = artist || ''; var k = songKey(title); if (!k) return; var c = songs[k] || (songs[k] = {}); if (c.title === title && c.artist === artist) return; c.title = title; c.artist = artist || ''; c.t = Date.now(); try { localStorage.setItem(SGKEY, JSON.stringify(songs)); } catch (e) {} cloudSoon(); }
  function logAnswer(o) {
    if (o && o.title && o.artist == null && curArtist) o.artist = curArtist;
    var k = day(), a = logs[k] || (logs[k] = []); o.t = Date.now(); a.push(o); if (a.length > 1500) a.shift();
    var ks = Object.keys(logs).sort(); while (ks.length > 30) { delete logs[ks.shift()]; }
    try { localStorage.setItem(LGKEY, JSON.stringify(logs)); } catch (e) {}
    dirtyLog[k] = 1; cloudSoon(); notify();
  }
  // 내가 만든 기호 모음: 글자로 못 쓰는 기호(예: 베이스 슬라이드 다운)를 그림+이름(설명)으로 기억
  var SYKEY = 'sooho.symbols.v1', syms = {};
  try { syms = JSON.parse(localStorage.getItem(SYKEY) || '{}') || {}; } catch (e) { syms = {}; }
  function symSave() { try { localStorage.setItem(SYKEY, JSON.stringify(syms)); } catch (e) {} cloudSoon(); notify(); }
  function addSymbol(name, strokesNorm, z, ratio) {
    if (!name || !strokesNorm || !strokesNorm.length) return;
    var e = syms[name] || (syms[name] = { name: name, n: 0 });
    // Keep distinct confirmed variants rather than overwriting the only example.
    if (!Array.isArray(e.variants)) e.variants = e.z ? [{z:e.z,r:e.r||1,strokes:e.strokes}] : [];
    if (z) {
      var p = prep(z), rr = ratio || 1;
      var duplicate = e.variants.some(function(v){try{return sim(p,rr,prep(unpack(v.z)),v.r||1)>=0.985;}catch(err){return false;}});
      if (!duplicate) e.variants.push({z:pack(z),r:rr,strokes:strokesNorm});
      e.z = pack(z); e.r = rr;
    }
    e.strokes = strokesNorm; e.n++; e.t = Date.now(); symSave();
  }
  // Direction and turning features, normalized by total stroke length.
  function strokeFeatures(strokes) {
    if(!Array.isArray(strokes)||!strokes.length)return null;
    var h=Array(8).fill(0),turn=0,len=0,count=0;
    strokes.forEach(function(st){
      var p=st.p||[],prev=null;
      if(p.length>1)count++;
      for(var i=1;i<p.length;i++){
        var dx=p[i][0]-p[i-1][0],dy=p[i][1]-p[i-1][1],d=Math.hypot(dx,dy);
        if(d<.005)continue;
        var a=Math.atan2(dy,dx),k=Math.round(a*4/Math.PI+8)%8;
        h[k]+=d;len+=d;
        if(prev!==null)turn+=Math.abs(Math.atan2(Math.sin(a-prev),Math.cos(a-prev)));
        prev=a;
      }
    });
    return len?{h:h.map(function(x){return x/len;}),turn:turn,count:count}:null;
  }
  function strokeSimilarity(a,b){
    if(!a||!b)return null;
    var direct=0,reverse=0;
    for(var i=0;i<8;i++){direct+=Math.min(a.h[i],b.h[i]);reverse+=Math.min(a.h[i],b.h[(i+4)%8]);}
    return .65*Math.max(direct,reverse)+.2*Math.exp(-Math.abs(a.turn-b.turn)/Math.PI)+.15*Math.exp(-Math.abs(a.count-b.count));
  }
  function matchSymbols(z, ratio, strokes) {
    if (!z) return [];
    var p = prep(z), out = [], features=strokeFeatures(strokes);
    Object.keys(syms).forEach(function(k){
      var e=syms[k], best=null, variants=(e.variants||[]).concat(e.z?[e]:[]);
      variants.forEach(function(v){try{
        var score=sim(p,ratio||1,prep(unpack(v.z)),v.r||1);
        var shape=strokeSimilarity(features,strokeFeatures(v.strokes));
        if(shape!==null)score=.8*score+.2*shape;
        if(Number.isFinite(score)&&(!best||score>best.score))best={name:k,score:score,strokes:v.strokes||e.strokes};
      }catch(err){}});
      if(best)out.push(best);
    });
    return out.filter(function (o) { return o.score >= 0.72; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
  }
  function symbolList() { return Object.keys(syms).map(function (k) { return syms[k]; }); }
  // 이 곡(제목)에서 했던 대답들 (최근 것이 뒤)
  function songAnswers(title, kind) {
    var k = songKey(title), out = []; if (!k) return out;
    Object.keys(logs).sort().forEach(function (d) { logs[d].forEach(function (x) { if (songKey(x.title) === k && (!kind || x.k === kind)) out.push(x); }); });
    return out;
  }
  function textSim(a, b) {
    a = Array.from(String(a || '').replace(/\s+/g, '')); b = Array.from(String(b || '').replace(/\s+/g, ''));
    if (!a.length || !b.length) return 0; var n = a.length, m = b.length, prev = [], cur;
    for (var j = 0; j <= m; j++) prev[j] = j;
    for (var i = 1; i <= n; i++) { cur = [i]; for (j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return 1 - prev[m] / Math.max(n, m);
  }
  function logCount() { var n = 0; Object.keys(logs).forEach(function (k) { n += logs[k].length; }); return n; }

  // ---------- 클라우드 저장 (claude.ai에서 열 때: 어느 기기·어느 버전에서도 유지) ----------
  var C = { db: null, status: 'local', synced: {}, timer: null, busy: false, again: false }, dirtyLog = {};
  function hex(t) { return Array.from(new TextEncoder().encode(t)).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function unhex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return new TextDecoder().decode(a); }
  function byLabel() { var m = {}; samples.forEach(function (x) { (m[x.l] || (m[x.l] = [])).push({ r: Math.round(x.r * 1000) / 1000, n: x.n, t: x.t, z: x.zs }); }); return m; }
  function cloudSoon() { if (!C.db) return; clearTimeout(C.timer); C.timer = setTimeout(cloudSync, 0); }
  // 화면을 닫거나 다른 앱으로 갈 때도 바로 저장
  try { window.addEventListener('pagehide', function () { cloudSync(); }); document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') cloudSync(); }); } catch (e) {}
  function cloudSync() {
    if (!C.db) return Promise.resolve();
    if (C.busy) { C.again = true; return Promise.resolve(); }
    C.busy = true;
    var jobs = [], m = byLabel();
    Object.keys(m).forEach(function (l) { var body = { l: l, items: m[l] }, js = JSON.stringify(body), id = 'shapes/L' + hex(l); if (C.synced[id] !== js) jobs.push(function () { return C.db.doc(id).set(body).then(function () { C.synced[id] = js; }); }); });
    Object.keys(C.synced).forEach(function (id) { if (id.indexOf('shapes/') === 0 && !m[unhex(id.slice(8))]) jobs.push(function () { return C.db.doc(id).delete().then(function () { delete C.synced[id]; }); }); });
    [['state/lyric', ly], ['state/songs', { songs: songs }], ['state/nb', nbStat], ['state/draws', { draws: draws }], ['state/symbols', { syms: syms }]].forEach(function (p) { var js = JSON.stringify(p[1]); if (C.synced[p[0]] !== js) jobs.push(function () { return C.db.doc(p[0]).set(JSON.parse(js)).then(function () { C.synced[p[0]] = js; }); }); });
    Object.keys(styles).forEach(function (k) { var body = stClean(styles[k]), js = JSON.stringify(body), id = 'styles/S' + hex(k).slice(0, 120); if (C.synced[id] !== js) jobs.push(function () { return C.db.doc(id).set(body).then(function () { C.synced[id] = js; }); }); });
    Object.keys(dirtyLog).forEach(function (k) { delete dirtyLog[k]; if (logs[k]) jobs.push(function () { return C.db.doc('logs/d' + k).set({ day: k, items: logs[k] }); }); });
    var p = Promise.resolve();
    jobs.forEach(function (j) { p = p.then(j).catch(function (e) { console.warn('cloud save', e); if (e && (e.code === 'revoked' || e.code === 'not_granted' || e.code === 'capability_disabled')) { C.db = null; C.status = 'local'; } }); });
    return p.then(function () { C.busy = false; C.lastSync = Date.now(); notify(); if (C.again) { C.again = false; cloudSoon(); } });
  }
  function notify() { listeners.forEach(function (f) { try { f(samples.length); } catch (e) {} }); }

  // ---------- 그림체 사전 (StyleBook) ----------
  // 악보마다 글꼴·굵기(그림체)가 다르다. 엔진이 확신한 기호의 모양을 악보(곡)별·기호별로 모아 두고,
  // 확신하지 못한 기호는 ① 같은 악보에서 모은 모양 ② 전에 본 다른 악보의 모양과 견주어 읽는다. Claude 없이 동작.
  // 저장: styles[곡 열쇠] = { key, t, n(본 횟수), syms: { 기호: [ { z, r, n, s(표준 표본과 닮은 정도) } ] } }
  var STKEY = 'sooho.styleBook.v1', styles = {}, ST_MAX = 80, ST_PER = 4, stCache = null;
  try { styles = JSON.parse(localStorage.getItem(STKEY) || '{}') || {}; } catch (e) { styles = {}; }
  function stSave() { stCache = null; var ks = Object.keys(styles); if (ks.length > ST_MAX) { ks.sort(function (a, b) { return (styles[a].t || 0) - (styles[b].t || 0); }); while (ks.length > ST_MAX) delete styles[ks.shift()]; }
    try { var o = {}; Object.keys(styles).forEach(function (k) { o[k] = stClean(styles[k]); }); localStorage.setItem(STKEY, JSON.stringify(o)); } catch (e) {} cloudSoon(); notify(); }
  function stKey(title) { return songKey(title) || '이름 없는 악보'; }
  function stPut(book, label, z, ratio, score) {
    var list = book.syms[label] || (book.syms[label] = []), p = prep(z), r = ratio || 1;
    for (var i = 0; i < list.length; i++) { var q = list[i]._p || (list[i]._p = prep(unpack(list[i].z))); if (sim(p, r, q, list[i].r) >= 0.97) { list[i].n = (list[i].n || 1) + 1; return 0; } }
    list.push({ z: pack(p.z), r: Math.round(r * 1000) / 1000, n: 1, s: Math.round((score || 0) * 100) / 100 });
    if (list.length > ST_PER) { list.sort(function (a, b) { return (b.n || 1) - (a.n || 1); }); list.length = ST_PER; }
    return 1;
  }
  // 인식이 끝난 악보에서 확신한 기호 모양을 모은다. srcs: 줄마다의 원본 그림(있으면 쉼표·TAB·박자표 모양도 저장)
  function styleHarvest(models, title, srcs) {
    var key = stKey(title), book = styles[key] || (styles[key] = { key: key, t: 0, n: 0, syms: {} }), added = 0, E3 = root.ScoreV3;
    (models || []).forEach(function (m, mi) {
      if (!m || !m.digits) return;
      m.digits.forEach(function (d) {
        if (!d.z || d.reject || d.ignored || d.learned || d.voted || d.ai || d.styleFix || d.taught || (d.smallPair && !d.verified)) return;
        var l = String(d.label); if (!/^(\d{1,2}|X)$/.test(l) || !(d.score >= 0.90) || !(d.margin >= 0.08)) return;
        added += stPut(book, l, d.z, ratioOf(d), d.score);
      });
      var src = srcs && srcs[mi]; if (!src || !E3 || !E3.gray || !E3.crop || !E3.feature) return;
      try {
        var g = E3.gray(src), w = src.width, h = src.height;
        var grab = function (label, box, score) { if (!box) return; var b = box.map(Math.round); if (b[2] - b[0] < 2 || b[3] - b[1] < 2) return; var c = E3.crop(g, w, h, b); added += stPut(book, label, E3.feature(c.a, c.w, c.h), (b[2] - b[0] + 1) / (b[3] - b[1] + 1), score); };
        (m.rests || []).forEach(function (r) { if (r.fromDigit || !r.label || (r.score != null && r.score < 0.85)) return; grab(String(r.label).charAt(0) === '@' ? r.label : '@' + r.label, r.box, r.score); });
        (m.staves || []).forEach(function (s) { if (s.header && s.header.tab) grab('#TAB', s.header.tab.box, 1); if (s.header && s.header.time) grab('#박자표', s.header.time.box, 1); });
      } catch (e) {}
    });
    book.t = Date.now(); book.n = (book.n || 0) + 1; stSave();
    return { key: key, added: added, symbols: Object.keys(book.syms).length };
  }
  /* 두 자리 숫자 모양은 모아 두기만 하고 읽을 때는 쓰지 않는다(시험에서 틀린 답이 늘었음) */
  function stAll() { if (stCache) return stCache; var out = []; Object.keys(styles).forEach(function (k) { var sy = styles[k].syms || {}; Object.keys(sy).forEach(function (l) { if (!/^(\d|X)$/.test(l)) return; sy[l].forEach(function (v) { try { out.push({ k: k, l: l, r: v.r || 1, p: prep(unpack(v.z)) }); } catch (e) {} }); }); }); return (stCache = out); }
  // 확신하지 못한 숫자를 그림체 사전과 견주어 읽는다. 이미 확신한 숫자는 건드리지 않는다.
  function styleApply(models, title, eligible) {
    var key = stKey(title), all = stAll(), fixed = 0; if (!all.length) return 0;
    (models || []).forEach(function (m) {
      (m && m.digits || []).forEach(function (d) {
        if (!d.z || d.ignored || d.taught || d.verified || d.ai || d.voted || (eligible && eligible(d))) return;
        /* 리듬(기둥)이 있는 줄에서 기둥이 없는 글자는 음이 아니라 슬라이드·꾸밈 표시일 수 있다 → 사전으로 숫자라고 확정하지 않는다
           (2026-12-01 「퇴사할게여」 실제 PDF: 슬라이드 표시가 4 로 확정되어 가짜 음이 생기고 마디가 넘쳐 16분음표 줄이 됨) */
        var st0 = (m.staves || []).filter(function (s) { return d.y >= s.top - 0.1 && d.y <= s.bot + 0.1; })[0];
        if (st0 && st0.rhythm && st0.rhythm.stems && st0.rhythm.stems.length >= 4 && !st0.rhythm.stems.some(function (t) { return Math.abs(t.x - d.x) < st0.gap * 0.45; })) return;
        var p = prep(d.z), r = ratioOf(d), own = {}, any = {}, cnt = {};
        for (var i = 0; i < all.length; i++) { var a = all[i], v = sim(p, r, a.p, a.r); if (any[a.l] == null || v > any[a.l]) any[a.l] = v; if (a.k === key && (own[a.l] == null || v > own[a.l])) own[a.l] = v; if (v >= 0.93) (cnt[a.l] || (cnt[a.l] = {}))[a.k] = 1; }
        var rank = function (o) { var x = Object.keys(o).map(function (l) { return [l, o[l]]; }).sort(function (u, w) { return w[1] - u[1]; }); return x.length ? { l: x[0][0], s: x[0][1], m: x[0][1] - (x[1] ? x[1][1] : 0) } : null; };
        var o = rank(own), g = rank(any), pick = null;
        if (o && o.s >= 0.92 && o.m >= 0.04) pick = o;                                   // 같은 악보의 모양과 닮음
        else if (g && g.s >= 0.945 && g.m >= 0.05 && Object.keys(cnt[g.l] || {}).length >= 1 && (!o || o.l === g.l || o.s < 0.85)) pick = g; // 전에 본 다른 악보의 모양
        if (!pick) return;
        // 같은 이름으로 여러 사진을 읽어도 예전 자동 표본이 새 숫자를 덮지 않게 한다.
        // 판독된 숫자를 다른 값으로 바꿀 때는 다른 악보와 같은 신뢰 기준을 적용한다.
        if (!d.reject && /^\d+$/.test(d.label) && String(d.label) !== pick.l &&
            (pick.s < 0.945 || pick.m < 0.05 || (g && g.l !== pick.l))) return;
        if (String(d.label) !== pick.l) d.was = d.label;
        d.label = pick.l; d.reject = false; d.verified = true; d.styleFix = true; d.styleScore = pick.s; fixed++;
      });
    });
    return fixed;
  }
  function styleStats() { var ks = Object.keys(styles), n = 0, by = {}; ks.forEach(function (k) { var sy = styles[k].syms || {}; Object.keys(sy).forEach(function (l) { n += sy[l].length; by[l] = (by[l] || 0) + sy[l].length; }); }); return { styles: ks.length, shapes: n, by: by }; }
  function stClean(b) { var o = { key: b.key, t: b.t || 0, n: b.n || 0, syms: {} }; Object.keys(b.syms || {}).forEach(function (l) { o.syms[l] = b.syms[l].map(function (v) { return { z: v.z, r: v.r, n: v.n, s: v.s }; }); }); return o; }
  function stMerge(docs) { docs.forEach(function (d) { var b = d.data && d.data(); if (!b || typeof b.key !== 'string' || !b.syms) return; C.synced['styles/' + d.id] = JSON.stringify(b); var mine = styles[b.key]; if (!mine || (b.t || 0) > (mine.t || 0)) styles[b.key] = stClean(b); }); stCache = null; try { localStorage.setItem(STKEY, JSON.stringify(styles)); } catch (e) {} }
  function mergeShapes(docs) {
    var have = {}; samples.forEach(function (x) { have[x.l + '|' + x.zs] = x; });
    docs.forEach(function (d) {
      var b = d.data && d.data(); if (!b || !okLabel(b.l) || !Array.isArray(b.items)) return;
      C.synced['shapes/' + d.id] = JSON.stringify(b);
      b.items.forEach(function (it) {
        var k = b.l + '|' + it.z, h = have[k];
        if (h) { h.n = Math.max(h.n, +it.n || 1); return; }
        try { var q = prep(unpack(it.z)); var x = { l: b.l, r: +it.r || 1, n: Math.max(1, +it.n || 1), t: +it.t || 0, z: q.z, zn: q.n, zs: it.z }; samples.push(x); have[k] = x; } catch (e) {}
      });
    });
    trim();
    try { localStorage.setItem(KEY, exportText()); } catch (e) {}
  }
  function mergeLyric(b) {
    if (!b || !b.sub) return;
    mergeLyricVotes(b.votes);
    Object.keys(b.sub).forEach(function (c) { var t = ly.sub[c] || (ly.sub[c] = {}); Object.keys(b.sub[c]).forEach(function (k) { t[k] = Math.max(t[k] || 0, +b.sub[c][k] || 0); }); });
    Object.keys(b.ok || {}).forEach(function (c) { ly.ok[c] = Math.max(ly.ok[c] || 0, +b.ok[c] || 0); });
    ly.lines = Math.max(ly.lines || 0, +b.lines || 0); ly.mem = ly.mem || {}; Object.keys(b.mem || {}).forEach(function (k) { if (!ly.mem[k]) ly.mem[k] = b.mem[k]; });
    try { localStorage.setItem(LYKEY, JSON.stringify(ly)); } catch (e) {}
  }
  function connect() {
    if (!(window.claude && typeof window.claude.use === 'function')) return Promise.resolve(false);
    C.status = 'connecting'; notify();
    var to = new Promise(function (res) { setTimeout(function () { res(null); }, 12000); });
    return Promise.race([window.claude.use('db'), to]).then(function (db) {
      if (!db) { C.status = 'local'; notify(); return false; }
      return db.collection('shapes').limit(1000).get().then(function (snap) {
        mergeShapes(snap.docs);
        return db.collection('styles').limit(200).get().then(function (st) { stMerge(st.docs); }).catch(function () {});
      }).then(function () {
        return Promise.all([db.doc('state/lyric').get(), db.doc('state/songs').get(), db.doc('state/nb').get(), db.doc('state/draws').get(), db.doc('state/symbols').get()]);
      }).then(function (r) {
        if (r[0].exists) { mergeLyric(r[0].data()); C.synced['state/lyric'] = JSON.stringify(r[0].data()); }
        if (r[1].exists) { var sg = (r[1].data() || {}).songs || {}; Object.keys(sg).forEach(function (k) { if (!songs[k] || (sg[k].t || 0) > (songs[k].t || 0)) songs[k] = sg[k]; }); try { localStorage.setItem(SGKEY, JSON.stringify(songs)); } catch (e) {} C.synced['state/songs'] = JSON.stringify(r[1].data()); }
        if (r[2].exists) { var nb = r[2].data() || {}; if ((+nb.total || 0) > nbStat.total) { nbStat = { hit: +nb.hit || 0, total: +nb.total || 0 }; } C.synced['state/nb'] = JSON.stringify(r[2].data()); }
        if (r[3].exists) { var dw = (r[3].data() || {}).draws || {}; Object.keys(dw).forEach(function (k) { if (!draws[k]) draws[k] = dw[k]; }); try { localStorage.setItem(DRKEY, JSON.stringify(draws)); } catch (e) {} C.synced['state/draws'] = JSON.stringify(r[3].data()); }
        if (r[4] && r[4].exists) { var sy = (r[4].data() || {}).syms || {}; Object.keys(sy).forEach(function (k) { if (!syms[k] || (sy[k].t || 0) > (syms[k].t || 0)) syms[k] = sy[k]; }); try { localStorage.setItem(SYKEY, JSON.stringify(syms)); } catch (e) {} C.synced['state/symbols'] = JSON.stringify(r[4].data()); }
        Object.keys(logs).forEach(function (k) { dirtyLog[k] = 1; });
        return db.collection('logs').limit(100).get().then(function (ls) {
          ls.docs.forEach(function (d) { var b = d.data && d.data(); if (!b || !b.day || !Array.isArray(b.items)) return; var mine = logs[b.day] || [], seen = {}; mine.forEach(function (x) { seen[x.t + '|' + x.k + '|' + x.v] = 1; }); b.items.forEach(function (x) { if (!seen[x.t + '|' + x.k + '|' + x.v]) mine.push(x); }); mine.sort(function (a, c) { return a.t - c.t; }); logs[b.day] = mine; });
          try { localStorage.setItem(LGKEY, JSON.stringify(logs)); } catch (e) {}
        }).catch(function () {}).then(function () { return r; });
      }).then(function (r) {
        C.db = db; C.status = 'cloud'; notify();
        return cloudSync().then(function () { return true; });
      });
    }).catch(function (e) { console.warn('cloud connect', e); C.db = null; C.status = 'local'; notify(); return false; });
  }

  // 🛠 오류 수정으로 확정한 TAB 프렛만 학습한다. 기기 안에만 두며, 일반 저장과 다른 악보로의 자동 동기화에서 제외한다.
  // 이름·가사·원본 그림 대신 곡/파트/마디 지문, 바뀐 자리와 작은 숫자 특징만 저장한다.
  const tabFeedback = (() => {
    const key = 'sooho.tabFeedback.v1', limit = 320;
    const duration = { 1:'16', 2:'8', 3:'8.', 4:'4', 6:'4.', 8:'2', 12:'2.', 16:'1' };
    const hash = memoryId;
    const id = (file, track, bars, bar, ts) => hash(JSON.stringify([file, track, bars, bar, ts]));
    const valid = f => Number.isInteger(f) && f >= 0 && f <= 24;
    let rows = [], saved = true;
    // 최근 변환의 숫자 특징만 잠시 유지한다. 원본 페이지·캔버스·파일을 붙잡지 않는다.
    const pending = new Map();
    function sample(ctx, beat, line) {
      const g = ctx.glyphs.get(beat + ':' + line);
      if (!g) return null;
      return { source: hash(ctx.print + '|' + beat + '|' + line), r: g.r, z: pack(g.p.z) };
    }
    function loadRows() {
      if (!saved) return;
      try {
        const data = JSON.parse(localStorage.getItem(key) || '[]');
        rows = Array.isArray(data) ? data.filter(q => q && typeof q.id === 'string' && typeof q.before === 'string' &&
          Number.isInteger(q.beat) && q.beat >= 0 && Number.isInteger(q.line) && q.line > 0 && q.line <= 6 &&
          valid(q.from) && valid(q.to)).slice(-limit) : [];
      } catch (e) { /* 기기 저장을 막아 두었으면 지금 화면의 기록을 쓴다 */ }
    }
    function persist() {
      rows = rows.slice(-limit);
      try { localStorage.setItem(key, JSON.stringify(rows)); saved = true; } catch (e) { saved = false; }
    }
    // 뷰어 neSig 표기를 표준화한다. 한 박의 음 순서가 달라도 현과 프렛으로 비교한다.
    function parseBar(sig) {
      if (!sig || typeof sig !== 'string' || sig.length > 1600) return null;
      const out = [];
      for (const token of sig.split(' ')) {
        const m = /^(1|2|2\.|4|4\.|8|8\.|16):(.+)$/.exec(token);
        if (!m) return null;
        const notes = {};
        if (m[2] !== 'r') for (const note of m[2].split('+')) {
          const n = /^([1-6])-(\d{1,2}|x)(t?)$/.exec(note);
          if (!n || notes[n[1]] || (n[2] !== 'x' && !valid(+n[2]))) return null;
          notes[n[1]] = n[2] + n[3];
        }
        out.push([m[1], notes]);
      }
      return out;
    }
    // 길이·현·음 개수가 함께 바뀌면 숫자 실수인지 알 수 없으므로 새 표본을 만들지 않는다.
    function changes(a, b) {
      if (!a || !b || a.length !== b.length) return [];
      const out = [];
      for (let j = 0; j < a.length; j++) {
        const x = a[j][1], y = b[j][1];
        if (a[j][0] !== b[j][0] || Object.keys(x).join() !== Object.keys(y).join()) return [];
        for (const s of Object.keys(x)) if (x[s] !== y[s]) {
          if (!valid(+x[s]) || !valid(+y[s])) return [];
          out.push({ beat: j, line: +s, from: +x[s], to: +y[s] });
        }
      }
      return out;
    }
    // 편곡·자동 저장은 제외하고 '오류 수정'으로 남긴 마디만 집계한다.
    // 숫자 모양과 프렛별 정답은 기기에 둔다. 서버에는 변화 개수만 보낸다.
    function report(k, a, b, edits) {
      if (!a || !b || !root.SoohoR2?.music?.capture) return;
      const from = hash(JSON.stringify(a)), to = hash(JSON.stringify(b));
      if (from === to) return;
      let durationChanges = 0, restChanges = 0, tieChanges = 0;
      for (let i = 0; i < Math.min(a.length, b.length); ++i) {
        if (a[i][0] !== b[i][0]) durationChanges++;
        const before = Object.values(a[i][1]), after = Object.values(b[i][1]);
        if (!!before.length !== !!after.length) restChanges++;
        if (before.some(v => v.endsWith('t')) !== after.some(v => v.endsWith('t'))) tieChanges++;
      }
      root.SoohoR2.music.capture('tabFix/' + k, {from, to, beatsBefore:a.length, beatsAfter:b.length,
        fretChanges:edits.length, durationChanges, restChanges, tieChanges});
    }
    function record(list, track, bars) {
      loadRows();
      let count = 0, touched = false;
      for (const o of list) {
        if (o.file && o.bar > 0 && o.bar <= bars && o.lyricNow && o.lyricNow !== o.lyricWas) {
          root.SoohoR2?.music?.capture?.('sttFix/bar-' + id(o.file, track, bars, o.bar, 'lyrics'),
            {raw:o.lyricWas, fixed:o.lyricNow});
        }
        if (!o.file || !o.was || !o.now || !o.ts || o.bar < 1 || o.bar > bars) continue;
        const k = id(o.file, track, bars, o.bar, o.ts), a = parseBar(o.was), b = parseBar(o.now);
        const edits = changes(a, b);
        report(k, a, b, edits);
        // 같은 자리를 다시 고치거나 원래대로 돌렸다면 이전 정답은 취소한다. 재저장으로 표 수가 늘지 않는다.
        const ctx = pending.get(k), ids = ctx ? ctx.ids : [k];
        const old = rows.filter(q => ids.includes(q.id));
        rows = rows.filter(q => !ids.includes(q.id));
        for (const e of edits) {
          let before = hash(JSON.stringify(a));
          // 이미 자동으로 고친 프렛을 다시 고쳤다면 기계의 첫 판독에 연결한다.
          // 자동 교정을 거부한 경우에는 원래 답도 표로 남겨 같은 오답이 되살아나지 않게 한다.
          if (ctx && ctx.output === before) {
            const g = ctx.glyphs.get(e.beat + ':' + e.line);
            if (g && valid(g.original)) e.from = g.original;
            before = ctx.before;
          }
          const same = old.find(q => q.before === before && q.beat === e.beat && q.line === e.line && q.to === e.to);
          const captured = ctx && ctx.before === before ? sample(ctx, e.beat, e.line) : null;
          rows.push(same || Object.assign({ id: k, before }, e, captured));
          count++;
        }
        touched = touched || !!(old.length || edits.length);
      }
      if (touched) persist();
      return count;
    }
    function shape(model, staff, beat, note) {
      if (!staff || !beat.src || !Number.isFinite(beat.src.x)) return null;
      const y = staff.lines[staff.lines.length - 1 - note.string]?.y, gap = staff.gap;
      const candidates = model.digits.filter(d => !d.reject && !d.ignored && !d.merged && d.box &&
        Math.abs(d.x - beat.src.x) < .31 * gap && Math.abs(d.y - y) < .22 * gap);
      if (candidates.length !== 1) return null;
      const d = candidates[0];
      if (d.taught || d.ai || d.verified || d.voted || d.vec || d.learned || d.styleFix || d.tied ||
          d.paren || !/^\d{1,2}$/.test(d.label) || +d.label !== note.fret || d.z?.length !== DIM) return null;
      const r = ratioOf(d), p = prep(d.z);
      if (!(r > .08 && r < 2.4 && p.n > 1.1)) return null;
      return { p, r, weak: d.score < .86 && d.margin < .075 && !d.agree };
    }
    function signature(bar) {
      return hash(JSON.stringify(bar.beats.map(bt => [duration[bt.units],
        Object.fromEntries(bt.notes.map(n => [n.string + 1, (n.dead ? 'x' : String(n.fret)) + (n.tieDest || bt.tieDest ? 't' : '')]))])));
    }
    function review(tab, models, aliases, fresh, order) {
      if (!tab || tab.piano || tab.capo || !models || !aliases.length) return 0;
      loadRows();
      // 먼저 확정된 표본만 사용한다. 한 번의 재인식 안에서 추측을 새 정답으로 삼지 않는다.
      const bank = new Map(), direct = new Map();
      for (const q of rows) {
        if (!direct.has(q.id)) direct.set(q.id, []);
        direct.get(q.id).push(q);
        if (!q.source || !q.z || q.z.length !== 512 || !(q.r > 0)) continue;
        try {
          if (!bank.has(q.from)) bank.set(q.from, []);
          bank.get(q.from).push({ p: prep(unpack(q.z)), q });
        } catch (e) { /* 손상된 표본 */ }
      }
      let applied = 0, dirty = false;
      tab.bars.forEach((bar, i) => {
        if (!bar.at || bar.beats.some(bt => bt.grace?.length || !duration[bt.units])) return;
        const model = models[bar.at.page], staff = model?.staves?.find(s => s.top === bar.at.top);
        if (!staff || staff.lines.length !== tab.tuning.length) return;
        const ids = aliases.map(([file, tr]) => id(file, tr, tab.bars.length, i + 1, tab.timeSig.join('/')));
        const hits = ids.flatMap(k => direct.get(k) || []);
        const sig = signature(bar), start = applied;
        const ctx = { ids, before: sig, glyphs: new Map(), print: JSON.stringify([aliases[0], order?.[i] || i + 1]) };
        for (const k of ids) { pending.delete(k); pending.set(k, ctx); }
        while (pending.size > 1200) pending.delete(pending.keys().next().value);
        bar.beats.forEach((beat, j) => {
          for (const n of beat.notes) {
            if (n.dead || n.tieDest || n.tieOrigin || n.tied || beat.tieDest || beat.tieOrigin ||
                n.hopoOrigin || n.hopoDest || n.fromNotation || n.fromStem || n.ghost ||
                n.pitch !== tab.tuning[n.string] + n.fret) continue;
            const slots = hits.filter(q => q.beat === j && q.line === n.string + 1);
            const votes = bank.get(n.fret);
            const glyph = shape(model, staff, beat, n);
            if (!glyph) continue;
            ctx.glyphs.set(j + ':' + (n.string + 1), glyph);
            if (fresh || (!slots.length && !votes?.length)) continue;
            let to = null;
            if (slots.length) {
              if (slots.some(q => q.before !== sig || q.from !== n.fret || q.to !== slots[0].to)) continue;
              const q = slots[0];
              if (!q.z) {
                // 되돌이로 같은 인쇄 위치가 두 번 나와도 한 번만 센다.
                Object.assign(q, sample(ctx, j, q.line));
                dirty = true;
              } else {
                try { if (!(sim(glyph.p, glyph.r, prep(unpack(q.z)), q.r) >= .955)) continue; } catch (e) { continue; }
              }
              to = q.to;
            } else if (glyph.weak && votes.length >= 2) {
              // 다른 마디라면 독립된 두 자리에서 같은 오독을 직접 고쳤고, 모양과 답이 모두 일치해야 한다.
              const strong = new Set(), answers = new Set();
              for (const v of votes) {
                const score = sim(glyph.p, glyph.r, v.p, v.q.r);
                if (score >= .945) answers.add(v.q.to);
                if (score >= .975) strong.add(v.q.source);
              }
              if (strong.size >= 2 && answers.size === 1) to = answers.values().next().value;
            }
            if (!valid(to) || to === n.fret) continue;
            glyph.original = n.fret;
            n.fret = to; n.pitch = tab.tuning[n.string] + to; applied++;
            if (beat.solfa && root.TabScan?.solfa) beat.solfa = root.TabScan.solfa(Math.max(...beat.notes.filter(x => !x.tieDest).map(x => x.pitch)), tab.key);
          }
        });
        if (applied > start) ctx.output = signature(bar);
      });
      if (dirty) persist();
      if (applied && tab.report) tab.report.userFretFixes = applied;
      return applied;
    }
    function clear() { rows = []; pending.clear(); persist(); }
    function stats() { loadRows(); return { edits: rows.length, samples: new Set(rows.map(q => q.source).filter(Boolean)).size, saved }; }
    return { record, review, stats, clear };
  })();

  function lyricStat() { return { lines: ly.lines, rules: Object.keys(ly.sub).length, mem: Object.keys(ly.mem || {}).length }; }
  function lyricClear() { ly = { sub: {}, ok: {}, lines: 0, mem: {} }; lySave(); }

  function importText(text) {
    var o = JSON.parse(text), add2 = parse(o), before = samples.length;
    if (o && o.lyric && o.lyric.sub) {
      mergeLyricVotes(o.lyric.votes);
      ['sub'].forEach(function () {
        Object.keys(o.lyric.sub).forEach(function (c) { var t = ly.sub[c] || (ly.sub[c] = {}); Object.keys(o.lyric.sub[c]).forEach(function (k) { t[k] = Math.max(t[k] || 0, +o.lyric.sub[c][k] || 0); }); });
        Object.keys(o.lyric.ok || {}).forEach(function (c) { ly.ok[c] = Math.max(ly.ok[c] || 0, +o.lyric.ok[c] || 0); });
        ly.lines = Math.max(ly.lines, +o.lyric.lines || 0);
      });
      try { localStorage.setItem(LYKEY, JSON.stringify(ly)); } catch (e) {}
    }
    // Restore exported song, lyric and symbol memory without overwriting newer local answers.
    if (o && o.lyric && o.lyric.mem) {
      ly.mem = ly.mem || {};
      Object.keys(o.lyric.mem).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(ly.mem, k) && k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && typeof o.lyric.mem[k] === 'string') ly.mem[k] = o.lyric.mem[k];
      });
      try { localStorage.setItem(LYKEY, JSON.stringify(ly)); } catch (e) {}
    }
    function mergeRecords(target, incoming, key) {
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return;
      Object.keys(incoming).forEach(function (k) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        var v = incoming[k];
        if (!v || typeof v !== 'object' || Array.isArray(v)) return;
        if (!Object.prototype.hasOwnProperty.call(target,k) || (+v.t || 0) > (+target[k].t || 0)) target[k] = v;
      });
      try { localStorage.setItem(key, JSON.stringify(target)); } catch (e) {}
    }
    if (o) { mergeRecords(songs, o.songs, SGKEY); mergeRecords(syms, o.symbols, SYKEY); }
    add2.forEach(function (s) {
      var dup = samples.some(function (t) { return t.l === s.l && t.zs === s.zs; });
      if (!dup) samples.push(s);
    });
    trim(); save();
    return samples.length - before;
  }
  function clear() { samples = []; tabFeedback.clear(); save(); lyricClear(); }
  function stats() { var c = {}; samples.forEach(function (s) { c[s.l] = (c[s.l] || 0) + 1; }); return { total: samples.length, by: c }; }

  load();
  // 같은 폴더의 learned.json(GitHub에 올린 학습 파일)을 합쳐서 시작
  var ready = (typeof fetch === 'function' ? fetch('learned.json', { cache: 'no-cache' }).then(function (r) {
    if (!r.ok) return 0; return r.text().then(function (t) { try { return importText(t); } catch (e) { return 0; } });
  }).catch(function () { return 0; }) : Promise.resolve(0));

  var cloudReady = ready.then(connect);
  root.ScoreLearn = { version: 3, tabFeedback, styleHarvest: styleHarvest, styleApply: styleApply, styleStats: styleStats, styleBook: function () { return styles; }, DEL: DEL, lyricRemember: lyricRemember, lyricRecall: lyricRecall, songSet: songSet, songGet: songGet, setSongInfo: setSongInfo, addSymbol: addSymbol, matchSymbols: matchSymbols, symbolList: symbolList, songAnswers: songAnswers, textSim: textSim, learnDrawing: learnDrawing, toDrawing: toDrawing, logAnswer: logAnswer, logCount: logCount,
    cloud: function () { return C.status; }, db: function () { return C.db; }, cloudReady: cloudReady, syncNow: cloudSync, RESTS: RESTS, toRest: toRest, okLabel: okLabel, lyricLearn: lyricLearn, lyricFix: lyricFix, lyricStat: lyricStat, add: add, undo: undo, save: save, match: match, apply: apply, same: same, ratioOf: ratioOf,
    measureOf: measureOf, neighborsOf: neighborsOf, fillFromNeighbors: fillFromNeighbors, suggest: suggest, noteNeighbor: noteNeighbor, neighborStat: function () { return nbStat; },
    exportText: exportText, importText: importText, clear: clear, stats: stats, ready: ready,
    count: function () { return samples.length; }, lastApplied: function () { return lastApplied; },
    onChange: function (f) { listeners.push(f); } };
})(window);
