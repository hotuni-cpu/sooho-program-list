/* 악보 인식 엔진 V5 — 2026-11-30 처음부터 새로 만듦 (수호 요청: 「악보를 인식하는 엔진을 싹 다 새로 만들어」)
 *
 * 흐름
 *   1. 밝기 고르기(normalize)      얼룩진 바탕도 흰 바탕으로 편다
 *   2. 오선 찾기(findStaves)       가로로 길게 이어진 얇은 줄 4·5·6개가 같은 간격으로 놓인 곳
 *   3. 마디선(findBars)            오선 위에서 아래까지 끊김 없이 이어진 세로줄
 *   4. 잉크 지도(buildInk)         오선·마디선을 지워 글자·기호만 남긴다 (글자를 가로지르는 획은 남김)
 *   5. 잉크 덩어리(label)          서로 붙은 잉크끼리 한 덩어리로 묶는다
 *   6. 줄 위 글자(lineGlyphs)      줄마다 그 줄에 걸친 덩어리를 숫자·X 로 읽는다 (붙은 두 자리는 갈라서 읽음)
 *   7. 쉼표·머리글(TAB, 박자표)·리듬(기둥·빔·꼬리·점)·곡선(붙임줄·슬라이드)·빠르기·글자 영역
 *
 * 숫자 판정 = ① 여러 글꼴로 그린 틀과 겹쳐 보기 ② 글꼴과 무관한 모양 특징(구멍·옆트임·가로획) ③ 같은 악보 안 같은 모양끼리 뜻 모으기
 * 예전 엔진(V3·V4)은 줄 위아래 잉크를 훑어 글자 자리를 추측했는데, 처음 보는 글꼴에서 글자를 놓치거나 잘못 잘랐다(정확도 87%).
 * 결과 모양(model)은 예전과 같다: {w,h,staves[{lines,gap,top,bot,x0,x1,bars,header,rhythm}],digits,rests,ties,ornaments,texts,tempo,warnings}
 * 숫자 모양 특징 z(16x24)도 예전과 같아서 그동안 배운 모양(ScoreLearn·learned.json)을 그대로 쓴다. */
(function (root) {
'use strict';
const V = '5.0.0';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const med = a => { if (!a.length) return 0; const s = Array.from(a).sort((x, y) => x - y); return s[s.length >> 1]; };
const bw = b => b[2] - b[0] + 1, bh = b => b[3] - b[1] + 1, bcx = b => (b[0] + b[2]) / 2, bcy = b => (b[1] + b[3]) / 2;
const uni = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const hit = (a, b, p = 0) => a[0] <= b[2] + p && a[2] >= b[0] - p && a[1] <= b[3] + p && a[3] >= b[1] - p;
const xOver = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + 1;
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function gray(c) {
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = Math.round(.299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2]);
  return g;
}

/* ---------- 1. 밝기 고르기 ---------- */
function normalize(g, w, h) {
  const T = Math.max(24, Math.round(Math.min(w, h) / 20)), tw = Math.ceil(w / T), th = Math.ceil(h / T), bg = new Float32Array(tw * th), hist = new Uint32Array(256);
  let lo = 255;
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    hist.fill(0); let n = 0;
    for (let y = ty * T; y < Math.min(h, ty * T + T); y += 2) for (let x = tx * T; x < Math.min(w, tx * T + T); x += 2) { hist[g[y * w + x]]++; n++; }
    let acc = 0, v = 255; for (; v > 0; v--) { acc += hist[v]; if (acc >= n * .15) break; }
    bg[ty * tw + tx] = v; if (v < lo) lo = v;
  }
  if (lo >= 236) return g;                       // 이미 고른 흰 바탕
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + .5) / T - .5, 0, th - 1), y0 = Math.floor(fy), y1 = Math.min(th - 1, y0 + 1), dy = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = clamp((x + .5) / T - .5, 0, tw - 1), x0 = Math.floor(fx), x1 = Math.min(tw - 1, x0 + 1), dx = fx - x0;
      const b = (1 - dy) * ((1 - dx) * bg[y0 * tw + x0] + dx * bg[y0 * tw + x1]) + dy * ((1 - dx) * bg[y1 * tw + x0] + dx * bg[y1 * tw + x1]);
      out[y * w + x] = Math.min(255, Math.round(g[y * w + x] * 255 / Math.max(70, b)));
    }
  }
  return out;
}

/* ---------- 2. 오선 찾기 ---------- */
function findStaves(g, w, h) {
  // 행마다: 길게 이어진 어두운 가로줄 길이의 합 (글자·기호의 짧은 획은 세지 않음)
  const minRun = Math.max(8, Math.round(w * .008)), frac = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    const o = y * w; let run = 0, sum = 0;
    for (let x = 0; x <= w; x++) { if (x < w && g[o + x] < 205) run++; else { if (run >= minRun) sum += run; run = 0; } }
    frac[y] = sum / w;
  }
  const peaks = [];
  for (let y = 0; y < h;) {
    if (frac[y] > .27) { const a = y; let p = 0; while (y < h && frac[y] > .27) { if (frac[y] > p) p = frac[y]; y++; } peaks.push({ y: (a + y - 1) / 2, a, b: y - 1, p }); }
    else y++;
  }
  // 같은 간격으로 놓인 줄 4~6개
  const cand = [];
  for (let i = 0; i < peaks.length; i++) for (let j = i + 1; j < peaks.length; j++) {
    const d = peaks[j].y - peaks[i].y; if (d < 5) continue; if (d > Math.min(110, h / 2)) break;
    const seq = [peaks[i], peaks[j]];
    for (let n = 2; n < 6; n++) {
      const target = peaks[i].y + n * d, p = peaks.find(q => Math.abs(q.y - target) <= Math.max(1.6, d * .16) && q.y > seq[seq.length - 1].y);
      if (!p) break; seq.push(p);
    }
    if (seq.length < 4) continue;
    const th = seq.map(q => q.b - q.a + 1), mt = med(th);
    if (Math.max(...th) > mt * 2.5 + 1 || mt > d * .34) continue;          // 굵기가 들쭉날쭉하거나 너무 굵으면 오선이 아님(빔 등)
    cand.push({ lines: seq, gap: med(seq.slice(1).map((q, k) => q.y - seq[k].y)), score: seq.length + seq.reduce((s, q) => s + q.p, 0) / 3 });
  }
  const out = [];
  cand.sort((a, b) => b.score - a.score).forEach(s => {
    const top = s.lines[0].y, bot = s.lines[s.lines.length - 1].y;
    if (out.some(q => top <= q.bot + s.gap * .5 && bot >= q.top - s.gap * .5)) return;
    // 가로 범위: 줄의 65% 이상이 지나가는 열. 숫자 때문에 끊긴 곳은 이어 붙인다
    const on = new Uint8Array(w), need = Math.ceil(s.lines.length * .65);
    for (let x = 0; x < w; x++) { let n = 0; for (const l of s.lines) { for (let y = l.a; y <= l.b; y++) if (g[y * w + x] < 205) { n++; break; } } if (n >= need) on[x] = 1; }
    let best = null, a = -1, last = -1, cnt = 0;
    for (let x = 0; x <= w; x++) {
      if (x < w && on[x]) { if (a < 0) { a = x; cnt = 0; } last = x; cnt++; }
      else if (a >= 0 && (x === w || x - last > s.gap * 6)) { if (!best || cnt > best.cnt) best = { a, b: last, cnt }; a = -1; }
    }
    if (!best || best.cnt < w * .2) return;
    out.push({ lines: s.lines.map(l => ({ y: l.y, a: l.a, b: l.b })), gap: s.gap, top, bot, x0: best.a, x1: best.b, thick: med(s.lines.map(l => l.b - l.a + 1)), bars: [] });
  });
  out.sort((a, b) => a.top - b.top);
  // 위아래 이웃 오선과의 가운데까지가 이 오선의 구역
  out.forEach((s, i) => {
    const p = out[i - 1], n = out[i + 1];
    s.zTop = Math.max(0, s.top - s.gap * 8, p ? (p.bot + s.top) / 2 : 0);
    s.zBot = Math.min(h - 1, s.bot + s.gap * 8, n ? (s.bot + n.top) / 2 : h - 1);
  });
  return out;
}

/* ---------- 3. 마디선 ---------- */
function findBars(g, w, h, s) {
  const G = s.gap, y0 = Math.round(s.top), y1 = Math.round(s.bot), H = y1 - y0 + 1, col = new Uint8Array(w);
  // 줄과 줄 사이 한가운데(숫자는 여기가 비어 있다)까지 끊김 없이 잉크가 있어야 마디선
  const mids = s.lines.slice(1).map((l, i) => Math.round((l.y + s.lines[i].y) / 2));
  for (let x = Math.max(0, s.x0 - 2); x <= Math.min(w - 1, s.x1 + 2); x++) {
    let ok = true;
    for (const my of mids) { if (g[my * w + x] >= 175 && g[(my - 1) * w + x] >= 175 && g[(my + 1) * w + x] >= 175) { ok = false; break; } }
    if (!ok) continue;
    let n = 0; for (let y = y0; y <= y1; y++) if (g[y * w + x] < 175) n++;
    if (n >= H * .86) col[x] = 1;
  }
  const runs = [];
  for (let x = 0, a = -1; x <= w; x++) { if (x < w && col[x]) { if (a < 0) a = x; } else if (a >= 0) { if (x - a <= G * .8) runs.push([a, x - 1]); a = -1; } }
  s.barRuns = runs; s.bars = runs.map(r => (r[0] + r[1]) / 2);
}

/* ---------- 4. 잉크 지도: 오선·마디선 지우기 ---------- */
function buildInk(g, w, h, tabs) {
  const ink = new Uint8Array(w * h), gone = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) if (g[i] < 185) ink[i] = 1;
  for (const s of tabs) {
    const lim = Math.max(1, Math.round(s.gap * .06)), xa = Math.max(1, s.x0 - 3), xb = Math.min(w - 2, s.x1 + 3);
    for (const l of s.lines) {
      const a = l.a, b = l.b;
      for (let x = xa; x <= xb; x++) {
        let on = 0; for (let y = a; y <= b; y++) if (ink[y * w + x]) { on = 1; break; }
        if (!on) continue;
        let up = 0, dn = 0;
        while (up <= lim && a - 1 - up >= 0 && ink[(a - 1 - up) * w + x]) up++;
        while (dn <= lim && b + 1 + dn < h && ink[(b + 1 + dn) * w + x]) dn++;
        if (up + dn <= lim) for (let y = a - up; y <= b + dn; y++) { ink[y * w + x] = 0; gone[y * w + x] = 1; }   // 줄만 있는 자리
      }
      // 비스듬한 얇은 획(쉼표 꼬리·슬라이드)이 줄에서 끊기지 않게: 지운 자리 바로 위아래에 잉크가 있으면 되살린다
      if (a > 0 && b < h - 1) for (let x = xa; x <= xb; x++) {
        if (!gone[a * w + x]) continue;
        const u = (a - 1) * w + x, d = (b + 1) * w + x;
        if ((ink[u - 1] || ink[u] || ink[u + 1]) && (ink[d - 1] || ink[d] || ink[d + 1])) for (let y = a; y <= b; y++) { ink[y * w + x] = 1; gone[y * w + x] = 0; }
      }
    }
    for (const r of s.barRuns) for (let x = Math.max(0, r[0] - 1); x <= Math.min(w - 1, r[1] + 1); x++)
      for (let y = Math.max(0, Math.round(s.top) - 2); y <= Math.min(h - 1, Math.round(s.bot) + 2); y++) { if (ink[y * w + x]) { ink[y * w + x] = 0; gone[y * w + x] = 1; } }
  }
  return { ink, gone };
}

/* ---------- 5. 잉크 덩어리 (서로 붙은 잉크, 대각선 포함) ---------- */
function label(ink, w, h, x0, y0, x1, y1, skip) {
  // 네모 [x0..x1]x[y0..y1] 안에서만 묶는다. skip(i) 가 참인 잉크는 없는 것으로 본다. 결과 lab 은 네모 크기
  x0 = x0 == null ? 0 : x0; y0 = y0 == null ? 0 : y0; x1 = x1 == null ? w - 1 : x1; y1 = y1 == null ? h - 1 : y1;
  const W = x1 - x0 + 1, H = y1 - y0 + 1, lab = new Int32Array(W * H), par = [0];
  const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const join = (r, q) => { if (!q) return r; q = find(q); if (!r) return q; if (q === r) return r; if (q < r) { par[r] = q; return q; } par[q] = r; return r; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gi = (y + y0) * w + x + x0;
    if (!ink[gi] || (skip && skip(gi))) continue;
    const i = y * W + x; let r = 0;
    if (x > 0) r = join(r, lab[i - 1]);
    if (y > 0) { r = join(r, lab[i - W]); if (x > 0) r = join(r, lab[i - W - 1]); if (x < W - 1) r = join(r, lab[i - W + 1]); }
    if (!r) { r = par.length; par.push(r); }
    lab[i] = r;
  }
  const map = new Int32Array(par.length), comps = [null];
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    if (!lab[i]) continue;
    const r = find(lab[i]); let id = map[r];
    if (!id) { id = comps.length; map[r] = id; comps.push({ id, box: [x + x0, y + y0, x + x0, y + y0], n: 0 }); }
    lab[i] = id; const c = comps[id], b = c.box; c.n++;
    if (x + x0 < b[0]) b[0] = x + x0; if (x + x0 > b[2]) b[2] = x + x0; if (y + y0 > b[3]) b[3] = y + y0;
  }
  return { lab, comps, x0, y0, w: W, h: H };
}
const labAt = (R, x, y) => (x < R.x0 || y < R.y0 || x >= R.x0 + R.w || y >= R.y0 + R.h) ? 0 : R.lab[(y - R.y0) * R.w + x - R.x0];

/* ---------- 모양 특징 ---------- */
function resample(p, C, Rr) {
  const z = new Float32Array(C * Rr), a = p.a, w = p.w, h = p.h;
  for (let y = 0; y < Rr; y++) for (let x = 0; x < C; x++) {
    const fx = (x + .5) * w / C - .5, fy = (y + .5) * h / Rr - .5, ix = Math.floor(fx), iy = Math.floor(fy), dx = fx - ix, dy = fy - iy;
    const at = (xx, yy) => a[clamp(yy, 0, h - 1) * w + clamp(xx, 0, w - 1)];
    z[y * C + x] = (1 - dx) * (1 - dy) * at(ix, iy) + dx * (1 - dy) * at(ix + 1, iy) + (1 - dx) * dy * at(ix, iy + 1) + dx * dy * at(ix + 1, iy + 1);
  }
  return z;
}
/** 16x24 모양 특징 (예전 엔진과 같은 형식 — 배운 모양과 견줄 수 있다) */
function feature(a, w, h) { return resample({ a, w, h }, 16, 24); }
function crop(g, w, h, b) {
  const x0 = b[0], y0 = b[1], ww = b[2] - x0 + 1, hh = b[3] - y0 + 1, a = new Float32Array(ww * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) a[y * ww + x] = 1 - (g[clamp(y + y0, 0, h - 1) * w + clamp(x + x0, 0, w - 1)] || 0) / 255;
  return { a, w: ww, h: hh };
}
/* 글꼴과 무관한 모양 특징 15개: 구멍 수·위치·넓이, 왼쪽/오른쪽에서 파고든 깊이(위·가운데·아래 띠), 위/아래에서 파고든 깊이, 위/아래 가로획 폭, 가로세로 비율 */
const TW = [3, 1.5, 1, 1, 1, 1, 1, .7, .7, .5, .5, 1, .8, .8, 1.6];
function topo(p) {
  const C = 20, R = 30, f = resample(p, C, R), m = new Uint8Array(C * R); let mx = 0;
  for (let i = 0; i < f.length; i++) if (f[i] > mx) mx = f[i];
  for (let i = 0; i < m.length; i++) m[i] = f[i] >= mx * .45 ? 1 : 0;
  const seen = new Uint8Array(C * R), st = [];
  for (let x = 0; x < C; x++) st.push(x, (R - 1) * C + x);
  for (let y = 0; y < R; y++) st.push(y * C, y * C + C - 1);
  while (st.length) { const i = st.pop(); if (seen[i] || m[i]) continue; seen[i] = 1; const x = i % C, y = (i - x) / C; if (x > 0) st.push(i - 1); if (x < C - 1) st.push(i + 1); if (y > 0) st.push(i - C); if (y < R - 1) st.push(i + C); }
  const holes = [];
  for (let i = 0; i < C * R; i++) {
    if (m[i] || seen[i]) continue;
    let n = 0, sy = 0; const q = [i]; seen[i] = 1;
    while (q.length) { const k = q.pop(); n++; const x = k % C, y = (k - x) / C; sy += y; for (const j of [x > 0 ? k - 1 : -1, x < C - 1 ? k + 1 : -1, y > 0 ? k - C : -1, y < R - 1 ? k + C : -1]) if (j >= 0 && !m[j] && !seen[j]) { seen[j] = 1; q.push(j); } }
    if (n >= 5) holes.push({ n, cy: sy / n / R });
  }
  holes.sort((a, b) => b.n - a.n);
  const nh = holes.length, ha = holes.reduce((s, q) => s + q.n, 0) / (C * R);
  const lead = (r, left) => { let n = 0; if (left) { while (n < C && !m[r * C + n]) n++; } else { while (n < C && !m[r * C + C - 1 - n]) n++; } return n / C; };
  const band = (a, b, left) => { let v = 0; for (let r = Math.floor(R * a); r < Math.floor(R * b); r++) v = Math.max(v, lead(r, left)); return v; };
  const vlead = (c, top) => { let n = 0; if (top) { while (n < R && !m[n * C + c]) n++; } else { while (n < R && !m[(R - 1 - n) * C + c]) n++; } return n / R; };
  const vband = top => { let v = 0; for (let c = Math.floor(C * .35); c < Math.floor(C * .65); c++) v = Math.max(v, vlead(c, top)); return v; };
  const bar = (a, b) => { let n = 0; for (let c = 0; c < C; c++) { let on = 0; for (let r = Math.floor(R * a); r < Math.floor(R * b); r++) if (m[r * C + c]) on = 1; n += on; } return n / C; };
  return [Math.min(nh, 2) / 2, nh ? holes[0].cy : .5, Math.min(1, ha * 5), band(.2, .45, 1), band(.55, .8, 1), band(.2, .45, 0), band(.55, .8, 0), vband(1), vband(0), bar(0, .14), bar(.86, 1), nh > 1 ? holes[1].cy : .5, band(.4, .6, 1), band(.4, .6, 0), Math.min(1.2, p.w / p.h)];
}
const tdist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = (a[i] - b[i]) * TW[i]; s += d * d; } return Math.sqrt(s); };
function unit(z) { let s = 0; for (let i = 0; i < z.length; i++) s += z[i] * z[i]; s = Math.sqrt(s) || 1; const u = new Float32Array(z.length); for (let i = 0; i < z.length; i++) u[i] = z[i] / s; return u; }
function similarity(a, b) { if (!a || !b || a.length !== b.length) return 0; let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / (Math.sqrt(aa * bb) || 1); }

/* ---------- 틀(여러 글꼴로 그린 글자) ---------- */
// 쉼표 모양: Noto Music (Google, SIL Open Font License 1.1) 의 외곽선
const musicPaths = {
  qrest: { d: 'M147 878 307 683Q257 624 230.0 581.0Q203 538 203 494Q203 457 227.0 416.5Q251 376 303 314L287 292Q243 320 205 320Q177 320 163.0 301.5Q149 283 149 257Q149 225 162.5 196.5Q176 168 199 142L186 123Q117 173 84.0 214.0Q51 255 51 303Q51 346 78.0 366.0Q105 386 143 386Q173 386 221 363V365L67 570Q168 659 168 736Q168 797 104 878Z', b: [51, 123, 307, 878] },
  erest: { d: 'M155 269 251 609Q230 590 203.5 582.0Q177 574 151 574Q108 574 79.0 597.0Q50 620 50 663Q50 691 70.0 710.5Q90 730 121 730Q150 730 168.5 711.5Q187 693 187 662Q187 640 177 623Q177 617 189 617Q244 617 294 703H312L191 269Z', b: [50, 269, 312, 730] },
  srest: { d: 'M155 147 251 487Q230 468 203.5 460.0Q177 452 151 452Q108 452 79.0 475.0Q50 498 50 541Q50 569 69.5 588.5Q89 608 121 608Q150 608 168.5 589.5Q187 571 187 540Q187 518 177 501Q177 495 189 495Q230 495 267 541L319 731Q298 712 271.5 704.0Q245 696 219 696Q176 696 147.0 719.0Q118 742 118 785Q118 813 138.0 832.5Q158 852 189 852Q219 852 237.0 833.0Q255 814 255 784Q255 774 252.0 763.5Q249 753 245 745Q245 739 257 739Q312 739 362 825H380L191 147Z', b: [50, 147, 380, 852] }
};
const FONTS = ['Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Tahoma', 'Courier New', 'Trebuchet MS', 'sans-serif', 'serif', 'monospace'];
let tcache = null;
function buildTemplates() {
  if (tcache) return tcache;
  const S = 110, c = canvas(S, S), x = c.getContext('2d', { willReadFrequently: true }), sets = { digit: [], letter: [], rest: [], chord: [] };
  function grab() {
    const a = gray(c); let l = S, r = -1, t = S, b = -1;
    for (let y = 0; y < S; y++) for (let i = 0; i < S; i++) if (a[y * S + i] < 200) { if (i < l) l = i; if (i > r) r = i; if (y < t) t = y; if (y > b) b = y; }
    if (r < l) return null;
    const p = crop(a, S, S, [l, t, r, b]); return { ratio: p.w / p.h, z: unit(feature(p.a, p.w, p.h)), d: topo(p) };
  }
  function add(set, label, draw) {
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.fillStyle = '#000'; draw();
    const t = grab(); if (!t) return; t.label = label;
    if (sets[set].some(q => q.label === label && similarity(q.z, t.z) > .9985)) return;   // 같은 글꼴로 바뀌어 그려진 것은 한 번만
    sets[set].push(t);
  }
  const ch = (s, font, weight) => () => { x.font = weight + ' 64px ' + font; x.textBaseline = 'alphabetic'; x.fillText(s, 20, 82); };
  for (const font of FONTS) for (const weight of [400, 700, 900]) {
    for (let n = 0; n < 10; n++) add('digit', String(n), ch(String(n), font, weight));
    for (const s of ['X', 'x']) add('digit', 'X', ch(s, font, weight));
    for (const s of ['(', ')']) add('digit', '(', ch(s, font, weight));
    for (const s of ['T', 'A', 'B']) add('letter', s, ch(s, font, weight));
  }
  for (const font of ['Times New Roman', 'Arial', 'Georgia', 'serif', 'sans-serif']) for (const weight of [400, 700])
    for (const s of 'ABCDEFGmMajdisu#b79654321023/+-♯♭') add('chord', s === '♯' ? '#' : s === '♭' ? 'b' : s, ch(s, font, weight));
  for (const lab of ['qrest', 'erest', 'srest']) {
    const p = musicPaths[lab], b = p.b, gw = 80 * (b[2] - b[0]) / (b[3] - b[1]);
    add('rest', lab, () => { x.save(); x.translate(25, 10 + 80); x.scale(gw / (b[2] - b[0]), -80 / (b[3] - b[1])); x.translate(-b[0], -b[1]); x.fill(new Path2D(p.d)); x.restore(); });
  }
  // 손으로 그린 듯한 단순한 8분쉼표·4분쉼표(일부 악보 프로그램)
  add('rest', 'erest', () => { x.save(); x.translate(25, 10); x.scale(45, 80); x.beginPath(); x.ellipse(.25, .19, .19, .12, 0, 0, Math.PI * 2); x.fill(); x.lineWidth = .11; x.lineCap = 'round'; x.strokeStyle = '#000'; x.beginPath(); x.moveTo(.22, .28); x.quadraticCurveTo(.58, .39, .85, .12); x.lineTo(.40, .96); x.stroke(); x.restore(); });
  add('rest', 'qrest', () => { x.save(); x.translate(30, 10); x.scale(34, 80); x.beginPath(); x.moveTo(.32, .02); x.lineTo(.85, .30); x.lineTo(.54, .47); x.lineTo(.84, .70); x.lineTo(.60, .75); x.lineTo(.15, .46); x.lineTo(.44, .29); x.lineTo(.24, .08); x.closePath(); x.fill(); x.lineWidth = .105; x.lineCap = 'round'; x.strokeStyle = '#000'; x.beginPath(); x.moveTo(.72, .72); x.bezierCurveTo(.20, .62, .12, .86, .56, .97); x.stroke(); x.restore(); });
  return tcache = sets;
}
/** 예전 이름 그대로: 숫자·X·쉼표 틀 목록 [{label, ratio, z}] */
function templates() { const s = buildTemplates(); return s.digit.filter(t => t.label !== '(').concat(s.rest); }

/** 잘라 낸 글자 p={a,w,h} 를 틀 묶음 set 과 견준다. px = 글자의 실제 높이(픽셀) — 작으면 모양 특징을 덜 믿는다.
 *  결과 {label, score, margin, sv:{라벨:점수}, z} */
function classify(p, set, px) {
  if (typeof set === 'string') set = buildTemplates()[set];
  const z = feature(p.a, p.w, p.h), u = unit(z), ratio = p.w / p.h, T = {}, D = {};
  const rel = clamp(((px || p.h) - 9) / 10, 0, 1), d = rel > 0 ? topo(p) : null;
  for (const t of set) {
    let s = 0; const tz = t.z; for (let i = 0; i < 384; i++) s += u[i] * tz[i];
    s -= .16 * Math.abs(Math.log(ratio / t.ratio));
    if (!(T[t.label] >= s)) T[t.label] = s;
    if (d) { const dd = tdist(d, t.d); if (!(D[t.label] <= dd)) D[t.label] = dd; }
  }
  let dmin = 1e9; if (d) for (const k in D) if (D[k] < dmin) dmin = D[k];
  let best = null, bs = -1e9, second = -1e9; const sv = {};
  for (const k in T) { const s = T[k] - (d ? .15 * rel * (D[k] - dmin) : 0); sv[k] = s; if (s > bs) { second = bs; bs = s; best = k; } else if (s > second) second = s; }
  return { label: best, score: clamp(bs, 0, 1), margin: second > -1e8 ? bs - second : bs, sv, z };
}

/* ---------- 6. 줄 위 글자: 숫자·X ---------- */
function blobCrop(ctx, bl, box) {
  // 이 덩어리의 잉크만 남기고(옆 글자·지운 오선은 뺌) 잘라 낸다. 옅은 가장자리는 그대로 둔다
  const g = ctx.g, w = ctx.w, R = bl.R, ids = bl.ids, x0 = box[0], y0 = box[1], ww = bw(box), hh = bh(box), a = new Float32Array(ww * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) {
    const gi = (y + y0) * w + x + x0, rl = labAt(R, x + x0, y + y0);
    if (rl ? ids.indexOf(rl) >= 0 : !ctx.gone[gi] && !ctx.ink[gi]) a[y * ww + x] = 1 - ctx.g[gi] / 255;
  }
  return { a, w: ww, h: hh };
}
function tightBox(bl, x0, x1) {
  // 덩어리 잉크 가운데 x0..x1 열에 있는 것만의 테두리
  const R = bl.R, b = bl.box; let t = 1e9, bt = -1, l = 1e9, r = -1;
  for (let y = b[1]; y <= b[3]; y++) for (let x = x0; x <= x1; x++) { const rl = labAt(R, x, y); if (rl && bl.ids.indexOf(rl) >= 0) { if (y < t) t = y; if (y > bt) bt = y; if (x < l) l = x; if (x > r) r = x; } }
  return r < l ? null : [l, t, r, bt];
}
function lineBlobs(ctx, s) {
  const { w, h, ink } = ctx, G = s.gap, out = [];
  const xa = Math.max(0, Math.floor(s.x0 - G * .4)), xb = Math.min(w - 1, Math.ceil(s.x1 + G * .4)), joinGap = (s.thick || 1) + 2 + Math.max(1, Math.round(G * .06));
  s.lines.forEach((l, li) => {
    const ya = Math.max(0, Math.round(l.y - G * .58)), yb = Math.min(h - 1, Math.round(l.y + G * .58));
    const R = label(ink, w, h, xa, ya, xb, yb, ctx.skip);
    const ps = R.comps.filter(c => c && c.n >= 3 && bh(c.box) >= 2 && Math.abs(bcy(c.box) - l.y) <= G * .46).sort((a, b) => a.box[0] - b.box[0]);
    const blobs = [];
    for (const p of ps) {
      // 오선을 지우며 위아래로 갈라진 조각은 다시 하나로
      const q = blobs.find(q => xOver(q.box, p.box) >= .4 * Math.min(bw(q.box), bw(p.box)) && Math.max(p.box[1] - q.box[3], q.box[1] - p.box[3]) <= joinGap);
      if (q) { q.box = uni(q.box, p.box); q.ids.push(p.id); q.n += p.n; } else blobs.push({ box: p.box.slice(), ids: [p.id], n: p.n, R, li, l });
    }
    for (const bl of blobs) {
      const b = bl.box, hh = bh(b), ww = bw(b);
      if (hh < Math.max(4, G * .40) || hh > G * 1.22 || ww < Math.max(2, G * .07) || ww > G * 2.7 || Math.abs(bcy(b) - l.y) > G * .32) continue;
      if (b[1] <= ya && b[3] >= yb) {
        // 창의 위아래 끝에 모두 닿으면: 줄을 지나가는 큰 기호(쉼표·박자표)의 토막일 수 있다. 닿은 폭이 굵으면 버림
        let top = 0, bot = 0, mx = 0;
        for (let y = b[1]; y <= b[3]; y++) { let n = 0; for (let x = b[0]; x <= b[2]; x++) { const rl = labAt(R, x, y); if (rl && bl.ids.indexOf(rl) >= 0) n++; } if (n > mx) mx = n; if (y === b[1]) top = n; if (y === b[3]) bot = n; }
        if (Math.min(top, bot) >= mx * .35) continue;
      }
      out.push(bl);
    }
  });
  return out;
}
function readBlob(ctx, bl, Hd) {
  // 한 덩어리를 글자 1개(또는 붙어 버린 2~3개)로 읽는다 → 글자 항목 목록
  const b = bl.box, ww = bw(b), set = buildTemplates().digit, one = classify(blobCrop(ctx, bl, b), set, bh(b));
  const item = (c, box) => ({ label: c.label, score: c.score, margin: c.margin, sv: c.sv, z: c.z, box, x: bcx(box), y: bl.l.y, kind: 'digit', li: bl.li });
  let best = [item(one, b)];
  if (ww > Hd * .95 && !(one.label === 'X' && one.score >= .78)) {
    // 붙어 버린 두(세) 자리: 세로 잉크가 가장 적은 열에서 가른다
    const col = new Int32Array(ww);
    for (let y = b[1]; y <= b[3]; y++) for (let x = 0; x < ww; x++) { const rl = labAt(bl.R, x + b[0], y); if (rl && bl.ids.indexOf(rl) >= 0) col[x]++; }
    const cutIn = (lo, hi) => { let k = -1, v = 1e9; for (let x = Math.max(1, Math.round(lo)); x <= Math.min(ww - 2, Math.round(hi)); x++) if (col[x] < v) { v = col[x]; k = x; } return k; };
    const tries = [];
    const k2 = cutIn(ww * .3, ww * .7); if (k2 > 0) tries.push([k2]);
    if (ww > Hd * 1.7) { const a = cutIn(ww * .22, ww * .42), c2 = cutIn(ww * .58, ww * .78); if (a > 0 && c2 > a) tries.push([a, c2]); }
    for (const cuts of tries) {
      const edges = [0].concat(cuts, [ww]), parts = [];
      for (let i = 0; i + 1 < edges.length; i++) { const tb = tightBox(bl, b[0] + edges[i] + (i ? 1 : 0), b[0] + edges[i + 1] - 1); if (!tb || bh(tb) < Hd * .55) { parts.length = 0; break; } parts.push(item(classify(blobCrop(ctx, bl, tb), set, bh(tb)), tb)); }
      if (!parts.length || parts.some(q => q.label === 'X' || q.label === '(' || q.score < .6)) continue;
      const avg = parts.reduce((s2, q) => s2 + q.score, 0) / parts.length, cur = best.reduce((s2, q) => s2 + q.score, 0) / best.length;
      if (avg > cur - .02 || best.length === 1 && ww > Hd * 1.15) best = parts;
    }
  }
  return best;
}

/* 같은 악보 안 같은 모양끼리 뜻 모으기: 모양이 거의 같은 글자는 같은 숫자여야 한다 */
function consensus(ds) {
  const groups = [];
  for (const d of ds) {
    if (!d || !d.z || !d.sv || d.verified) continue;
    const u = d.u || (d.u = unit(d.z)), r = bw(d.box) / bh(d.box);
    let g = null, bs = .93;
    for (const q of groups) { if (Math.abs(Math.log(r / q.r)) > .2) continue; let s = 0; for (let i = 0; i < 384; i++) s += u[i] * q.u[i]; if (s > bs) { bs = s; g = q; } }
    if (g) { g.m.push(d); } else groups.push({ u, r, m: [d] });
  }
  for (const g of groups) {
    if (g.m.length < 3) continue;
    const sum = {}, votes = {};
    for (const d of g.m) { for (const k in d.sv) sum[k] = (sum[k] || 0) + d.sv[k]; votes[d.label] = (votes[d.label] || 0) + 1; }
    const order = Object.keys(sum).sort((a, b) => sum[b] - sum[a]), top = order[0], n = g.m.length, mar = (sum[top] - sum[order[1]]) / n;
    const clear = mar >= .03 || (votes[top] || 0) >= n * .7;
    for (const d of g.m) {
      if (d.label !== top) { d.was = d.label; d.label = top; d.score = clamp(d.sv[top], 0, 1); d.margin = Math.max(0, mar); }
      if (clear && d.score >= .6) d.agree = true;
    }
  }
  for (const d of ds) if (d && d.u) delete d.u;
  return ds;
}
/** 물어볼 필요 없이 확실한 숫자인가 */
function eligible(d) { return !d.reject && (d.verified || d.agree || (d.score >= .80 && d.margin >= .045) || (d.score >= .70 && d.margin >= .10)); }

/* ---------- 머리글: TAB 글자, 박자표 ---------- */
function compCrop(ctx, c, box) {
  const b = box || c.box, L = ctx.L, ww = bw(b), hh = bh(b), a = new Float32Array(ww * hh), ids = c.ids || [c.id];
  for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) { const gi = (y + b[1]) * ctx.w + x + b[0]; if (ids.indexOf(L.lab[gi]) >= 0) a[y * ww + x] = 1 - ctx.g[gi] / 255; }
  return { a, w: ww, h: hh };
}
function staffComps(ctx, s, pad) {
  // 오선 근처(위아래 pad 칸)에 걸친, 아직 쓰이지 않은 덩어리
  const G = s.gap, box = [s.x0 - G, s.top - G * pad, s.x1 + G, s.bot + G * pad];
  return ctx.L.comps.filter(c => c && !ctx.used[c.id] && hit(c.box, box));
}
function findHeader(ctx, s) {
  const G = s.gap, T = buildTemplates(), H = { tab: null, time: null }, sh = s.bot - s.top;
  const inside = staffComps(ctx, s, .6).filter(c => bcy(c.box) > s.top - G * .6 && bcy(c.box) < s.bot + G * .6);
  // TAB: 왼쪽 끝에 세로로 쌓인 T·A·B
  const left = inside.filter(c => c.box[0] < s.x0 + G * 5 && bh(c.box) >= G * .55 && bh(c.box) <= G * 2.6 && bw(c.box) >= G * .3 && bw(c.box) <= G * 2.4).sort((a, b) => a.box[1] - b.box[1]);
  for (const a of left) {
    const col = left.filter(c => Math.abs(bcx(c.box) - bcx(a.box)) < G * .8);
    if (col.length < 2 || col[col.length - 1].box[3] - col[0].box[1] < sh * .45) continue;
    const want = col.length >= 3 ? ['T', 'A', 'B'] : null; let okN = 0;
    col.slice(0, 3).forEach((c, i) => { const p = compCrop(ctx, c), r = classify(p, T.letter, bh(c.box)), dg = classify(p, T.digit, bh(c.box)); if (r.score >= .55 && r.score >= dg.score - .02 && (!want || r.label === want[i])) okN++; });
    if (okN >= Math.min(2, col.length)) { let box = col[0].box; col.forEach(c => { box = uni(box, c.box); ctx.used[c.id] = 2; }); H.tab = { box }; break; }
  }
  // 박자표: 위아래로 쌓인 큰 숫자 둘
  const big = inside.filter(c => !ctx.used[c.id] && bh(c.box) >= G * 1.1 && bh(c.box) <= Math.max(G * 3.2, sh * .7) && bw(c.box) >= G * .35 && bw(c.box) <= G * 2.6);
  let found = null;
  for (const a of big) for (const b of big) {
    if (a === b || bcy(a.box) >= bcy(b.box) || Math.abs(bcx(a.box) - bcx(b.box)) > G * .6 || a.box[3] > b.box[1] + G * .3) continue;
    if (bcy(a.box) > (s.top + s.bot) / 2 || bcy(b.box) < (s.top + s.bot) / 2) continue;
    const ra = classify(compCrop(ctx, a), T.digit, bh(a.box)), rb = classify(compCrop(ctx, b), T.digit, bh(b.box));
    if (!/^\d$/.test(ra.label) || !/^\d$/.test(rb.label) || ra.score < .6 || rb.score < .6) continue;
    const sc = ra.score + rb.score + (/^[248]$/.test(rb.label) ? .2 : 0);
    if (!found || sc > found.sc) found = { sc, a, b, n: ra.label, d: rb.label };
  }
  if (found) { ctx.used[found.a.id] = 2; ctx.used[found.b.id] = 2; H.time = { box: uni(found.a.box, found.b.box), n: found.n, d: found.d, top: found.a.box.slice(), bot: found.b.box.slice() }; }
  return H;
}

/* ---------- 쉼표 ---------- */
function findRests(ctx, s, m) {
  const G = s.gap, T = buildTemplates();
  for (const c of staffComps(ctx, s, .5)) {
    const b = c.box, hh = bh(b), ww = bw(b), cy = bcy(b);
    if (cy < s.top - G * .2 || cy > s.bot + G * .2 || b[0] < s.x0 || b[2] > s.x1 + G * .2) continue;
    // 온쉼표·2분쉼표: 줄에 붙은 꽉 찬 작은 네모
    if (ww >= G * .6 && ww <= G * 1.7 && hh >= G * .14 && hh <= G * .55 && c.n >= ww * hh * .8 && s.lines.some(l => Math.abs(b[1] - l.y) < G * .2 || Math.abs(b[3] - l.y) < G * .2)) {
      m.ornaments.push({ kind: 'block', box: b.slice(), g: G }); ctx.used[c.id] = 3; continue;
    }
    if (hh < G * .75 || hh > G * 3.8 || ww < G * .22 || ww > G * 1.7) continue;
    const r = classify(compCrop(ctx, c), T.rest, hh);
    if (r.score < .66) continue;
    if (r.label === 'qrest' && hh < G * 1.4) continue;
    if (r.label === 'erest' && hh > G * 2.4) continue;
    if (r.label === 'srest' && hh < G * 1.1) continue;
    // 줄 위에 놓인 숫자 크기의 덩어리면 숫자일 수 있다: 숫자로 읽은 점수와 견줌
    const near = s.lines.reduce((a, l) => Math.abs(l.y - cy) < Math.abs(a.y - cy) ? l : a, s.lines[0]);
    if (hh <= G * 1.2 && Math.abs(near.y - cy) < G * .28) { const dg = classify(compCrop(ctx, c), T.digit, hh); if (dg.score >= r.score - .04) continue; }
    m.rests.push({ label: r.label, score: r.score, margin: r.margin, box: b.slice(), kind: 'rest' }); ctx.used[c.id] = 3;
  }
}

/* ---------- 리듬: 기둥·빔·꼬리·점 ---------- */
function findRhythm(ctx, s, m) {
  const { ink, w, h, L } = ctx, G = s.gap, R = { stems: [], beams: [], flags: [], missing: [], staccato: [], dots: [] };
  const cols = m.digits.filter(d => !d.reject && d.staff === s).map(d => d.x).concat(m.rests.filter(r => bcy(r.box) > s.top - G && bcy(r.box) < s.bot + G).map(r => bcx(r.box)));
  const aligned = x => cols.some(c => Math.abs(c - x) < G * .5);
  const xa = Math.max(1, Math.round(s.x0 - G)), xb = Math.min(w - 2, Math.round(s.x1 + G));
  for (const dir of [-1, 1]) {
    const ya = dir < 0 ? Math.round(s.zTop) : Math.round(s.bot + G * .12), yb = dir < 0 ? Math.round(s.top - G * .12) : Math.round(s.zBot);
    if (yb - ya < G) continue;
    // 1) 세로로 길고 가는 줄
    const minLen = Math.max(5, Math.round(G * .9)), cand = [];
    for (let x = xa; x <= xb; x++) {
      let y = ya;
      while (y <= yb) {
        if (!ink[y * w + x]) { y++; continue; }
        const a = y; while (y <= yb && ink[y * w + x]) y++;
        if (y - a < minLen) continue;
        const b = y - 1; let c = null;
        for (let k = cand.length - 1; k >= 0 && cand[k].x1 >= x - 1; k--) { const q = cand[k]; if (Math.min(q.b, b) - Math.max(q.a, a) >= .6 * Math.min(q.b - q.a, b - a)) { c = q; break; } }
        if (c) { c.x1 = x; c.a = Math.min(c.a, a); c.b = Math.max(c.b, b); } else cand.push({ x0: x, x1: x, a, b });
      }
    }
    const stems = [];
    for (const c of cand) {
      const wd = c.x1 - c.x0 + 1; if (wd > Math.max(3, G * .28)) continue;
      const near = dir < 0 ? c.b : c.a, far = dir < 0 ? c.a : c.b, dn = dir < 0 ? s.top - near : near - s.bot;
      if (dn > G * 1.9) continue;
      const x = (c.x0 + c.x1) / 2;
      stems.push({ x, a: c.a, b: c.b, near, far, dir, len: c.b - c.a + 1, wd, x0: c.x0, x1: c.x1, beams: 0, id: L.lab[Math.round((c.a + c.b) / 2) * w + c.x0] });
    }
    // 2) 빔: 굵은 가로 막대 (기둥에 닿은 것만)
    const minW = Math.max(6, Math.round(G * .45)), rows = [];
    for (let y = ya; y <= yb; y++) {
      let x = xa;
      while (x <= xb) { if (!ink[y * w + x]) { x++; continue; } const a = x; while (x <= xb && ink[y * w + x]) x++; if (x - a >= minW) rows.push({ y, l: a, r: x - 1 }); }
    }
    const bars = [];
    for (const r of rows) {
      let q = null;
      for (let k = bars.length - 1; k >= 0 && bars[k].yb >= r.y - 1; k--) { const t = bars[k]; if (t.yb === r.y - 1 && Math.min(t.r, r.r) - Math.max(t.l, r.l) >= .7 * Math.min(t.r - t.l, r.r - r.l)) { q = t; break; } }
      if (q) { q.yb = r.y; q.ls.push(r.l); q.rs.push(r.r); } else bars.push({ ya: r.y, yb: r.y, ls: [r.l], rs: [r.r], l: r.l, r: r.r });
    }
    const beams = [];
    for (const t of bars) {
      const th = t.yb - t.ya + 1; if (th < Math.max(2, G * .08) || th > G * .62) continue;
      const l = med(t.ls), r = med(t.rs), y = (t.ya + t.yb) / 2;
      const at = stems.filter(q => q.x >= l - G * .22 && q.x <= r + G * .22 && y >= q.a - th && y <= q.b + th && Math.abs(y - q.far) < G * 1.25);
      if (!at.length) continue;
      beams.push({ l, r, y, n: th, dir, at });
      at.forEach(q => q.beams++);
    }
    // 3) 기둥 고르기: 빔에 달렸거나, 숫자·쉼표 위(아래)에 있거나, 혼자 선 긴 줄
    const barNear = x => s.bars.some(bx => Math.abs(bx - x) < G * .2);
    const leftClean = q => { let n = 0; for (let y = q.a; y <= q.b; y++) for (let x = Math.max(0, Math.round(q.x - G * .6)); x < q.x0 - 1; x++) if (L.lab[y * w + x] === q.id) n++; return n <= Math.max(2, G * .1); };
    const good = [];
    for (const q of stems) {
      const grp = beams.filter(bm => bm.at.indexOf(q) >= 0), multi = grp.some(bm => bm.at.length >= 2);
      if (multi) { good.push(q); continue; }
      if (barNear(q.x) && !aligned(q.x)) continue;
      if (q.len < G * 1.1) continue;
      if (aligned(q.x) && leftClean(q)) { good.push(q); continue; }
      if (q.len >= G * 1.35 && q.wd <= Math.max(2, G * .2) && (dir < 0 ? s.top - q.near : q.near - s.bot) <= G * 1.1 && leftClean(q) && !barNear(q.x)) good.push(q);
    }
    for (const bm of beams) { bm.at = bm.at.filter(q => good.indexOf(q) >= 0); if (bm.at.length) R.beams.push({ l: bm.l, r: bm.r, y: bm.y, n: bm.n, dir }); }
    // 4) 꼬리: 빔이 없는 기둥의 먼 끝 오른쪽에 붙은 잉크
    for (const q of good) {
      if (q.beams) continue;
      const y0 = dir < 0 ? q.far : Math.round(q.far - G * 1.7), y1 = dir < 0 ? Math.round(q.far + G * 1.7) : q.far, x0 = q.x1 + 1, x1 = Math.min(w - 1, Math.round(q.x + G * .95));
      let n = 0; for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = x0; x <= x1; x++) if (L.lab[y * w + x] === q.id) n++;
      if (n < Math.max(4, G * G * .06)) continue;
      let cnt = 1;
      for (const fx of [.3, .45, .6]) { const x = Math.round(q.x + G * fx); if (x > x1) continue; let c = 0, on = false; for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) { const v = L.lab[y * w + x] === q.id; if (v && !on) c++; on = v; } if (c > cnt) cnt = c; }
      q.flag = Math.min(3, cnt); R.flags.push({ x: q.x, y: q.far, dir, n: q.flag });
    }
    good.forEach(q => { R.stems.push({ x: q.x, a: q.a, b: q.b, near: q.near, far: q.far, dir, len: q.len, beam: q.beams > 0 }); if (q.id) ctx.used[q.id] = 4; });
    // 5) 점: 기둥 끝 너머의 점 = 스타카토, 기둥 오른쪽 옆의 점 = 점음표
    for (const c of L.comps) {
      if (!c || ctx.used[c.id]) continue;
      const b = c.box, cw = bw(b), chh = bh(b);
      if (b[1] < ya - 1 || b[3] > yb + 1 || cw < Math.max(2, G * .08) || chh < Math.max(2, G * .08) || cw > G * .36 || chh > G * .36 || Math.abs(cw - chh) > Math.max(2, G * .13) || c.n < cw * chh * .55) continue;
      const cx = bcx(b), cy = bcy(b);
      const st = good.filter(q => Math.abs(q.x - cx) < G * .42).sort((a, b2) => Math.abs(a.x - cx) - Math.abs(b2.x - cx))[0];
      const beyond = st && (dir < 0 ? cy < st.far - 1 && st.far - cy < G * 1.1 : cy > st.far + 1 && cy - st.far < G * 1.1);
      if (beyond) { R.staccato.push(st.x); ctx.used[c.id] = 4; continue; }
      const side = good.filter(q => cx - q.x > G * .14 && cx - q.x < G * .8 && cy >= q.a - 1 && cy <= q.b + 1).sort((a, b2) => (cx - a.x) - (cx - b2.x))[0];
      if (side) { R.dots.push(side.x); ctx.used[c.id] = 4; }
    }
  }
  // 리듬이 한쪽에만 있는 악보에서, 반대쪽에서 혼자 잡힌 기둥(가사 획 등)은 버린다
  for (const dir of [-1, 1]) {
    const mine = R.beams.filter(b => b.dir === dir).length, other = R.beams.filter(b => b.dir !== dir).length;
    if (!mine && other) { R.stems = R.stems.filter(t => t.dir !== dir); R.flags = R.flags.filter(t => t.dir !== dir); }
  }
  // 숫자 없는 기둥 = 놓친 숫자가 있을 자리
  for (const t of R.stems) if (!aligned(t.x)) R.missing.push({ x: t.x, y: (s.top + s.bot) / 2, box: [t.x - G * .42, s.top - G * .3, t.x + G * .42, s.bot + G * .3], resolved: false });
  return R;
}

/* ---------- 곡선: 붙임줄·슬라이드·슬라이드 아웃/인, 점 ---------- */
function findCurves(ctx, s, m) {
  const G = s.gap, L = ctx.L, w = ctx.w, ds = m.digits.filter(d => !d.reject && d.staff === s);
  for (const c of staffComps(ctx, s, 1.4)) {
    const b = c.box, cw = bw(b), chh = bh(b), cy = bcy(b);
    if (cy < s.top - G * 1.4 || cy > s.bot + G * 1.4) continue;
    // 숫자 바로 오른쪽의 작은 점
    if (cw <= G * .32 && chh <= G * .32 && cw >= 2 && chh >= 2 && c.n >= cw * chh * .55) {
      const near = ds.filter(d => d.x < bcx(b) && bcx(b) - d.x < G * .95 && Math.abs(cy - d.y) < G * .4 && b[0] - d.box[2] > G * .1)[0];
      if (near) { m.ornaments.push({ kind: 'dot', box: b.slice(), g: G }); ctx.used[c.id] = 5; }
      continue;
    }
    if (cw < G * .38 || cw > G * 9 || chh > G * 1.8 || c.n > cw * chh * .5 || c.n / cw > G * .4) continue;
    // 가운데 선: 열마다 잉크의 가운데 높이
    const pts = [];
    for (let x = b[0]; x <= b[2]; x++) { let s0 = 0, n = 0; for (let y = b[1]; y <= b[3]; y++) if (L.lab[y * w + x] === c.id) { s0 += y; n++; } if (n) pts.push([x, s0 / n]); }
    if (pts.length < cw * .7) continue;
    const k = Math.max(1, Math.round(pts.length * .12)), avg = a => a.reduce((t, p) => t + p[1], 0) / a.length;
    const ya = avg(pts.slice(0, k)), yz = avg(pts.slice(-k)), ym = avg(pts.slice(Math.floor(pts.length * .4), Math.ceil(pts.length * .6))), a = [pts[0][0], ya], z = [pts[pts.length - 1][0], yz];
    const bulge = ym - (ya + yz) / 2, dy = yz - ya;
    const Ld = ds.filter(d => d.box[2] <= b[0] + G * .3 && b[0] - d.box[2] < G * .8 && Math.abs(ya - d.y) < G * .9).sort((p, q) => q.x - p.x)[0];
    const Rd = ds.filter(d => d.box[0] >= b[2] - G * .3 && d.box[0] - b[2] < G * .8 && Math.abs(yz - d.y) < G * .9).sort((p, q) => p.x - q.x)[0];
    if (Math.abs(dy) < G * .3 && Math.abs(bulge) >= Math.max(1.2, G * .06)) {
      // 활 모양 = 붙임줄·이음줄
      if (!Ld && !Rd && !s.bars.some(x => Math.abs(x - b[0]) < G * .5 || Math.abs(x - b[2]) < G * .5) && b[0] > s.x0 + G && b[2] < s.x1 - G) continue;
      m.ties.push({ kind: 'tie', label: 'tie', score: .9, margin: .2, box: b.slice(), dir: bulge > 0 ? 1 : -1 }); ctx.used[c.id] = 5; continue;
    }
    if (Math.abs(dy) < G * .22) continue;
    // 한쪽으로만 기운 선
    const dir = dy > 0 ? 1 : -1; let bad = 0; for (let i = 1; i < pts.length; i++) if ((pts[i][1] - pts[i - 1][1]) * dir < -G * .12) bad++;
    if (bad > pts.length * .15) continue;
    const barAfter = s.bars.some(x => x > b[0] && b[2] >= x - G * .35), barBefore = s.bars.some(x => x < b[2] && b[0] <= x + G * .35), edge = b[2] >= s.x1 - G * .3 || b[0] <= s.x0 + G * .3;
    if ((Ld && (barAfter || edge)) || (Rd && (barBefore || edge)) && !Ld) {
      // 마디선·줄 끝에 닿아 끊긴 붙임줄의 반쪽
      m.ties.push({ kind: 'tie', label: 'tie', score: .8, margin: .1, box: b.slice(), dir: bulge > 0 || (Ld ? dy > 0 : dy < 0) ? 1 : -1, partial: true }); ctx.used[c.id] = 5; continue;
    }
    if (Ld && Rd && Math.abs(Ld.y - Rd.y) < 1.5 && Math.abs(yz - Rd.y) < G * .45) { m.ornaments.push({ kind: 'slide', box: b.slice(), g: G, from: a, to: z }); ctx.used[c.id] = 5; continue; }
    if (Ld && Math.abs(ya - Ld.y) < G * .6) { m.ornaments.push({ kind: 'slide', out: dir > 0 ? 'down' : 'up', box: b.slice(), g: G, from: a, to: z, near: { x: Ld.x, y: Ld.y } }); ctx.used[c.id] = 5; continue; }
    if (Rd && Math.abs(yz - Rd.y) < G * .6) { m.ornaments.push({ kind: 'slide', in: dir < 0 ? 'below' : 'above', box: b.slice(), g: G, from: a, to: z, near: { x: Rd.x, y: Rd.y } }); ctx.used[c.id] = 5; }
  }
}

/* ---------- 빠르기 (♩ = 120) ---------- */
function findTempo(ctx, s, hint) {
  const G = s.gap, T = buildTemplates();
  const cs = ctx.L.comps.filter(c => c && !ctx.used[c.id] && c.box[3] < s.top - G * .8 && c.box[1] > s.zTop - 1 && c.box[0] > s.x0 - G * 3 && c.box[0] < s.x0 + (s.x1 - s.x0) * .6);
  const flat = cs.filter(c => bw(c.box) >= G * .3 && bw(c.box) <= G * 1.6 && bh(c.box) <= Math.max(2, G * .32) && c.n >= bw(c.box) * bh(c.box) * .7);
  for (const a of flat) for (const b of flat) {
    if (a === b || a.box[1] >= b.box[1]) continue;
    const gap = b.box[1] - a.box[3];
    if (gap < 1 || gap > G * .7 || xOver(a.box, b.box) < Math.min(bw(a.box), bw(b.box)) * .7) continue;
    const eq = uni(a.box, b.box), ey = bcy(eq);
    const right = cs.filter(c => c.box[0] > eq[2] && c.box[0] - eq[2] < G * 4.5 && Math.abs(bcy(c.box) - ey) < G * .9 && bh(c.box) >= G * .55 && bh(c.box) <= G * 2).sort((p, q) => p.box[0] - q.box[0]);
    let txt = '', box = eq, lastX = eq[2];
    for (const c of right) {
      if (txt && c.box[0] - lastX > G * .8) break;
      const r = classify(compCrop(ctx, c), T.digit, bh(c.box));
      if (!/^\d$/.test(r.label) || r.score < .6) { if (txt) break; continue; }
      txt += r.label; box = uni(box, c.box); lastX = c.box[2]; if (txt.length >= 3) break;
    }
    const v = +txt;
    if (txt.length < 2 || v < 30 || v > 320) continue;
    const left = cs.filter(c => c.box[2] < eq[0] && eq[0] - c.box[2] < G * 2.2 && Math.abs(bcy(c.box) - ey) < G * 1.6);
    left.forEach(c => { box = uni(box, c.box); ctx.used[c.id] = 6; });
    right.forEach(c => { if (c.box[2] <= box[2]) ctx.used[c.id] = 6; });
    ctx.used[a.id] = 6; ctx.used[b.id] = 6;
    return { box, value: v, kind: 'tempo' };
  }
  return hint ? null : null;
}

/* ---------- 글자 영역 (코드 이름·가사·제목) ---------- */
function findTexts(ctx, m) {
  const L = ctx.L, G = m.staves[0] ? m.staves[0].gap : 12, h = ctx.h, all = [];
  const inStaff = c => m.staves.some(s => c.box[3] > s.top - s.gap * .35 && c.box[1] < s.bot + s.gap * .35 && c.box[2] > s.x0 - s.gap && c.box[0] < s.x1 + s.gap);
  const comps = L.comps.filter(c => c && !ctx.used[c.id] && bh(c.box) >= G * .32 && bh(c.box) <= G * 3.2 && bw(c.box) <= G * 15 && c.n >= Math.max(3, G * .12) && !inStaff(c));
  comps.sort((a, b) => bcy(a.box) - bcy(b.box) || a.box[0] - b.box[0]);
  const rows = [];
  for (const c of comps) {
    const row = rows.find(r => Math.abs(bcy(r.box) - bcy(c.box)) < G * .53 && c.box[1] <= r.box[3] + G * .2 && c.box[3] >= r.box[1] - G * .2);
    if (row) { row.box = uni(row.box, c.box); row.cs.push(c); } else rows.push({ box: c.box.slice(), cs: [c] });
  }
  for (const row of rows) {
    row.cs.sort((a, b) => a.box[0] - b.box[0]);
    const groups = [];
    for (const c of row.cs) { const last = groups[groups.length - 1]; if (last && c.box[0] - last.box[2] < G * .95) { last.box = uni(last.box, c.box); last.cs.push(c); } else groups.push({ box: c.box.slice(), cs: [c] }); }
    for (const q of groups) {
      const b = q.box; if (b[1] <= 1 || b[3] >= h - 1 || !m.staves.length) continue;
      const s = m.staves.reduce((best, t) => Math.abs(bcy(b) - t.top) < Math.abs(bcy(b) - best.top) ? t : best, m.staves[0]);
      if (bh(b) < G * .38 || bw(b) < G * .2) continue;
      const ups = s.rhythm.stems.filter(t => t.dir < 0), rtop = ups.length >= 2 ? Math.min(s.top, ...ups.map(t => Math.min(t.a, t.b))) : s.top;
      const above = b[3] < s.top, close = above && (s.top - b[3] < G * 3.3 || (b[3] <= rtop + G * .3 && rtop - b[3] < G * 2.6));
      // 네모 테두리 안에 든 글자 = 연습 번호(A, B, Intro …)
      let section = false;
      if (bw(b) > G * 1.1 && bh(b) > G * .65) { const full = y => { let n = 0; for (let x = b[0]; x <= b[2]; x++) if (ctx.ink[y * ctx.w + x]) n++; return n > bw(b) * .7; }; section = (full(b[1]) || full(b[1] + 1)) && (full(b[3]) || full(b[3] - 1)); }
      if (above && s.top - b[1] < G * 1.95 && bw(b) < G * 3 && !section) continue;      // 리듬 표시 근처의 자잘한 것
      const kind = section ? 'section' : close && bw(b) < G * (rtop < s.top ? 5.6 : 3.1) ? 'chord' : above ? 'header' : 'lyric';
      all.push({ box: b.slice(), kind, section, cs: q.cs });
    }
  }
  // 한 줄 글이 떨어져 잡힌 것 합치기
  for (const a of all.filter(t => t.kind === 'header' || t.kind === 'lyric')) for (const b of all) {
    if (a === b || a.skip || b.skip || b.section || b.kind !== a.kind) continue;
    if (b.box[0] > a.box[2] || b.box[2] < a.box[0] || Math.abs(bcy(a.box) - bcy(b.box)) > G * .85 || bh(b.box) > bh(a.box) * .9) continue;
    a.box = uni(a.box, b.box); a.cs = a.cs.concat(b.cs); b.skip = true;
  }
  // 코드 이름 위첨자(7, sus4 …)를 밑글자에 붙이기
  for (const t of all.filter(t => t.kind === 'chord' && !t.skip)) {
    const a = all.find(q => q !== t && !q.skip && q.kind === 'chord' && q.box[1] > t.box[1] && q.box[1] - t.box[3] < G * .5 && Math.abs(bcx(q.box) - bcx(t.box)) < G * .8);
    if (a && bh(t.box) < G * .85) { a.box = uni(a.box, t.box); a.cs = a.cs.concat(t.cs); t.skip = true; }
  }
  const out = all.filter(t => !t.skip);
  // 코드 이름은 글자 틀로 미리 읽어 둔다(글자 인식 OCR 이 없거나 틀릴 때 쓰는 추측)
  const T = buildTemplates().chord;
  for (const t of out) {
    if (t.kind === 'chord') {
      let v = '', sc = 1;
      t.cs.slice().sort((a, b) => a.box[0] - b.box[0]).forEach(c => { if (bh(c.box) < G * .3) return; const r = classify(compCrop(ctx, c), T, bh(c.box)); v += r.label; sc = Math.min(sc, r.score); });
      v = v.replace(/^8/, 'B').replace(/^0/, 'D').replace(/^6/, 'G');
      if (/^[A-G](#|b)?(m|M|maj|dim|aug|sus|add)?\d{0,2}(sus\d|add\d)?(\/[A-G](#|b)?)?$/.test(v) && sc >= .55) { t.guess = v; t.score = sc; }
    }
    delete t.cs;
  }
  return out;
}

/* ---------- 전체 ---------- */
function analyze(src, opt) {
  opt = opt || {};
  const w = src.width, h = src.height, g = normalize(gray(src), w, h), all = findStaves(g, w, h);
  let tabs = all.filter(s => s.lines.length !== 5); if (!tabs.length) tabs = all;      // 5줄은 보통 오선보(음표) — TAB 이 따로 없을 때만 TAB 으로 본다
  const m = { w, h, staves: tabs, digits: [], rests: [], ties: [], ornaments: [], texts: [], warnings: [], tempo: null, engine: V };
  for (const s of tabs) findBars(g, w, h, s);
  const I = buildInk(g, w, h, tabs), L = label(I.ink, w, h);
  const ctx = { g, w, h, ink: I.ink, gone: I.gone, L, used: new Uint8Array(L.comps.length + 1) };
  ctx.skip = gi => ctx.used[L.lab[gi]] > 0;
  for (const s of tabs) {
    const G = s.gap;
    s.header = findHeader(ctx, s);
    findRests(ctx, s, m);
    // 숫자·X
    const blobs = lineBlobs(ctx, s), hs = blobs.map(b => bh(b.box)).filter(v => v >= G * .5 && v <= G * 1.15), Hd = hs.length ? med(hs) : G * .85;
    const mine = [];
    for (const bl of blobs) {
      if (bh(bl.box) < Hd * .5) continue;
      for (const it of readBlob(ctx, bl, Hd)) {
        if (it.label === '(') continue;                               // 괄호(약한 음 표시)는 숫자가 아님
        if (bh(it.box) < Hd * .62 && it.label !== 'X') continue;      // 숫자보다 훨씬 작은 것(점·부스러기)
        if (it.score < .5) continue;
        if (it.score < .66) it.reject = true;
        if (it.label === 'X') it.dead = true;
        it.staff = s; mine.push(it);
      }
    }
    s._mine = mine; m.digits.push(...mine);
    // 숫자로 쓴 덩어리는 다른 기호 찾기에서 뺀다
    for (const d of mine) { if (d.reject) continue; const b = d.box; for (let y = b[1]; y <= b[3]; y++) for (let x = b[0]; x <= b[2]; x++) { const id = L.lab[y * w + x]; if (id && !ctx.used[id]) { const c = L.comps[id]; if (c.box[0] >= b[0] - 1 && c.box[2] <= b[2] + 1 && c.box[1] >= b[1] - G * .2 && c.box[3] <= b[3] + G * .2) ctx.used[id] = 1; } } }
  }
  consensus(m.digits.filter(d => !d.reject));
  for (const s of tabs) {
    const G = s.gap;
    s.rhythm = findRhythm(ctx, s, m);
    // 기둥은 있는데 숫자가 없는 자리: 약해서 버렸던 후보가 있으면 살린다
    for (const q of s.rhythm.missing) { const d = s._mine.filter(d => d.reject && Math.abs(d.x - q.x) < G * .45 && d.score >= .55).sort((a, b) => b.score - a.score)[0]; if (d) { d.reject = false; q.resolved = true; q.y = d.y; } }
    // 두 자리 숫자: 같은 줄에 바짝 붙은 두 글자 (각자 기둥이 있으면 따로 친 음)
    const row = s._mine.filter(d => !d.reject).sort((a, b) => a.li - b.li || a.x - b.x), stemAt = x => s.rhythm.stems.some(t => Math.abs(t.x - x) < G * .2);
    for (let i = 0; i + 1 < row.length; i++) {
      const A = row[i], B = row[i + 1];
      if (A.li !== B.li || A.gone || !/^[12]$/.test(A.label) || !/^\d$/.test(B.label) || +(A.label + B.label) > 24) continue;
      const gap = B.box[0] - A.box[2] - 1;
      if (gap > Math.max(2, G * .26) || gap < -G * .15 || s.bars.some(x => x > A.x && x < B.x) || (stemAt(A.x) && stemAt(B.x))) continue;
      const box = uni(A.box, B.box), p = crop(g, w, h, box);
      Object.assign(A, { label: A.label + B.label, box, x: bcx(box), score: Math.min(A.score, B.score), margin: Math.min(A.margin, B.margin), z: feature(p.a, p.w, p.h), agree: !!(A.agree && B.agree), sv: null, two: true });
      B.gone = true; i++;
    }
    findCurves(ctx, s, m);
    delete s._mine;
  }
  m.digits = m.digits.filter(d => !d.gone);
  for (const d of m.digits) { delete d.staff; delete d.li; }
  if (opt.first && tabs.length) m.tempo = findTempo(ctx, tabs[0], +opt.tempo || 0);
  if (m.tempo && !m.tempo.value && opt.tempo) m.tempo.value = +opt.tempo;
  if (root.ScoreLearn && typeof root.ScoreLearn.apply === 'function') { try { m.learnedCount = root.ScoreLearn.apply(m, eligible); } catch (e) { /* 무시 */ } }
  m.texts = findTexts(ctx, m);
  if (!tabs.length) m.warnings.push('No supported 4/6-line TAB staff');
  return m;
}

root.ScoreV3 = { version: V, analyze, eligible, consensus, similarity, feature, crop, gray, templates, classify, normalize, findStaves, label, topo };
})(typeof window !== 'undefined' ? window : globalThis);
