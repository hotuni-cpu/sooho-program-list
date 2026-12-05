/* 수호의 프로그램 리스트 7번 「유튜브 악보 캡처 7」 — 캡처 엔진 (2026-12-05, Claude)
 *
 * 영상에서 악보 부분을 여러 장 찍어, 커서·강조 표시가 없는 깨끗한 악보 줄(system)들로 짜집는다.
 * 화면(DOM)을 쓰지 않아 node 에서도 그대로 시험할 수 있다 (tests/cap7.js).
 *
 *   Cap7.run(src, opt, onProgress) → { mode, region, systems:[{w,h,data}], info }
 *     src = { width, height, duration, grab(t, rect|null, outW, outH) → Promise<{w,h,data(RGBA)}> }
 *     opt = { mode:'auto'|'page'|'flow', region:{x,y,w,h}|null, perLine:0(자동)|마디 수 }
 *
 * 방식
 *   page(커서가 움직이고 악보는 멈춰 있음): 같은 화면(장면)의 여러 장을 화소마다 견주어, 잠깐 지나가는 커서·강조색을 빼고 합친 뒤
 *        악보 줄 단위로 자른다. 이미 나온 줄과 같은 줄은 다시 넣지 않는다.
 *   flow(악보가 오른쪽에서 왼쪽으로 흐름): 장마다 흐른 거리를 재서 긴 띠 위에 자리를 잡고, 띠의 조각마다 그 조각이 찍힌 여러 장 가운데
 *        「여러 장의 가운데값」과 가장 닮은(=커서·가림이 없는) 한 장에서 가져온다. 띠는 마디선에서 잘라 줄로 만든다.
 */
(function (root) {
  'use strict';
  var VERSION = '7.0.0';

  function lum(d, p) { return (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8; }
  function median(a) { if (!a.length) return 0; var b = Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }
  function newFrame(w, h) { var d = new Uint8ClampedArray(w * h * 4); d.fill(255); return { w: w, h: h, data: d }; }
  function crop(f, x0, y0, w, h) {
    var o = newFrame(w, h), y;
    for (y = 0; y < h; y++) {
      var sy = y0 + y; if (sy < 0 || sy >= f.h) continue;
      var sx0 = Math.max(0, x0), sx1 = Math.min(f.w, x0 + w); if (sx1 <= sx0) continue;
      o.data.set(f.data.subarray((sy * f.w + sx0) * 4, (sy * f.w + sx1) * 4), (y * w + (sx0 - x0)) * 4);
    }
    return o;
  }
  function gray(f) { var g = new Uint8Array(f.w * f.h), d = f.data, i, n = g.length; for (i = 0; i < n; i++) g[i] = lum(d, i * 4); return g; }

  /* ───────── 1. 살펴보기: 악보 영역과 방식(커서형·흐름형) 찾기 ───────── */
  function isPaper(d, p) { var r = d[p], g = d[p + 1], b = d[p + 2], mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b); return mn > 140 && mx - mn < 70; }
  function longestRun(arr, th, maxGap) {
    var best = null, s = -1, last = -1, i;
    for (i = 0; i <= arr.length; i++) {
      var on = i < arr.length && arr[i] >= th;
      if (on) { if (s < 0) s = i; last = i; }
      else if (s >= 0 && (i >= arr.length || i - last > maxGap)) { if (!best || last - s > best[1] - best[0]) best = [s, last]; s = -1; }
    }
    return best;
  }
  /* 열마다 세로 띠별 밝기 평균 (가로로 얼마나 밀렸는지 재는 데 씀) */
  function colProfile(g, w, h, FB, x0, x1, y0, y1) {
    var W = x1 - x0, pr = new Float32Array(W * FB), bh = (y1 - y0) / FB, b, x, y;
    for (b = 0; b < FB; b++) {
      var ya = y0 + Math.floor(b * bh), yb = Math.max(ya + 1, y0 + Math.floor((b + 1) * bh));
      for (x = 0; x < W; x++) { var s = 0; for (y = ya; y < yb; y++) s += g[y * w + x0 + x]; pr[x * FB + b] = s / (yb - ya); }
    }
    return pr;
  }
  /* prev 의 x+s 가 cur 의 x 로 왔다고 볼 때의 어긋남 — s(왼쪽으로 흐른 화소)마다 */
  function shiftCosts(prev, cur, W, FB, lo, hi) {
    var costs = new Float32Array(hi - lo + 1), s, x, b;
    var xa = Math.round(W * 0.06), xe = Math.round(W * 0.94);
    for (s = lo; s <= hi; s++) {
      var c = 0, n = 0;
      for (x = xa; x + s < xe; x++) {
        var a = x * FB, q = (x + s) * FB;
        for (b = 0; b < FB; b++) { var v = cur[a + b] - prev[q + b]; c += v < 0 ? -v : v; }
        n += FB;
      }
      costs[s - lo] = n > FB * 8 ? c / n : 1e9;
    }
    return costs;
  }
  function bestShift(costs, lo, pred) {
    var best = 1e9, bi = 0, i;
    for (i = 0; i < costs.length; i++) if (costs[i] < best) { best = costs[i]; bi = i; }
    /* 악보는 같은 모양이 되풀이되므로 거의 같은 값이 여럿이면 예상(앞 장의 빠르기)과 가장 가까운 것을 고른다 */
    var tol = best * 1.12 + 0.25, pick = bi, pd = 1e9;
    if (pred != null) for (i = 0; i < costs.length; i++) if (costs[i] <= tol) { var dd = Math.abs(lo + i - pred); if (dd < pd) { pd = dd; pick = i; } }
    return { s: lo + pick, cost: costs[pick], best: best, zero: lo <= 0 ? costs[-lo] : 1e9 };
  }

  async function survey(src, opt, onP) {
    var aw = Math.min(320, src.width), ah = Math.max(8, Math.round(aw * src.height / src.width));
    var dur = src.duration, n = Math.max(6, Math.min(60, Math.round(dur / 2))), i, p;
    var cnt = new Uint16Array(aw * ah), used = 0, times = [];
    for (i = 0; i < n; i++) times.push(dur * (i + 0.5) / n);
    var region = opt.region || null;
    if (!region) {
      for (i = 0; i < n; i++) {
        if (onP) onP('영상을 살펴보는 중 (악보 자리 찾기)', 0.6 * i / n);
        var f = await src.grab(times[i], null, aw, ah), d = f.data, pc = 0;
        for (p = 0; p < aw * ah; p++) if (isPaper(d, p * 4)) pc++;
        if (pc < aw * ah * 0.06) continue;           // 악보가 안 보이는 장(검은 화면·인트로)
        used++;
        for (p = 0; p < aw * ah; p++) if (isPaper(d, p * 4)) cnt[p]++;
      }
      if (used) {
        var th = Math.max(1, used * 0.55), rowF = new Float32Array(ah), colF = new Float32Array(aw), x, y, c;
        for (y = 0; y < ah; y++) { c = 0; for (x = 0; x < aw; x++) if (cnt[y * aw + x] >= th) c++; rowF[y] = c / aw; }
        var rr = longestRun(rowF, 0.4, Math.max(1, Math.round(ah * 0.02)));
        if (rr) {
          for (x = 0; x < aw; x++) { c = 0; for (y = rr[0]; y <= rr[1]; y++) if (cnt[y * aw + x] >= th) c++; colF[x] = c / (rr[1] - rr[0] + 1); }
          var cr = longestRun(colF, 0.4, Math.max(1, Math.round(aw * 0.06)));   // 화면에 고정된 굵은 커서가 있어도 악보 자리를 둘로 나누지 않게
          if (cr) {
            for (y = 0; y < ah; y++) { c = 0; for (x = cr[0]; x <= cr[1]; x++) if (cnt[y * aw + x] >= th) c++; rowF[y] = c / (cr[1] - cr[0] + 1); }
            rr = longestRun(rowF, 0.5, Math.max(1, Math.round(ah * 0.02))) || rr;
            var k = src.width / aw, ky = src.height / ah;
            region = { x: Math.round(cr[0] * k), y: Math.round(rr[0] * ky), w: Math.round((cr[1] - cr[0] + 1) * k), h: Math.round((rr[1] - rr[0] + 1) * ky) };
            /* 가장자리 한 줄은 영상 화면과 섞여 있으므로 조금 안으로 */
            var inx = Math.ceil(k), iny = Math.ceil(ky);
            if (region.x > 0) { region.x += inx; region.w -= inx; } if (region.x + region.w < src.width) region.w -= inx;
            if (region.y > 0) { region.y += iny; region.h -= iny; } if (region.y + region.h < src.height) region.h -= iny;
            if (region.w * region.h < src.width * src.height * 0.03 || region.h < 40) region = null;
          }
        }
      }
    }
    var auto = !!region;
    if (!region) region = { x: 0, y: 0, w: src.width, h: src.height };
    /* 방식: 0.3초 떨어진 두 장을 여러 곳에서 견주어, 옆으로 밀린 곳이 많으면 흐름형 */
    var mode = opt.mode && opt.mode !== 'auto' ? opt.mode : null, speed = 0;
    var pw = Math.min(480, region.w), ph = Math.max(8, Math.round(pw * region.h / region.w)), FB = 6, GAP = 0.3, shifts = [], pairs = 0, np = 14;
    for (i = 0; i < np && (!mode || mode === 'flow'); i++) {
      if (onP) onP('영상을 살펴보는 중 (악보가 흐르는지 보기)', 0.6 + 0.4 * i / np);
      var t0 = dur * (i + 0.7) / (np + 0.6); if (t0 + GAP >= dur) break;
      var fa = await src.grab(t0, region, pw, ph), fb = await src.grab(t0 + GAP, region, pw, ph);
      var pa = 0; for (p = 0; p < pw * ph; p++) if (isPaper(fa.data, p * 4)) pa++;
      if (pa < pw * ph * 0.4) continue;
      var A = colProfile(gray(fa), pw, ph, FB, 0, pw, 0, ph), B = colProfile(gray(fb), pw, ph, FB, 0, pw, 0, ph);
      var cs = shiftCosts(A, B, pw, FB, 0, Math.round(pw * 0.45)), r = bestShift(cs, 0, null);
      pairs++;
      if (r.s >= 2 && r.best < r.zero * 0.8 - 0.3) shifts.push(r.s * region.w / pw / GAP);
    }
    if (!mode) mode = pairs >= 3 && shifts.length >= pairs * 0.5 ? 'flow' : 'page';
    if (shifts.length) speed = median(shifts);
    return { region: region, auto: auto, mode: mode, speed: speed, pairs: pairs, moved: shifts.length };
  }

  /* ───────── 2. 여러 장을 화소마다 견주어 깨끗한 한 장으로 ─────────
     frames: [{data, ox}] — ox 는 그 장에서 이 그림의 x=0 이 있는 자리. 밝기가 거의 같으면 가운데 장을 그대로 쓰고(번지지 않게),
     다르면 색이 덜 든(커서·강조색이 아닌) 값들 가운데의 가운데값을 고른다. */
  function composite(frames, fw, W, H, y0) {
    var out = newFrame(W, H), od = out.data, n = frames.length, mid = n >> 1, x, y, k, j;
    var L = new Int16Array(n), S = new Int16Array(n), idx = new Int16Array(n);
    y0 = y0 || 0;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var mn = 255, mx = 0, minS = 255;
      for (k = 0; k < n; k++) {
        var d = frames[k].data, p = ((y + y0) * fw + x + frames[k].ox) * 4, r = d[p], g = d[p + 1], b = d[p + 2];
        var l = (r * 77 + g * 150 + b * 29) >> 8, hi = r > g ? (r > b ? r : b) : (g > b ? g : b), lo = r < g ? (r < b ? r : b) : (g < b ? g : b);
        L[k] = l; S[k] = hi - lo; if (l < mn) mn = l; if (l > mx) mx = l; if (hi - lo < minS) minS = hi - lo;
      }
      var pick = mid;
      if (mx - mn >= 14 || S[mid] > minS + 30) {
        var m = 0;
        for (k = 0; k < n; k++) if (S[k] <= minS + 30) idx[m++] = k;
        if (m < Math.max(2, n * 0.25) && n > 2) { m = 0; for (k = 0; k < n; k++) idx[m++] = k; }
        for (k = 1; k < m; k++) { var v = idx[k]; for (j = k - 1; j >= 0 && L[idx[j]] > L[v]; j--) idx[j + 1] = idx[j]; idx[j + 1] = v; }
        pick = idx[m >> 1];
      }
      var sp = ((y + y0) * fw + x + frames[pick].ox) * 4, sd = frames[pick].data, op = (y * W + x) * 4;
      od[op] = sd[sp]; od[op + 1] = sd[sp + 1]; od[op + 2] = sd[sp + 2]; od[op + 3] = 255;
    }
    return out;
  }

  /* 잉크 지문: 8화소 칸마다 「그 칸의 밝은 바탕보다 훨씬 어두운 점」의 수 (강조색으로 바탕이 물들어도 같게 나옴) */
  var BS = 8;
  function inkSig(f) {
    var gw = Math.floor(f.w / BS), gh = Math.floor(f.h / BS), sig = new Uint8Array(gw * gh), d = f.data, bx, by, x, y, bright = 0;
    var ls = new Uint8Array(BS * BS);
    for (by = 0; by < gh; by++) for (bx = 0; bx < gw; bx++) {
      var mx = 0, i = 0;
      for (y = 0; y < BS; y++) for (x = 0; x < BS; x++) { var l = lum(d, ((by * BS + y) * f.w + bx * BS + x) * 4); ls[i++] = l; if (l > mx) mx = l; }
      var c = 0; if (mx > 120) { bright++; for (i = 0; i < BS * BS; i++) if (ls[i] < mx - 70) c++; }
      sig[by * gw + bx] = c;
    }
    return { sig: sig, gw: gw, gh: gh, bright: bright / Math.max(1, gw * gh) };
  }
  /* 두 장이 다른 화면인가: 잉크가 많은 칸 가운데 달라진 칸의 비율. 커서는 세로 한두 줄만 바꾸므로, 가장 많이 달라진 세로 칸 4줄은 빼고 센다. */
  function sigDiff(a, b) {
    var gw = a.gw, gh = a.gh, col = new Int32Array(gw), I = 0, D = 0, x, y;
    for (y = 0; y < gh; y++) for (x = 0; x < gw; x++) {
      var va = a.sig[y * gw + x], vb = b.sig[y * gw + x];
      if (va > 14 || vb > 14) { I++; var v = va - vb; if (v > 8 || v < -8) { D++; col[x]++; } }
    }
    var top = Array.prototype.slice.call(col).sort(function (p, q) { return q - p; });
    D -= (top[0] || 0) + (top[1] || 0) + (top[2] || 0) + (top[3] || 0);
    return I > 20 ? D / I : (D > 4 ? 1 : 0);
  }

  /* ───────── 3. 깨끗한 한 장을 악보 줄(system)로 나누기 ───────── */
  var INK = 170;
  function analyzeRows(f) {
    var W = f.w, H = f.h, g = gray(f), rowInk = new Int32Array(H), x, y;
    for (y = 0; y < H; y++) { var c = 0; for (x = 0; x < W; x++) if (g[y * W + x] < INK) c++; rowInk[y] = c; }
    return { g: g, rowInk: rowInk };
  }
  function staffLines(rowInk, W, frac) {
    var lines = [], y, H = rowInk.length, th = W * (frac || 0.42);
    for (y = 0; y < H; y++) if (rowInk[y] >= th) { var s = y; while (y + 1 < H && rowInk[y + 1] >= th) y++; lines.push((s + y) / 2); }
    return lines;
  }
  function groupStaves(lines) {
    if (lines.length < 3) return { g: 0, staves: [] };
    var gaps = [], i; for (i = 1; i < lines.length; i++) gaps.push(lines[i] - lines[i - 1]);
    var mn = Math.min.apply(null, gaps), small = gaps.filter(function (v) { return v <= mn * 2.2; }), g0 = median(small);
    var staves = [], cur = [lines[0]];
    for (i = 1; i < lines.length; i++) { if (lines[i] - lines[i - 1] <= g0 * 2.2) cur.push(lines[i]); else { staves.push(cur); cur = [lines[i]]; } }
    staves.push(cur);
    return { g: g0, staves: staves.filter(function (s) { return s.length >= 3; }).map(function (s) { return { top: s[0], bot: s[s.length - 1], n: s.length }; }) };
  }
  function splitSystems(comp) {
    var W = comp.w, H = comp.h, A = analyzeRows(comp), g = A.g, rowInk = A.rowInk, x, y, i;
    var ST = groupStaves(staffLines(rowInk, W)), g0 = ST.g, staves = ST.staves;
    var total = 0; for (y = 0; y < H; y++) total += rowInk[y];
    if (!staves.length) {
      if (total < W * H * 0.002) return { systems: [], g: 0 };
      return { systems: [trimBox(comp, g, 0, H - 1, 6)], g: 0, noStaff: true };
    }
    /* 글자·음표가 있는 가로 띠(잉크가 있는 줄 묶음) */
    var blocks = [], s = -1, last = -1, tiny = Math.max(2, Math.round(g0 * 0.3));
    for (y = 0; y <= H; y++) {
      var on = y < H && rowInk[y] >= 2;
      if (on) { if (s < 0) s = y; last = y; }
      else if (s >= 0 && (y >= H || y - last > tiny)) { blocks.push({ top: s, bot: last }); s = -1; }
    }
    /* 위아래 보표가 세로줄로 이어져 있으면 한 줄(오선보 + 타브) */
    var sys = [];
    staves.forEach(function (st) {
      var prev = sys[sys.length - 1];
      if (prev) {
        var ya = Math.round(prev.bot) + 1, yb = Math.round(st.top) - 1, joined = false;
        if (yb - ya < g0 * 14) for (x = 0; x < W && !joined; x++) { var c = 0; for (y = ya; y <= yb; y++) if (g[y * W + x] < INK) c++; if (c >= (yb - ya + 1) * 0.95) joined = true; }
        if (joined) { prev.bot = st.bot; prev.staves.push(st); return; }
      }
      sys.push({ top: st.top, bot: st.bot, staves: [st], y0: st.top, y1: st.bot });
    });
    blocks.forEach(function (b) {
      var best = null, bd = 1e9, k;
      for (k = 0; k < sys.length; k++) {
        var S = sys[k], dist = b.bot < S.top ? S.top - b.bot : (b.top > S.bot ? b.top - S.bot : 0);
        if (dist < bd) { bd = dist; best = S; }
      }
      if (!best || bd > g0 * 9) return;                                   // 악보와 동떨어진 것(로고·주소)
      if (best === sys[0] && b.bot < best.top - g0 * 3.2 && b.top < best.top - g0 * 4.5) { best.header = true; return; }   // 맨 위 제목 줄: 새로 적으므로 캡처에서는 뺌
      if (b.top < best.y0) best.y0 = b.top; if (b.bot > best.y1) best.y1 = b.bot;
    });
    var out = sys.map(function (S) { var fr = trimBox(comp, g, Math.max(0, Math.floor(S.y0)), Math.min(H - 1, Math.ceil(S.y1)), Math.round(g0 * 0.6)); fr.g = g0; fr.lines = S.staves.reduce(function (a, st) { return a + st.n; }, 0); return fr; });
    return { systems: out, g: g0 };
  }
  function trimBox(f, g, y0, y1, pad) {
    var W = f.w, x0 = W, x1 = -1, x, y;
    for (y = y0; y <= y1; y++) for (x = 0; x < W; x++) if (g[y * W + x] < INK) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    if (x1 < 0) { x0 = 0; x1 = W - 1; }
    x0 = Math.max(0, x0 - pad); x1 = Math.min(W - 1, x1 + pad);
    var ya = Math.max(0, y0 - pad), yb = Math.min(f.h - 1, y1 + pad);
    return crop(f, x0, ya, x1 - x0 + 1, yb - ya + 1);
  }
  /* 같은 줄인가: 크기가 비슷하고, 잉크가 많은 칸 가운데 서로 다른 칸이 아주 적으면 같은 줄 */
  function sameSystem(a, b) {
    if (Math.abs(a.w - b.w) > Math.max(10, a.w * 0.03) || Math.abs(a.h - b.h) > Math.max(10, a.h * 0.08)) return false;
    var sa = a._sig || (a._sig = inkSig(a)), sb = b._sig || (b._sig = inkSig(b));
    var gw = Math.min(sa.gw, sb.gw), gh = Math.min(sa.gh, sb.gh), best = 1e9, dx, dy, x, y;
    for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
      var D = 0, I = 0;
      for (y = 1; y < gh - 1; y++) for (x = 1; x < gw - 1; x++) {
        var va = sa.sig[y * sa.gw + x], vb = sb.sig[(y + dy) * sb.gw + x + dx];
        if (va > 14 || vb > 14) { I++; var v = va - vb; if (v > 8 || v < -8) D++; }
      }
      var r = I ? D / I : 1; if (r < best) best = r;
    }
    return best < 0.14;
  }
  function inkAmount(f) { var d = f.data, n = 0, i; for (i = 0; i < d.length; i += 4) if (lum(d, i) < INK) n++; return n; }

  /* ───────── 4. 커서형(악보는 멈춰 있음) ───────── */
  async function runPage(src, R, opt, onP) {
    var W = R.w, H = R.h, dur = src.duration, dt = Math.max(0.4, dur / 700), t;
    var maxKeep = Math.max(6, Math.min(16, Math.floor(160e6 / (W * H * 4))));
    var scene = null, pending = null, systems = [], scenes = 0, dropped = 0, dups = 0, headers = 0;
    function finish() {
      if (!scene) return;
      var fr = scene.frames.map(function (f) { return { data: f.data, ox: 0 }; });
      var comp = fr.length > 1 ? composite(fr, W, W, H, 0) : { w: W, h: H, data: scene.frames[0].data };
      var sp = splitSystems(comp); scenes++;
      sp.systems.forEach(function (s) {
        s.n = scene.count; s.t = scene.t0;
        var from = Math.max(0, systems.length - 5), i;
        for (i = systems.length - 1; i >= from; i--) if (sameSystem(systems[i], s)) {
          dups++;
          /* 같은 줄이 또 나오면 더 많은 장으로 만든(더 깨끗한) 쪽을 남긴다 — 덜 나타난(잉크가 적은) 장은 버림 */
          if (s.n > systems[i].n && inkAmount(s) >= inkAmount(systems[i]) * 0.97) { s.t = systems[i].t; systems[i] = s; }
          return;
        }
        systems.push(s);
      });
      scene = null;
    }
    function add(f, sg, tt) {
      scene.count++;
      if (scene.count % scene.stride) return;
      scene.frames.push(f);
      if (scene.frames.length > maxKeep) { scene.frames = scene.frames.filter(function (_, i) { return i % 2 === 0; }); scene.stride *= 2; }
    }
    for (t = 0; t < dur - 0.03; t += dt) {
      if (onP) onP('악보를 여러 장 찍어 모으는 중 · 찾은 줄 ' + systems.length, t / dur);
      var f = await src.grab(t, R, W, H), sg = inkSig(f);
      if (sg.bright < 0.45) { dropped++; continue; }                         // 악보가 안 보이는 장
      if (scene && sigDiff(scene.ref, sg) < 0.10) { add(f, sg, t); pending = null; continue; }
      /* 다른 화면: 바로 다음 장과도 같아야 새 장면으로 친다 (넘어가는 중간의 흐린 장을 버림) */
      if (pending && sigDiff(pending.sg, sg) < 0.10) {
        finish();
        scene = { ref: sg, frames: [pending.f, f], count: 2, stride: 1, t0: pending.t };
        pending = null;
      } else { if (pending) dropped++; pending = { f: f, sg: sg, t: t }; }
    }
    if (pending && !scene) { scene = { ref: pending.sg, frames: [pending.f], count: 1, stride: 1, t0: pending.t }; }
    finish();
    return { systems: systems, info: { scenes: scenes, skipped: dropped, same: dups, step: dt } };
  }

  /* ───────── 5. 흐름형(악보가 옆으로 흐름) ───────── */
  async function runFlow(src, R, opt, onP, speed) {
    var W = R.w, H = R.h, dur = src.duration, FB = 12, TILE = 64;
    var dt = speed > 0 ? Math.max(0.1, Math.min(1.0, W / 12 / speed)) : 0.25;
    if (dur / dt > 1500) dt = dur / 1500;
    var strips = [], cur = null, prevP = null, pred = speed * dt, t, costs = [], cuts = 0, skipped = 0;
    function begin() { cur = { off: 0, buf: [], tiles: [], done: 0, lastStored: -1e9, lastPick: -1 }; }
    function flushTiles(final) {
      /* 화면 왼쪽으로 완전히 나간 조각(또는 마지막)을 확정 */
      var end = final ? Math.ceil((cur.off + W) / TILE) : Math.floor(cur.off / TILE);
      for (; cur.done < end; cur.done++) {
        var x0 = cur.done * TILE, cand = cur.buf.filter(function (b) { return b.off <= x0 && b.off + W >= x0 + TILE; });
        if (!cand.length) {      // 끝 조각: 일부만 걸친 장이라도
          cand = cur.buf.filter(function (b) { return b.off <= x0 && b.off + W > x0; });
          if (!cand.length) { cur.tiles.push(null); continue; }
        }
        var tw = Math.min(TILE, cand.reduce(function (m, b) { return Math.min(m, b.off + W - x0); }, TILE));
        var use = cand; if (use.length > 9) { var st = use.length / 9; use = []; for (var q = 0; q < 9; q++) use.push(cand[Math.floor(q * st)]); }
        var med = composite(use.map(function (b) { return { data: b.f.data, ox: x0 - b.off }; }), W, tw, H, 0);
        /* 가운데값과 가장 닮은 한 장에서 그대로 가져옴 (여러 장을 섞으면 번지므로) */
        var best = -1, bd = 1e18, k, i;
        for (k = 0; k < use.length; k++) {
          var b = use[k], ox = x0 - b.off, d = 0, y, x;
          for (y = 0; y < H; y += 2) for (x = 0; x < tw; x += 2) { var v = lum(b.f.data, (y * W + x + ox) * 4) - lum(med.data, (y * tw + x) * 4); d += v < 0 ? -v : v; }
          var edge = Math.min(ox, W - (ox + tw)) / W;                       // 화면 가장자리는 흐려지는 영상이 많아 조금 불리하게
          d *= edge < 0.06 ? 1.25 : 1;
          if (b.id === cur.lastPick) d *= 0.9;                               // 같은 장을 이어 쓰면 이음매가 줄어듦
          if (d < bd) { bd = d; best = k; }
        }
        var pick = use[best], tile = crop(pick.f, x0 - pick.off, 0, tw, H); cur.lastPick = pick.id;
        var mean = bd / Math.max(1, (H / 2) * (tw / 2));
        cur.tiles.push(mean > 14 ? med : tile);
      }
      cur.buf = cur.buf.filter(function (b) { return final ? false : b.off + W > cur.done * TILE; });
    }
    function endStrip() {
      if (!cur) return; flushTiles(true);
      var n = cur.tiles.length, total = 0, i;
      for (i = 0; i < n; i++) total += cur.tiles[i] ? cur.tiles[i].w : TILE;
      var out = newFrame(total, H), x = 0, y;
      for (i = 0; i < n; i++) {
        var tl = cur.tiles[i], tw = tl ? tl.w : TILE;
        if (tl) for (y = 0; y < H; y++) out.data.set(tl.data.subarray(y * tw * 4, (y + 1) * tw * 4), (y * total + x) * 4);
        x += tw;
      }
      strips.push(out); cur = null; prevP = null;
    }
    var id = 0;
    for (t = 0; t < dur - 0.03; t += dt) {
      if (onP) onP('흐르는 악보를 따라가며 모으는 중', t / dur);
      var f = await src.grab(t, R, W, H), g = gray(f), bright = 0, i;
      for (i = 0; i < g.length; i += 7) if (g[i] > 150) bright++;
      if (bright < g.length / 7 * 0.45) { skipped++; continue; }
      var P = colProfile(g, W, H, FB, 0, W, 0, H);
      if (!cur) { begin(); }
      else {
        var hi = Math.min(Math.round(W * 0.6), Math.max(40, Math.round(pred * 3 + 40)));
        var r = bestShift(shiftCosts(prevP, P, W, FB, 0, hi), 0, pred);
        var typical = costs.length >= 5 ? median(costs) : null;
        if (typical != null && r.cost > Math.max(typical * 4, typical + 6)) {
          /* 넓게 다시 찾아보고, 그래도 안 맞으면 다른 화면으로 넘어간 것 → 새 띠 */
          var r2 = bestShift(shiftCosts(prevP, P, W, FB, 0, Math.round(W * 0.85)), 0, pred);
          if (r2.cost > Math.max(typical * 4, typical + 6)) { endStrip(); cuts++; begin(); r = null; } else r = r2;
        }
        if (r) { cur.off += r.s; costs.push(r.cost); if (costs.length > 60) costs.shift(); if (r.s > 0) pred = pred ? pred * 0.7 + r.s * 0.3 : r.s; }
      }
      prevP = P;
      if (cur.off - cur.lastStored >= W / 24 || !cur.buf.length) { cur.buf.push({ f: f, off: cur.off, id: id++ }); cur.lastStored = cur.off; }
      else { cur.buf[cur.buf.length - 1].last = true; }
      flushTiles(false);
    }
    endStrip();
    var systems = [], bars = 0;
    strips.forEach(function (s) { var c = cutStrip(s, W, opt.perLine || 0); bars += c.bars; c.lines.forEach(function (l) { systems.push(l); }); });
    return { systems: systems, strips: strips, info: { strips: strips.length, cuts: cuts, skipped: skipped, step: dt, bars: bars, length: strips.reduce(function (a, s) { return a + s.w; }, 0) } };
  }

  /* 긴 띠를 마디선에서 잘라 줄로 만든다 */
  function cutStrip(strip, viewW, perLine) {
    var W = strip.w, H = strip.h, A = analyzeRows(strip), g = A.g, x, y, i;
    /* 띠 앞뒤의 빈 곳(악보가 아직 안 들어온 흰 바탕)을 빼고 줄을 찾는다 */
    var colInk = new Int32Array(W); for (x = 0; x < W; x++) { var c = 0; for (y = 0; y < H; y++) if (g[y * W + x] < INK) c++; colInk[x] = c; }
    var xa = 0, xb = W - 1; while (xa < W && colInk[xa] === 0) xa++; while (xb > xa && colInk[xb] === 0) xb--;
    if (xb - xa < 20) return { lines: [], bars: 0 };
    var rowIn = new Int32Array(H); for (y = 0; y < H; y++) { c = 0; for (x = xa; x <= xb; x++) if (g[y * W + x] < INK) c++; rowIn[y] = c; }
    var ST = groupStaves(staffLines(rowIn, xb - xa + 1, 0.5)), g0 = ST.g, staves = ST.staves;
    /* 세로 범위: 줄 + 그 위아래에 붙은 것(코드·가사·박자 기둥). 악보와 동떨어진 띠는 뺌 */
    var y0 = 0, y1 = H - 1;
    var rows = []; var s = -1, last = -1, tiny = Math.max(2, Math.round((g0 || 8) * 0.3));
    for (y = 0; y <= H; y++) { var on = y < H && rowIn[y] >= 2; if (on) { if (s < 0) s = y; last = y; } else if (s >= 0 && (y >= H || y - last > tiny)) { rows.push([s, last]); s = -1; } }
    if (staves.length) {
      var top = staves[0].top, bot = staves[staves.length - 1].bot; y0 = top; y1 = bot;
      rows.forEach(function (r) { var d = r[1] < top ? top - r[1] : (r[0] > bot ? r[0] - bot : 0); if (d <= g0 * 9) { if (r[0] < y0) y0 = r[0]; if (r[1] > y1) y1 = r[1]; } });
    } else if (rows.length) { y0 = rows[0][0]; y1 = rows[rows.length - 1][1]; }
    var pad = Math.round((g0 || 8) * 0.6); y0 = Math.max(0, Math.floor(y0) - pad); y1 = Math.min(H - 1, Math.ceil(y1) + pad);
    /* 마디선: 모든 보표의 맨 윗줄~맨 아랫줄을 빈틈없이 잇는 가는 세로줄 */
    var barX = [];
    if (staves.length) {
      var isBar = new Uint8Array(W);
      for (x = xa; x <= xb; x++) {
        var ok = true;
        for (i = 0; i < staves.length && ok; i++) { var ya = Math.round(staves[i].top), yb = Math.round(staves[i].bot), n = 0; for (y = ya; y <= yb; y++) if (g[y * W + x] < INK) n++; if (n < (yb - ya + 1) * 0.97) ok = false; }
        if (ok) isBar[x] = 1;
      }
      for (x = xa; x <= xb; x++) if (isBar[x]) { var st = x; while (x + 1 <= xb && isBar[x + 1]) x++; if (x - st + 1 <= Math.max(4, g0 * 0.7)) barX.push((st + x) >> 1); }
      /* 겹세로줄·끝줄처럼 바짝 붙은 것은 하나로 */
      barX = barX.filter(function (v, k) { return k === barX.length - 1 || barX[k + 1] - v > g0 * 2.5; });
    }
    var cutsAt = [], lines = [];
    if (barX.length >= 2) {
      var widths = []; for (i = 1; i < barX.length; i++) widths.push(barX[i] - barX[i - 1]);
      var mw = median(widths), target = perLine > 0 ? 0 : Math.max(mw * 1.5, viewW * 0.98);
      /* 첫 마디선 앞(음자리표·TAB 글자, 또는 못갖춘마디)과 끝 마디선 뒤도 살린다 */
      var pts = barX.slice(); if (pts[0] - xa > g0 * 3) pts.unshift(xa); else pts[0] = Math.max(xa, pts[0] - 0); if (xb - pts[pts.length - 1] > g0 * 3) pts.push(xb);
      var a = 0;
      while (a < pts.length - 1) {
        var b = a + 1;
        if (perLine > 0) b = Math.min(pts.length - 1, a + perLine);
        else { while (b + 1 < pts.length && pts[b + 1] - pts[a] <= target) b++; if (b + 1 < pts.length && (pts[b + 1] - pts[a]) - target < target - (pts[b] - pts[a]) && pts[b + 1] - pts[a] <= target * 1.12) b++; }
        /* 끝에 한 마디도 안 되는 자투리가 남으면 앞줄에 붙임 */
        if (pts.length - 1 - b === 1 && pts[pts.length - 1] - pts[b] < mw * 0.5) b = pts.length - 1;
        cutsAt.push([pts[a], pts[b]]); a = b;
      }
    } else {
      /* 마디선을 못 찾으면: 화면 폭만큼씩, 잉크가 가장 적은 세로줄에서 자른다 */
      var pos = xa;
      while (pos < xb) {
        var e = Math.min(xb, pos + Math.round(viewW * 0.95));
        if (e < xb) { var bestX = e, bv = 1e9; for (x = Math.max(pos + 40, e - Math.round(viewW * 0.12)); x <= e; x++) if (colInk[x] < bv) { bv = colInk[x]; bestX = x; } e = bestX; }
        cutsAt.push([pos, e]); pos = e;
      }
    }
    var px = Math.max(3, Math.round((g0 || 8) * 0.35));
    cutsAt.forEach(function (c2, k) {
      var l = Math.max(0, c2[0] - px), r = Math.min(W - 1, c2[1] + px);
      var fr = crop(strip, l, y0, r - l + 1, y1 - y0 + 1); fr.g = g0; fr.lines = staves.reduce(function (acc, st) { return acc + st.n; }, 0); fr.flow = true;
      lines.push(fr);
    });
    return { lines: lines, bars: Math.max(0, barX.length - 1) };
  }

  /* ───────── 6. 전체 ───────── */
  async function run(src, opt, onP) {
    opt = opt || {};
    var P = function (a, b) { return function (t, f) { if (onP) onP(t, a + (b - a) * Math.max(0, Math.min(1, f))); }; };
    var sv = await survey(src, opt, P(0, 0.12)), res;
    if (sv.mode === 'flow') res = await runFlow(src, sv.region, opt, P(0.12, 1), sv.speed);
    else res = await runPage(src, sv.region, opt, P(0.12, 1));
    res.systems.forEach(function (s) { delete s._sig; });
    return { mode: sv.mode, region: sv.region, autoRegion: sv.auto, speed: sv.speed, systems: res.systems, strips: res.strips || null, info: res.info, version: VERSION };
  }

  root.Cap7 = { version: VERSION, run: run, survey: survey, composite: composite, splitSystems: splitSystems, cutStrip: cutStrip, sameSystem: sameSystem, crop: crop, newFrame: newFrame };
})(typeof window !== 'undefined' ? window : globalThis);
