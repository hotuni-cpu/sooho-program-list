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
    const W = 4096, hop = Math.round(H * sr2), nf = Math.max(1, Math.floor((n2 - W) / hop) + 1);
    const win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (W - 1));
    const pc = new Int8Array(W / 2); for (let b = 0; b < W / 2; b++) { const f = b * sr2 / W; if (f < 30 || f > 2000) { pc[b] = -1; continue; } pc[b] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
    const re = new Float32Array(W), im = new Float32Array(W), C = new Float32Array(nf * 12), on = new Float32Array(nf), rms = new Float32Array(nf), prev = new Float32Array(W / 2);
    for (let f = 0; f < nf; f++) {
      const o = f * hop; let e = 0; for (let i = 0; i < W; i++) { const v = x[o + i] || 0; re[i] = v * win[i]; im[i] = 0; e += v * v; } rms[f] = Math.sqrt(e / W);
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
  root.SyncEngines = { barMatch, audioFeat, H };
})(typeof window !== 'undefined' ? window : globalThis);
