/* 싱크 도우미 (2026-12-14 06:14 수호: 「세 엔진을 빼고」) — 03:37 에 넣었던 세 엔진(Sync Toolbox 방식 · Dixon OTW · Arzt OLTW 를 자바스크립트로 옮긴 것)은 뺐다.
   남은 것: audioFeat(음원 크로마, 캡처 영상 싱크가 씀) · barMatch(마디 단위 짝짓기). 0.1초 칸. */
(function (root) {
  'use strict';
  const H = 0.1;   // 칸 길이(초) — web-score-following 의 약 0.093초와 비슷
  const yl = () => new Promise(r => setTimeout(r, 0));
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const u = i + k, v = u + len / 2, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  }
  /* CENS 처럼 (web-score-following ChromaMaker.insert 와 같은 단계) */
  function cens(c) {
    let l1 = 0; for (let k = 0; k < 12; k++) l1 += c[k];
    if (l1 <= 0) { for (let k = 0; k < 12; k++) c[k] = 1 / Math.sqrt(12); return; }
    const th = [0.05, 0.1, 0.2, 0.4, 1]; let l2 = 0;
    for (let k = 0; k < 12; k++) { const v = c[k] / l1; let q = 0; for (let i = 0; i < 4; i++) if (v > th[i] && v <= th[i + 1]) q = i + 1; c[k] = q; l2 += q * q; }
    l2 = Math.sqrt(l2); if (l2 <= 0) { for (let k = 0; k < 12; k++) c[k] = 1 / Math.sqrt(12); return; } for (let k = 0; k < 12; k++) c[k] /= l2;
  }
  /* 음원: 0.1초마다 크로마 12 + 음 시작 세기 1 */
  async function audioFeat(mono, sr) {
    const dec = Math.max(1, Math.round(sr / 11025)), sr2 = sr / dec, n2 = Math.floor(mono.length / dec), x = new Float32Array(n2);
    for (let i = 0; i < n2; i++) { let a = 0; const o = i * dec; for (let k = 0; k < dec; k++) a += mono[o + k]; x[i] = a / dec; }
    const W = 4096, hop = H * sr2, nf = Math.max(1, Math.floor((n2 - W) / hop) + 1);
    const win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (W - 1));
    const pc = new Int8Array(W / 2); for (let b = 0; b < W / 2; b++) { const f = b * sr2 / W; if (f < 30 || f > 2000) { pc[b] = -1; continue; } pc[b] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
    const re = new Float32Array(W), im = new Float32Array(W), C = new Float32Array(nf * 12), on = new Float32Array(nf), rms = new Float32Array(nf), prev = new Float32Array(W / 2);
    for (let f = 0; f < nf; f++) {
      const o = Math.round(f * hop); let e = 0; for (let i = 0; i < W; i++) { const v = x[o + i] || 0; re[i] = v * win[i]; im[i] = 0; e += v * v; } rms[f] = Math.sqrt(e / W);
      fft(re, im); const c = C.subarray(f * 12, f * 12 + 12); let s = 0;
      for (let b = 1; b < W / 2; b++) { const m2 = re[b] * re[b] + im[b] * im[b]; if (pc[b] >= 0) c[pc[b]] += m2; const lm = Math.log1p(Math.sqrt(m2) * 10), d = lm - prev[b]; if (d > 0) s += d; prev[b] = lm; }
      on[f] = s; cens(c); if (f % 200 === 199) await yl();
    }
    /* 음 시작 세기: 느린 변화를 빼고 0~1 */
    const A = new Float32Array(nf); { let acc = 0; const q = []; for (let f = 0; f < nf; f++) { acc += on[f]; q.push(on[f]); if (q.length > 20) acc -= q.shift(); A[f] = Math.max(0, on[f] - acc / q.length); } }
    { const s = Array.from(A).filter(v => v > 0).sort((a, b) => a - b), top = s.length ? s[Math.floor(s.length * 0.98)] || 1 : 1; for (let f = 0; f < nf; f++) A[f] = Math.min(1, A[f] / top); }
    let rmx = 0; for (let f = 0; f < nf; f++) if (rms[f] > rmx) rmx = rms[f];
    let a0 = 0; while (a0 < nf && rms[a0] < rmx * 0.05) a0++; let a1 = nf - 1; while (a1 > a0 && rms[a1] < rmx * 0.05) a1--;
    return { C, A, n: nf, a0, a1, t0: W / 2 / sr2 - H / 2 };   // t0: 칸 f 의 가운데 = f × H + t0
  }
  /* 악보: 0.1초마다 크로마 12(음 + 코드) + 음 시작 1 */
  /* ---------- 마디 단위 짝짓기 (2026-12-14 수호 「아이디어도 모두 적용하자」 1번, 「흔들리는 시간 속에」로 확인) ----------
     첫 박자 AI 가 찾은 음원의 마디(첫 박 ~ 다음 첫 박)와 악보의 마디를 통째로 짝짓는다. 악보 악기의 음 높이 띠(낮은 음~높은 음의 기본음)만 보고
     마디를 16칸으로 나눠 「그 칸에 악보가 말하는 음이름의 세기」를 잰다. 음원에만 있는 마디(되풀이·간주)와 악보에만 있는 마디는 벌점을 주고 건너뛴다.
     → 네 마디 되풀이 진행에서 네 마디 밀려 시작하는 것, 중간에 음원이 몇 마디 더 있어 뒤가 통째로 밀리는 것을 바로잡는다. */
  async function barMatch(mono, sr, downs, notes, bs, curPts) {
    const n = bs.length - 1; if (n < 8 || !downs || downs.length < 8 || !notes.length) return null;
    const dd = []; for (let i = 1; i < downs.length; i++) dd.push(downs[i] - downs[i - 1]); dd.sort((x, y) => x - y); const per = dd[dd.length >> 1]; if (!(per > 0.4)) return null;
    const dur = mono.length / sr, AB = downs.slice(); while (AB[0] - per >= -0.05) AB.unshift(Math.max(0, AB[0] - per)); while (AB[AB.length - 1] + per <= dur + 0.05) AB.push(AB[AB.length - 1] + per);
    const NA = AB.length - 1; if (NA < 8) return null;
    let pLo = 127, pHi = 0; for (const nt of notes) { if (nt.p < pLo) pLo = nt.p; if (nt.p > pHi) pHi = nt.p; }
    const fLo = 440 * Math.pow(2, (pLo - 1.5 - 69) / 12), fHi = 440 * Math.pow(2, (pHi + 1.5 - 69) / 12);
    const dec = Math.max(1, Math.round(sr / 11025)), sr2 = sr / dec, n2 = Math.floor(mono.length / dec), x = new Float32Array(n2);
    for (let i = 0; i < n2; i++) { let a = 0; const o = i * dec; for (let k = 0; k < dec; k++) a += mono[o + k]; x[i] = a / dec; }
    const W = 4096, hop = Math.round(sr2 * 0.03125), nf = Math.max(1, Math.floor((n2 - W) / hop) + 1), win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (W - 1));
    const pcs = new Int8Array(W / 2).fill(-1); for (let b = 1; b < W / 2; b++) { const f = b * sr2 / W; if (f >= fLo && f <= fHi) pcs[b] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
    const re = new Float32Array(W), im = new Float32Array(W), C = new Float32Array(nf * 12);
    for (let f = 0; f < nf; f++) { const o = f * hop; for (let i = 0; i < W; i++) { re[i] = (x[o + i] || 0) * win[i]; im[i] = 0; } fft(re, im); for (let b = 1; b < W / 2; b++) if (pcs[b] >= 0) C[f * 12 + pcs[b]] += Math.sqrt(re[b] * re[b] + im[b] * im[b]); if (f % 300 === 299) await yl(); }
    const tf = f => f * hop / sr2 + W / 2 / sr2, fOf = t => Math.max(0, Math.min(nf, Math.round((t - W / 2 / sr2) * sr2 / hop)));
    const A = new Float32Array(NA * 16 * 12);
    for (let j = 0; j < NA; j++) for (let q = 0; q < 16; q++) { const t0 = AB[j] + (AB[j + 1] - AB[j]) * q / 16, t1 = AB[j] + (AB[j + 1] - AB[j]) * (q + 1) / 16, f0 = fOf(t0), f1 = Math.max(f0 + 1, fOf(t1)), o = (j * 16 + q) * 12; let l2 = 0;
      for (let f = f0; f < f1 && f < nf; f++) for (let k = 0; k < 12; k++) A[o + k] += C[f * 12 + k]; for (let k = 0; k < 12; k++) l2 += A[o + k] * A[o + k]; l2 = Math.sqrt(l2) || 1; for (let k = 0; k < 12; k++) A[o + k] /= l2; }
    const S = new Uint8Array(n * 16 * 12), has = new Uint8Array(n);
    for (const nt of notes) { let i = 0, lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bs[m] <= nt.t + 1e-6) lo = m; else hi = m - 1; } i = lo; const L = bs[i + 1] - bs[i]; if (!(L > 0)) continue;
      const q0 = Math.max(0, Math.min(15, Math.floor((nt.t - bs[i]) / L * 16 + 1e-6))), q1 = Math.max(q0 + 1, Math.min(16, Math.ceil((nt.t + nt.d - bs[i]) / L * 16 - 1e-6))), pc = ((nt.p % 12) + 12) % 12;
      for (let q = q0; q < q1; q++) S[(i * 16 + q) * 12 + pc] = 1; has[i] = 1; }
    const sim = (i, j) => { if (!has[i]) return null; let v = 0, c = 0; for (let q = 0; q < 16; q++) { let m = 0, d = 0; const so = (i * 16 + q) * 12, ao = (j * 16 + q) * 12; for (let k = 0; k < 12; k++) if (S[so + k]) { m++; d += A[ao + k]; } if (m) { v += d / Math.sqrt(m); c++; } } return c ? v / c : null; };
    /* 짝짓기 DP — 음원 마디 건너뛰기는 「시작 0.5 + 마디마다 0.03」(한 번에 길게 건너뛰는 것은 싸고, 여기저기 조금씩 건너뛰는 것은 비싸게), 악보 마디 건너뛰기 0.4 */
    const OPEN = 0.5, EXT = 0.03, gapS = 0.4, REST = 0.30, Wd = NA + 1, NEG = -1e9;
    const Mx = new Float32Array((n + 1) * Wd).fill(NEG), Gx = new Float32Array((n + 1) * Wd).fill(NEG), bM = new Uint8Array((n + 1) * Wd), bG = new Uint8Array((n + 1) * Wd);
    for (let j = 0; j <= NA; j++) { Mx[j] = 0; Gx[j] = 0; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= NA; j++) { let sm = sim(i - 1, j - 1); if (sm == null) sm = REST; const o = i * Wd + j, p = (i - 1) * Wd + j - 1;
      const c0 = Mx[p] + sm, c1 = Gx[p] + sm, c2 = Mx[(i - 1) * Wd + j] - gapS; if (c0 >= c1 && c0 >= c2) { Mx[o] = c0; bM[o] = 0; } else if (c1 >= c2) { Mx[o] = c1; bM[o] = 1; } else { Mx[o] = c2; bM[o] = 2; }
      const g0 = Mx[i * Wd + j - 1] - OPEN, g1 = Gx[i * Wd + j - 1] - EXT; if (g0 >= g1) { Gx[o] = g0; bG[o] = 0; } else { Gx[o] = g1; bG[o] = 1; } }
    let j = 0, best = NEG; for (let q = 1; q <= NA; q++) if (Mx[n * Wd + q] > best) { best = Mx[n * Wd + q]; j = q; }
    const map = new Int32Array(n).fill(-1); { let i = n, st = 0; while (i > 0 && j > 0) { const o = i * Wd + j; if (st === 0) { const k = bM[o]; if (k === 2) { i--; continue; } map[i - 1] = j - 1; i--; j--; st = k === 1 ? 1 : 0; } else { const k = bG[o]; j--; st = k === 1 ? 1 : 0; } } }
    /* 약한 구간 붙이기: 같은 밀림으로 이어진 구간이 짧거나(6마디 미만) 닮음이 낮으면(0.5 미만) 믿지 않고 바로 앞 구간의 밀림을 이어 쓴다 — 악보는 이어서 연주된다고 본다
       (「흔들리는 시간 속에」: 원본 PDF 의 마디 번호가 49 다음 74 — 24마디가 악보에 없음. 그 둘레의 3마디짜리 조각들이 엉뚱한 자리에 붙었다) */
    { const runs = []; for (let q = 0; q < n; q++) { if (map[q] < 0) continue; const off = map[q] - q, r = runs[runs.length - 1]; if (r && r.off === off) r.b = q; else runs.push({ a: q, b: q, off }); }
      runs.forEach(r => { let v = 0, c = 0; for (let q = r.a; q <= r.b; q++) { const sm = sim(q, q + r.off); if (sm != null) { v += sm; c++; } } r.sim = c ? v / c : 0; r.c = c; r.weak = (r.b - r.a + 1) < 6 || (c > 0 && r.sim < 0.5); });
      for (let k = 1; k < runs.length; k++) { const r = runs[k]; if (!r.weak) continue; let pv = k - 1; while (pv >= 0 && runs[pv].weak && runs[pv].moved == null) pv--; if (pv < 0) continue; const off = runs[pv].moved != null ? runs[pv].moved : runs[pv].off;
        let nx = k + 1; while (nx < runs.length && runs[nx].weak) nx++; const lim = nx < runs.length ? runs[nx].a + runs[nx].off : NA;   // 다음 믿을 구간이 시작하는 음원 마디
        if (r.b + off < lim && r.b + off < NA) { r.moved = off; for (let q = r.a; q <= r.b; q++) map[q] = q + off; } }
      /* 구간 사이의 짝 없는 악보 마디도 앞 구간을 이어서 */
      for (let q = 1; q < n; q++) if (map[q] < 0 && map[q - 1] >= 0) { let z = q; while (z < n && map[z] < 0) z++; const nxt = z < n ? map[z] : NA; if (map[q - 1] + 1 < nxt) map[q] = map[q - 1] + 1; } }
    const meanOf = f => { let v = 0, c = 0; for (let q = 0; q < n; q++) { const jj = f(q); if (jj < 0 || jj >= NA) continue; const sm = sim(q, jj); if (sm != null) { v += sm; c++; } } return c ? v / c : 0; };
    const nearBar = t => { let lo = 0, hi = NA - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (AB[m] <= t + (AB[m + 1] - AB[m]) * 0.5) lo = m; else hi = m - 1; } return lo; };
    const simNew = meanOf(q => map[q]), simCur = curPts ? meanOf(q => nearBar(curPts[q])) : 0;
    const segs = []; let prev = null; for (let q = 0; q < n; q++) if (map[q] >= 0) { const off = map[q] - q; if (off !== prev) { segs.push([q + 1, off]); prev = off; } }
    /* 마디 시각: 짝지은 마디는 그 음원 마디의 첫 박, 짝 없는 악보 마디는 앞뒤 사이를 나눠서 */
    const pts = new Array(n + 1).fill(null); for (let q = 0; q < n; q++) if (map[q] >= 0) pts[q] = AB[map[q]];
    let last = -1; for (let q = n - 1; q >= 0; q--) if (map[q] >= 0) { last = q; break; } if (last < 0) return null; pts[last + 1] = AB[map[last] + 1];
    for (let q = last + 2; q <= n; q++) pts[q] = pts[q - 1] + per;
    let first = 0; while (pts[first] == null) first++; for (let q = first - 1; q >= 0; q--) pts[q] = pts[q + 1] - per;
    for (let q = first + 1; q <= last; q++) if (pts[q] == null) { let z = q; while (pts[z] == null) z++; const a0 = pts[q - 1], g = (pts[z] - a0) / (z - q + 1); for (let u = q; u < z; u++) pts[u] = a0 + g * (u - q + 1); q = z; }
    for (let q = 1; q <= n; q++) if (!(pts[q] > pts[q - 1] + 0.02)) pts[q] = pts[q - 1] + 0.05;
    return { pts: pts.map(v => Math.round(v * 1000) / 1000), simNew: Math.round(simNew * 1000) / 1000, simCur: Math.round(simCur * 1000) / 1000, segs, per, NA, map: Array.from(map), AB, sims: Array.from(map).map((jj, q) => { const v = jj >= 0 ? sim(q, jj) : null; return v == null ? 0 : v; }) };
  }
  /* ---------- 싱크 10개 (2026-12-14 21:15 수호: 「그걸 실제화해서 10가지 씽크를 프로그램에 올려줘」, 계획 = docs/sync-plan.md) ----------
     알고리즘 10가지를 모두 「악보 마디 q ↔ 음원 마디 j(첫 박자 AI 의 마디)」 짝으로 답하게 하고, 싱크마다 순서만 다르게 엮는다.
     맨 앞 알고리즘 = 뼈대. 뒤 알고리즘은 믿음 점수(1번의 닮음, 모두 같은 자)가 낮은 구간(0.5 미만·짝 없음이 3마디 넘게)만 다시 계산해 0.04 넘게 좋아질 때만 바꾼다.
     알고리즘: 1 마디 무늬(16칸×12음) · 2 음 높이 전체 맞춤(지금 싱크의 마디 시각을 받아 씀) · 3 박자 격자(전체 소리의 음 시작, 구간마다 밀림 하나) · 4 간이 받아쓰기(칸마다 가장 센 두 음 ↔ 악보 음, 받아쓰기 모델은 아님)
       · 5 화음(마디의 12음 세기, 넓은 띠) · 6 가사 닻(받아 적은 낱말 시각, 없으면 건너뜀) · 7 리듬 무늬(악보 음역 띠의 음 시작 16칸, 음 높이 안 씀) · 8 구조(8마디 덩어리를 화음+무늬로)
       · 9 줄 단위(악보 한 줄씩 자리 찾아 잇기) · 10 악보 소리(악보를 소리로 만들어 같은 분석으로 견줌) */
  const SYNC_PLANS = { 1: [1, 2, 5, 9, 8, 3, 7, 10, 4, 6], 2: [8, 9, 1, 5, 2, 3, 7, 10, 4, 6], 3: [5, 1, 8, 9, 2, 7, 3, 10, 4, 6], 4: [6, 8, 1, 5, 2, 9, 3, 7, 10, 4], 5: [7, 4, 1, 2, 5, 9, 8, 3, 10, 6],
    6: [3, 1, 7, 2, 5, 9, 8, 10, 4, 6], 7: [9, 8, 5, 1, 2, 10, 3, 7, 4, 6], 8: [10, 2, 1, 5, 9, 8, 3, 7, 4, 6], 9: [4, 7, 2, 1, 5, 9, 8, 3, 10, 6], 10: null };
  async function sync10(mono, sr, downs, notes, bs, opt) {
    opt = opt || {}; const plan = +opt.plan || 1, n = bs.length - 1; if (!downs || downs.length < 8 || n < 4 || !notes.length) return null;
    const dd = []; for (let i = 1; i < downs.length; i++) dd.push(downs[i] - downs[i - 1]); dd.sort((x, y) => x - y); const per = dd[dd.length >> 1]; if (!(per > 0.4)) return null;
    const dur = mono.length / sr, AB = downs.slice(); while (AB[0] - per >= -0.05) AB.unshift(Math.max(0, AB[0] - per)); while (AB[AB.length - 1] + per <= dur + 0.05) AB.push(AB[AB.length - 1] + per);
    const NA = AB.length - 1; if (NA < 8) return null;
    let pLo = 127, pHi = 0; for (const nt of notes) { if (nt.p < pLo) pLo = nt.p; if (nt.p > pHi) pHi = nt.p; }
    const fLo = 440 * Math.pow(2, (pLo - 1.5 - 69) / 12), fHi = 440 * Math.pow(2, (pHi + 1.5 - 69) / 12);
    const SR2 = 11025, W = 4096, HOP = Math.round(SR2 * 0.03125), win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (W - 1));
    const pcs = new Int8Array(W / 2).fill(-1), pcw = new Int8Array(W / 2).fill(-1);
    for (let b = 1; b < W / 2; b++) { const f = b * SR2 / W, pc = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; if (f >= fLo && f <= fHi) pcs[b] = pc; if (f >= 60 && f <= 1500) pcw[b] = pc; }
    const fOf = (t, nf) => Math.max(0, Math.min(nf, Math.round((t - W / 2 / SR2) * SR2 / HOP)));
    /* 소리 → 프레임마다: 악보 음역 띠 12음(C) · 넓은 띠 12음(Cw) · 음역 띠의 음 시작(On) · 전체의 음 시작(Of) */
    async function analyze(x0, sr0) {
      // 48kHz / 4 = 12kHz이지 11025Hz가 아니다. 고정된 FFT 주파수표·마디 시간과
      // 실제 표본 간격이 어긋나지 않도록 11025Hz로 정확하게 변환한다.
      const ratio = sr0 / SR2, n2 = Math.floor(x0.length / ratio), x = new Float32Array(n2);
      if (Number.isInteger(ratio) && ratio >= 1) {
        // 44100/22050/11025 등은 전과 바이트까지 같은 빠른 경로.
        for (let i = 0; i < n2; i++) { let a = 0; const o = i * ratio; for (let k = 0; k < ratio; k++) a += x0[o + k]; x[i] = a / ratio; }
      } else if (ratio < 1) {
        for (let i = 0; i < n2; i++) { const a = i * ratio, j = Math.floor(a), f = a - j; x[i] = x0[j] * (1 - f) + (x0[Math.min(j + 1, x0.length - 1)] || 0) * f; }
      } else {
        // 각 11025Hz 칸에 겹치는 원본 표본의 길이로 가중 평균(경계의 분수 포함).
        for (let i = 0; i < n2; i++) {
          const a = i * ratio, b = Math.min(x0.length, (i + 1) * ratio);
          let k = Math.floor(a), pos = a, acc = 0;
          while (pos < b && k < x0.length) { const end = Math.min(b, k + 1); acc += (x0[k] || 0) * (end - pos); pos = end; k++; }
          x[i] = acc / (b - a);
        }
      }
      const nf = Math.max(1, Math.floor((n2 - W) / HOP) + 1), re = new Float32Array(W), im = new Float32Array(W), C = new Float32Array(nf * 12), Cw = new Float32Array(nf * 12), On = new Float32Array(nf), Of = new Float32Array(nf);
      let pm = new Float32Array(W / 2), cm = new Float32Array(W / 2);
      for (let f = 0; f < nf; f++) { const o = f * HOP; for (let i = 0; i < W; i++) { re[i] = (x[o + i] || 0) * win[i]; im[i] = 0; } fft(re, im); let a = 0, b2 = 0;
        for (let b = 1; b < W / 2; b++) { const m = Math.sqrt(re[b] * re[b] + im[b] * im[b]); cm[b] = m; if (pcs[b] >= 0) C[f * 12 + pcs[b]] += m; if (pcw[b] >= 0) Cw[f * 12 + pcw[b]] += m; const d = Math.log1p(m * 50) - Math.log1p(pm[b] * 50); if (d > 0) { b2 += d; if (pcs[b] >= 0) a += d; } }
        On[f] = a; Of[f] = b2; const t = pm; pm = cm; cm = t; if (f % 300 === 299) await yl(); }
      return { nf, C, Cw, On, Of };
    }
    /* 마디 경계 B(길이 nb+1) 로 마디마다: 16칸×12음(정규화) P · 12음 화음 H · 16칸 음 시작 R(띠)·Rf(전체) */
    function perBar(F, B) { const nb = B.length - 1, P = new Float32Array(nb * 192), Hh = new Float32Array(nb * 12), R = new Float32Array(nb * 16), Rf = new Float32Array(nb * 16);
      for (let j = 0; j < nb; j++) { for (let q = 0; q < 16; q++) { const t0 = B[j] + (B[j + 1] - B[j]) * q / 16, t1 = B[j] + (B[j + 1] - B[j]) * (q + 1) / 16, f0 = fOf(t0, F.nf), f1 = Math.max(f0 + 1, fOf(t1, F.nf)), o = (j * 16 + q) * 12; let l2 = 0, r = 0, rf = 0;
          for (let f = f0; f < f1 && f < F.nf; f++) { for (let k = 0; k < 12; k++) { P[o + k] += F.C[f * 12 + k]; Hh[j * 12 + k] += F.Cw[f * 12 + k]; } }
          { const g0 = Math.max(0, f0 - 1), g1 = Math.min(F.nf, f0 + 2); for (let f = g0; f < g1; f++) { if (F.On[f] > r) r = F.On[f]; if (F.Of[f] > rf) rf = F.Of[f]; } }   /* 칸이 시작하는 둘레의 음 시작 세기 */
          R[j * 16 + q] = r; Rf[j * 16 + q] = rf; for (let k = 0; k < 12; k++) l2 += P[o + k] * P[o + k]; l2 = Math.sqrt(l2) || 1; for (let k = 0; k < 12; k++) P[o + k] /= l2; }
        const nz = (arr, o, m) => { let l = 0; for (let k = 0; k < m; k++) l += arr[o + k] * arr[o + k]; l = Math.sqrt(l) || 1; for (let k = 0; k < m; k++) arr[o + k] /= l; }; nz(Hh, j * 12, 12); nz(R, j * 16, 16); nz(Rf, j * 16, 16); }
      return { P, H: Hh, R, Rf }; }
    const FA = await analyze(mono, sr), A = perBar(FA, AB);
    /* 악보 마디: 음 무늬 S(0/1) · 화음 SH · 음 시작 칸 SR */
    const S = new Uint8Array(n * 192), has = new Uint8Array(n), SH = new Float32Array(n * 12), SR = new Float32Array(n * 16);
    for (const nt of notes) { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bs[m] <= nt.t + 1e-6) lo = m; else hi = m - 1; } const i = lo, L = bs[i + 1] - bs[i]; if (!(L > 0)) continue;
      const q0 = Math.max(0, Math.min(15, Math.floor((nt.t - bs[i]) / L * 16 + 1e-6))), q1 = Math.max(q0 + 1, Math.min(16, Math.ceil((nt.t + nt.d - bs[i]) / L * 16 - 1e-6))), pc = ((nt.p % 12) + 12) % 12;
      for (let q = q0; q < q1; q++) { S[(i * 16 + q) * 12 + pc] = 1; SH[i * 12 + pc] += 1; } SR[i * 16 + q0] = 1; has[i] = 1; }
    for (let i = 0; i < n; i++) { let l = 0; for (let k = 0; k < 12; k++) l += SH[i * 12 + k] * SH[i * 12 + k]; l = Math.sqrt(l) || 1; for (let k = 0; k < 12; k++) SH[i * 12 + k] /= l; l = 0; for (let k = 0; k < 16; k++) l += SR[i * 16 + k]; l = Math.sqrt(l) || 1; for (let k = 0; k < 16; k++) SR[i * 16 + k] /= l; }
    /* 믿음 점수 = 1번의 닮음 */
    const sim1 = (i, j) => { if (!has[i] || j < 0 || j >= NA) return null; let v = 0, c = 0; for (let q = 0; q < 16; q++) { let m = 0, d = 0; const so = (i * 16 + q) * 12, ao = (j * 16 + q) * 12; for (let k = 0; k < 12; k++) if (S[so + k]) { m++; d += A.P[ao + k]; } if (m) { v += d / Math.sqrt(m); c++; } } return c ? v / c : null; };
    /* 다른 자로 잰 닮음은 악보 마디마다 평균 0.3·퍼짐 0.15 로 맞춰(같은 건너뛰기 값을 쓰려고) 표로 만들어 둔다 */
    function table(raw) { const M = new Float32Array(n * NA); for (let i = 0; i < n; i++) { if (!has[i]) { M.fill(NaN, i * NA, (i + 1) * NA); continue; } let m = 0, v = 0; for (let j = 0; j < NA; j++) { const x = raw(i, j); M[i * NA + j] = x; m += x; } m /= NA; for (let j = 0; j < NA; j++) { const d = M[i * NA + j] - m; v += d * d; } v = Math.sqrt(v / NA) || 1; for (let j = 0; j < NA; j++) M[i * NA + j] = Math.max(0, Math.min(1, 0.3 + 0.15 * (M[i * NA + j] - m) / v)); }
      return (i, j) => { const x = M[i * NA + j]; return x === x ? x : null; }; }
    const dot = (X, xo, Y, yo, m) => { let d = 0; for (let k = 0; k < m; k++) d += X[xo + k] * Y[yo + k]; return d; };
    const T = {}; const tab = async (k) => { if (T[k]) return T[k]; await yl();
      if (k === 5) T[5] = table((i, j) => dot(SH, i * 12, A.H, j * 12, 12));
      else if (k === 7) T[7] = table((i, j) => dot(SR, i * 16, A.R, j * 16, 16));
      else if (k === 3) T[3] = table((i, j) => dot(SR, i * 16, A.Rf, j * 16, 16));
      else if (k === 4) { /* 간이 받아쓰기: 음원 마디의 칸마다 가장 센 두 음 */ const Tr = new Uint8Array(NA * 192); for (let j = 0; j < NA; j++) for (let q = 0; q < 16; q++) { const o = (j * 16 + q) * 12; let a = -1, b = -1; for (let k = 0; k < 12; k++) { if (a < 0 || A.P[o + k] > A.P[o + a]) { b = a; a = k; } else if (b < 0 || A.P[o + k] > A.P[o + b]) b = k; } if (a >= 0 && A.P[o + a] > 0) Tr[o + a] = 1; if (b >= 0 && A.P[o + b] > 0.35) Tr[o + b] = 1; }
        T[4] = table((i, j) => { let hit = 0, ns = 0, nt = 0; for (let x = 0; x < 192; x++) { const s1 = S[i * 192 + x], t1 = Tr[j * 192 + x]; ns += s1; nt += t1; if (s1 && t1) hit++; } return ns && nt ? 2 * hit / (ns + nt) : 0; }); }
      else if (k === 10) { /* 악보를 소리로: 음마다 배음 4개 + 잦아드는 세기, 11025Hz */ const len = Math.ceil(bs[n] * SR2) + W, y = new Float32Array(len);
        for (const nt of notes) { const f0 = 440 * Math.pow(2, (nt.p - 69) / 12), a0 = Math.floor(nt.t * SR2), m = Math.min(len - a0, Math.floor(Math.max(0.08, nt.d) * SR2)); for (let h = 1; h <= 4; h++) { const w = 2 * Math.PI * f0 * h / SR2, g = 0.5 / h; if (f0 * h > SR2 / 2.2) break; for (let u = 0; u < m; u++) y[a0 + u] += g * Math.sin(w * u) * Math.exp(-3 * u / SR2) * Math.min(1, u / 60); } }
        const FS = await analyze(y, SR2), Sy = perBar(FS, bs).P; T[10] = table((i, j) => { let v = 0; for (let q = 0; q < 16; q++) v += dot(Sy, (i * 16 + q) * 12, A.P, (j * 16 + q) * 12, 12); return v / 16; }); }
      else if (k === 8) { const t5 = await tab(5); T[8] = (i, j) => { const a = sim1(i, j), b = t5(i, j); return a == null ? null : (b == null ? a : 0.5 * a + 0.5 * b); }; }
      else T[k] = sim1;
      return T[k]; };
    /* 구간 [q0,q1)×[j0,j1) 안에서 짝짓기 DP (barMatch 와 같은 값) */
    const OPEN = 0.5, EXT = 0.03, gapS = 0.4, REST = 0.30, NEG = -1e9;
    function dp(sf, q0, q1, j0, j1) { const m = q1 - q0, w = j1 - j0; if (m < 1 || w < 1) return null; const Wd = w + 1, Mx = new Float32Array((m + 1) * Wd).fill(NEG), Gx = new Float32Array((m + 1) * Wd).fill(NEG), bM = new Uint8Array((m + 1) * Wd), bG = new Uint8Array((m + 1) * Wd);
      for (let j = 0; j <= w; j++) { Mx[j] = 0; Gx[j] = 0; }
      for (let i = 1; i <= m; i++) for (let j = 1; j <= w; j++) { let sm = sf(q0 + i - 1, j0 + j - 1); if (sm == null) sm = REST; const o = i * Wd + j, p = (i - 1) * Wd + j - 1;
        const c0 = Mx[p] + sm, c1 = Gx[p] + sm, c2 = Mx[(i - 1) * Wd + j] - gapS; if (c0 >= c1 && c0 >= c2) { Mx[o] = c0; bM[o] = 0; } else if (c1 >= c2) { Mx[o] = c1; bM[o] = 1; } else { Mx[o] = c2; bM[o] = 2; }
        const g0 = Mx[i * Wd + j - 1] - OPEN, g1 = Gx[i * Wd + j - 1] - EXT; if (g0 >= g1) { Gx[o] = g0; bG[o] = 0; } else { Gx[o] = g1; bG[o] = 1; } }
      let j = 0, best = NEG; for (let q = 1; q <= w; q++) if (Mx[m * Wd + q] > best) { best = Mx[m * Wd + q]; j = q; }
      const mp = new Int32Array(m).fill(-1); let i = m, st = 0; while (i > 0 && j > 0) { const o = i * Wd + j; if (st === 0) { const k = bM[o]; if (k === 2) { i--; continue; } mp[i - 1] = j0 + j - 1; i--; j--; st = k === 1 ? 1 : 0; } else { const k = bG[o]; j--; st = k === 1 ? 1 : 0; } }
      return mp; }
    /* 덩어리(줄·8마디)를 통째로 놓는 DP: 덩어리 안은 한 마디씩 이어지고, 덩어리 사이에서만 음원 마디를 건너뛴다 */
    function blocks(sf, q0, q1, j0, j1, cuts) { const bl = []; let a = q0; for (const c of cuts) { if (c > a && c < q1) { bl.push([a, c]); a = c; } } bl.push([a, q1]); const w = j1 - j0, nb = bl.length; if (w < 1) return null;
      const sc = bl.map(([x, y]) => { const r = new Float32Array(w).fill(NEG); for (let j = 0; j + (y - x) <= w; j++) { let v = 0; for (let q = x; q < y; q++) { const sm = sf(q, j0 + j + q - x); v += sm == null ? REST : sm; } r[j] = v; } return r; });
      const best = [], back = []; for (let b = 0; b < nb; b++) { const r = new Float32Array(w).fill(NEG), bk = new Int32Array(w).fill(-1), len0 = b ? bl[b - 1][1] - bl[b - 1][0] : 0; let run = NEG, ri = -1;
        for (let j = 0; j < w; j++) { if (!b) { if (sc[b][j] > NEG / 2) r[j] = sc[b][j]; continue; }
          /* 앞 덩어리가 끝난 자리 jp+len0 ≤ j. 바로 이어지면 값 없음, 떨어지면 OPEN + EXT×거리 */
          const jc = j - len0; let v = NEG, k = -1; if (jc >= 0 && best[b - 1][jc] > NEG / 2) { v = best[b - 1][jc]; k = jc; }
          if (jc - 1 >= 0) { const cand = best[b - 1][jc - 1] > NEG / 2 ? best[b - 1][jc - 1] - OPEN - EXT : NEG; run = run > NEG / 2 ? run - EXT : NEG; if (cand > run) { run = cand; ri = jc - 1; } if (run > v) { v = run; k = ri; } }
          if (k >= 0 && sc[b][j] > NEG / 2) { r[j] = v + sc[b][j]; bk[j] = k; } }
        best.push(r); back.push(bk); }
      let j = -1, bv = NEG; for (let q = 0; q < w; q++) if (best[nb - 1][q] > bv) { bv = best[nb - 1][q]; j = q; } if (j < 0) return null;
      const mp = new Int32Array(q1 - q0).fill(-1); for (let b = nb - 1; b >= 0 && j >= 0; b--) { for (let q = bl[b][0]; q < bl[b][1]; q++) mp[q - q0] = j0 + j + q - bl[b][0]; j = back[b][j]; }
      return mp; }
    const nearBar = t => { let lo = 0, hi = NA - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (AB[m] <= t + (AB[m + 1] - AB[m]) * 0.5) lo = m; else hi = m - 1; } return lo; };
    const lineCuts = (() => { const c = []; let a = 0; (opt.lines || []).forEach(k => { a += k; c.push(a); }); return c.length > 1 ? c : Array.from({ length: Math.ceil(n / 4) }, (_, i) => (i + 1) * 4); })();
    const cuts8 = Array.from({ length: Math.ceil(n / 8) }, (_, i) => (i + 1) * 8);
    const mono1 = mp => { if (!mp) return null; let pv = -1; for (let q = 0; q < mp.length; q++) { if (mp[q] < 0) continue; if (mp[q] <= pv) mp[q] = -1; else pv = mp[q]; } return mp; };   /* 뒤로 가는 짝은 버림 */
    /* 알고리즘 k 가 구간 [q0,q1)×[j0,j1) 에서 낸 짝 */
    async function run(k, q0, q1, j0, j1) {
      if (k === 2) { if (!opt.curPts) return null; const mp = new Int32Array(q1 - q0).fill(-1); for (let q = q0; q < q1; q++) { const j = nearBar(opt.curPts[q]); if (j >= j0 && j < j1 && Math.abs(AB[j] - opt.curPts[q]) < per * 0.5) mp[q - q0] = j; } return mono1(mp); }
      if (k === 6) { const an = (opt.anchors || []).filter(o => o.s >= bs[q0] && o.s < bs[q1]); if (an.length < 4) return null; const mp = new Int32Array(q1 - q0).fill(-1), vote = new Map();
        an.forEach(o => { let lo = q0, hi = q1 - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bs[m] <= o.s + 1e-6) lo = m; else hi = m - 1; } const fr = (o.s - bs[lo]) / (bs[lo + 1] - bs[lo]), j = nearBar(o.a - fr * per); if (j < j0 || j >= j1) return; const key = lo + ':' + j; vote.set(key, (vote.get(key) || 0) + 1); });
        const bestOf = new Map(); vote.forEach((c, key) => { const [q, j] = key.split(':').map(Number), b = bestOf.get(q); if (!b || c > b.c) bestOf.set(q, { j, c }); }); bestOf.forEach((b, q) => { mp[q - q0] = b.j; }); mono1(mp);
        /* 닻 사이는 한 마디씩 이어서(자리가 남을 때만) */ for (let q = 1; q < mp.length; q++) if (mp[q] < 0 && mp[q - 1] >= 0) { let z = q; while (z < mp.length && mp[z] < 0) z++; const nx = z < mp.length ? mp[z] : j1; if (mp[q - 1] + 1 < nx) mp[q] = mp[q - 1] + 1; }
        for (let q = mp.length - 2; q >= 0; q--) if (mp[q] < 0 && mp[q + 1] > j0 && (q === 0 || mp[q - 1] < mp[q + 1] - 1)) mp[q] = mp[q + 1] - 1; return mono1(mp); }
      if (k === 3) { const sf = await tab(3), m = q1 - q0; let bk = null, bv = NEG; for (let j = j0; j + m <= j1; j++) { let v = 0; for (let q = 0; q < m; q++) { const sm = sf(q0 + q, j + q); v += sm == null ? REST : sm; } if (v > bv) { bv = v; bk = j; } } if (bk == null) return null; const mp = new Int32Array(m); for (let q = 0; q < m; q++) mp[q] = bk + q; return mp; }
      if (k === 9) return blocks(sim1, q0, q1, j0, j1, lineCuts);
      if (k === 8) return blocks(await tab(8), q0, q1, j0, j1, cuts8);
      return dp(await tab(k), q0, q1, j0, j1); }
    const meanSim = (mp, q0, q1, off) => { let v = 0, c = 0; for (let q = q0; q < q1; q++) { if (!has[q]) continue; const j = mp[q - off]; c++; if (j >= 0) { const sm = sim1(q, j); if (sm != null) v += sm; } } return c ? v / c : 0; };
    const steps = []; let map = null, used = [];
    if (plan === 10) { /* 다수결 */ const all = []; for (let k = 1; k <= 10; k++) { let mp = null; try { mp = await run(k, 0, n, 0, NA); } catch (e) { mp = null; } if (mp) { all.push({ k, mp }); used.push(k); } }
      if (all.length < 3) return { fail: '알고리즘이 셋 미만이라 다수결을 못 해요' }; map = new Int32Array(n).fill(-1); let split = 0, cnt = 0;
      for (let q = 0; q < n; q++) { const vt = new Map(); all.forEach(o => { const j = o.mp[q]; if (j >= 0) vt.set(j, (vt.get(j) || 0) + 1); }); let bj = -1, bc = 0, bs1 = -1; vt.forEach((c, j) => { const sm = sim1(q, j) || 0; if (c > bc || (c === bc && sm > bs1)) { bc = c; bj = j; bs1 = sm; } }); if (!has[q]) { map[q] = bj; continue; } cnt++; if (bc < 3) split++; map[q] = bj; }
      steps.push({ k: 'vote', algos: all.length, split, of: cnt }); mono1(map);
      if (cnt && split > cnt * 0.3) return { fail: '알고리즘들의 의견이 ' + split + '/' + cnt + '마디에서 갈려 다수결을 쓰지 않았어요', steps }; }
    else { const order = opt.order || SYNC_PLANS[plan] || SYNC_PLANS[1]; let k0 = 0;   /* opt.order = 시험용 */
      for (; k0 < order.length && !map; k0++) { try { map = await run(order[k0], 0, n, 0, NA); } catch (e) { map = null; } if (map) { used.push(order[k0]); steps.push({ k: order[k0], base: 1, sim: Math.round(meanSim(map, 0, n, 0) * 1000) / 1000 }); } }
      if (!map) return null;
      for (; k0 < order.length; k0++) { const k = order[k0]; let did = 0, runsN = 0;
        /* 뼈대 전체를 믿기 어려우면(평균 0.5 미만) 이 알고리즘으로 곡 전체를 다시 — 0.04 넘게 좋아질 때만 바꿈 */
        { const all0 = meanSim(map, 0, n, 0); if (all0 < 0.5) { let alt = null; try { alt = await run(k, 0, n, 0, NA); } catch (e) { alt = null; } if (alt) { const nw = meanSim(alt, 0, n, 0); if (!used.includes(k)) used.push(k); if (nw >= all0 + 0.04) { map = alt; steps.push({ k, from: 1, to: n, old: Math.round(all0 * 1000) / 1000, new: Math.round(nw * 1000) / 1000, whole: 1 }); continue; } } } }
        for (let q = 0; q < n; q++) { const low = x => has[x] && (map[x] < 0 || (sim1(x, map[x]) || 0) < 0.5); if (!low(q)) continue; let z = q; while (z < n && (low(z) || !has[z])) z++; const a = q, b = z; q = z; if (b - a < 3) continue; runsN++;
          const q0 = Math.max(0, a - 1), q1 = Math.min(n, b + 1); let jLo = 0, jHi = NA; for (let x = q0 - 1; x >= 0; x--) if (map[x] >= 0) { jLo = map[x] + 1; break; } for (let x = q1; x < n; x++) if (map[x] >= 0) { jHi = map[x]; break; }
          let alt = null; try { alt = await run(k, q0, q1, jLo, jHi); } catch (e) { alt = null; } if (!alt) continue;
          const old = meanSim(map, q0, q1, 0), nw = meanSim(alt, q0, q1, q0); if (nw >= old + 0.04) { for (let x = q0; x < q1; x++) map[x] = alt[x - q0]; did++; steps.push({ k, from: q0 + 1, to: q1, old: Math.round(old * 1000) / 1000, new: Math.round(nw * 1000) / 1000 }); } }
        if (runsN && !used.includes(k)) used.push(k); if (!did && runsN) steps.push({ k, tried: runsN, changed: 0 }); } }
    /* 약한 조각 붙이기 · 마디 시각 (barMatch 와 같음) */
    { const runs = []; for (let q = 0; q < n; q++) { if (map[q] < 0) continue; const off = map[q] - q, r = runs[runs.length - 1]; if (r && r.off === off) r.b = q; else runs.push({ a: q, b: q, off }); }
      runs.forEach(r => { let v = 0, c = 0; for (let q = r.a; q <= r.b; q++) { const sm = sim1(q, q + r.off); if (sm != null) { v += sm; c++; } } r.sim = c ? v / c : 0; r.weak = (r.b - r.a + 1) < 6 || (c > 0 && r.sim < 0.5); });
      for (let k = 1; k < runs.length; k++) { const r = runs[k]; if (!r.weak) continue; let pv = k - 1; while (pv >= 0 && runs[pv].weak && runs[pv].moved == null) pv--; if (pv < 0) continue; const off = runs[pv].moved != null ? runs[pv].moved : runs[pv].off;
        let nx = k + 1; while (nx < runs.length && runs[nx].weak) nx++; const lim = nx < runs.length ? runs[nx].a + runs[nx].off : NA; if (r.b + off < lim && r.b + off < NA && r.a + off >= 0) { r.moved = off; for (let q = r.a; q <= r.b; q++) map[q] = q + off; } }
      for (let q = 1; q < n; q++) if (map[q] < 0 && map[q - 1] >= 0) { let z = q; while (z < n && map[z] < 0) z++; const nxt = z < n ? map[z] : NA; if (map[q - 1] + 1 < nxt) map[q] = map[q - 1] + 1; }
      mono1(map); }
    const segs = []; let prev = null; for (let q = 0; q < n; q++) if (map[q] >= 0) { const off = map[q] - q; if (off !== prev) { segs.push([q + 1, off]); prev = off; } }
    const pts = new Array(n + 1).fill(null); for (let q = 0; q < n; q++) if (map[q] >= 0) pts[q] = AB[map[q]];
    let last = -1; for (let q = n - 1; q >= 0; q--) if (map[q] >= 0) { last = q; break; } if (last < 0) return null; pts[last + 1] = AB[map[last] + 1];
    for (let q = last + 2; q <= n; q++) pts[q] = pts[q - 1] + per;
    let first = 0; while (pts[first] == null) first++; for (let q = first - 1; q >= 0; q--) pts[q] = pts[q + 1] - per;
    for (let q = first + 1; q <= last; q++) if (pts[q] == null) { let z = q; while (pts[z] == null) z++; const a0 = pts[q - 1], g = (pts[z] - a0) / (z - q + 1); for (let u = q; u < z; u++) pts[u] = a0 + g * (u - q + 1); q = z; }
    for (let q = 1; q <= n; q++) if (!(pts[q] > pts[q - 1] + 0.02)) pts[q] = pts[q - 1] + 0.05;
    const simNew = meanSim(map, 0, n, 0); let simCur = 0; if (opt.curPts) { const cm = new Int32Array(n); for (let q = 0; q < n; q++) cm[q] = nearBar(opt.curPts[q]); simCur = meanSim(cm, 0, n, 0); }
    return { plan, used, steps, pts: pts.map(v => Math.round(v * 1000) / 1000), simNew: Math.round(simNew * 1000) / 1000, simCur: Math.round(simCur * 1000) / 1000, segs, per, NA, map: Array.from(map), AB, sims: Array.from(map).map((jj, q) => { const v = jj >= 0 ? sim1(q, jj) : null; return v == null ? 0 : v; }) };
  }
  // 새 싱크에만 적용한다. 음원·악보를 바꾸지 않고, 두 마디가 공유하는 경계만 옮긴다.
  function barNotes(notes, edges) {
    const rows=edges.slice(1).map(()=>[]);
    for (const note of notes) {
      if (!(note.p>0) || !Number.isFinite(note.t) || note.t<edges[0] || note.t>=edges.at(-1)) continue;
      let lo=0,hi=rows.length;
      while (hi-lo>1) { const k=(lo+hi)>>1; if (edges[k]<=note.t) lo=k; else hi=k; }
      const span=edges[lo+1]-edges[lo];
      rows[lo].push({f:(note.t-edges[lo])/span,p:Math.round(note.p),len:Math.min(2,(note.d||.09)/span)});
    }
    return rows.map(a=>a.sort((x,y)=>x.f-y.f || x.p-y.p));
  }
  function nearPulse(on,t) {
    const k=Math.round(t*100)-1;
    let best=0;
    for(let j=-3;j<=3;j++) best=Math.max(best,Math.min(1,on[k+j]||0)*(1-.13*Math.abs(j)));
    return best;
  }
  function closest(a,t) {
    let l=0,r=a.length;
    while(l<r){ const k=(l+r)>>1; if (a[k]<t) l=k+1; else r=k; }
    return Math.min(Math.abs((a[l]??Infinity)-t),Math.abs((a[l-1]??Infinity)-t));
  }
  // 짧은 창의 주파수별 에너지를 저장해 후보마다 긴 음원을 다시 분석하지 않는다.
  // 위상이 다른 연주도 비교할 수 있도록 파형의 부호 대신 스펙트럼을 대조한다.
  function spectrumAt(mono,sr,bass) {
    const n=256, hz=bass?1600:3200, frames=new Map(), re=new Float32Array(n), im=new Float32Array(n);
    const hann=Float32Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(n-1)));
    return t=>{
      const k=Math.round(t*50);
      if (frames.has(k)) return frames.get(k);
      const bins=new Float32Array(n/2);
      for(let j=0;j<n;j++) {
        const at=k/50+(j-n/2)/hz;
        const start=Math.max(0,Math.round(at*sr)), end=Math.min(mono.length,Math.round((at+1/hz)*sr));
        let y=0; for(let m=start;m<end;m++) y+=mono[m];
        re[j]=end>start ? hann[j]*y/(end-start) : 0;
      }
      im.fill(0); fft(re,im);
      let norm=0;
      for(let j=3;j<bins.length;j++) {
        const power=re[j]*re[j]+im[j]*im[j];
        bins[j]=Math.sqrt(power); norm+=power;
      }
      if (norm>1e-7) {norm=Math.sqrt(norm);for(let j=3;j<bins.length;j++) bins[j]/=norm;}
      else bins.fill(0);
      if (frames.size>1500) frames.clear();
      frames.set(k,bins);
      return bins;
    };
  }
  // 실제 재생에 섞지 않는 저음 기준 파형. 붙임줄은 악보에서 이미 합친 길이를 쓴다.
  function bassReference(row,duration) {
    const sr=1600, wave=new Float32Array(Math.ceil(sr*duration));
    for(const nt of row) {
      if(nt.p<20 || nt.p>74) continue;
      const w=2*Math.PI*440*Math.pow(2,(nt.p-69)/12)/sr, a=Math.round(nt.f*wave.length);
      const count=Math.min(wave.length-a,Math.round(nt.len*wave.length));
      for(let j=0;j<count;j++) {
        const gain=Math.min(1,j/8,(count-j)/18)*Math.exp(-j/sr*2.6);
        wave[a+j]+=gain*(Math.sin(w*j)+.43*Math.sin(2*w*j)+.19*Math.sin(3*w*j));
      }
    }
    const at=spectrumAt(wave,sr,true);
    return row.slice(0,12).filter(n=>n.len*duration>.055 && n.f<.98).map(n=>{
      const f=Math.min(.99,n.f+Math.min(.08/duration,n.len*.45));
      return { f, spectrum:at(f*duration) };
    }).filter(x=>x.spectrum.some(v=>v>0));
  }
  function dotSpectrum(a,b) { let v=0; for(let j=3;j<a.length;j++) v+=a[j]*b[j]; return v; }

  async function reviewBars({points,edges,notes,beats,written=[],head=0,mono,sr,on,drums,bass,bassNotes,downs,guide,tol=.4,active}) {
    const n=edges.length-1;
    if (n<2 || !on?.length || !mono?.length || points.length!==n+1 ||
        !edges.every((v,i)=>Number.isFinite(v) && (!i || v>edges[i-1])) ||
        !points.every((v,i)=>Number.isFinite(v) && (!i || v>points[i-1]))) return null;
    const F=points.slice(), rows=barNotes(notes,edges), repeats=new Map(), refs=new Map();
    const sound=spectrumAt(mono,sr,false), low=bass && spectrumAt(bass.samples,bass.sr,true);
    const bassRows=low ? barNotes(bassNotes,edges) : null;
    const q=edges.slice(1).map((t,i)=>t-edges[i]);
    const valid=(i,d)=>d>=q[i]/(1+tol)-1e-5 && d<=q[i]/(1-tol)+1e-5;
    const bar=rows.map((row,i)=>{
      // 화음을 한 번의 발음으로 센다. 같은 음이라도 길이·박자표가 다르면 반복으로 쓰지 않는다.
      const hits=row.filter((u,j)=>!j || u.f-row[j-1].f>.006).slice(0,24);
      const sig=beats[i]+'|'+row.map(u=>[u.p,Math.round(u.f*96),Math.round(u.len*96)].join('/')).join(',');
      const d=F[i+1]-F[i];
      const fit=hits.reduce((s,u)=>s+nearPulse(on,F[i]+u.f*d),0)/Math.max(1,hits.length);
      const group={hits,sig,fit,d};
      if (hits.length>=3 && fit>=.45 && valid(i,d)) {
        const best=repeats.get(sig);
        if(!best || fit>best.fit) repeats.set(sig,{i,fit,d});
      }
      return group;
    });
    const scores=bar.filter(b=>b.hits.length>=2).map(b=>b.fit).sort((a,b)=>a-b);
    const weak=Math.max(.20,Math.min(.46,(scores[scores.length>>1]||.45)*.7));
    const median=a=>{ a.sort((x,y)=>x-y);return a[a.length>>1]; };
    const check=bar.map((b,i)=>{
      const neighbors=[];
      for(let j=Math.max(0,i-3);j<=Math.min(n-1,i+3);j++)
        if(j!==i && valid(j,bar[j].d)) neighbors.push(bar[j].d/q[j]);
      const ratio=b.d/q[i], ref=median(neighbors)||ratio;
      const repeat=repeats.get(b.sig);
      const suspect=(written.includes(i) || !valid(i,b.d) || (neighbors.length>=2 && Math.abs(Math.log(ratio/ref))>.19));
      const lowFit=b.hits.length>=2 && (b.fit<weak || repeat && repeat.fit>b.fit+.25);
      const offset=Number.isFinite(guide?.[i]) && Math.abs(guide[i]-F[i])>.06 && Math.abs(guide[i]-F[i])<.48;
      const mismatched=drums && beats[i] && nearPulse(drums,F[i])<.16 && b.fit<.46;
      return {i,suspect,lowFit,offset,mismatched,ref};
    });
    // 같은 길이로 환산한 반복 마디의 실제 강세 위치를 가져온다. 나란한 두 음의 음높이만으로 복사하지 않는다.
    const pulses=(i,t,d)=>{
      const bins=new Float32Array(32);
      let norm=0;
      for(let j=0;j<bins.length;j++) { const v=nearPulse(on,t+d*j/bins.length); bins[j]=v;norm+=v*v; }
      if(norm<.15)return null;
      norm=Math.sqrt(norm);
      for(let j=0;j<bins.length;j++)bins[j]/=norm;
      return bins;
    };
    const byBar=(i,t,d)=>{
      const x=bar[i], a=x.hits, result={};
      if (a.length) {
        result.onset=a.reduce((v,u)=>v+nearPulse(on,t+u.f*d),0)/a.length;
        let pitches=0,count=0;
        for(const nt of rows[i].slice(0,16)){
          const k=Math.round(440*Math.pow(2,(nt.p-69)/12)*256/3200);
          if(k<4 || k>125)continue;
          const at=t+nt.f*d, spec=sound(at+Math.min(.06,nt.len*d*.45)), prev=sound(at-.05);
          const energy=s=>Math.min(1,Math.hypot(s[k],s[k-1],s[k+1])*1.5);
          pitches+=Math.max(0,energy(spec)-.65*energy(prev)); count++;
        }
        if(count)result.pitch=pitches/count;
      }
      const b=beats[i];
      if(drums && b>0 && b<=12) {
        let pulse=nearPulse(drums,t);
        for(let j=0;j<b;j++)pulse+=nearPulse(drums,t+d*j/b);
        result.drums=pulse/(b+1);
      }
      const twin=repeats.get(x.sig);
      if(twin && twin.i!==i && twin.fit>x.fit+.12) {
        if(!twin.shape)twin.shape=pulses(twin.i,points[twin.i],twin.d);
        const cur=pulses(i,t,d);
        if(cur && twin.shape) result.repeat=cur.reduce((v,u,j)=>v+u*twin.shape[j],0);
      }
      if (low && bassRows[i].length && q[i]<16) {
        if (!refs.has(i))refs.set(i,bassReference(bassRows[i],q[i]));
        const template=refs.get(i);
        if(template.length) result.bass=template.reduce((v,p)=>v+dotSpectrum(p.spectrum,low(t+p.f*d)),0)/template.length;
      }
      return result;
    };
    const weights={onset:1,pitch:.8,drums:1,repeat:.85,bass:1.15,down:.7,part:1.25};
    const review=[], moved=[];
    // 양끝은 보존하고, 움직인 경계와 이웃한 경계는 같은 회차에서 다시 움직이지 않는다.
    const pending=new Set();
    for(const c of check) if(c.suspect || c.lowFit || c.offset || c.mismatched){
      pending.add(c.i); pending.add(c.i+1);
      review.push(c.i);
    }
    const candidates=[];
    let lastYield=Date.now();
    for(const i of pending) {
      if(i<=head || i>=n) continue;
      if(Date.now()-lastYield>15){ await yl(); if(active && !active())return null;lastYield=Date.now(); }
      const left=F[i-1],right=F[i+1],old=F[i],span=Math.min(q[i-1],q[i]);
      if (old<0 || old>mono.length/sr || q[i-1]>16 || q[i]>16) continue;
      const bad=!valid(i-1,old-left) || !valid(i,right-old);
      const radius=Math.min(bad ? .72 : .38,span*(bad ? .44 : .24));
      const row=t=>{
        const L=byBar(i-1,left,t-left),R=byBar(i,t,right-t), value={};
        for (const k of Object.keys(weights)){
          if(L[k]!=null && R[k]!=null) value[k]=(L[k]+R[k])*.5;
          else if(L[k]!=null || R[k]!=null) value[k]=L[k]??R[k];
        }
        if(downs?.length)value.down=Math.max(0,1-closest(downs,t)/.09);
        if(guide && Number.isFinite(guide[i]) && Math.abs(guide[i]-old)<=radius+.025)
          value.part=Math.max(0,1-Math.abs(guide[i]-t)/.105);
        return {t,value};
      };
      const base=row(old), options=[];
      for(let j=-Math.floor(radius*100);j<=Math.floor(radius*100);j+=2){
        const t=Math.round((old+j*.01)*1000)/1000;
        if(Math.abs(j)<2 || t<0 || t>mono.length/sr || !valid(i-1,t-left) || !valid(i,right-t))continue;
        options.push(row(t));
      }
      if(!options.length)continue;
      const peaks={};
      for(const k of Object.keys(base.value))peaks[k]=Math.max(base.value[k],...options.map(o=>o.value[k]||0));
      let best=null;
      for(const o of options) {
        const votes=[]; let gain=0;
        for(const k of Object.keys(peaks)) {
          const v=o.value[k]||0, delta=v-base.value[k];
          gain+=weights[k]*delta;
          if(delta>=(k==='bass' || k==='pitch' || k==='repeat' ? .075 : .11) && v>=peaks[k]-.075) votes.push(k);
        }
        // 첫 박 추정과 드럼은 같은 리듬의 증거다. 같은 소리에서 만든 반복·강세도 한 표로 센다.
        const distinct=new Set(votes.map(k=>k==='down'?'drums':k==='repeat'?'onset':k));
        if(distinct.size<2 || !(votes.some(k=>['onset','pitch','bass','drums','repeat'].includes(k))))continue;
        const a=(o.t-left)/q[i-1],b=(right-o.t)/q[i];
        const cost=.14*Math.abs(o.t-old)/radius+.14*(Math.abs(Math.log(a/check[i-1].ref))+Math.abs(Math.log(b/check[i].ref)));
        const score=gain-cost;
        if(score>.14 && (!best || score>best.score))best={i,t:o.t,score,votes,was:old};
      }
      if(best)candidates.push(best);
    }
    const used=new Set();
    for(const m of candidates.sort((a,b)=>b.score-a.score)){
      if(used.has(m.i-1)||used.has(m.i+1))continue;
      F[m.i]=m.t; used.add(m.i);
      moved.push({bar:m.i+1,ms:Math.round((m.t-m.was)*1000),votes:m.votes});
    }
    return {points:F,moved,review,unresolved:check.filter(c=>c.suspect &&
      (!valid(c.i,F[c.i+1]-F[c.i]) || (!used.has(c.i) && !used.has(c.i+1)))).map(c=>c.i+1)};
  }
  /* 나중에 넣은 파트를 먼저 맞춘 마디 시각(grid)에 앉힌다. grid 는 바꾸지 않는다.
     파트의 마디 q 를 grid 마디 q+d 에 놓고, 빈 마디를 끼우면(d 증가) 또는 쉬는 마디를 빼면(d 감소) 소리와 더 닮는 자리를 찾는다. 음이 있는 마디는 버리지 않는다. */
  async function placePart(mono, sr, grid, notes, bs, full, active, fit) {
    const n = bs.length - 1, dur = mono.length / sr; let NA = grid.length - 1; while (NA > 0 && grid[NA - 1] > dur - .2) NA--;
    if (n < 4 || NA < 4 || notes.length < 8) return null;
    let lo = 127, hi = 0; for (const x of notes) { lo = Math.min(lo, x.p); hi = Math.max(hi, x.p); }
    const fLo = 440 * Math.pow(2, (lo - 1.5 - 69) / 12), fHi = 440 * Math.pow(2, (hi + 1.5 - 69) / 12);
    const dec = Math.max(1, Math.round(sr / 11025)), sr2 = sr / dec, len = Math.floor(mono.length / dec), x = new Float32Array(len);
    for (let i = 0; i < len; i++) { let a = 0; for (let k = 0; k < dec; k++) a += mono[i * dec + k]; x[i] = a / dec; }
    const W = 4096, hop = Math.round(sr2 * .0625), nf = Math.max(1, Math.floor((len - W) / hop) + 1), pcs = new Int8Array(W / 2).fill(-1), win = new Float32Array(W);
    for (let i = 0; i < W; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (W - 1));
    for (let b = 1; b < W / 2; b++) { const f = b * sr2 / W; if (f >= fLo && f <= fHi) pcs[b] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
    const re = new Float32Array(W), im = new Float32Array(W), C = new Float32Array(nf * 12);
    for (let f = 0; f < nf; f++) {
      const o = f * hop; for (let i = 0; i < W; i++) { re[i] = (x[o + i] || 0) * win[i]; im[i] = 0; } fft(re, im);
      for (let b = 1; b < W / 2; b++) if (pcs[b] >= 0) C[f * 12 + pcs[b]] += Math.sqrt(re[b] * re[b] + im[b] * im[b]);
      if (f % 100 === 99) { await yl(); if (active && !active()) return null; }
    }
    // 칸마다: 악보의 음이름이 소리에서 차지하는 몫. 소리가 거의 없는 칸은 닮지 않은 것으로 본다.
    const Q = 16, A = new Float32Array(NA * Q * 12), E = new Float32Array(NA * Q);
    for (let j = 0; j < NA; j++) for (let q = 0; q < Q; q++) {
      const at = t => Math.max(0, Math.min(nf - 1, Math.round((t * sr2 - W / 2) / hop))), step = (grid[j + 1] - grid[j]) / Q, a = at(grid[j] + step * q), b = Math.max(a + 1, at(grid[j] + step * (q + 1))), o = (j * Q + q) * 12; let l = 0;
      for (let f = a; f < b; f++) for (let k = 0; k < 12; k++) A[o + k] += C[f * 12 + k] / (b - a);
      for (let k = 0; k < 12; k++) l += A[o + k] * A[o + k]; E[j * Q + q] = Math.sqrt(l);
    }
    const level = Array.from(E).sort((a, b) => a - b)[Math.floor(E.length * .75)] * .08;
    for (let i = 0; i < E.length; i++) for (let k = 0; k < 12; k++) A[i * 12 + k] = E[i] > level && grid[Math.floor(i / Q)] >= 0 ? A[i * 12 + k] / E[i] : 0;
    const M = new Uint8Array(n * Q * 12), has = new Uint8Array(n); let bi = 0;
    for (const v of notes.slice().sort((a, b) => a.t - b.t)) {
      while (bi < n - 1 && bs[bi + 1] <= v.t + 1e-6) bi++;
      const L = bs[bi + 1] - bs[bi], a = Math.max(0, Math.min(Q - 1, Math.floor((v.t - bs[bi]) / L * Q + .01))), b = Math.max(a + 1, Math.min(Q, Math.ceil((v.t + v.d - bs[bi]) / L * Q - .01)));
      for (let q = a; q < b; q++) M[(bi * Q + q) * 12 + v.p % 12] = 1; has[bi] = 1;
    }
    const sim = (i, j) => { if (j < 0 || j >= NA) return 0; let v = 0, c = 0; for (let q = 0; q < Q; q++) { let m = 0, d = 0; const s = (i * Q + q) * 12, a = (j * Q + q) * 12; for (let k = 0; k < 12; k++) if (M[s + k]) { m++; d += A[a + k]; } if (m) { v += d / Math.sqrt(m); c++; } } return c ? v / c : 0; };
    if(fit){
      // Locate the first played phrase across the entire recording. Leading rest bars
      // describe the source layout, not the position of the instrument in this mix.
      const first=full.findIndex(Boolean),target=grid.length-1;
      if(first<0||!has.some(Boolean)||!E.some(e=>e>level&&e>0))return null;
      const phrase=[];
      for(let i=first;i<n&&phrase.length<5&&i<first+10;i++)if(has[i])phrase.push(i);
      if(!phrase.length)return null;
      function similarity(i,j){
        if(j<0||j>=NA||!has[i])return 0;
        let onset=0,count=0;
        for(let q=0;q<Q;q++){
          const a=(j*Q+q)*12,s=(i*Q+q)*12;
          let rise=0,attacks=0;
          for(let k=0;k<12;k++)if(M[s+k]&&(!q||!M[s-Q+k])){
            rise+=Math.max(0,A[a+k]-(a?A[a-12+k]:0));attacks++;
          }
          if(attacks){onset+=rise/attacks;count++;}
        }
        return sim(i,j)+.4*onset/Math.max(1,count);
      }
      const startScore=new Float64Array(NA).fill(-Infinity);
      for(let j=0;j<NA;j++){
        if(!fit(first,j))continue;
        let s=0;
        for(const i of phrase){
          const k=j+i-first;
          if(k<NA&&fit(i,k))s+=similarity(i,k)*(i===phrase[0]?2:1);
        }
        startScore[j]=s;
      }
      // Match in order. Never cut a sounding measure. Allow the performance to
      // outlast the reference score, and skip empty source measures when needed.
      const end=target+n-first,width=end+1;
      if(width*n>12000000)return null;
      const trace=new Uint8Array((n+1)*width);
      let last=new Float64Array(width).fill(-Infinity);
      for(let j=0;j<NA;j++)if(startScore[j]>0){
        last[j+1]=startScore[j]*1.6+similarity(first,j)-.002*Math.abs(j-first);
      }
      for(let i=first+1;i<n;i++){
        const row=new Float64Array(width).fill(-Infinity);
        for(let j=1;j<=Math.min(end,target+i-first);j++){
          let v=-Infinity,op=0;
          if(Number.isFinite(last[j-1])&&fit(i,j-1)){
            v=last[j-1]+similarity(i,j-1);op=1;
          }
          if(j<=target&&row[j-1]-.8>v+1e-9){v=row[j-1]-.8;op=2;}
          if(!full[i]&&last[j]-.8>v+1e-9){v=last[j]-.8;op=3;}
          row[j]=v;trace[(i+1)*width+j]=op;
        }
        last=row;
        if(i%32===0){await yl();if(active&&!active())return null;}
      }
      let finish=-1,best=-Infinity;
      for(let j=1;j<=end;j++){
        const value=last[j]-.08*Math.max(0,j-target);
        if(value>best){best=value;finish=j;}
      }
      if(finish<0)return null;
      const order=Array(Math.max(target,finish)).fill(-1);
      let j=finish;
      for(let i=n;i>first+1;){
        const op=trace[i*width+j];
        if(op===1)order[--j]=--i;
        else if(op===2)j--;
        else if(op===3)i--;
        else return null;
      }
      const anchor=j-1;
      order[anchor]=first;
      for(let k=1;k<=Math.min(first,anchor);k++)if(fit(first-k,anchor-k))order[anchor-k]=first-k;
      while(order.length>target&&!full[order.at(-1)])order.pop();
      return {order,anchor};
    }
    // d 가 바뀔 때마다 벌점: 비슷한 마디가 되풀이되는 곡에서 근거 없이 옮기지 않는다.
    const D = 24, K = D * 2 + 1, OPEN = .9, EXT = .02; let P = new Float64Array(K).fill(-1e9); const back = [];
    for (let k = D - 8; k < K; k++) P[k] = k === D ? 0 : -OPEN - EXT * Math.abs(k - D);   // 음원보다 먼저 시작하는 파트는 마이너스(8마디까지)
    for (let i = 0; i < n; i++) {
      const N = new Float64Array(K).fill(-1e9), from = new Int16Array(K).fill(-1);
      for (let k = 0; k < K; k++) {
        for (let u = 0; u < K; u++) {
          if (P[u] < -1e8) continue;
          // 직전 마디까지 u 였다. 줄이려면 바로 앞에 쉬는 마디가 그만큼 있어야 한다.
          let c = P[u];
          if (u !== k && i === 0) continue;
          if (k > u) c -= OPEN + EXT * (k - u);
          else if (k < u) { let ok = true; for (let z = 1; z <= u - k; z++) if (i - z < 0 || full[i - z]) { ok = false; break; } if (!ok) continue; c -= OPEN + EXT * (u - k); }
          if (c > N[k]) { N[k] = c; from[k] = u; }
        }
        if (N[k] > -1e8 && has[i]) N[k] += sim(i, i + k - D);
      }
      back.push(from); P = N;
    }
    let k = D; for (let u = 0; u < K; u++) if (P[u] > P[k]) k = u;
    const off = new Array(n); for (let i = n - 1; i >= 0; i--) { off[i] = k - D; k = back[i][k]; }
    let now = 0, was = 0, c = 0; for (let i = 0; i < n; i++) if (has[i]) { now += sim(i, i + off[i]); was += sim(i, i); c++; }
    return { off, has: Array.from(has), now: now / c, was: was / c, gain: now - was };
  }
  root.SyncEngines = { revision:10, placePart, reviewBars, barMatch, sync10, SYNC_PLANS, audioFeat, H };
})(typeof window !== 'undefined' ? window : globalThis);

