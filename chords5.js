/* 수호의 프로그램 리스트 — 5번 수호 뮤직의 음악 읽기 (코드·구간·손 모양)
 *   Music5.listen(mono, sr, { chords, onProgress }) → { frames, hopSec, logits, chroma }   일꾼(chords5-worker.js)에서 돈다
 *   Music5.chordsAt(heard, beats, downs)  → 박마다 코드 번호(0~169)        Music5.nameOf(번호, { easy, shift, flat }) → 'F#m7'
 *   Music5.sections(…)                    → [{ bar, name }]                Music5.shape(번호, { easy, shift }) → [6번줄 … 1번줄] (−1 = 치지 않음)
 * 코드 번호 = 밑음 × 14 + 종류, 168 = 알 수 없음, 169 = 코드 없음. */
(function (root) {
  'use strict';
  const VERSION = '1', CLASSES = 170, UNKNOWN = 168, NONE = 169;
  const QUALITY = ['min', 'maj', 'dim', 'aug', 'min6', 'maj6', 'min7', 'minmaj7', 'maj7', '7', 'dim7', 'hdim7', 'sus2', 'sus4'];
  const SUFFIX = ['m', '', 'dim', 'aug', 'm6', '6', 'm7', 'mM7', 'maj7', '7', 'dim7', 'm7b5', 'sus2', 'sus4'];
  const TONES = [[0, 3, 7], [0, 4, 7], [0, 3, 6], [0, 4, 8], [0, 3, 7, 9], [0, 4, 7, 9], [0, 3, 7, 10], [0, 3, 7, 11], [0, 4, 7, 11], [0, 4, 7, 10], [0, 3, 6, 9], [0, 3, 6, 10], [0, 2, 7], [0, 5, 7]];
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const BASE = (function () { try { const s = document.currentScript.src; return s.slice(0, s.lastIndexOf('/') + 1); } catch (e) { return ''; } })();
  const mod = (a, n) => ((a % n) + n) % n;
  const easyQ = q => QUALITY[q].startsWith('min') || QUALITY[q].indexOf('dim') >= 0 ? 0 : 1;

  function nameOf(c, opt) {
    opt = opt || {}; if (c == null || c === UNKNOWN || c === NONE || c < 0) return '';
    let q = c % 14; if (opt.easy) q = easyQ(q);
    return (opt.flat ? FLAT : SHARP)[mod(Math.floor(c / 14) + (opt.shift || 0), 12)] + SUFFIX[q];
  }
  /* 조표에 ♭ 을 쓰는 조인가 */
  const usesFlat = key => /^(F|Bb|A#|Eb|D#|Ab|G#|Db|C#)$/.test(key || '') || /^(Dm|Gm|Cm|Fm|Bbm|A#m|Ebm|D#m)$/.test(key || '');

  /* ---------- 일꾼 ---------- */
  let worker = null, jobId = 0, modelP = null;
  const packed = (dir, name) => root.StemEngine.loadPacked(BASE + dir, name).then(b => b.buffer || b);
  async function listen(mono, sr, opt) {
    opt = opt || {};
    const len = Math.max(1, Math.round(mono.length * 22050 / sr)), ctx = new OfflineAudioContext(1, len, 22050), b = ctx.createBuffer(1, mono.length, sr);
    b.getChannelData(0).set(mono); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start();
    const pcm = new Float32Array((await ctx.startRendering()).getChannelData(0)), m = { type: opt.chords ? 'run' : 'cqt', id: ++jobId, pcm: pcm.buffer, base: BASE }, move = [pcm.buffer];
    if (opt.chords) {
      if (!modelP) { modelP = packed('chords-model/', 'chordnet'); modelP.catch(() => { modelP = null; }); }
      m.model = (await modelP).slice(0); m.wasm = await packed('stems-ort/', 'ort-wasm'); move.push(m.model, m.wasm);
    }
    if (worker) worker.terminate();
    const w = worker = new Worker(BASE + 'chords5-worker.js?v=' + VERSION);
    return new Promise((ok, no) => {
      const end = () => { w.terminate(); if (worker === w) worker = null; };
      w.onerror = e => { end(); no(new Error(e.message || '코드 찾기 오류')); };
      w.onmessage = e => { const r = e.data; if (r.type === 'progress') { if (opt.onProgress) opt.onProgress(r.f); } else { end(); if (r.type === 'done') ok(r); else no(new Error(r.message)); } };
      w.postMessage(m, move);
    });
  }

  /* ---------- 코드: 칸마다의 점수 → 박마다 코드 하나 ----------
     박 사이의 점수를 모으고, 코드가 바뀌는 데 벌점을 주어 가장 그럴듯한 줄을 고른다(비터비). 마디 첫 박에서는 바뀌기 쉽게 */
  function chordsAt(heard, beats, downs) {
    const n = beats.length, L = heard.logits, hop = heard.hopSec, score = new Float32Array(n * CLASSES), first = new Set((downs || []).map(t => t.toFixed(3)));
    for (let i = 0; i < n; i++) {
      const a = Math.min(heard.frames - 1, Math.max(0, Math.round(beats[i] / hop))), end = i + 1 < n ? beats[i + 1] : beats[i] + 0.5, z = Math.min(heard.frames, Math.max(a + 1, Math.round(end / hop)));
      for (let f = a; f < z; f++) {
        let top = -Infinity, sum = 0; for (let c = 0; c < CLASSES; c++) top = Math.max(top, L[f * CLASSES + c]);
        for (let c = 0; c < CLASSES; c++) sum += Math.exp(L[f * CLASSES + c] - top);
        for (let c = 0; c < CLASSES; c++) score[i * CLASSES + c] += Math.max(-12, L[f * CLASSES + c] - top - Math.log(sum)) / (z - a);
      }
    }
    const back = new Int16Array(n * CLASSES); let prev = score.slice(0, CLASSES);
    for (let i = 1; i < n; i++) {
      const cost = first.has(beats[i].toFixed(3)) ? 1.2 : 2.4, now = new Float32Array(CLASSES); let best = 0;
      for (let c = 1; c < CLASSES; c++) if (prev[c] > prev[best]) best = c;
      for (let c = 0; c < CLASSES; c++) { const stay = prev[c] >= prev[best] - cost; back[i * CLASSES + c] = stay ? c : best; now[c] = (stay ? prev[c] : prev[best] - cost) + score[i * CLASSES + c]; }
      prev = now;
    }
    const out = new Array(n); let c = 0; for (let k = 1; k < CLASSES; k++) if (prev[k] > prev[c]) c = k;
    for (let i = n - 1; i >= 0; i--) { out[i] = c; c = back[i * CLASSES + c]; }
    return out;
  }

  /* ---------- 구간 ----------
     마디마다 음 분포(12음)와 악기별 크기를 재서, 앞뒤가 크게 달라지는 곳에서 자르고 닮은 것끼리 같은 이름을 붙인다.
     bars: 마디 첫 박 시각들, peaks: 곡 정보의 악기별 크기(1200칸), dur: 곡 길이 */
  function sections(heard, bars, peaks, dur) {
    const n = bars.length; if (n < 8) return n ? [{ bar: 0, name: '벌스' }] : [];
    const names = ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'], top = Math.max(1, ...names.map(k => Math.max(0, ...((peaks && peaks[k]) || [0]))));
    const F = bars.map((t, i) => {
      const end = i + 1 < n ? bars[i + 1] : dur, v = new Array(12).fill(0);
      for (let f = Math.round(t / heard.hopSec); f < Math.min(heard.frames, Math.round(end / heard.hopSec)); f++) for (let k = 0; k < 12; k++) v[k] += heard.chroma[f * 12 + k];
      const len = Math.hypot(...v) || 1, amp = names.map(k => { const p = (peaks && peaks[k]) || [], a = Math.floor(t / dur * p.length), z = Math.max(a + 1, Math.floor(end / dur * p.length)); let s = 0, m = 0; for (let j = a; j < z && j < p.length; j++) { s += p[j]; m++; } return m ? s / m / top : 0; });
      return { c: v.map(x => x / len), a: amp };
    });
    const mean = (a, z) => { const q = F.slice(a, z), avg = (k, m) => Array.from({ length: m }, (_, i) => q.reduce((s, x) => s + x[k][i], 0) / q.length); return { c: avg('c', 12), a: avg('a', 6) }; };
    const far = (p, q) => Math.hypot(...p.c.map((x, i) => x - q.c[i])) + 1.6 * Math.hypot(...p.a.map((x, i) => x - q.a[i]));
    // 자를 곳: 앞 4마디와 뒤 4마디의 차이가 큰 순서로, 서로 4마디 넘게 떨어지게
    const nov = F.map((_, i) => i < 2 || i > n - 2 ? 0 : far(mean(Math.max(0, i - 4), i), mean(i, Math.min(n, i + 4))));
    const mid = nov.slice().sort((a, b) => a - b)[n >> 1], cuts = [0];
    nov.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).forEach(([v, i]) => { if (v > mid * 1.25 && nov[i] >= (nov[i - 1] || 0) && nov[i] >= (nov[i + 1] || 0) && cuts.every(c => Math.abs(c - i) >= 4) && n - i >= 2) cuts.push(i); });
    cuts.sort((a, b) => a - b);
    const S = cuts.map((a, i) => ({ bar: a, end: i + 1 < cuts.length ? cuts[i + 1] : n })); S.forEach(s => Object.assign(s, mean(s.bar, s.end)));
    // 노래가 있는 구간끼리 닮은 것 묶기 → 여러 번 나오고 소리가 큰 묶음이 후렴
    const voice = Math.max(...S.map(s => s.a[0])), sung = S.filter(s => voice > 0.03 && s.a[0] > voice * 0.3), groups = [];
    sung.forEach(s => { let g = null, d = 0.42; groups.forEach(x => { const e = far(x.m, s); if (e < d) { d = e; g = x; } }); if (g) g.s.push(s); else groups.push({ m: s, s: [s] }); });
    const loud = g => g.s.reduce((t, s) => t + s.a.reduce((x, y) => x + y, 0), 0) / g.s.length;
    const cand = groups.filter(g => g.s.length > 1 && g.s.some(s => s !== sung[0])), pick = (cand.length ? cand : groups.length > 1 ? groups : []).slice().sort((a, b) => loud(b) - loud(a))[0];
    return S.map((s, i) => {
      const g = groups.find(x => x.s.includes(s)); let name;
      if (!g) name = i === 0 ? '인트로' : i === S.length - 1 ? '아웃트로' : '간주';
      else name = g === pick ? '코러스' : g.s.length === 1 && s.bar > n * 0.55 && i < S.length - 1 && pick ? '브리지' : '벌스';
      return { bar: s.bar, name };
    });
  }

  /* ---------- 기타 손 모양 ---------- */
  const TUNE = [4, 9, 2, 7, 11, 4];   // 6번줄(E) … 1번줄(E)
  const OPEN = { 'C': 'x32010', 'D': 'xx0232', 'E': '022100', 'F': '133211', 'G': '320003', 'A': 'x02220', 'B': 'x24442', 'Am': 'x02210', 'Dm': 'xx0231', 'Em': '022000', 'C7': 'x32310', 'D7': 'xx0212', 'E7': '020100', 'G7': '320001', 'A7': 'x02020', 'B7': 'x21202',
    'Am7': 'x02010', 'Dm7': 'xx0211', 'Em7': '022030', 'Cmaj7': 'x32000', 'Dmaj7': 'xx0222', 'Emaj7': '021100', 'Fmaj7': 'xx3210', 'Gmaj7': '320002', 'Amaj7': 'x02120', 'Dsus4': 'xx0233', 'Asus4': 'x02230', 'Esus4': '022200', 'Dsus2': 'xx0230', 'Asus2': 'x02200' };
  // 옮겨 짚는 모양: [밑음 줄(0=6번줄), 6줄의 자리(밑음 기준)]
  const X = null, MOVE = [
    [[0, [0, 2, 2, 0, 0, 0]], [1, [X, 0, 2, 2, 1, 0]]], [[0, [0, 2, 2, 1, 0, 0]], [1, [X, 0, 2, 2, 2, 0]]], [[1, [X, 0, 1, 2, 1, X]], [2, [X, X, 0, 1, 3, 1]]], [[1, [X, 0, 3, 2, 2, 1]], [2, [X, X, 0, 3, 3, 2]]],
    [[0, [0, X, 2, 0, 2, 0]], [1, [X, 0, 2, 2, 1, 2]]], [[1, [X, 0, 2, 2, 2, 2]], [2, [X, X, 0, 2, 0, 2]]], [[0, [0, 2, 0, 0, 0, 0]], [1, [X, 0, 2, 0, 1, 0]]], [[0, [0, 2, 1, 0, 0, 0]], [1, [X, 0, 2, 1, 1, 0]]],
    [[0, [0, X, 1, 1, 0, X]], [1, [X, 0, 2, 1, 2, 0]]], [[0, [0, 2, 0, 1, 0, 0]], [1, [X, 0, 2, 0, 2, 0]]], [[1, [X, 0, 1, 2, 1, 2]], [2, [X, X, 0, 1, 0, 1]]], [[1, [X, 0, 1, 0, 1, X]], [2, [X, X, 0, 1, 1, 1]]],
    [[1, [X, 0, 2, 2, 0, 0]], [2, [X, X, 0, 2, 3, 0]]], [[0, [0, 2, 2, 2, 0, 0]], [1, [X, 0, 2, 2, 3, 0]]]];
  function shape(c, opt) {
    const nm = nameOf(c, { easy: opt && opt.easy, shift: opt && opt.shift }); if (!nm) return null;
    if (OPEN[nm]) return OPEN[nm].split('').map(ch => ch === 'x' ? -1 : +ch);
    const r = mod(Math.floor(c / 14) + ((opt && opt.shift) || 0), 12), q = opt && opt.easy ? easyQ(c % 14) : c % 14; let best = null, low = 99;
    MOVE[q].forEach(([s, f]) => { let at = mod(r - TUNE[s], 12); if (f.some(v => v !== X && v + at < 0)) at += 12; if (at < low) { low = at; best = f.map(v => v === X ? -1 : v + at); } });
    return best;
  }

  /* 노래의 조: 박마다의 코드로 찾는다. 그 조에 들어가는 코드가 많고, 으뜸 코드가 자주·처음·끝·딸림 코드 뒤에 나오는 조를 고른다 → 'F' · 'Am' · '' */
  const MAJ = { '0M': 1.35, '2m': 1, '4m': 1, '5M': 1.1, '7M': 1.1, '9m': 1, '11d': 0.8, '10M': 0.2, '5m': 0.2, '2M': 0.1, '4M': 0.1 }, MIN = { '0m': 1.35, '2d': 0.8, '3M': 1, '5m': 1.1, '7m': 0.8, '7M': 1.1, '8M': 1, '10M': 1, '11d': 0.5, '5M': 0.2 };
  const KEYS = [['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm']];
  function keyOf(ch) {
    const run = []; (ch || []).forEach(c => { if (c == null || c >= UNKNOWN) return; const q = QUALITY[c % 14], x = { r: Math.floor(c / 14), k: q.indexOf('dim') >= 0 ? 'd' : easyQ(c % 14) ? 'M' : 'm', n: 1 }, l = run[run.length - 1]; if (l && l.r === x.r && l.k === x.k) l.n++; else run.push(x); });
    const all = run.reduce((s, x) => s + x.n, 0); if (all < 8) return ''; let best = '', top = -1e9;
    for (let m = 0; m < 2; m++) for (let t = 0; t < 12; t++) {
      const T = m ? MIN : MAJ, w = x => T[mod(x.r - t, 12) + x.k], home = x => x.r === t && x.k === (m ? 'm' : 'M'); let s = 0;
      run.forEach((x, i) => { const v = w(x); s += x.n * (v == null ? -0.6 : v); const p = run[i - 1]; if (home(x) && p && mod(p.r - t, 12) === 7 && p.k === 'M') s += 0.6 * Math.min(4, x.n); });
      s /= all; if (home(run[0])) s += 0.04; if (home(run[run.length - 1])) s += 0.08; if (s > top) { top = s; best = KEYS[m][t]; }
    }
    return best;
  }
  /* 빠르기: 박 간격은 0.02초 눈금이라 가운데값은 1쯤 틀린다. 가운데값에 가까운 간격의 평균을 쓴다 */
  function bpmOf(beats) { const g = (beats || []).slice(1).map((t, i) => t - beats[i]); if (!g.length) return 0; const m = g.slice().sort((a, b) => a - b)[g.length >> 1], k = g.filter(x => Math.abs(x - m) < m * 0.12); return Math.round(60 * k.length / k.reduce((a, b) => a + b, 0)); }

  const api = { keyOf, bpmOf, VERSION, UNKNOWN, NONE, QUALITY, SUFFIX, TONES, SHARP, FLAT, TUNE, listen, chordsAt, nameOf, usesFlat, sections, shape, stop: () => { if (worker) { worker.terminate(); worker = null; } } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Music5 = api;
})(typeof window !== 'undefined' ? window : globalThis);
