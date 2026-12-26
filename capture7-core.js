/* 수호의 프로그램 리스트 7번 「유튜브 악보 캡처 7」 — 캡처 엔진 (2026-12-05, Claude)
 *
 * 영상에서 악보 부분을 여러 장 찍어, 커서·강조 표시가 없는 깨끗한 악보 줄(system)들로 짜집는다.
 * 화면(DOM)을 쓰지 않아 node 에서도 그대로 시험할 수 있다 (tests/cap7.js).
 *
 *   Cap7.run(src, opt, onProgress) → { mode, region, systems:[{w,h,data}], info }
 *     src = { width, height, duration, grab(t, rect|null, outW, outH) → Promise<{w,h,data(RGBA)}> }
 *     opt = { guitar:0(원본)|1|2, mode:'auto'|'page'|'flow', region:{x,y,w,h}|null, perLine:0(자동)|마디 수 }
 *
 * 방식
 *   page(커서가 움직이고 악보는 멈춰 있음): 같은 화면(장면)의 여러 장을 화소마다 견주어, 잠깐 지나가는 커서·강조색을 빼고 합친 뒤
 *        악보 줄 단위로 자른다. 이미 나온 줄과 같은 줄은 다시 넣지 않는다.
 *   flow(악보가 오른쪽에서 왼쪽으로 흐름): 장마다 흐른 거리를 재서 긴 띠 위에 자리를 잡고, 띠의 조각마다 그 조각이 찍힌 여러 장 가운데
 *        「여러 장의 가운데값」과 가장 닮은(=커서·가림이 없는) 한 장에서 가져온다. 띠는 마디선에서 잘라 줄로 만든다.
 */
(function (root) {
  'use strict';
  var VERSION = '7.15.0';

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
    var aw = Math.min(480, src.width), ah = Math.max(8, Math.round(aw * src.height / src.width));
    var dur = src.duration, n = Math.max(6, Math.min(60, Math.round(dur / 2))), i, p;
    var cnt = new Uint16Array(aw * ah), used = 0, times = [];
    for (i = 0; i < n; i++) times.push(dur * (i + 0.5) / n);
    var region = opt.region || null;
    if (!region && root.SoohoDrums && src.width>=560) {
      // 연주 영상과 자막이 밝아도 오선·마디선과 심벌 모양으로 악보를 먼저 찾는다.
      var dw=Math.min(1440,src.width), dh=Math.round(dw*src.height/src.width);
      for (var pos of [.31,.62,.83]) {
        var probe=await src.grab(dur*pos,null,dw,dh);
        // 보컬 음표와 가사가 심벌처럼 보여도 같은 화면에 6선 타브가 있으면 전체 악보 영역에서 고른다.
        // 원본 전체(0)도 검사한다. 위 오선만 드럼으로 잘라 버리면 아래 TAB을 복구할 수 없다.
        const guitarProbe=pickGuitar(probe,1)?.frame;
        if(guitarProbe){
          if(opt.onPreview && opt.guitar!==2)opt.onPreview(guitarProbe);
          break;
        }
        const layout={};
        root.SoohoDrums.find(probe,layout);
        if(layout.strings===4 || layout.strings===6)break;
        region=root.SoohoDrums.scaled(probe,src.width,src.height);
        if(region){
          // 첫째 줄·마지막 줄은 여백이 달라 음자리표나 끝마디가 잘릴 수 있다.
          if(region.drum && region.w>src.width*.75){region.x=0;region.w=src.width;}
          break;
        }
      }
    }
    if (!region) {
      /* 악보 종이는 「거의 순백」이다. 먼저 순백 기준으로 찾고(밝은 회색 연주 영상·흰 옷이 악보 자리에 섞이지 않게), 못 찾으면 느슨한 기준(누런 종이)으로 다시 찾는다. */
      var cntW = new Uint16Array(aw * ah), cntG = new Uint16Array(aw * ah);
      for (i = 0; i < n; i++) {
        if (onP) onP('영상을 살펴보는 중 (악보 자리 찾기)', 0.6 * i / n, {phase:'region',at:i,total:n});
        var f = await src.grab(times[i], null, aw, ah), d = f.data, pc = 0;
        for (p = 0; p < aw * ah; p++) if (isPaper(d, p * 4)) pc++;
        if (pc < aw * ah * 0.06) continue;           // 악보가 안 보이는 장(검은 화면·인트로)
        used++;
        for (p = 0; p < aw * ah; p++) { var q = p * 4; if (isPaper(d, q)) { cnt[p]++; if (d[q] > 238 && d[q + 1] > 238 && d[q + 2] > 238) cntW[p]++; else if (lum(d, q) > 110) cntG[p]++; } else if (lum(d, q) > 110) cntG[p]++; }
      }
      var findBox = function (C, rowTh, need) {
        var th = Math.max(1, used * need), rowF = new Float32Array(ah), colF = new Float32Array(aw), x, y, c;
        for (y = 0; y < ah; y++) { c = 0; for (x = 0; x < aw; x++) if (C[y * aw + x] >= th) c++; rowF[y] = c / aw; }
        var rr = longestRun(rowF, rowTh * 0.8, Math.max(1, Math.round(ah * 0.03))); if (!rr) return null;
        for (x = 0; x < aw; x++) { c = 0; for (y = rr[0]; y <= rr[1]; y++) if (C[y * aw + x] >= th) c++; colF[x] = c / (rr[1] - rr[0] + 1); }
        var cr = longestRun(colF, rowTh * 0.8, Math.max(1, Math.round(aw * 0.06))); if (!cr) return null;   // 화면에 고정된 굵은 커서가 있어도 악보 자리를 둘로 나누지 않게
        for (y = 0; y < ah; y++) { c = 0; for (x = cr[0]; x <= cr[1]; x++) if (C[y * aw + x] >= th) c++; rowF[y] = c / (cr[1] - cr[0] + 1); }
        rr = longestRun(rowF, rowTh, Math.max(1, Math.round(ah * 0.03))) || rr;
        var k = src.width / aw, ky = src.height / ah;
        var R = { x: Math.round(cr[0] * k), y: Math.round(rr[0] * ky), w: Math.round((cr[1] - cr[0] + 1) * k), h: Math.round((rr[1] - rr[0] + 1) * ky) };
        var inx = Math.ceil(k), iny = Math.ceil(ky);          // 가장자리 한 줄은 영상 화면과 섞여 있으므로 조금 안으로
        if (R.x > 0) { R.x += inx; R.w -= inx; } if (R.x + R.w < src.width) R.w -= inx;
        if (R.y > 0) { R.y += iny; R.h -= iny; } if (R.y + R.h < src.height) R.h -= iny;
        return (R.w * R.h < src.width * src.height * 0.03 || R.h < 40) ? null : R;
      };
      if (used) region = findBox(cnt, 0.5, 0.55);
      /* 밝은 연주 영상(흰 옷·밝은 벽)이 악보 자리에 붙어 들어온 줄을 잘라 낸다: 종이 줄은 흰 바탕 + 검은 잉크이고,
         영상 줄은 「희지도 검지도 않은 옅은 회색·색」이 줄의 절반 가까이를 늘 차지한다. (오선 한 줄은 좁아서 건너뜀) */
      if (region) {
        var k3 = src.width / aw, ky3 = src.height / ah, bx0 = Math.max(0, Math.floor(region.x / k3)), bx1 = Math.min(aw - 1, Math.ceil((region.x + region.w) / k3) - 1);
        var by0 = Math.max(0, Math.floor(region.y / ky3)), by1 = Math.min(ah - 1, Math.ceil((region.y + region.h) / ky3) - 1), good = new Float32Array(ah), yy, xx;
        for (yy = by0; yy <= by1; yy++) { var gcount = 0; for (xx = bx0; xx <= bx1; xx++) if (cntG[yy * aw + xx] >= used * 0.6) gcount++; good[yy] = gcount / (bx1 - bx0 + 1) < 0.25 ? 1 : 0; }
        var gr = longestRun(good, 1, Math.max(1, Math.round(ah * 0.025)));
        if (gr && gr[1] - gr[0] + 1 >= Math.max(6, (by1 - by0 + 1) * 0.2) && (gr[0] > by0 + 1 || gr[1] < by1 - 1)) {
          var ny0 = Math.round(gr[0] * ky3), ny1 = Math.round((gr[1] + 1) * ky3);
          if (gr[0] > by0 + 1) ny0 += Math.ceil(ky3); if (gr[1] < by1 - 1) ny1 -= Math.ceil(ky3);
          ny0 = Math.max(region.y, ny0); ny1 = Math.min(region.y + region.h, ny1);
          if (ny1 - ny0 >= 40) { region.y = ny0; region.h = ny1 - ny0; region.trimmed = true; }
        }
      }
    }
    var auto = !!region;
    if (!region) region = { x: 0, y: 0, w: src.width, h: src.height };
    /* 방식: 0.3초 떨어진 두 장을 여러 곳에서 견주어, 옆으로 밀린 곳이 많으면 흐름형 */
    var mode = opt.mode && opt.mode !== 'auto' ? opt.mode : null, speed = 0;
    var pw = Math.min(480, region.w), ph = Math.max(8, Math.round(pw * region.h / region.w)), FB = 6, GAP = 0.3, shifts = [], pairs = 0, np = 14;
    for (i = 0; i < np && (!mode || mode === 'flow'); i++) {
      if (onP) onP('영상을 살펴보는 중 (악보가 흐르는지 보기)', 0.6 + 0.4 * i / np, {phase:'motion',at:i,total:np});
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
        var xk = x + frames[k].ox; if (xk < 0) xk = 0; else if (xk >= fw) xk = fw - 1;
        var d = frames[k].data, p = ((y + y0) * fw + xk) * 4, r = d[p], g = d[p + 1], b = d[p + 2];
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
      var xp = x + frames[pick].ox; if (xp < 0) xp = 0; else if (xp >= fw) xp = fw - 1;
      var sp = ((y + y0) * fw + xp) * 4, sd = frames[pick].data, op = (y * W + x) * 4;
      od[op] = sd[sp]; od[op + 1] = sd[sp + 1]; od[op + 2] = sd[sp + 2]; od[op + 3] = 255;
    }
    return out;
  }

  /* 잉크 지문: 8화소 칸마다 「그 칸의 밝은 바탕에 견주어 얼마나 어두운가(비율)」의 평균.
     비율로 재므로 분홍·노랑 마디 강조색이 덮여 바탕과 글씨가 함께 물들어도 거의 같은 값이 나온다 → 강조 칸이 옮겨 가도 같은 화면으로 본다. */
  var BS = 8;
  function inkSig(f) {
    var gw = Math.floor(f.w / BS), gh = Math.floor(f.h / BS), sig = new Uint8Array(gw * gh), tint = new Uint8Array(gw * gh), d = f.data, bx, by, x, y, bright = 0;
    var ls = new Uint8Array(BS * BS);
    for (by = 0; by < gh; by++) for (bx = 0; bx < gw; bx++) {
      var mx = 0, i = 0;
      var col = 0;
      for (y = 0; y < BS; y++) for (x = 0; x < BS; x++) { var p = ((by * BS + y) * f.w + bx * BS + x) * 4, l = lum(d, p); ls[i++] = l; if (l > mx) mx = l;
        var r = d[p], g = d[p + 1], b = d[p + 2], hi = r > g ? (r > b ? r : b) : (g > b ? g : b), lo = r < g ? (r < b ? r : b) : (g < b ? g : b); if (hi - lo > 45) col++; }
      if (col >= 6) tint[by * gw + bx] = 1;                    // 색이 든 칸(강조 칸·커서): 화면 비교에서 뺌
      var c = 0; if (mx > 120) { bright++; for (i = 0; i < BS * BS; i++) { var v = (mx - ls[i]) * 255 / mx - 14; if (v > 0) c += v; } }
      sig[by * gw + bx] = Math.min(255, Math.round(c / (BS * BS) * 2));
    }
    return { sig: sig, tint: tint, gw: gw, gh: gh, bright: bright / Math.max(1, gw * gh) };
  }
  function blockDiffers(va, vb) { var v = va - vb, m = va > vb ? va : vb; if (v < 0) v = -v; return v > m * 0.5 + 5; }
  /* 두 장이 다른 화면인가: 잉크가 있는 칸 가운데 달라진 칸의 비율. 커서는 세로 한두 줄만 바꾸므로, 가장 많이 달라진 세로 칸 4줄은 빼고 센다. */
  function sigDiff(a, b) {
    var gw = a.gw, gh = a.gh, col = new Int32Array(gw), I = 0, D = 0, x, y;
    for (y = 0; y < gh; y++) for (x = 0; x < gw; x++) {
      var k = y * gw + x, va = a.sig[k], vb = b.sig[k];
      if (a.tint[k] || b.tint[k]) continue;
      if (va > 8 || vb > 8) { I++; if (blockDiffers(va, vb)) { D++; col[x]++; } }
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
  /* 보표의 가로줄 찾기: 「바로 위아래보다 뚜렷이 어두운 화소」가 가로로 길게 이어진 줄.
     진한 검은 줄뿐 아니라 옅은 회색 줄(밝기 150~200, 바탕 240)도 찾는다 — 어두운 화소 수만 세면 옅은 줄을 못 찾아 줄 나누기·이어 붙이기가 통째로 안 됐다. */
  function staffRows(g, W, H, xa, xb, frac) {
    var lines = [], y, x, d = 3, need = (xb - xa + 1) * (frac || 0.42), on = new Uint8Array(H);
    for (y = d; y < H - d; y++) {
      var c = 0, row = y * W, up = (y - d) * W, dn = (y + d) * W;
      for (x = xa; x <= xb; x++) { var v = g[row + x], a = g[up + x], b = g[dn + x]; if (v < (a < b ? a : b) - 18) c++; }
      if (c >= need) on[y] = 1;
    }
    for (y = 0; y < H; y++) if (on[y]) { var s0 = y; while (y + 1 < H && on[y + 1]) y++; if (y - s0 < 6) lines.push((s0 + y) / 2); }
    return lines;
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
    // A long beam below five evenly spaced staff lines can look like a sixth line.
    // Only discard it from the detector when a separate TAB follows. Keep all pixels.
    for (let k=0;k+1<staves.length;k++){
      const a=staves[k], b=staves[k+1];
      if(a.length!==6 || b.length!==6)continue;
      const step=(a[4]-a[0])/4;
      if(step>=3 && a[5]-a[4]>step*1.65 &&
         a.slice(1,4).every((y,j)=>Math.abs(y-a[0]-(j+1)*step)<=Math.max(1.5,step*.15)))a.pop();
    }
    return { g: g0, staves: staves.filter(function (s) { return s.length >= 3; }).map(function (s) { return { top: s[0], bot: s[s.length - 1], n: s.length, lines: s }; }) };
  }
  /* 악보의 세로 테두리나 템포 기호가 영상 띠에 닿아도 행 잉크가 끊기지 않는다.
     실제 영상 가장자리에서 넓게 어두운 영역 → 밝은 종이로 바뀌는 경계를
     검사한다. 짧은 보표선·빔은 제외하고, 남은 종이 안의 등간격 보표를
     확인한 경우에만 잘라낸다. 종이 첫 행 이후의 원본 픽셀은 그대로 둔다. */
  function trimVideoEdge(f) {
    var W = f.w, H = f.h, d = f.data;
    if (!d || W < 100 || H < 40) return f;
    var step = Math.max(1, Math.floor(W / 400));
    var minBand = Math.max(5, Math.round(W / 240));
    var minPaper = Math.max(3, Math.round(W / 600));
    var limit = Math.min(Math.floor(H * .35), Math.max(24, Math.round(W * .12)));
    function stats(y) {
      var light = 0, dark = 0, n = 0;
      for (var x = Math.floor(W * .015); x < W * .985; x += step) {
        var v = lum(d, (y * W + x) * 4); n++;
        if (v >= 222) light++;
        if (v < 170) dark++;
      }
      return { paper: light / n, dark: dark / n };
    }
    function edge(reverse) {
      var first = stats(reverse ? H - 1 : 0);
      if (first.paper > .45 || first.dark < .35) return 0;
      var dense = 0, white = 0;
      for (var k = 0; k < limit; k++) {
        var a = stats(reverse ? H - 1 - k : k);
        if (a.paper <= .45 && a.dark >= .35) dense++;
        if (a.paper >= .87) {
          if (++white >= minPaper) {
            var n = k - white + 1;
            return n >= minBand && dense >= Math.max(minBand, n * .65) ? n : 0;
          }
        } else white = 0;
      }
      return 0;
    }
    var top = edge(false), bottom = edge(true);
    if (!top && !bottom || H - top - bottom < 32) return f;
    var h = H - top - bottom;
    var clean = Object.assign({}, f, { h: h, data: d.subarray(top * W * 4, (H - bottom) * W * 4) });
    var lines = staffRows(gray(clean), W, h, 0, W - 1, .42);
    // A single thick line or a photo alone cannot positively identify a score.
    var hasStaff = lines.some(function (y, i) {
      if (i + 3 >= lines.length) return false;
      var gap = (lines[i + 3] - y) / 3;
      return gap >= 3 && gap <= h / 3 &&
        [1, 2, 3].every(function (k) { return Math.abs(lines[i + k] - lines[i + k - 1] - gap) <= Math.max(1.5, gap * .25); });
    });
    if (!hasStaff) return f;
    clean.trimTop = (f.trimTop || 0) + top;
    return clean;
  }

  /* 첫 줄과 끝 줄에 붙은 연주 화면은 넓은 면이 여러 행에 걸쳐 어둡다.
     종이 여백으로 완전히 떨어진 덩어리만 제외해 가사·코드표·기둥을 보존한다.
     긴 흐름형 띠도 원본 픽셀을 복사하지 않고 같은 범위로 본다. */
  function capturePaper(f, viewW) {
    f = trimVideoEdge(f);
    var W = f.w, H = f.h, A = analyzeRows(f), rows = A.rowInk;
    A.top = f.trimTop || 0;
    var gap = Math.max(3, Math.round(viewW / 240)), blank = Math.max(1, W * 0.002);
    var top = 0, end = H, kept = false, first = -1, last = -1, dense = 0, run = 0, i;
    /* 가장자리에 한두 행만 걸친 경우, 굵기가 고른 보표선과 달리
       진한 부분과 중간 밝기의 부분이 함께 넓게 남는지 확인한다. */
    function mixedEdge(y) {
      var dark = 0, mid = 0;
      for (var x = 0; x < W; x++) {
        var v = A.g[y * W + x];
        if (v < 60) dark++;
        else if (v < INK) mid++;
      }
      return dark > W * 0.12 && mid > W * 0.12;
    }
    for (i = 0; i <= H; i++) {
      if (i < H && rows[i] > blank) {
        if (first < 0) first = i;
        last = i;
        run = rows[i] >= W * 0.38 ? run + 1 : 0;
        if (run > dense) dense = run;
      } else {
        run = 0;
        if (first < 0 || (i < H && i - last < gap)) continue;
        var edge = first === 0 ? first : last === H - 1 ? last : -1;
        if (dense >= Math.max(gap, (last - first + 1) * 0.45) ||
            (edge >= 0 && dense && last - first < gap && mixedEdge(edge))) {
          if (!kept) top = last + 1 + Math.floor(gap / 2);
          else if (end === H) end = first - Math.floor(gap / 2);
        } else { kept = true; end = H; }
        first = -1; dense = 0;
      }
    }
    if (!kept || end <= top) return null;
    if (top || end < H) {
      /* 영상과 떨어져 있던 빈 여백을 줄이고 기호 바깥에는 기존 여백을 남긴다. */
      var a = top, b = end;
      while (a < b && !rows[a]) a++;
      while (b > a && !rows[b - 1]) b--;
      top = Math.max(top, a - 6); end = Math.min(end, b + 6);
      A.top += top;
      f = Object.assign({}, f, { h: end - top, data: f.data.subarray(top * W * 4, end * W * 4), trimTop: A.top });
      A.g = A.g.subarray(top * W, end * W); A.rowInk = rows.subarray(top, end);
    }
    A.frame = f;
    return A;
  }

  /* 오선 없이 두세 번만 치는 끝마디에는 등간격 판정을 쓸 수 없다.
     같은 높이에서 가는 기둥 두 개가 각각 왼쪽 아래 빗금으로 이어지는지 확인한다. */
  function shortStrums(A) {
    var W = A.frame.w, H = A.frame.h, g = A.g;
    var stems = new Int32Array(W), min = Math.max(8, Math.round(H * 0.08));
    for (var y = 0; y < H - 4; y++) {
      var first = -1;
      for (var x = 0; x < W; x++) {
        var k = y * W + x;
        if (g[k] >= INK) { stems[x] = 0; continue; }
        var n = ++stems[x];
        if (n < min || g[k + W] < INK || x < 4 || x + 1 >= W) continue;
        var side = Math.max(2, Math.round(n / 7)), mid = k - Math.floor(n / 2) * W;
        if (x < side || x + side >= W || g[mid - side] < INK || g[mid + side] < INK) continue;
        var d = Math.max(4, Math.round(n / 4));
        if (y + d >= H || x <= d || g[k + d * W] < INK) continue;
        var j = 1;
        while (j <= d) {
          var p = k + j * (W - 1);
          if (g[p - 1] >= INK && g[p] >= INK && g[p + 1] >= INK) break;
          j++;
        }
        if (j <= d) continue;
        if (first < 0) first = x;
        else if (x - first > W * 0.18) return true;
      }
    }
    return false;
  }

  /* 오선이나 TAB이 없는 경우도 있다. 한 줄 리듬은 가는 가로선이 있고,
     선이 생략된 리듬은 같은 높이에 기둥·빗금이 가로로 여러 번 나타난다.
     짧은 마지막 마디는 잉크가 실제 있는 폭에서 보표를 한 번 더 확인한다. */
  function rhythmOrShortStaff(A, lines) {
    var W = A.frame.w, H = A.frame.h, g = A.g, left = W, right = -1, hits = 0;
    /* 글자 위아래에 따로 그은 구분선은 보표가 아니다. 선 가까이에도 기호가 있어야 한다. */
    function markedLine(guides, x0, x1) {
      var width = x1 - x0 + 1, reach = Math.max(3, Math.min(8, Math.round(width / 400)));
      for (var i = 0; i < guides.length; i++) {
        var row = Math.round(guides[i]), marked = false;
        for (var j = Math.max(0, row - reach); j <= Math.min(H - 1, row + reach); j++) {
          if (j !== row && A.rowInk[j] > 1 && A.rowInk[j] < width * 0.4) marked = true;
        }
        if (!marked) continue;
        /* 글자의 윗획이 한 높이에 늘어선 경우를 제외한다. */
        var span = 0;
        for (var x = x0; x <= x1; x++) {
          var k = row * W + x;
          if (g[k] < 225 || g[k - W] < 225 || g[k + W] < 225) span++;
          else span = 0;
          if (span >= width * 0.18) return true;
        }
      }
      return false;
    }
    if (markedLine(lines, 0, W - 1)) return true;
    /* 선 없는 스트로크 악보는 일정한 간격의 기둥이나 빗금이 반복된다.
       서로 다른 세 높이에서 반복이 보여야 한다. */
    for (var y = 0; y < H; y++) {
      if (!A.rowInk[y]) continue;
      var prev = -1, step = 0, chain = 0, start = -1, repeated = false;
      for (var x = 0; x < W; x++) {
        if (g[y * W + x] >= INK) continue;
        var x0 = x;
        while (x + 1 < W && g[y * W + x + 1] < INK) x++;
        if (x0 < left) left = x0;
        if (x > right) right = x;
        var mid = (x0 + x) / 2, dx = mid - prev;
        if (prev >= 0 && dx > (x - x0 + 1) * 2) {
          if (chain && Math.abs(dx - step) <= Math.max(1.5, step * 0.09)) chain++;
          else { chain = 1; start = prev; }
          if (chain >= 3 && mid - start > W * 0.34) repeated = true;
        } else chain = 0;
        step = dx; prev = mid;
      }
      if (repeated && ++hits >= 3) return true;
    }
    if (right - left < W * 0.12) return false;
    if (shortStrums(A)) return true;
    if (right - left >= W * 0.9) return false;
    var inner = staffRows(g, W, H, left, right, 0.5);
    return markedLine(inner, left, right);
  }

  /* 예전 저장본의 한 줄을 다시 검사한다. 이미 나눠진 줄의 폭과 마디 위치는
     그대로 두고, 떨어진 영상 띠를 뺀 경우에만 가사 좌표용 세로 이동량을 준다. */
  function reviewSaved(f) {
    if (f.flow) return f;
    if (f.g > 0) return trimVideoEdge(f);
    var A = capturePaper(f, f.w);
    if (!A) return null;
    var lines = staffRows(A.g, f.w, A.frame.h, 0, f.w - 1, 0.42);
    if (!groupStaves(lines).staves.length && !rhythmOrShortStaff(A, lines)) return null;
    if (A.frame !== f) A.frame.trimTop = A.top;
    return A.frame;
  }

  // 보컬 오선과 여러 타브가 한 마디선으로 이어져도, 같은 시각의 기타는 한 단만 쓴다.
  // 화면마다 단의 높이가 달라질 수 있으므로 합성한 장면마다 다시 찾는다.
  // 같은 마디를 오선과 TAB으로 표시한 한 쌍. 별도 악기나 다음 줄은 붙이지 않는다.
  function scoreTabPair(g,w,staves) {
    if(staves.length!==2 || staves[0].n!==5 || staves[1].n!==6)return false;
    var score=staves[0], tab=staves[1], gap=(tab.bot-tab.top)/5;
    if(tab.top-score.bot>gap*18)return false;
    function bar(st,x){
      var top=Math.round(st.top),bot=Math.round(st.bot),count=0;
      for(var y=top;y<=bot;y++)if(g[y*w+x]<196)count++;
      return count>=(bot-top+1)*.90;
    }
    var seen=0,last=-Infinity, tolerance=Math.max(2,Math.round(gap*.22));
    for(var x=0;x<w;x++){
      if(x-last<gap*2 || !bar(tab,x))continue;
      for(var j=Math.max(0,x-tolerance);j<=Math.min(w-1,x+tolerance);j++)if(bar(score,j)){
        last=x;if(++seen===2)return true;
        break;
      }
    }
    return false;
  }
  // 오선 위의 덧줄까지 여섯 줄로 읽은 경우, 양쪽 마디선이 맞는 하단 TAB만 연주한다.
  // 원본 오선은 박자 판독과 출력에 그대로 사용한다.
  // Some scrolling pages show the first few pixels of the following chord row.
  // Only remove an isolated edge fragment below the TAB rhythm and a clear gap.
  function pairBottom(g,w,h,tab){
    const d=(tab.bot-tab.top)/5;
    let start=h-1;
    const ink=y=>{
      let n=0;
      for(let x=1;x<w-1;x++)if(g[y*w+x]<190&&++n>=3)return true;
      return false;
    };
    if(h-tab.bot<d*3 || !ink(start)&&!ink(start-1)&&!ink(start-2))return h;
    while(start>tab.bot+2*d&&!ink(start))start--;
    while(start>tab.bot+2*d&&ink(start))start--;
    if(h-start>d*1.5)return h;
    let y=start;
    while(y>tab.bot+1.8*d&&!ink(y))y--;
    return start-y>=d*.55 ? Math.round((start+y)/2) : h;
  }
  function pairedSheet(f){
    const g=gray(f), staves=groupStaves(staffRows(g,f.w,f.h,0,f.w-1,.35)).staves;
    if(!scoreTabPair(g,f.w,staves))return null;
    const h=pairBottom(g,f.w,f.h,staves[1]);
    return h<f.h ? {...f,...crop(f,0,0,f.w,h)} : f;
  }
  function scoreTabGrid(f){
    const g=gray(f), staves=groupStaves(staffRows(g,f.w,f.h,0,f.w-1,.35)).staves;
    return scoreTabPair(g,f.w,staves) ? staves[1] : null;
  }
  function pairedFrets(model,canvas){
    const w=canvas.width,h=canvas.height;
    const f={w,h,data:canvas.getContext('2d').getImageData(0,0,w,h).data};
    const tab=scoreTabGrid(f);
    if(!tab)return;
    const gap=(tab.bot-tab.top)/5;
    const hits=model.staves.filter(s=>s.lines.length===6 &&
      s.lines.every((l,i)=>Math.abs(l.y-tab.lines[i])<gap*.22));
    if(hits.length!==1)return;
    const staff=hits[0];
    model.staves=hits;
    model.pairedStaff=staff;
    // 두 프렛 사이의 짧은 사선은 슬라이드다. 위 오선에 양쪽 두 기둥만 있는 경우에 한한다.
    for(const line of staff.lines){
      const ds=model.digits.filter(d=>d.box&&!d.reject&&!d.ignored&&!d.merged&&Math.abs(d.y-line.y)<gap*.22).sort((a,b)=>a.x-b.x);
      for(let i=1;i+1<ds.length;i++){
        const l=ds[i-1],d=ds[i],r=ds[i+1],box=d.box;
        if(d.verified||d.vec||d.twoDigit||r.x-l.x>gap*2.05||r.x-l.x<gap*1.25||
           Math.abs(l.x+r.x-2*d.x)>gap*.28||box[3]-box[1]>gap*.56||box[2]-box[0]>gap*.46||
           [l,r].some(v=>v.box[3]-v.box[1]<gap*.64))continue;
        const notes=model.noteBeat?.systems?.find(s=>s.bot<staff.top)?.bars
          ?.find(b=>b.x0<l.x&&b.x1>r.x&&b.units===16)?.events?.filter(e=>!e.rest&&e.x>l.x-gap*.55&&e.x<r.x+gap*.55);
        if(notes?.length!==2||Math.abs(notes[1].x-notes[0].x-r.x+l.x)>gap*.2)continue;
        // 사선 양 끝의 잉크 중심은 반대편에 있어야 한다.
        const ends=[[],[]];
        for(let y=box[1];y<=box[3];y++)for(let x=box[0];x<=box[2];x++){
          if(Math.abs(y-line.y)>gap*.09&&f.data[4*(y*w+x)+1]<160)ends[+(y>line.y)].push(x);
        }
        const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
        if(ends.every(a=>a.length>=2)&&Math.abs(mean(ends[0])-mean(ends[1]))>gap*.13){
          d.ignored=d.reject=true;l.slideToNext=true;
        }
      }
    }
    // 오선과 타브에 공통인 경계만 사용한다. 끝의 짧은 쉼마디도 앞 마디로 당기지 않는다.
    const row=repeatRow(f);
    if(staff.bars?.length>=2 && row?.bars.length && row.bars.every(b=>b.right>b.left &&
       (b===row.bars[0] || staff.bars.some(x=>Math.abs(x-b.left)<gap*.35))) &&
       staff.bars.every(x=>row.lines.some(l=>Math.abs(l.x-x)<gap*.35))){
      staff.partEdges=[row.bars[0].left,...row.bars.map(b=>b.right)];
    }
    // 한 프렛 폭 안에서 같은 줄에 놓인 두 획만 결합한다. 가운데 줄이 이어져 있으면 별개 음이다.
    for(const line of staff.lines){
      const digits=model.digits.filter(d=>d.box&&!d.reject&&!d.ignored&&!d.merged&&Math.abs(d.y-line.y)<gap*.22).sort((a,b)=>a.x-b.x);
      for(let i=0;i+1<digits.length;i++){
        const a=digits[i],b=digits[i+1],A=a.box,B=b.box;
        if(String(a.label)!=='1'||!/^\d$/.test(b.label)||a.verified||b.verified||a.vec||b.vec||
           a.paren||b.paren||a.twoDigit||b.twoDigit||A[2]-A[0]>.4*gap||
           Math.abs(A[1]-B[1])>.14*gap||Math.abs(A[3]-B[3])>.14*gap||
           A[3]-A[1]<gap*.57||A[3]-A[1]>gap||B[0]<=A[2]||B[0]-A[2]>gap*.43||
           B[2]-A[0]>gap*1.19||B[0]-A[0]<gap*.43||B[0]-A[0]>gap*.73||
           (i && A[0]-digits[i-1].box[2]<gap*.45)||
           (digits[i+2]&&digits[i+2].box[0]-B[2]<gap*.45))continue;
        let joined=true;
        for(let x=A[2]+1;x<B[0];x++){
          const at=(Math.round(line.y)*w+x)*4+1;
          if(Math.min(f.data[at],f.data[at-4*w],f.data[at+4*w])<180){joined=false;break;}
        }
        if(!joined)continue;
        a.was=a.label;a.label='1'+b.label;a.twoDigit=a.pairLead=true;
        a.box=[A[0],Math.min(A[1],B[1]),B[2],Math.max(A[3],B[3])];
        a.x=(A[0]+B[2])/2;
        b.merged=b.ignored=b.reject=true;
        i++;
      }
    }
    try{retryPairedBeats(model,canvas,staff);}catch(e){console.warn('오선 박자 재검사 생략',e);}
  }
  // 오선의 박자 합이 틀린 마디만 축소해 다시 읽는다. 프렛과 음표의 위치가
  // 모두 일치할 때만 후보로 넘기며 실제 박자표 검증은 TabScan에서 한다.
  function retryPairedBeats(model,canvas,staff){
    const system=model.noteBeat?.systems?.find(s=>s.bot<staff.top);
    if(!system || !root.NoteBeat || !canvas.ownerDocument || system.g<10)return;
    const g=staff.gap;
    const digits=model.digits.filter(d=>!d.ignored&&!d.reject&&!d.merged&&
      d.y>=staff.top-g*.25&&d.y<=staff.bot+g*.25&&/^(?:\d{1,2}|X)$/.test(d.label));
    const pending=system.bars.filter(b=>b.units!==16&&!b.full &&
      digits.some(d=>d.x>b.x0&&d.x<b.x1));
    if(!pending.length)return;
    const small=canvas.ownerDocument.createElement('canvas');
    for(const ratio of [.9,.66]){
      small.width=Math.floor(canvas.width*ratio);small.height=Math.floor(canvas.height*ratio);
      small.getContext('2d').drawImage(canvas,0,0,small.width,small.height);
      const scale=small.width/canvas.width;
      const alt=root.NoteBeat.readAll(small).systems.find(s=>Math.abs(s.top/ratio-system.top)<system.g*.4);
      if(!alt)continue;
      for(const bar of pending){
        if(bar.pairedRhythm)continue;
        const other=alt.bars.find(b=>b.units===16&&!b.full&&Math.abs(b.x0/scale-bar.x0)<g*.6&&Math.abs(b.x1/scale-bar.x1)<g*.6);
        if(!other)continue;
        const events=other.events.map(e=>({...e,x:e.x/scale}));
        const notes=events.filter(e=>!e.rest),xs=[];
        for(const d of digits.filter(d=>d.x>bar.x0&&d.x<bar.x1).sort((a,b)=>a.x-b.x)){
          if(!xs.length||d.x-xs[xs.length-1]>g*.55)xs.push(d.x);
        }
        if(xs.length<2||xs.length!==notes.length||notes.some((n,i)=>Math.abs(n.x-xs[i])>g*.85))continue;
        bar.pairedRhythm={events,units:other.units};
      }
    }
  }
  // 아래 프렛의 중심과 위 기둥은 음표 머리 반 폭만큼 어긋날 수 있다.
  // 마디 양끝, 음 개수, 모든 열, 박자 합이 맞을 때만 기존 추정 길이를 교체한다.
  function alignPairedRhythm(tab,models,canvases){
    if(!tab.report?.scoreTab||tab.tuning?.length!==6||!tab.timeSig)return;
    const size=16*tab.timeSig[0]/tab.timeSig[1];
    for(const [index,bar] of tab.bars.entries()){
      const {at,beats}=bar,m=models[at?.page],staff=m?.pairedStaff;
      if(!staff||beats.length<2)continue;
      for(const d of m.digits.filter(d=>d.slideToNext&&d.x>at.left&&d.x<at.edge)){
        const i=beats.findIndex(t=>Math.abs(t.src?.x-d.x)<staff.gap*.25);
        const n=beats[i]?.notes[0],next=beats[i+1]?.notes[0];
        if(n&&next&&n.string===next.string&&n.fret!==next.fret&&!n.slide){
          n.slide=2;delete n.hopoOrigin;
        }
      }
      if(beats.some(t=>!t.src||t.triplet||t.grace?.length||!t.notes.length))continue;
      const sys=m.noteBeat?.systems?.find(s=>s.bot<staff.top && staff.top-s.bot<16*s.g);
      if(!sys)continue;
      const g=sys.g,cols=beats.map(t=>t.src.x);
      const nb=sys.bars.find(b=>Math.abs(b.x0-at.left)<g && Math.abs(b.x1-at.edge)<g);
      if(!nb||nb.full||nb.events.length!==cols.length||nb.events.some(e=>e.rest))continue;
      const ns=nb.events,units=ns.map(e=>e.units);
      const match=i=>Math.abs(ns[i].x-cols[i])<g*.95;
      const c=canvases[at.page],ctx=c.getContext('2d');
      let triple=-1,corrected=false;
      // 점2분음표 뒤의 8분 셋잇단음표 등. 세 음 위의 끊어진 괄호와 중앙 숫자를 확인한다.
      if(nb.units===size+2&&ns.every((_,i)=>match(i))){
        for(let i=0;i+2<ns.length;i++){
          if(!units.slice(i,i+3).every(u=>u===2))continue;
          const x=cols[i],z=cols[i+2],w=z-x;
          if(w<g*3||w>g*11||Math.abs(cols[i+1]-(x+z)/2)>w*.15)continue;
          const y=Math.max(0,Math.round(sys.bot-8*g)),h=Math.round(sys.bot-4.2*g)-y;
          const left=Math.round(x),width=Math.round(w);
          if(h<3||width<5)continue;
          const pixels=ctx.getImageData(left,y,width,h).data;
          const ink=(a,b)=>pixels[4*(b*width+a)+1]<145;
          let bracket=false;
          for(let k=0;k<h&&!bracket;k++){
            let count=0;
            for(let j=0;j<width;j++)if((j<width*.33||j>width*.67)&&ink(j,k))count++;
            if(count<width*.52)continue;
            let up=0,down=0;
            for(let j=Math.floor(width*.39);j<width*.61;j++)for(let r=0;r<h;r++){
              if(ink(j,r)&&Math.abs(r-k)>g*.22){if(r<k)up++;else down++;}
            }
            bracket=up>g*.4&&down>g*.4;
          }
          if(bracket){triple=i;break;}
        }
        if(triple<0)continue;
      }else if(nb.units===size+.5){
        // 붙은 임시표를 기둥으로 오인한 경우. 누락된 열의 긴 기둥과 바로 앞의 3중 빔을 확인한다.
        const bad=ns.map((_,i)=>i).filter(i=>!match(i));
        const i=bad[0];
        if(bad.length!==1||i<3||units[i]!==1||!units.slice(i-3,i).every(u=>u===.5)||
            Math.abs(ns[i].x-ns[i-1].x)>g*.6||!ns[i].acc)continue;
        const x=Math.round(cols[i]+ns[i-1].x-cols[i-1]),y=Math.max(0,Math.round(sys.bot-7*g));
        const w=Math.round(g*1.4),h=Math.round(sys.bot-y),pixels=ctx.getImageData(x-w+Math.round(g*.25),y,w,h).data;
        let stem=false,beams=false;
        for(let j=0;j<w;j++){
          let runs=0,len=0;
          for(let k=0;k<h;k++){
            if(pixels[4*(k*w+j)+1]<150){len++;if(j>w*.5&&len>=g*3)stem=true;}
            else if(len){if(len>=g*.22&&len<=g*.68)runs++;len=0;}
          }
          if(j<w*.45&&runs===3)beams=true;
        }
        if(!stem||!beams)continue;
        units[i]=.5;corrected=true;
      }else continue;
      if(!units.every(u=>[.5,1,2,3,4,6,8,12,16].includes(u))||
          units.reduce((s,v)=>s+v,0)-(triple>=0?2:0)!==size)continue;
      beats.forEach((t,i)=>{t.units=units[i];if(triple>=0&&i>=triple&&i<triple+3)t.triplet=true;});
      const resolved=Math.max(0,beats.length-(at.timed||0));
      tab.report.guessedBeats=Math.max(0,(tab.report.guessedBeats||0)-resolved);
      Object.assign(at,{raw:size,timed:beats.length});delete at.review;
      (tab.report.pairedTiming ||= []).push({bar:index+1,kind:corrected?'beam':'triplet'});
    }
  }
  function pickGuitar(f, part, sections) {
    var w = f.w, h = f.h, g = gray(f), rows = staffRows(g, w, h, 0, w - 1, .35);
    var tabs = [], i, k;
    for (i = 0; i + 5 < rows.length; i++) {
      var gap = (rows[i+5] - rows[i]) / 5;
      if (gap < 4 || gap > w / 12) continue;
      for (k = 1; k < 5; k++) {
        if (Math.abs(rows[i+k] - rows[i] - gap*k) > Math.max(1.4,gap*.12)) break;
      }
      if (k !== 5) continue;
      tabs.push({i:i, top:rows[i], bot:rows[i+5], gap:gap});
      i += 5;
    }
    if (!tabs.length) return null;
    // 각자 다음 마디로 이어지는 독립된 줄과 위아래로 연결된 합주 파트를 구분한다.
    function parallel(a,b) {
      var start = Math.round(a.bot), end = Math.round(b.top), hits = 0, last = -10;
      for (var x = 0; x < w; x++) {
        if (g[(start+1)*w+x] >= INK && g[(start-1)*w+x] >= INK) continue;
        var count = 0, y;
        for (y = start+1; y < end; y++) if (g[y*w+x] < INK) count++;
        if (count >= (end-start-1)*.92) return true;
        if (x < w*.08 || x > w*.92 || x-last < a.gap) continue;
        count = 0;
        for (y = Math.round(a.top); y < start; y++) if (g[y*w+x] < INK) count++;
        if (count < a.gap*4.6) continue;
        count = 0;
        for (y = end; y < b.bot; y++) if (g[y*w+x] < INK) count++;
        if (count >= b.gap*4.6) { last=x; if (++hits >= 2) return true; }
      }
      return false;
    }
    // 마디 폭이 같은 두 행도 서로 다른 기타로 오인하지 않는다.
    if(tabs.length>1){
      const groups=groupStaves(rows).staves;
      if(groups.length===tabs.length*2 && tabs.every((t,i)=>scoreTabPair(g,w,groups.slice(2*i,2*i+2)))){
        // 합주용 세로선이 행 사이까지 이어져 있으면 기존 파트 선택을 유지한다.
        const start=Math.ceil(groups[1].bot)+1,end=Math.floor(groups[2].top);
        let connected=false;
        for(let x=0;x<w&&!connected;x++){
          let n=0;
          for(let y=start;y<end;y++)if(g[y*w+x]<INK)n++;
          connected=n>(end-start)*.9;
        }
        if(!connected)return null;
      }
      if(!parallel(tabs[0],tabs[1]))return null;
    }
    // 기타 1 전체가 끝나고 기타 2가 처음부터 나오는 영상은 위쪽 한 단의
    // 왼쪽 악기명이 바뀔 때만 파트를 바꾼다. 동시 표시된 단은 기존 순서를 쓴다.
    var index=part;
    if(sections && root.TabScan && root.TabScan.guitarLabel){
      var a=tabs[0], x0=0;
      for(;x0<w*.32;x0++){
        var count=0;
        for(var y=Math.ceil(a.top);y<=a.bot;y++)if(g[y*w+x0]<185)count++;
        if(count>4.65*a.gap)break;
      }
      var label=root.TabScan.guitarLabel(function(x,y){return g[y*w+x]<166;},x0,a.top,a.gap);
      // 아래 파트의 박자 기둥이 화면 밖으로 잘리면 그 단은 독립된 기타 2가 아니다.
      // 완전한 두 단에 1, 2가 나란히 표시된 경우에는 동시에 읽는 기존 방식을 쓴다.
      if(label){
        const next=tabs[1], paired=label===1 && next && next.bot+next.gap*2<h &&
          root.TabScan.guitarLabel(function(x,y){return g[y*w+x]<166;},x0,next.top,next.gap)===2;
        sections.active=paired?0:label;
      }
      if(sections.active){
        if(sections.active!==part){sections.other++;return {missing:true};}
        index=1;
      }
    }
    var tab = tabs[index-1];
    // 두 번째가 잘렸을 때 맨 위 단이나 세 번째 단을 대신 넣지 않는다.
    if (!tab || (index === 2 && (tab.i > tabs[0].i+7 || Math.abs(tabs[0].gap-tab.gap) > tab.gap*.2))) return {missing:true};
    var prev = rows[tab.i-1], next = rows[tab.i+6], d = tab.gap;
    // 긴 박자 빔 한 줄이 타브 사이에 끼어도 다음 타브의 첫 줄을 경계로 삼는다.
    if (index === 2) prev = tabs[0].bot;
    if (tabs[index] && tabs[index].i <= tab.i+7) next = tabs[index].top;
    else if (next != null && rows[tab.i+7]-next > d*1.4 &&
             Math.abs(rows[tab.i+8]-rows[tab.i+7]-d) < d*.2) next = rows[tab.i+7];
    // 가사와 다음 단 숫자를 피하고, 연결 세로선 외에 잉크가 적은 곳에서 자른다.
    function boundary(lo, hi, ideal) {
      lo = Math.max(0,Math.ceil(lo)); hi = Math.min(h-1,Math.floor(hi));
      var best = Infinity, at = lo;
      for (var y = lo; y <= hi; y++) {
        var cost = Math.abs(y-ideal)/d;
        for (var x = 0; x < w; x++) if (g[y*w+x] < INK) cost++;
        if (cost < best) { best = cost; at = y; }
      }
      return at;
    }
    var top = prev == null ? 0 : boundary(Math.max(prev+d*.8,tab.top-d*3.4),tab.top-d*.65,
      tab.top-Math.min((tab.top-prev)*(index === 2 ? .32 : .62),d*3.1));
    var end = next == null ? Math.min(h-1, Math.round(tab.bot+d*4.1)) : boundary(tab.bot+d*.65,Math.min(next-d*.75,tab.bot+d*3.65),
      tab.bot+Math.min((next-tab.bot)*.72,d*3));
    // 빔과 잇단음표 괄호 사이의 작은 공백에서 자르지 않는다.
    // 같은 폭의 빔 바로 밑에 좌우 괄호와 가운데 숫자가 떨어져 있는 경우만 연장한다.
    function tupletBottom(st, below) {
      var gap = st.gap, bottom = st.bot, last = -1;
      var limit = Math.min(h-1, Math.floor(bottom+gap*4.65),
        below == null ? h-1 : Math.floor(below-gap*.75));
      function mark(x0,x1,y) {
        var len = x1-x0, first = -1, low = -1, bracket = false, center = false;
        for (var j = y+1; j <= limit; j++) {
          // 압축 때문에 빔 끝의 가는 세로선이 한 화소 더 남기도 한다.
          if (j-y <= Math.max(1,Math.floor(gap*.08))) continue;
          var bits = 0;
          for (var xx = x0; xx < x1; xx++) {
            if (g[j*w+xx] < INK) {
              var u = (xx-x0+.5)/len;
              bits |= u < .25 ? 1 : u > .75 ? 4 : 2;
            }
          }
          if (!bits) {
            if (first >= 0 || j-y > gap*.95) break;
            continue;
          }
          if (first < 0) {
            if (j-y < Math.max(2,gap*.16)) return;
            first = j;
          }
          if (bits === 7) bracket = true;
          if (bracket && bits === 2) center = true;
          low = j;
        }
        if (center && low-first+1 >= gap*.5 && low-first+1 <= gap*1.35)
          last = Math.max(last,low);
      }
      for (var y = Math.floor(bottom+gap*1.7); y <= Math.min(limit,bottom+gap*3.1); y++) {
        for (var x = 0; x < w;) {
          if (g[y*w+x] >= INK) { x++; continue; }
          var start = x++;
          while (x < w && g[y*w+x] < INK) x++;
          if (x-start >= gap*1.1 && x-start <= gap*5) mark(start,x,y);
        }
      }
      return last < 0 ? -1 : Math.min(limit,last+Math.max(1,Math.round(gap*.16)));
    }
    end = Math.max(end,tupletBottom(tab,next));
    if (index === 2) top = Math.max(top,tupletBottom(tabs[0],tab.top)+1);
    if(tabs.length===1 && scoreTabPair(g,w,groupStaves(rows).staves)){
      // 종이 위쪽을 통째로 남겨 떨어져 있는 코드와 옅은 마디 번호도 보존한다.
      var pair=crop(f,0,0,w,Math.min(end+1,pairBottom(g,w,h,tab)));
      pair.g=d; pair.lines=11; pair.guitar=part;
      return {frame:pair};
    }
    var frame = crop(f,0,top,w,end-top+1);
    // 인식값이 불확실해도 원래 기호를 남긴다. 등호의 두 획과 오른쪽 숫자,
    // 왼쪽 음표가 있는 좁은 구역만 복사해서 제목과 가사가 섞이지 않게 한다.
    function tempoBox(y0,step){
      var left=0;
      while(left<w && g[Math.round(y0)*w+left]>180)left++;
      var limit=Math.min(w,Math.ceil(left+26*step)),lo=Math.max(0,Math.floor(y0-step*12));
      var hi=Math.floor(y0-1.5*step);
      for(var y=lo;y<hi;y++)for(var x=Math.max(0,Math.floor(left-4*step));x<limit;){
        if(g[y*w+x]>=183){x++;continue;}
        var a=x++;
        while(x<limit && g[y*w+x]<183)x++;
        var u=x-a;
        if(u<Math.max(3,.32*step)||u>1.9*step)continue;
        var blank=false;
        for(var j=y+1;j<Math.min(hi,y+u*1.15);j++){
          var count=0;
          for(var i=a;i<x;i++)if(g[j*w+i]<183)count++;
          if(!count){blank=true;continue;}
          if(!blank || count<u*.7 || j-y<u*.21)continue;
          var up=Math.max(0,Math.floor(y-1.25*u)),down=Math.min(hi,Math.ceil(j+1.25*u));
          var end=x,top=down,bottom=up;
          for(i=x+1;i<Math.min(w,x+u*6);i++){
            if(i-end>u*1.55+1)break;
            for(var r=up;r<=down;r++)if(g[r*w+i]<190){
              end=i;top=Math.min(top,r);bottom=Math.max(bottom,r);
            }
          }
          if(end-x<u*1.25 || bottom-top<u*.7 || bottom-top>2.4*step)continue;
          var begin=a;
          for(i=a-1;i>=Math.max(0,a-3*step);i--){
            if(begin-i>1.6*step)break;
            for(r=Math.max(0,Math.floor(y-2.8*step));r<=Math.min(hi,j+step);r++)if(g[r*w+i]<210){
              begin=i;top=Math.min(top,r);bottom=Math.max(bottom,r);
            }
          }
          if(a-begin>=.55*step && bottom-top<=step*4)
            return {a:begin,b:end,up:top,down:bottom,tempo:true};
        }
      }
    }
    function sharedChords(frame) {
      var k=tabs[0].i-5;
      if(k<0 && index===1)return frame;
      var y0=k<0?tabs[0].top:rows[k], step=k<0?tabs[0].gap:(rows[k+4]-y0)/4;
      if(step<4 || step>d*1.4 || step<d*.42) return frame;
      if(k>=0)for(var j=1;j<4;j++) if(Math.abs(rows[k+j]-y0-step*j)>Math.max(1.5,.16*step))return frame;
      var tempo=tempoBox(y0,step);
      var lo=Math.max(0,Math.floor(y0-step*6)),hi=Math.floor(y0-step*2.05);
      var boxes=[],a=-1,b=-1,up=h,down=-1;
      for(var x=0;x<=w;x++){
        var first=h,last=-1;
        if(x<w)for(var y=lo;y<=hi;y++)if(g[y*w+x]<150 &&
          !(tempo && x>=tempo.a && x<=tempo.b && y>=tempo.up && y<=tempo.down)){first=Math.min(first,y);last=y;}
        if(last>=0){
          if(a<0)a=x;
          b=x;up=Math.min(up,first);down=Math.max(down,last);
        }
        if(a>=0 && (x===w || x-b>step*.55)){
          if(b-a>=step*.35 && b-a<step*10 && down-up>=step*.85 && down-up<=step*2.7 &&
             up>lo && down<hi && down<=y0-step*1.65)boxes.push({a:a,b:b,up:up,down:down});
          a=-1;up=h;down=-1;
        }
      }
      var baseline=median(boxes.map(function(t){return t.down;}));
      boxes=boxes.filter(function(t){return Math.abs(t.down-baseline)<step*.55;});
      if(tempo)boxes.push(tempo);
      if(!boxes.length)return frame;
      var start=Math.min.apply(null,boxes.map(function(t){return t.up;}));
      var stop=Math.max.apply(null,boxes.map(function(t){return t.down;}));
      var pad=Math.max(2,Math.round(d*.32)),extra=stop-start+1+2*pad;
      var out=newFrame(w,frame.h+extra);
      out.data.set(frame.data,w*extra*4);
      // 코드 이름은 짙은 파랑으로 구분한다. 영상의 누런 강조색·커서는 옮기지 않는다.
      boxes.forEach(function(t){
        for(var j=t.up;j<=t.down;j++)for(var x=t.a;x<=t.b;x++){
          var v=g[j*w+x];if(v>210)continue;
          var p=((j-start+pad)*w+x)*4;
          if(t.tempo){out.data[p]=out.data[p+1]=out.data[p+2]=v;continue;}
          out.data[p]=v;out.data[p+1]=Math.round(58+v*.77);out.data[p+2]=Math.round(137+v*.46);
        }
      });
      return out;
    }
    frame=sharedChords(frame);
    frame.g=d; frame.lines=6; frame.guitar=part;
    return {frame:frame};
  }

  function splitSystems(comp) {
    var A = capturePaper(comp, comp.w);
    if (!A) return { systems: [], g: 0 };
    comp = A.frame;
    var W = comp.w, H = comp.h, g = A.g, rowInk = A.rowInk, x, y, i;
    var lines = staffRows(g, W, H, 0, W - 1, 0.42);
    var ST = groupStaves(lines), g0 = ST.g, staves = ST.staves;
    if(scoreTabPair(g,W,staves)){
      return {systems:[Object.assign({},comp,{g:g0,lines:11,occ:0})],g:g0};
    }
    var total = 0; for (y = 0; y < H; y++) total += rowInk[y];
    if (!staves.length) {
      if (total < W * H * 0.002 || !rhythmOrShortStaff(A, lines)) return { systems: [], g: 0 };
      return { systems: [trimBox(comp, g, 0, H - 1, 6)], g: 0, noStaff: true };
    }
    /* 글자·음표가 있는 가로 띠(잉크가 있는 줄 묶음) */
    var blocks = [], s = -1, last = -1, tiny = Math.max(2, Math.round(g0 * 0.3));
    for (y = 0; y <= H; y++) {
      var on = y < H && rowInk[y] >= 2;
      if (on) { if (s < 0) s = y; last = y; }
      else if (s >= 0 && (y >= H || y - last > tiny)) { blocks.push({ top: s, bot: last }); s = -1; }
    }
    function staffBars(st) {
      if (st._bars) return st._bars;
      var out = [], ya2 = Math.round(st.top), yb2 = Math.round(st.bot), xx, yy2, run = -1;
      for (xx = 0; xx <= W; xx++) {
        var full = false;
        if (xx < W) { var c2 = 0; for (yy2 = ya2; yy2 <= yb2; yy2++) if (g[yy2 * W + xx] < INK) c2++; full = c2 >= (yb2 - ya2 + 1) * 0.95; }
        if (full) { if (run < 0) run = xx; } else if (run >= 0) { if (xx - run <= Math.max(5, g0)) out.push((run + xx - 1) / 2); run = -1; }
      }
      return (st._bars = out);
    }
    /* 위아래 보표가 세로줄로 이어져 있으면 한 줄(오선보 + 타브) */
    var sys = [];
    // 한 화면에 여러 단이 있으면 각 오선 바로 아래의 TAB을 먼저 짝짓는다.
    // 같은 마디선으로 정렬된 다음 행의 오선을 직전 TAB에 붙이지 않는다.
    const paired=new Set();
    staves.forEach((st,i)=>{
      if(st.n===5 && staves[i+1]?.n===6 && scoreTabPair(g,W,[st,staves[i+1]]))paired.add(i);
    });
    staves.forEach(function (st,i) {
      var prev = sys[sys.length - 1];
      if(paired.has(i-1)){prev.bot=st.bot;prev.staves.push(st);return;}
      if(paired.has(i)||paired.has(i-2))prev=null;
      if (prev) {
        var ya = Math.round(prev.bot) + 1, yb = Math.round(st.top) - 1, joined = false;
        if (yb - ya < g0 * 14) for (x = 0; x < W && !joined; x++) { var c = 0; for (y = ya; y <= yb; y++) if (g[y * W + x] < INK) c++; if (c >= (yb - ya + 1) * 0.95) joined = true; }
        /* 세로줄로 이어져 있지 않아도, 줄 수(또는 줄 간격)가 다른 두 보표의 마디선 자리가 같으면 한 줄(오선보 + 타브가 따로 그려진 악보) */
        if (!joined && yb - ya < g0 * 22) {
          var pst = prev.staves[prev.staves.length - 1], gp = (pst.bot - pst.top) / Math.max(1, pst.n - 1), gs = (st.bot - st.top) / Math.max(1, st.n - 1);
          if (pst.n !== st.n || Math.abs(gp - gs) > Math.max(gp, gs) * 0.15) {
            var ba = staffBars(pst), bb = staffBars(st), hit = 0;
            ba.forEach(function (xa2) { if (bb.some(function (xb2) { return Math.abs(xa2 - xb2) <= 4; })) hit++; });
            if (ba.length >= 2 && bb.length >= 2 && hit >= 2 && hit >= Math.min(ba.length, bb.length) * 0.7) joined = true;
          }
        }
        if (joined) { prev.bot = st.bot; prev.staves.push(st); return; }
      }
      sys.push({ top: st.top, bot: st.bot, staves: [st], y0: st.top, y1: st.bot });
    });
    /* 가려진 줄 찾기: 보표의 가로줄이 길게 끊겼거나(흰 글씨·그림이 덮음) 줄 위아래가 함께 길게 어두우면(어두운 그림이 덮음) 그 줄은 무언가에 가려진 것 */
    // 축소된 가는 선이 두 행에 걸치면 반올림한 쪽만 옅어질 수 있다.
    function lineInk(x,y){
      return g[y*W+x]<INK || g[(y-1)*W+x]<INK || g[(y+1)*W+x]<INK;
    }
    sys.forEach(function (S) {
      var worst = 0, h2 = Math.max(2, Math.round(g0 / 2)), ref = 0;
      /* 같은 줄의 다른 가로줄은 끝까지 보이는데 이 가로줄만 짧으면(제목 그림이 한쪽을 덮음) 그만큼 가려진 것 */
      S.staves.forEach(function (st) { st.lines.forEach(function (ly) { var yy = Math.round(ly), a = -1, b = -1; for (x = 0; x < W; x++) if (lineInk(x,yy)) { if (a < 0) a = x; b = x; } if (b - a > ref) ref = b - a; }); });
      S.staves.forEach(function (st) { st.lines.forEach(function (ly) {
        var yy = Math.round(ly), xa = -1, xb = -1, bad = 0, run = 0, blob = 0;
        for (x = 0; x < W; x++) if (lineInk(x,yy)) { if (xa < 0) xa = x; xb = x; }
        if (ref > W * 0.3 && xb - xa < ref * 0.85) { var sh = 1 - Math.max(0, xb - xa) / ref; if (sh > worst) worst = sh; }
        if (xb - xa < W * 0.3) return;
        for (x = xa; x <= xb; x++) {
          var on = lineInk(x,yy);
          if (!on) run++; else { if (run > g0 * 4) bad += run; run = 0; }
          var bl = on && yy - h2 >= 0 && yy + h2 < H && g[(yy - h2) * W + x] < INK && g[(yy + h2) * W + x] < INK;
          if (bl) blob++; else { if (blob > g0 * 3) bad += blob; blob = 0; }
        }
        if (run > g0 * 4) bad += run; if (blob > g0 * 3) bad += blob;
        var r = bad / (xb - xa + 1); if (r > worst) worst = r;
      }); });
      S.occ = worst;
    });
    blocks.forEach(function (b) {
      var best = null, bd = 1e9, k;
      if (b.top <= 1 || b.bot >= H - 2) { var hasStaff = staves.some(function (st) { return st.top >= b.top && st.bot <= b.bot; }); if (!hasStaff) return; }   // 화면 끝에 잘려 걸친 것(다음 줄의 코드 이름 등)
      for (k = 0; k < sys.length; k++) {
        var S = sys[k], dist = b.bot < S.top ? S.top - b.bot : (b.top > S.bot ? b.top - S.bot : 0);
        if (dist < bd) { bd = dist; best = S; }
      }
      if (!best || bd > g0 * 9) return;                                   // 악보와 동떨어진 것(로고·주소)
      if (best === sys[0] && b.bot < best.top - g0 * 3.2 && b.top < best.top - g0 * 4.5) {
        /* 맨 위에 멀리 떨어진 글: 가로로 긴 것(곡 제목 줄)은 새로 적으므로 뺀다. 짧은 것(VERSE·CHORUS 같은 구간 이름, 빠르기)은 악보의 일부라 남긴다 */
        var bx0 = W, bx1 = -1, yy3, xx3;
        for (yy3 = b.top; yy3 <= b.bot; yy3++) for (xx3 = 0; xx3 < W; xx3++) if (g[yy3 * W + xx3] < INK) { if (xx3 < bx0) bx0 = xx3; if (xx3 > bx1) bx1 = xx3; }
        if (bx1 - bx0 > W * 0.2) {
          // 간격이 넓은 짧은 코드 여러 개와 빠르기를 곡 제목 한 줄로 오인하지 않는다.
          var groups=0,first=-1,lastX=-1,longest=0;
          for(xx3=bx0;xx3<=bx1;xx3++){
            for(yy3=b.top;yy3<=b.bot;yy3++)if(g[yy3*W+xx3]<INK)break;
            if(yy3>b.bot)continue;
            if(first<0 || xx3-lastX>g0*1.35){groups++;first=xx3;}
            lastX=xx3;longest=Math.max(longest,lastX-first+1);
          }
          if(groups<2 || longest>g0*10 || b.bot-b.top>g0*4){best.header=true;return;}
        }
      }
      if (b.top < best.y0) best.y0 = b.top; if (b.bot > best.y1) best.y1 = b.bot;
    });
    var out = sys.map(function (S) { var fr = trimBox(comp, g, Math.max(0, Math.floor(S.y0)), Math.min(H - 1, Math.ceil(S.y1)), Math.round(g0 * 0.6)); fr.g = g0; fr.occ = S.occ; fr.lines = S.staves.reduce(function (a, st) { return a + st.n; }, 0); return fr; });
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
  // 전체 행을 제외하려면 두 행의 모든 마디 번호가 같은 순서로 확인되어야 한다.
  const numberCache=new WeakMap();
  function measureNumbers(f){
    if(!numberCache.has(f))numberCache.set(f,repeatRow(f)?.bars||[]);
    return numberCache.get(f);
  }
  function sameMeasures(a,b){
    if(!root.ScoreV3?.templates || typeof document==='undefined')return false;
    const left=measureNumbers(a),right=measureNumbers(b);
    return !!left?.length && left.length===right?.length && left.every((bar,i)=>
      bar.sourceNumber>0 && bar.sourceNumber===right[i].sourceNumber &&
      (!i || bar.sourceNumber===left[i-1].sourceNumber+1));
  }
  function sameSystem(a, b) {
    if (Math.abs(a.w - b.w) > Math.max(10, a.w * 0.03) || Math.abs(a.h - b.h) > Math.max(10, a.h * 0.08)) return false;
    var sa = a._sig || (a._sig = inkSig(a)), sb = b._sig || (b._sig = inkSig(b));
    var gw = Math.min(sa.gw, sb.gw), gh = Math.min(sa.gh, sb.gh), best = 1e9, dx, dy, x, y;
    for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
      var D = 0, I = 0;
      for (y = 1; y < gh - 1; y++) for (x = 1; x < gw - 1; x++) {
        var va = sa.sig[y * sa.gw + x], vb = sb.sig[(y + dy) * sb.gw + x + dx];
        if (sa.tint[y * sa.gw + x] || sb.tint[(y + dy) * sb.gw + x + dx]) continue;
        if (va > 8 || vb > 8) { I++; if (blockDiffers(va, vb)) D++; }
      }
      var r = I ? D / I : 1; if (r < best) best = r;
    }
    return best < 0.05;
  }
  function inkAmount(f) { var d = f.data, n = 0, i; for (i = 0; i < d.length; i += 4) if (lum(d, i) < INK) n++; return n; }

  /* ───────── 멈춰 있는 커서 지우기 ─────────
     2026-12-07 수호: 「캡쳐 엔진에 빨간 커서를 뺄 수 있는 방법」. 움직이는 커서는 composite 가 여러 장을 견주어 빼지만,
     한 화면 내내 같은 자리에 서 있는 커서(곡 시작 전 첫 화면의 맨 왼쪽, 멈춘 영상)는 모든 장에 똑같이 있어 그대로 남는다.
     → 합친 그림에서 「색이 든(채도 60 이상) 화소가 세로로 길게 이어진 가는 기둥」을 찾아 지우고, 그 자리는 줄마다 양옆 화소를 이어 메운다(오선·타브 줄은 양옆과 같은 색이라 그대로 이어짐).
     조건: 세로로 이어진 길이가 max(40, 높이의 25%) 이상, 굵기는 max(6, 너비의 1.2%) 이하, 기둥 바로 옆은 색이 없어야 함(색칠된 넓은 칸은 건드리지 않음). 지운 기둥 수를 돌려준다 */
  function eraseVLine(fr) {
    var W = fr.w, H = fr.h, d = fr.data, run = new Int32Array(W), x, y, need = Math.max(40, Math.round(H * 0.25)), maxW = Math.max(6, Math.round(W * 0.012)), erased = 0;
    for (x = 0; x < W; x++) { var cur = 0, best = 0; for (y = 0; y < H; y++) { var p = (y * W + x) * 4, r = d[p], g = d[p + 1], b = d[p + 2], hi = r > g ? (r > b ? r : b) : (g > b ? g : b), lo = r < g ? (r < b ? r : b) : (g < b ? g : b);
        if (hi - lo >= 60) { cur++; if (cur > best) best = cur; } else cur = 0; } run[x] = best; }
    for (x = 0; x < W; x++) { if (run[x] < need) continue; var x0 = x, x1 = x; while (x1 + 1 < W && run[x1 + 1] >= need) x1++;
      if (x1 - x0 + 1 <= maxW) {
        // 번진 가장자리(옅게 색이 든 옆 한두 줄)까지 넓힘
        var a = x0, b2 = x1; while (a > 0 && x0 - a < 2 && run[a - 1] >= need * 0.3) a--; while (b2 < W - 1 && b2 - x1 < 2 && run[b2 + 1] >= need * 0.3) b2++;
        var lx = a - 1, rx = b2 + 1, okL = lx >= 0 && run[lx] < need * 0.3, okR = rx < W && run[rx] < need * 0.3;
        if (okL || okR) { for (y = 0; y < H; y++) { for (var xx = a; xx <= b2; xx++) { var q = (y * W + xx) * 4, t = (okL && okR) ? (xx - lx) / (rx - lx) : 0, pl = (y * W + (okL ? lx : rx)) * 4, pr = (y * W + (okR ? rx : lx)) * 4;
              d[q] = Math.round(d[pl] * (1 - t) + d[pr] * t); d[q + 1] = Math.round(d[pl + 1] * (1 - t) + d[pr + 1] * t); d[q + 2] = Math.round(d[pl + 2] * (1 - t) + d[pr + 2] * t); } } erased++; }
      }
      x = x1; }
    return erased;
  }

  /* ───────── 4. 커서형(악보는 멈춰 있음) ───────── */
  // Read the moving coloured line before compositing removes it.
  function sceneClock(frame,frames,aligned=[],row=repeatRow(frame,true)){
    if(!row?.bars?.length)return null;
    const {bars,gap,top,bot}=row, samples=[], marks=[];
    const y0=Math.max(0,Math.ceil(top)), y1=Math.min(frame.h,Math.floor(bot));
    if(y1-y0<5)return null;
    frames.forEach(({data,w,captureTime:t},i)=>{
      if(!Number.isFinite(t))return;
      let left=-1, best=0, x0=-1;
      for(let x=0;x<=w;x++){
        let n=0;
        if(x<w)for(let y=y0;y<y1;y++){
          const p=(y*w+x)*4,r=data[p],g=data[p+1],b=data[p+2];
          if(Math.max(r,g,b)-Math.min(r,g,b)>48)n++;
        }
        if(n>.55*(y1-y0)){if(left<0)left=x;}
        else if(left>=0){
          if(x-left>best&&x-left<=gap*2.5){best=x-left;x0=(left+x-1)/2-(aligned[i]?.ox||0);}
          left=-1;
        }
      }
      if(x0>=row.staffLeft&&x0<=bars.at(-1).right){
        const k=bars.findIndex(b=>x0<=b.right);
        samples.push([k,t,x0]);
      }
    });
    for(let j=1;j<samples.length;j++){
      const [k,t,x]=samples[j-1],[l,u,z]=samples[j];
      if(l!==k+1||u<=t||u-t>3.5||marks.some(m=>m[0]===l))continue;
      const edge=bars[k].right;
      marks.push([l,t+(u-t)*(edge-x)/(z-x)]);
    }
    const numbers=bars.map(b=>b.sourceNumber||0);
    return {first:numbers[0],numbers,count:bars.length,marks,samples};
  }

  // Only replace a covered frame when the same notation is still visible outside
  // a dense title block. Identical clean repeats and changes of staff stay separate.
  function clearedTitle(old,clean){
    if(!old || old.w!==clean.w || old.h!==clean.h || old.lines!==11 || clean.lines!==11 ||
       old.guitar!==clean.guitar || clean.t-old.t>10)return false;
    const {w,h}=old, a=old.data,b=clean.data;
    const tab=scoreTabGrid(clean);
    if(!tab)return false;
    let removed=0,added=0,same=0,changed=0,tabChanges=0;
    for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
      const p=(y*w+x)*4,v=lum(a,p),u=lum(b,p);
      if(u-v>40)removed++;
      if(v-u>40)added++;
      if(x>w*.65){
        if(u<165 && v<165)same++;
        if(Math.abs(u-v)>48)changed++;
      }
      if(y>=tab.top+(tab.bot-tab.top)*.85 && Math.abs(u-v)>60)tabChanges++;
    }
    const area=w*h/4;
    return removed>area*.022 && added<removed*.27 && same>area*.006 &&
      changed<area*.003 && tabChanges<area*.003;
  }

  async function runPage(src, R, opt, onP) {
    var W = R.w, H = R.h, dur = src.duration, dt = Math.max(0.4, dur / 700), t;
    var maxKeep = Math.max(6, Math.min(16, Math.floor(160e6 / (W * H * 4))));
    var sections={active:opt.guitarState?.active || 0,other:0};
    var scene = null, pending = null, systems = [], scenes = 0, dropped = 0, dups = 0, refreshed = 0, occluded = 0, changes = 0, pans = 0, aligned = 0, cursors = 0;
    /* 같은 화면으로 묶인 장들도 영상에 따라 한두 화소씩 옆으로 밀려 있다(천천히 흐르거나 넘어가다 멈추는 영상).
       그대로 합치면 음표 기둥 같은 가는 세로줄이 지워지고 음표가 겹쳐 보이므로, 장마다 기준 장과의 어긋남(±MAXS 화소)을 재서 맞춘 뒤 합친다. */
    var MAXS = 10, AFB = 16;
    function microShift(refP, f) {
      var P = colProfile(gray(f), W, H, AFB, 0, W, 0, H);
      var a = shiftCosts(refP, P, W, AFB, 0, MAXS), b = shiftCosts(P, refP, W, AFB, 0, MAXS), best = a[0], sh = 0, k;
      for (k = 1; k <= MAXS; k++) { if (a[k] < best - 0.02) { best = a[k]; sh = k; } }      // 내용이 왼쪽으로 k 화소 밀림
      for (k = 1; k <= MAXS; k++) { if (b[k] < best - 0.02) { best = b[k]; sh = -k; } }     // 오른쪽으로 k 화소
      return sh;
    }
    function finish() {
      if (!scene) return;
      var refF = scene.frames.indexOf(scene.refF) >= 0 ? scene.refF : scene.frames[scene.frames.length >> 1], refP = colProfile(gray(refF), W, H, AFB, 0, W, 0, H), moved = 0;
      var fr = scene.frames.map(function (f) { var sh = f === refF ? 0 : microShift(refP, f); if (sh) moved++; return { data: f.data, ox: -sh }; });
      if (moved) aligned++;
      var comp = fr.length > 1 ? composite(fr, W, W, H, 0) : { w: W, h: H, data: scene.frames[0].data };
      try { if (eraseVLine(comp)) cursors++; } catch (eC) { /* 무시 */ }   // 한 화면 내내 서 있던 커서
      scenes++;
      let clock=null;
      try{clock=sceneClock(comp,scene.frames,fr);}catch(e){console.warn('영상 마디 판독',e);}
      comp = trimVideoEdge(comp);
      var picked = opt.guitar && pickGuitar(comp,opt.guitar,sections);
      if (picked ? picked.missing : opt.guitar === 2) { scene=null; return; }
      var sp = picked ? {systems:[picked.frame]} : splitSystems(comp);
      if(!picked && !sp.systems.some(s=>s.lines===11) && root.SoohoDrums && (R.drum || H<W*.32 || !sp.systems.length)){
        var lines=root.SoohoDrums.find(comp);
        if(lines.length===1 && (R.drum || root.SoohoDrums.readRow(lines[0]).cross>=2)){
          sp={systems:[Object.assign(comp,{lines:5,g:lines[0].gap,occ:0})]};
        }
      }
      /* 같은 줄 거르기는 한 화면에 줄이 둘 이상일 때만(아랫줄이 먼저 바뀌는 영상), 바로 앞 화면에서 나온 줄과만 견준다.
         한 화면에 한 줄인 영상에서 똑같은 줄이 또 나오면 그것은 진짜 되풀이(마디 번호만 다른 줄)이므로 그대로 둔다. */
      var multi = sp.systems.length >= 2;
      sp.systems.forEach(function (s) {
        s.clock=multi?null:clock; s.n = scene.count; s.t = scene.t0; s.scene = scenes;
        if (s.occ > 0.12 && systems.length < 1 && scene.count < 12) { occluded++; return; }      // 시작할 때 제목 그림이 악보를 덮은 장면
        for (var i = systems.length - 1; i >= 0 && systems[i].scene >= scenes - 1; i--) if (systems[i].scene < scenes && (multi || systems[i].multi) && sameMeasures(systems[i], s)) {
          dups++;
          if (s.n > systems[i].n && inkAmount(s) >= inkAmount(systems[i]) * 0.97) { s.t = systems[i].t; s.multi = true; systems[i] = s; }
          return;
        }
        const prior=systems.at(-1);
        if(!multi && prior?.scene===scenes-1 && !prior.multi && clearedTitle(prior,s)){
          s.t=prior.t;s.n+=prior.n;s.multi=false;
          systems[systems.length-1]=s;refreshed++;dups++;
          if(systems.length===1 && opt.onPreview)opt.onPreview(s);
          return;
        }
        s.multi = multi; systems.push(s);
        if (systems.length === 1 && opt.onPreview) opt.onPreview(s);
      });
      scene = null;
    }
    function add(f, sg, tt) {
      scene.count++; scene.last = f;
      if (scene.count % scene.stride) return;
      scene.frames.push(f);
      if (scene.frames.length > maxKeep) { scene.frames = scene.frames.filter(function (_, i) { return i % 2 === 0; }); scene.stride *= 2; }
    }
    let shots=0, extraShots=0;
    // Sample transitions more often, keeping short flashes out of the two-frame check.
    for (t = 0; t < dur - 0.03; t += (pending || t<Math.min(8,dur*.30)) && dur>12 ? (extraShots++,dt*.5) : dt) {
      if (onP) onP('악보를 여러 장 찍어 모으는 중 · 찾은 줄 ' + systems.length, t / dur, {phase:'page',at:t,total:dur,rows:systems.length,refreshed,shots,extraShots});
      var f = await src.grab(t, R, W, H), sg = inkSig(f);
      shots++;f={...f,captureTime:t};
      if (sg.bright < 0.45) { dropped++; continue; }                         // 악보가 안 보이는 장
      if (scene && sigDiff(scene.ref, sg) < 0.10) { add(f, sg, t); pending = null; continue; }
      /* 몇 화소 옆으로 밀렸을 뿐인 같은 화면인지: 어긋남을 재서 되돌린 뒤 다시 견줌 */
      if (scene) {
        if (!scene.refP) scene.refP = colProfile(gray(scene.refF), W, H, AFB, 0, W, 0, H);
        var msh = microShift(scene.refP, f);
        if (msh && sigDiff(scene.ref, inkSig(crop(f, -msh, 0, W, H))) < 0.10) { add(f, sg, t); pending = null; continue; }
      }
      /* 다른 화면: 바로 다음 장과도 같아야 새 장면으로 친다 (넘어가는 중간의 흐린 장을 버림) */
      if (pending && sigDiff(pending.sg, sg) < 0.10) {
        /* 새 화면이 앞 화면을 옆으로 민 것과 같으면(멈췄다가 휙 넘어가는 영상) 흐름형으로 다시 한다 */
        if (scene && opt.mode !== 'page') {
          changes++;
          var PA = colProfile(gray(scene.last || scene.frames[scene.frames.length - 1]), W, H, 12, 0, W, 0, H), PB = colProfile(gray(f), W, H, 12, 0, W, 0, H);
          var cs = shiftCosts(PA, PB, W, 12, 0, Math.round(W * 0.93)), rr = bestShift(cs, 0, null), fin = [], q;
          for (q = 0; q < cs.length; q++) if (cs[q] < 1e8) fin.push(cs[q]);
          /* 밝기 띠로 찾은 자리를 잉크 지문으로 다시 확인: 겹치는 부분의 음표·숫자가 실제로 같아야 「옆으로 민 것」 */
          if (rr.s > W * 0.04 && rr.s < W * 0.93 && rr.cost < median(fin) * 0.6) {
            var ow = W - rr.s, sa = inkSig(crop(scene.last || scene.frames[scene.frames.length - 1], rr.s, 0, ow, H)), sb = inkSig(crop(f, 0, 0, ow, H)), I2 = 0, k2;
            for (k2 = 0; k2 < sa.sig.length; k2++) if (sa.sig[k2] > 8 || sb.sig[k2] > 8) I2++;
            if (I2 >= 30 && sigDiff(sa, sb) < 0.12) pans++;
          }
          if (changes >= 3 && changes <= 8 && pans >= changes * 0.67) return { switchTo: 'flow' };
        }
        finish();
        scene = { ref: sg, refF: f, frames: [pending.f, f], count: 2, stride: 1, t0: pending.t };
        pending = null;
      } else { if (pending) dropped++; pending = { f: f, sg: sg, t: t }; }
    }
    if (pending && !scene) { scene = { ref: pending.sg, refF: pending.f, frames: [pending.f], count: 1, stride: 1, t0: pending.t }; }
    finish();
    /* 맨 처음 장면에서만 보표를 못 찾았고(제목 그림이 덮어 줄이 안 보임) 나머지는 거의 다 보표가 있으면, 그 첫 장면은 가려진 화면이라 뺀다 */
    if (systems.length >= 3 && !systems[0].lines && systems[0].n < 12 && systems.slice(1).filter(function (x) { return x.lines; }).length >= (systems.length - 1) * 0.8) { systems.shift(); occluded++; }
    if(opt.guitarState)opt.guitarState.active=sections.active;
    return { systems: systems, info: { scenes: scenes, otherParts: sections.other, skipped: dropped, same: dups, refreshed, shots,extraShots, covered: occluded, aligned: aligned, cursors: cursors, step: dt } };
  }

  /* ───────── 5. 흐름형(악보가 옆으로 흐름 — 꾸준히 흐르든, 멈췄다가 휙 넘어가든) ─────────
     두 장 사이에 많이 밀렸거나 맞춤이 애매하면 그 사이 시각의 장을 더 찍어(최대 1/30초 간격까지) 조금씩 따라간다.
     같은 마디가 되풀이되는 곳에서 한 마디만큼 건너뛰어 맞추는 실수를 막기 위함. */
  async function runFlow(src, R, opt, onP, speed) {
    var W = R.w, H = R.h, dur = src.duration, FB = 24, TILE = 64;
    var dt = speed > 0 ? Math.max(0.15, Math.min(0.5, W / 16 / speed)) : 0.3;
    if (dur / dt > 1600) dt = dur / 1600;
    var strips = [], cur = null, prev = null, vel = speed || 0, cuts = 0, skipped = 0, extra = 0, id = 0;
    async function getF(t) {
      var f = await src.grab(t, R, W, H), g = gray(f), bright = 0, i;
      for (i = 0; i < g.length; i += 7) if (g[i] > 150) bright++;
      return { t: t, f: f, P: colProfile(g, W, H, FB, 0, W, 0, H), valid: bright >= g.length / 7 * 0.45 };
    }
    function match(a, b, pred) {
      /* 먼저 예상 근처(좁은 범위)에서 찾고, 뚜렷하게 맞는 자리가 없을 때만 넓게 찾는다 — 겹치는 폭이 좁은 먼 자리는 우연히 잘 맞아 보이기 쉬움 */
      function tryRange(hi) {
        var cs = shiftCosts(a.P, b.P, W, FB, 0, hi), r = bestShift(cs, 0, pred), fin = [], i;
        for (i = 0; i < cs.length; i++) if (cs[i] < 1e8) fin.push(cs[i]);
        r.ok = r.cost < 1.2 || r.cost < median(fin) * 0.62; r.edge = r.s >= hi - 1;
        return r;
      }
      var WIDE = Math.round(W * 0.93), near = Math.min(WIDE, Math.max(Math.round(W * 0.06), Math.round(pred * 2.5 + W * 0.04)));
      var r = tryRange(near);
      if ((!r.ok || r.edge) && near < WIDE) { var r2 = tryRange(WIDE); if (r2.ok || !r.ok) r = r2; }
      return r;
    }
    /* a → b 사이를 필요한 만큼 잘게 나눠 [{fr, s, ok}] (시간 순서) */
    async function link(a, b, depth) {
      var pred = vel * (b.t - a.t), r = match(a, b, pred);
      var big = r.s > W * 0.07, far = Math.abs(r.s - pred) > Math.max(W * 0.03, pred * 0.6);
      if ((big || !r.ok || (far && r.s > 4)) && b.t - a.t > 0.06 && depth < 6) {
        var mid = await getF((a.t + b.t) / 2); extra++;
        if (mid.valid) { var h1 = await link(a, mid, depth + 1), h2 = await link(mid, b, depth + 1); return h1.concat(h2); }
      }
      if (r.ok && b.t > a.t) vel = vel * 0.5 + (r.s / (b.t - a.t)) * 0.5;
      return [{ fr: b, s: r.s, ok: r.ok }];
    }
    function begin() { cur = { off: 0, buf: [], tiles: [], done: 0, lastOff: -1e9, lastT: -1e9, lastPick: -1, frames: 0 }; }
    function store(fr) {
      cur.frames++;
      if (cur.off - cur.lastOff < W / 24 && fr.t - cur.lastT < 0.8 && cur.buf.length) return;
      cur.buf.push({ f: fr.f, off: cur.off, id: id++ }); cur.lastOff = cur.off; cur.lastT = fr.t;
      /* 멈춰 있는 동안 쌓인 장이 너무 많으면 같은 자리의 장을 솎아 냄 */
      if (cur.buf.length > 30) { var seen = {}, out = []; cur.buf.forEach(function (b, i) { var k = Math.round(b.off / 4); seen[k] = (seen[k] || 0) + 1; if (seen[k] % 2 === 1 || i >= cur.buf.length - 4) out.push(b); }); cur.buf = out; }
    }
    function flushTiles(final) {
      var end = final ? Math.ceil((cur.off + W) / TILE) : Math.floor(cur.off / TILE);
      for (; cur.done < end; cur.done++) {
        var x0 = cur.done * TILE, cand = cur.buf.filter(function (b) { return b.off <= x0 && b.off + W >= x0 + TILE; });
        if (!cand.length) { cand = cur.buf.filter(function (b) { return b.off <= x0 && b.off + W > x0; }); if (!cand.length) { cur.tiles.push(null); continue; } }
        var tw = Math.min(TILE, cand.reduce(function (m, b) { return Math.min(m, b.off + W - x0); }, TILE));
        var use = cand; if (use.length > 9) { var st = use.length / 9; use = []; for (var q = 0; q < 9; q++) use.push(cand[Math.floor(q * st)]); }
        var med = composite(use.map(function (b) { return { data: b.f.data, ox: x0 - b.off }; }), W, tw, H, 0);
        var best = -1, bd = 1e18, k;
        for (k = 0; k < use.length; k++) {
          var b = use[k], ox = x0 - b.off, d = 0, y, x;
          for (y = 0; y < H; y += 2) for (x = 0; x < tw; x += 2) { var v = lum(b.f.data, (y * W + x + ox) * 4) - lum(med.data, (y * tw + x) * 4); d += v < 0 ? -v : v; }
          var edge = Math.min(ox, W - (ox + tw)) / W; d *= edge < 0.06 ? 1.25 : 1;
          if (b.id === cur.lastPick) d *= 0.9;
          if (d < bd) { bd = d; best = k; }
        }
        var pick = use[best], tile = crop(pick.f, x0 - pick.off, 0, tw, H); cur.lastPick = pick.id;
        cur.tiles.push(bd / Math.max(1, (H / 2) * (tw / 2)) > 9 ? med : tile);
      }
      cur.buf = cur.buf.filter(function (b) { return final ? false : b.off + W > cur.done * TILE; });
    }
    function endStrip() {
      if (!cur) return; flushTiles(true);
      var n = cur.tiles.length, total = 0, i;
      for (i = 0; i < n; i++) total += cur.tiles[i] ? cur.tiles[i].w : TILE;
      var out = newFrame(total, H), x = 0, y;
      for (i = 0; i < n; i++) { var tl = cur.tiles[i], tw = tl ? tl.w : TILE; if (tl) for (y = 0; y < H; y++) out.data.set(tl.data.subarray(y * tw * 4, (y + 1) * tw * 4), (y * total + x) * 4); x += tw; }
      out.frames = cur.frames; strips.push(out); cur = null;
    }
    for (var t = 0; t < dur - 0.03; t += dt) {
      if (onP) onP('흐르는 악보를 따라가며 모으는 중', t / dur, {phase:'flow',at:t,total:dur,strips:strips.length});
      var fr = await getF(t);
      if (!fr.valid) { skipped++; continue; }
      if (!prev && !strips.length && opt.onPreview) opt.onPreview(fr.f);
      if (!cur || !prev) { if (cur) endStrip(); begin(); store(fr); prev = fr; continue; }
      var hops = await link(prev, fr, 0), h;
      for (h = 0; h < hops.length; h++) {
        var hp = hops[h];
        if (!hp.ok && hp.s > W * 0.3) { endStrip(); cuts++; begin(); }      // 끝까지 잘게 나눠도 안 맞음: 다른 화면으로 바뀐 것
        else cur.off += hp.s;
        store(hp.fr); flushTiles(false);
      }
      prev = fr;
    }
    endStrip();
    /* 한두 장짜리 자투리 띠(넘어가는 순간·인트로 조각)는 다른 띠가 있으면 버림 */
    var mainFrames = strips.reduce(function (m, s) { return Math.max(m, s.frames); }, 0);
    var kept = strips.filter(function (s) { return s.frames >= 3 || s.frames === mainFrames; });
    var stripCount = kept.length, systems = [], bars = 0;
    var scores = [];
    kept.forEach(function (s) {
      var A = capturePaper(s, W);
      if (!A) return;
      var picked = opt.guitar && pickGuitar(A.frame,opt.guitar);
      if (picked ? picked.missing : opt.guitar === 2) return;
      if (picked) A = Object.assign(analyzeRows(picked.frame), {frame:picked.frame});
      if(!picked && opt.guitar && groupStaves(staffRows(gray(A.frame),A.frame.w,A.frame.h,0,A.frame.w-1,.35)).staves.length>=4){
        const rows=splitSystems(A.frame).systems;
        if(rows.length>1 && rows.every(row=>row.lines===11)){
          for(const row of rows){
            const cut=cutStrip(row,W,opt.perLine||0);
            scores.push(row);bars+=cut.bars;
            for(const line of cut.lines){line.guitar=opt.guitar;systems.push(line);}
          }
          return;
        }
      }
      var c = cutStrip(A.frame, W, opt.perLine || 0, A);
      if (!c.lines.length) return;
      if (picked) c.lines.forEach(function(line){ line.guitar=opt.guitar; });
      scores.push(A.frame); bars += c.bars;
      c.lines.forEach(function (l) { systems.push(l); });
    });
    kept = scores;
    /* 조각 줄(다른 줄 폭의 1/5 도 안 됨)은 뺌 */
    var ws = systems.map(function (s) { return s.w; }), mw = median(ws);
    systems = systems.filter(function (s) { return s.w >= mw * 0.2; });
    return { systems: systems, strips: kept, info: { strips: kept.length, stripCount:stripCount, cuts: cuts, skipped: skipped, step: dt, extra: extra, bars: bars, length: kept.reduce(function (a, s) { return a + s.w; }, 0) } };
  }

  /* 긴 띠를 마디선에서 잘라 줄로 만든다 */
  function cutStrip(strip, viewW, perLine, paper) {
    var W = strip.w, H = strip.h, A = paper || analyzeRows(strip), g = A.g, x, y, i;
    /* 띠 앞뒤의 빈 곳(악보가 아직 안 들어온 흰 바탕)을 빼고 줄을 찾는다 */
    var colInk = new Int32Array(W); for (x = 0; x < W; x++) { var c = 0; for (y = 0; y < H; y++) if (g[y * W + x] < INK) c++; colInk[x] = c; }
    var xa = 0, xb = W - 1; while (xa < W && colInk[xa] === 0) xa++; while (xb > xa && colInk[xb] === 0) xb--;
    if (xb - xa < 20) return { lines: [], bars: 0 };
    var rowIn = new Int32Array(H); for (y = 0; y < H; y++) { c = 0; for (x = xa; x <= xb; x++) if (g[y * W + x] < INK) c++; rowIn[y] = c; }
    var guides = staffRows(g, W, H, xa, xb, 0.5);
    var ST = groupStaves(guides), g0 = ST.g, staves = ST.staves;
    if (paper && !staves.length && !rhythmOrShortStaff(paper, guides)) return { lines: [], bars: 0 };
    /* 세로 범위: 줄 + 그 위아래에 붙은 것(코드·가사·박자 기둥). 악보와 동떨어진 띠는 뺌 */
    var y0 = 0, y1 = H - 1;
    var rows = []; var s = -1, last = -1, tiny = Math.max(2, Math.round((g0 || 8) * 0.3));
    for (y = 0; y <= H; y++) { var on = y < H && rowIn[y] >= 2; if (on) { if (s < 0) s = y; last = y; } else if (s >= 0 && (y >= H || y - last > tiny)) { rows.push([s, last]); s = -1; } }
    if (staves.length) {
      var top = staves[0].top, bot = staves[staves.length - 1].bot; y0 = top; y1 = bot;
      rows.forEach(function (r) { var d = r[1] < top ? top - r[1] : (r[0] > bot ? r[0] - bot : 0); if (d <= g0 * 9) { if (r[0] < y0) y0 = r[0]; if (r[1] > y1) y1 = r[1]; } });
    } else if (rows.length) { y0 = rows[0][0]; y1 = rows[rows.length - 1][1]; }
    var pad = Math.round((g0 || 8) * 0.6); y0 = Math.max(0, Math.floor(y0) - pad); y1 = Math.min(H - 1, Math.ceil(y1) + pad);
    var paired = (strip.guitar && strip.lines===11) || scoreTabPair(g,W,staves);
    if(paired)y0=0;
    /* 마디선: 모든 보표의 맨 윗줄~맨 아랫줄을 빈틈없이 잇는 가는 세로줄 */
    var barX = [];
    if (staves.length) {
      var isBar = new Uint8Array(W);
      for (x = xa; x <= xb; x++) {
        var ok = true;
        for (i = 0; i < staves.length && ok; i++) { var ya = Math.round(staves[i].top), yb = Math.round(staves[i].bot), n = 0; for (y = ya; y <= yb; y++) if (g[y * W + x] < INK) n++; if (n < (yb - ya + 1) * (paired ? 0.95 : 0.97)) ok = false; }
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
      if(paired){pts[0]=xa;pts[pts.length-1]=xb;}
      /* 마디선을 놓쳐 너무 긴 칸이 생기면(한 줄에 수십 마디가 눌려 들어가지 않게) 잉크가 가장 적은 세로줄에서 더 나눈다 */
      var lim = Math.max(viewW * 1.25, mw * 2.2), fixed = [pts[0]];
      for (i = 1; i < pts.length; i++) {
        var from = fixed[fixed.length - 1];
        while (pts[i] - from > lim) {
          var e2 = from + Math.round(viewW * 0.95), bx2 = e2, bv2 = 1e9;
          for (x = e2 - Math.round(viewW * 0.12); x <= Math.min(e2, pts[i] - 20); x++) if (colInk[x] < bv2) { bv2 = colInk[x]; bx2 = x; }
          fixed.push(bx2); from = bx2;
        }
        fixed.push(pts[i]);
      }
      pts = fixed;
      var a = 0;
      while (a < pts.length - 1) {
        var b = a + 1;
        if (perLine > 0) b = Math.min(pts.length - 1, a + perLine);
        else { while (b + 1 < pts.length && pts[b + 1] - pts[a] <= target) b++; if (b + 1 < pts.length && (pts[b + 1] - pts[a]) - target < target - (pts[b] - pts[a]) && pts[b + 1] - pts[a] <= target * 1.12) b++; }
        /* 끝에 한 마디도 안 되는 자투리가 남으면 앞줄에 붙임 */
        if (pts.length - 1 - b === 1 && pts[pts.length - 1] - pts[b] < mw * 0.5) b = pts.length - 1;
        // 두 단 자동 배치에서 짧은 꼬리만 남고 폭이 맞으면 앞줄에 함께 둔다.
        if(paired && !perLine && pts.at(-1)-pts[b]<target*.2 &&
           pts.at(-1)-pts[a]<=target*1.2)b=pts.length-1;
        cutsAt.push([pts[a], pts[b]]); a = b;
      }
    } else {
      /* 마디선을 못 찾으면: 화면 폭만큼씩, 잉크가 가장 적은 세로줄에서 자른다 */
      var pos = xa;
      while (pos < xb) {
        var e = Math.min(xb, pos + Math.round(viewW * 0.95));
        if (paired && xb-e<viewW*.2) e=xb;
        if (e < xb) { var bestX = e, bv = 1e9; for (x = Math.max(pos + 40, e - Math.round(viewW * 0.12)); x <= e; x++) if (colInk[x] < bv) { bv = colInk[x]; bestX = x; } e = bestX; }
        cutsAt.push([pos, e]); pos = e;
      }
    }
    // 양 끝의 연한 마디 번호는 잉크 기준보다 바깥까지 걸친다.
    var px = Math.max(3, Math.round((g0 || 8) * 0.35));
    cutsAt.forEach(function (c2, k) {
      var l = Math.max(0, c2[0] - px), r = Math.min(W - 1, c2[1] + px);
      if(paired){
        if(k===0)l=0;
        if(k===cutsAt.length-1)r=W-1;
      }
      // 다음 줄의 첫 번호가 마디선에 걸리면 위쪽 여백만 넓힌다.
      if(paired && k>0)l=Math.max(0,c2[0]-Math.round(g0*1.5));
      var fr = crop(strip, l, y0, r - l + 1, y1 - y0 + 1); fr.g = g0; fr.lines = staves.reduce(function (acc, st) { return acc + st.n; }, 0); fr.flow = true;
      if(paired && k>0 && staves.length){
        var blank=Math.max(0,c2[0]-px-l);
        for(var yy=Math.round(staves[0].top);yy<fr.h;yy++)fr.data.fill(255,yy*fr.w*4,(yy*fr.w+blank)*4);
      }
      lines.push(fr);
    });
    return { lines: lines, bars: Math.max(0, barX.length - 1) };
  }

  /* ───────── 5.5 악보 이어 붙이기 ─────────
     캡처한 화면들(커서 없는 깨끗한 그림)을 차례로 견주어, 앞 그림의 오른쪽 끝과 다음 그림의 왼쪽이 같은 악보이면(화면이 넘어갈 때 한두 마디가 겹쳐 보이는 영상)
     겹친 만큼 포개어 한 띠로 잇고, 이은 띠는 마디선에서 다시 줄로 자른다. 겹치지 않는 그림(한 줄씩 통째로 바뀌는 영상)은 그대로 둔다.
     찾는 법: ① 보표 가로줄로 위아래를 맞춤 ② 세로 32칸 밝기 띠로 겹침 후보를 찾음 ③ 후보마다 잉크 지문으로 음표·숫자·마디 번호가 실제로 같은지 확인해 가장 잘 맞는 것. */
  function rowInkOf(g, W, H) { var r = new Int32Array(H), x, y; for (y = 0; y < H; y++) { var c = 0; for (x = 0; x < W; x++) if (g[y * W + x] < INK) c++; r[y] = c; } return r; }
  function staffOf(f) {
    if (f._st) return f._st;
    var g = gray(f), ST = groupStaves(staffRows(g, f.w, f.h, 0, f.w - 1, 0.4)), lines = [];
    ST.staves.forEach(function (st) { st.lines.forEach(function (l) { lines.push(l); }); });
    return (f._st = { g: g, lines: lines, g0: ST.g });
  }
  // 같은 연주 모양이 다른 마디에도 나올 수 있다. 양쪽에서 읽힌 원본 번호를 실제 이동량으로 대조한다.
  function stitchNumbers(f,st) {
    if(st.numbers)return st.numbers;
    st.numbers=[];
    if(root.ScoreV3?.templates && typeof document!=='undefined'){
      st.numbers=measureNumbers(f).filter(b=>b.sourceNumber>0);
    }
    return st.numbers;
  }
  function numberEvidence(A,B,sa,sb,offset) {
    const left=stitchNumbers(A,sa),right=stitchNumbers(B,sb);
    let matches=0;
    for(const b of right){
      const a=left.find(a=>Math.abs(a.left-b.left-offset)<=Math.max(2,sa.g0*.28));
      if(!a)continue;
      if(a.sourceNumber!==b.sourceNumber)return -1;
      matches++;
    }
    return matches;
  }
  function findOverlap(A, B) {
    var sa = staffOf(A), sb = staffOf(B);
    {
      const left=stitchNumbers(A,sa),right=stitchNumbers(B,sb);
      if(right.filter(b=>left.some(a=>a.sourceNumber===b.sourceNumber)).length<2)return null;
    }
    if (sa.lines.length < 3 || sa.lines.length !== sb.lines.length) return null;
    var n = sa.lines.length, dy = 0, i, k;
    for (i = 0; i < n; i++) dy += sa.lines[i] - sb.lines[i];
    dy = Math.round(dy / n);
    for (i = 0; i < n; i++) if (Math.abs(sa.lines[i] - sb.lines[i] - dy) > Math.max(2, sa.g0 * 0.2)) return null;   // 보표 모양(줄 간격)이 다름
    /* 견줄 세로 범위: 두 그림에 다 있는 곳 */
    var y0 = Math.max(0, dy), y1 = Math.min(A.h, B.h + dy), FB = 32;
    if (y1 - y0 < sa.g0 * 4) return null;
    var PA = colProfile(sa.g, A.w, A.h, FB, 0, A.w, y0, y1), PB = colProfile(sb.g, B.w, B.h, FB, 0, B.w, y0 - dy, y1 - dy);
    var minOv = Math.max(40, Math.round(sa.g0 * 4)), sMax = A.w - minOv, costs = new Float32Array(Math.max(0, sMax + 1)), s, x, b;
    if (sMax < 1) return null;
    for (s = 0; s <= sMax; s++) {
      var ov = Math.min(A.w - s, B.w), c = 0, step = ov > 600 ? 2 : 1, cnt = 0;
      for (x = 0; x < ov; x += step) { var pa = (x + s) * FB, pb = x * FB; for (b = 0; b < FB; b++) { var v = PA[pa + b] - PB[pb + b]; c += v < 0 ? -v : v; } cnt += FB; }
      costs[s] = c / cnt;
    }
    var med = median(costs), cands = [];
    for (s = 0; s <= sMax; s++) {
      if (costs[s] > med * 0.55) continue;
      var lo = Math.max(0, s - 6), hi = Math.min(sMax, s + 6), isMin = true;
      for (k = lo; k <= hi; k++) if (costs[k] < costs[s]) { isMin = false; break; }
      if (isMin) cands.push(s);
    }
    cands.sort(function (p, q) { return costs[p] - costs[q]; });
    var best = null, all = [];
    cands.slice(0, 10).forEach(function (s2) {
      var ov2 = Math.min(A.w - s2, B.w), ca = crop(A, s2, y0, ov2, y1 - y0), cb = crop(B, 0, y0 - dy, ov2, y1 - y0);
      var ia = inkSig(ca), ib = inkSig(cb), I = 0, D = 0, q;
      for (q = 0; q < ia.sig.length; q++) { if (ia.tint[q] || ib.tint[q]) continue; if (ia.sig[q] > 8 || ib.sig[q] > 8) { I++; if (blockDiffers(ia.sig[q], ib.sig[q])) D++; } }
      if (I < 25) return;
      var r = D / I;
      if (r >= 0.16) return;
      var matched = numberEvidence(A,B,sa,sb,s2);
      if(matched<2)return;
      // 보표의 긴 가로선만 같고 실제 음이 없는 경우는 포개지 않는다.
      {
        var marks=0,miss=0;
        // 가로선 밖의 실제 획도 일치해야 한다. 한 화소 이동은 허용한다.
        for(var yy=1;yy<ca.h-1;yy++){
          if(sa.lines.some(line=>Math.abs(line-y0-yy)<=1.5))continue;
          for(var xx=1;xx<ov2-1;xx++){
            var at=(y0+yy)*A.w+s2+xx, bt=(y0+yy-dy)*B.w+xx;
            if(sa.g[at]<140){
              marks++;
              if(Math.min(sb.g[bt],sb.g[bt-1],sb.g[bt+1],sb.g[bt-B.w],sb.g[bt+B.w])>180)miss++;
            }else if(sb.g[bt]<140){
              marks++;
              if(Math.min(sa.g[at],sa.g[at-1],sa.g[at+1],sa.g[at-A.w],sa.g[at+A.w])>180)miss++;
            }
          }
        }
        if(marks<30 || miss>marks*(matched>=2 ? .18 : .12))return;
      }
      var cd = { matched:matched, s: s2, dy: dy, ov: ov2, diff: r, cost: costs[s2], ink: I }; all.push(cd);
      if (!best || r < best.diff - 0.004 || (Math.abs(r - best.diff) <= 0.004 && costs[s2] < best.cost)) best = cd;
    });
    if(best){
      const supported=all.filter(c=>c.matched>=2);
      if(supported.length){
        all=supported;
        best=all.reduce((a,b)=>a.matched>b.matched || (a.matched===b.matched && a.diff<=b.diff)?a:b);
      }
      best.all=all;
    }
    return best;
  }
  function mergePair(A, B, r) {
    /* A 좌표계: B 는 (r.s, r.dy) 에 놓인다. 겹친 곳의 가운데까지는 A, 그 뒤는 B */
    var top = Math.min(0, r.dy), bot = Math.max(A.h, B.h + r.dy), W = Math.max(A.w, r.s + B.w), H = bot - top, out = newFrame(W, H), y;
    /* 이음매 자리: 겹친 곳의 가운데 60% 안에서 잉크가 가장 적은 세로줄(음표·숫자 사이의 빈 곳) — 음표 한가운데를 자르면 두 그림의 미세한 차이로 음표가 깨져 보인다 */
    var cutX = r.s + Math.floor(r.ov / 2);
    (function () {
      var lo = r.s + Math.floor(r.ov * 0.2), hi = Math.min(A.w - 2, r.s + Math.floor(r.ov * 0.8)), best = 1e9, x, yy, mid = cutX;
      for (x = lo; x <= hi; x++) {
        var c = 0;
        for (yy = 0; yy < A.h; yy++) { if (lum(A.data, (yy * A.w + x) * 4) < INK) c++; if (lum(A.data, (yy * A.w + x + 1) * 4) < INK) c++; }
        var score = c + Math.abs(x - mid) / Math.max(1, r.ov) * 2;      // 같은 값이면 가운데 쪽
        if (score < best) { best = score; cutX = x + 1; }
      }
    })();
    for (y = 0; y < A.h; y++) out.data.set(A.data.subarray(y * A.w * 4, (y * A.w + Math.min(A.w, cutX)) * 4), ((y - top) * W) * 4);
    var bx = cutX - r.s;
    for (y = 0; y < B.h; y++) out.data.set(B.data.subarray((y * B.w + bx) * 4, (y + 1) * B.w * 4), ((y + r.dy - top) * W + cutX) * 4);
    out.g = A.g || B.g; out.joined = (A.joined || 1) + 1; out.cutX = cutX; out.topShift = -top;
    return out;
  }
  // 첫 세로선 왼쪽에 보표나 음표가 있으면 앞 마디일 수 있으므로 그대로 둔다.
  function trimInstrument(f){
    const {groups,staves,gray:g}=barGroups(f,.4),w=f.w;
    if(!groups.length || staves.length!==2 || staves[0].n!==5 || staves[1].n!==6)return f;
    const [score,tab]=staves,x=groups[0].x0,gap=(score.bot-score.top)/4;
    if(x<gap || x>gap*22 || tab.top<=score.bot)return f;
    let linked=false;
    for(let j=x;j<=groups[0].x1;j++){
      let count=0;
      for(let y=Math.ceil(score.bot);y<tab.top;y++)if(g[y*w+j]<190)count++;
      if(count>.93*(tab.top-score.bot))linked=true;
    }
    if(!linked)return f;
    for(let y=0;y<f.h;y++)for(let j=0;j<x-2;j++){
      if(g[y*w+j]<205 && (y<=score.bot || y>=tab.top || j<x-5*gap))return f;
    }
    const cut=crop(f,x,0,w-x,f.h);
    cut.g=f.g;cut.flow=f.flow;cut.joined=f.joined;
    return cut;
  }
  function stitch(systems, opt) {
    opt = opt || {};
    var chains = [], cur = null, joins = 0, detail = [], i, pair = [];
    /* 같은 마디 번호가 확인된 행만 제외하고, 부분 겹침도 원본 번호로 확인한다. */
    var kept = [], dupes = 0;
    systems.forEach(function (S2) {
      var prev = kept[kept.length - 1];
      if(prev && sameMeasures(prev,S2)){
        dupes++;
        if((S2.n||0)>(prev.n||0)){
          const k=kept.length-1;
          kept[k]=S2;
          if(k)pair[k]=findOverlap(kept[k-1],S2);
        }
        return;
      }
      if(prev){
        const f1=findOverlap(prev,S2);
        if(f1 && f1.s>Math.max(14,prev.w*.03))pair[kept.length]=f1;
      }
      kept.push(S2);
    });
    systems = kept;

    /* 2) 똑같은 마디가 되풀이되는 곳은 겹침 후보가 여럿(한 마디·두 마디…) 나온다. 이 영상의 다른 이음매들이 보통 겹치는 폭과 가장 가까운 후보를 고른다. */
    var ovs = pair.filter(function (r) { return r && r.all.length === 1; }).map(function (r) { return r.ov; });
    if (!ovs.length) ovs = pair.filter(Boolean).map(function (r) { return r.ov; });
    var typ = median(ovs);
    pair.forEach(function (r, k) { if (r) r.all.sort(function (p, q) { return p.ov - q.ov; }); });
    pair.forEach(function (r, k) {
      if (r && opt.choose && opt.choose[k] != null && r.all[opt.choose[k]]) { var pk = r.all[opt.choose[k]]; pk.all = r.all; pk.forced = true; pair[k] = pk; return; }   // 검사에서 다른 후보를 고르라고 한 이음매
      if (!r || r.matched>=2 || r.all.length < 2 || !typ) return;
      var pick = r, pd = Math.abs(r.ov - typ);
      r.all.forEach(function (c) { var d = Math.abs(c.ov - typ); if (c.diff <= r.diff + 0.03 && d < pd - 4) { pick = c; pd = d; } });
      if (pick !== r) { pick.all = r.all; pick.swapped = true; pair[k] = pick; }
    });
    /* 3) 차례로 잇기 */
    for (i = 0; i < systems.length; i++) {
      var S2 = systems[i];
      if (!cur) { cur = S2; continue; }
      var r = pair[i];
      if (r) {
        var rr = { s: (cur.tailX || 0) + r.s, dy: (cur.tailY || 0) + r.dy, ov: r.ov };
        var m = mergePair(cur, S2, rr);
        m.tailX = rr.s; m.tailY = Math.max(0, rr.dy) ; if (rr.dy < 0) { m.tailY = 0; }
        joins++; detail.push({ at: i, chain: chains.length, x: m.cutX, matched:r.matched, overlap: r.ov, diff: Math.round(r.diff * 1000) / 1000, cands: r.all.length, pick: r.all.indexOf(r), ovs: r.all.map(function (c) { return c.ov; }), swapped: !!r.swapped, forced: !!r.forced });
        cur = m;
      } else { chains.push(cur); cur = S2; }
    }
    if (cur) chains.push(cur);
    if(opt.trimInstrument)chains=chains.map((f,i)=>{
      const clean=trimInstrument(f),dx=f.w-clean.w;
      if(dx)detail.forEach(d=>{if(d.chain===i)d.x-=dx;});
      return clean;
    });
    var ws = systems.map(function (x) { return x.w; }), viewW = median(ws) || 1000, lines = [];
    chains.forEach(function (c) {
      if (c.joined) { var cs = cutStrip(c, viewW, opt.perLine || 0); cs.lines.forEach(function (l) { l.stitched = true; lines.push(l); }); }
      else lines.push(c);
    });
    systems.forEach(function (x) { delete x._st; });
    return { lines: lines, joins: joins, dupes: dupes, chains: chains.length, strips: chains, detail: detail, kept: systems };
  }
  /* 마디선 자리(가로 좌표) — 이어 붙인 곳 검사용: 모든 보표를 위에서 아래까지 빈틈없이 지나는 가는 세로줄 */
  function barsOf(f) {
    var W = f.w, H = f.h, g = gray(f), ST = groupStaves(staffRows(g, W, H, 0, W - 1, 0.4)), staves = ST.staves, g0 = ST.g || 8, out = [], x, y, i, run = -1;
    if (!staves.length) return out;
    for (x = 0; x <= W; x++) {
      var ok = x < W;
      for (i = 0; i < staves.length && ok; i++) { var ya = Math.round(staves[i].top), yb = Math.round(staves[i].bot), n = 0; for (y = ya; y <= yb; y++) if (g[y * W + x] < INK) n++; if (n < (yb - ya + 1) * 0.95) ok = false; }
      if (ok) { if (run < 0) run = x; } else if (run >= 0) { if (x - run <= Math.max(4, g0 * 0.7)) out.push((run + x - 1) >> 1); run = -1; }
    }
    return out.filter(function (v, k) { return k === out.length - 1 || out[k + 1] - v > g0 * 2.5; });
  }
  /* ── 악보 줄 나누기 (2026-12-06 수호: 「4단계는 이어 붙인 악보를 4마디 혹은 6마디로 악보법에 맞게 잘 그려야 해」)
     길게 이은 띠를 한 줄에 N마디씩 나눠 악보 줄로 만든다.
       · 마디선에서만 자른다. 겹세로줄(구간이 바뀌는 곳)이 오면 줄이 반 넘게 찼을 때 거기서 줄을 바꾼다. 맨 끝에 한 마디만 남으면 앞줄에 붙인다.
       · 둘째 줄부터는 맨 앞에 음자리표·조표·TAB 글자(띠 맨 앞의 머리)를 다시 붙인다(박자표는 첫 줄에만). 줄 첫 마디의 마디 번호는 살린다.
       · 줄 길이 맞추기: 글자·음표는 건드리지 않고 「보표 줄만 지나가는 빈 세로줄」을 늘리거나 줄여서 모든 줄을 같은 길이로(마지막 짧은 줄은 그대로).
     opt: { perLine, breakAtDouble, header, justify, keyEnd(머리 끝 x, 없으면 머리 안 붙임), target(맞출 길이, 없으면 꽉 찬 줄들의 가운데값) } */
  function barGroups(f,coverage) {
    var W = f.w, H = f.h, g = gray(f), ST = groupStaves(staffRows(g, W, H, 0, W - 1, coverage||0.4)), staves = ST.staves, g0 = ST.g || 8, cols = [], x, y, i, run = -1;
    if (!staves.length) return { g: g0, staves: staves, groups: [], gray: g };
    for (x = 0; x <= W; x++) {
      var ok = x < W;
      for (i = 0; i < staves.length && ok; i++) { var ya = Math.round(staves[i].top), yb = Math.round(staves[i].bot), n = 0; for (y = ya; y <= yb; y++) if (g[y * W + x] < (coverage ? 196 : INK)) n++; if (n < (yb - ya + 1) * 0.95) ok = false; }
      if (ok) { if (run < 0) run = x; } else if (run >= 0) { if (x - run <= Math.max(6, g0 * 0.9)) cols.push([run, x - 1]); run = -1; }
    }
    var groups = []; cols.forEach(function (c) { var p = groups[groups.length - 1]; if (p && c[0] - p.x1 <= g0 * 1.2) { p.x1 = c[1]; p.n++; } else groups.push({ x0: c[0], x1: c[1], n: 1 }); });
    return { g: g0, staves: staves, groups: groups, gray: g };
  }
  function hscale(f, nw) {
    if (nw === f.w) return f; var o = newFrame(nw, f.h), y, x, k, sd = f.data, od = o.data, r = (f.w - 1) / Math.max(1, nw - 1);
    for (x = 0; x < nw; x++) { var sx = x * r, a = Math.floor(sx), b = Math.min(f.w - 1, a + 1), t = sx - a; for (y = 0; y < f.h; y++) { var p = (y * nw + x) * 4, pa = (y * f.w + a) * 4, pb = (y * f.w + b) * 4; for (k = 0; k < 3; k++) od[p + k] = sd[pa + k] * (1 - t) + sd[pb + k] * t; od[p + 3] = 255; } }
    return o;
  }
  /* 빈 세로줄(보표 줄 말고는 잉크가 없는 줄)을 늘리거나 줄여 폭을 맞춘다. keepL: 왼쪽 머리(건드리지 않음) */
  function fitWidth(f, target, lineRows, keepL) {
    var W = f.w, H = f.h, g = gray(f), free = [], x, y, i, d = target - W;
    if (!d) return f;
    for (x = Math.max(2, keepL || 0); x < W - 2; x++) { var ink = false; for (y = 0; y < H && !ink; y++) if (!lineRows[y] && g[y * W + x] < 205) ink = true; if (!ink) free.push(x); }
    /* 글자 사이의 좁은 틈(VERSE, = 100, 두 자리 숫자)은 벌리지 않는다: 반 칸보다 좁게 이어진 빈 줄은 뺌 */
    var minRun = Math.max(5, Math.round((f.g || 12) * 0.55)), keep = [], rs = 0, q; for (q = 1; q <= free.length; q++) if (q === free.length || free[q] !== free[q - 1] + 1) { if (q - rs >= minRun) for (i = rs; i < q; i++) keep.push(free[i]); rs = q; }
    free = keep;
    var rep = new Int16Array(W).fill(1);
    if (d > 0) {
      if (!free.length) return hscale(f, target);
      for (i = 0; i < d; i++) rep[free[Math.floor((i + 0.5) * free.length / d) % free.length]]++;
    } else {
      var cut = Math.min(-d, Math.floor(free.length * 0.6));
      for (i = 0; i < cut; i++) { var idx = Math.floor((i + 0.5) * free.length / cut); if (rep[free[idx]] > 0) rep[free[idx]] = 0; }
    }
    var nw = 0; for (x = 0; x < W; x++) nw += rep[x];
    var o = newFrame(nw, H), ox = 0, r, sd = f.data, od = o.data;
    for (x = 0; x < W; x++) for (r = 0; r < rep[x]; r++) { for (y = 0; y < H; y++) { var p = (y * nw + ox) * 4, q = (y * W + x) * 4; od[p] = sd[q]; od[p + 1] = sd[q + 1]; od[p + 2] = sd[q + 2]; od[p + 3] = 255; } ox++; }
    return nw === target ? o : hscale(o, target);
  }
  /* 줄 다듬기 (2026-12-06 수호: 「모든 마디줄을 진한 한 줄로 그리면 해결될 듯 … 연한 5선지 줄·타브 줄은 진하게 표현하고」):
       · 보표 줄(오선·타브): 이미 줄이 그려져 있는 화소만 진하게(타브 숫자 둘레의 끊긴 자리는 그대로 둔다 — 숫자를 긋지 않게).
       · 마디선: 겹세로줄·굵은 줄·흐린 줄을 모두 지우고 보표마다 진한 한 줄로. 줄의 맨 앞과 맨 끝에도 한 줄(끝이 열려 있어도 닫힌 줄로 보이게). */
  function tidyLine(f, opt) {
    opt = opt || {};
    var A = barGroups(f), W = f.w, H = f.h, d = f.data, g = A.gray, staves = A.staves, g0 = A.g || 8, x, y, k, DARK = 48;
    if (!staves.length) return f;
    var setPx = function (xx, yy, v) { if (xx < 0 || yy < 0 || xx >= W || yy >= H) return; var p = (yy * W + xx) * 4; if (d[p] > v) d[p] = v; if (d[p + 1] > v) d[p + 1] = v; if (d[p + 2] > v) d[p + 2] = v; };
    var white = function (xx, yy) { var p = (yy * W + xx) * 4; d[p] = d[p + 1] = d[p + 2] = 255; };
    /* 캡처 자리의 맨 윗줄에 남은 옅은 가로줄(화면 경계)은 지운다 */
    for (y = 0; y < Math.min(3, H); y++) for (x = 0; x < W; x++) if (g[y * W + x] > 150) white(x, y);
    /* 1) 보표 줄 진하게: 줄이 아주 옅거나 군데군데 끊겨 보여도 끝까지 한 줄로 긋는다.
          단, 글자·음표가 줄 위아래에 걸쳐 있는 자리(타브 숫자 둘레의 끊긴 곳)는 긋지 않고, 원래 있던 줄 화소만 진하게 한다 — 숫자에 줄이 그어지지 않게 */
    staves.forEach(function (st) {
      var gs = (st.bot - st.top) / Math.max(1, st.n - 1), r = Math.max(3, Math.round(gs * 0.42));
      st.lines.forEach(function (ly) {
        var yc = Math.round(ly), near = new Uint8Array(W), q;
        for (x = 0; x < W; x++) { for (y = yc - r; y <= yc + r; y++) { if (y < 0 || y >= H || (y >= yc - 1 && y <= yc + 1)) continue; if (g[y * W + x] < 110) { near[x] = 1; break; } } }
        var wide = new Uint8Array(W); for (x = 0; x < W; x++) if (near[x]) for (q = Math.max(0, x - 3); q <= Math.min(W - 1, x + 3); q++) wide[q] = 1;
        for (x = 0; x < W; x++) {
          if (!wide[x]) { setPx(x, yc, DARK + 8); for (y = yc - 1; y <= yc + 1; y += 2) { if (y < 0 || y >= H) continue; var l0 = g[y * W + x]; if (l0 < 236) setPx(x, y, Math.max(DARK, l0 - 110)); } }
          else for (y = yc - 1; y <= yc + 1; y++) { if (y < 0 || y >= H) continue; var l = g[y * W + x]; if (l < 236) setPx(x, y, y === yc ? Math.min(l, DARK + 8) : Math.max(DARK, l - 110)); }
        }
      });
    });
    /* 2) 마디선: 지우고 한 줄로 */
    var xs = A.groups.map(function (b) { return { x0: b.x0, x1: b.x1, c: Math.round((b.x0 + b.x1) / 2) }; });
    if (opt.edges !== false) {
      if (!xs.length || xs[0].x0 > g0 * 1.5) { var hasInk = false; for (y = Math.round(staves[0].top); y <= Math.round(staves[0].bot) && !hasInk; y++) if (g[y * W + 1] < 236) hasInk = true; if (hasInk || opt.leftEdge) xs.unshift({ x0: 0, x1: 0, c: 1, edge: true }); }
      if (!xs.length || W - 1 - xs[xs.length - 1].x1 > g0 * 1.5) xs.push({ x0: W - 1, x1: W - 1, c: W - 2, edge: true });
    }
    xs.forEach(function (b) {
      staves.forEach(function (st) {
        var ya = Math.round(st.top), yb = Math.round(st.bot), isLine = {}; st.lines.forEach(function (ly) { var yc = Math.round(ly); isLine[yc - 1] = isLine[yc] = isLine[yc + 1] = 1; });
        if (!b.edge) for (y = ya - 1; y <= yb + 1; y++) for (x = b.x0 - 2; x <= b.x1 + 2; x++) { if (x < 0 || x >= W || y < 0 || y >= H) continue; if (isLine[y]) { var yc2 = isLine[y - 1] && isLine[y + 1]; setPx(x, y, yc2 ? DARK + 8 : 150); } else white(x, y); }
        for (y = ya - 1; y <= yb + 1; y++) { setPx(b.c, y, DARK); setPx(b.c + 1, y, DARK); }
      });
    });
    return f;
  }
  function engrave(strips, opt) {
    opt = opt || {};
    var per = Math.max(1, opt.perLine || 4), out = [], info = { lines: 0, measures: 0, doubleBreaks: 0, headers: 0, justified: 0 };
    const fullWidths=[],scoreGaps=[];
    info.extraLines=0;
    strips.forEach(function (strip, si) {
      var A = barGroups(strip), G = A.groups, g0 = A.g, W = strip.w, H = strip.h, i;
      if (!A.staves.length || G.length < 2) { strip.short = true; out.push({ f: strip, n: 0, full: false, keepL: 0, lineRows: null }); return; }
      /* 마디: [시작 x, 끝 x(닫는 마디선 포함), 앞 마디선이 겹세로줄인가] */
      var pair = scoreTabPair(A.gray,W,A.staves);
      // 5단계와 같은 경계를 사용한다. 첫 마디선 왼쪽 악기명 여백은 마디가 아니다.
      var pairedRow=pair && repeatRow(strip);
      if(pairedRow)scoreGaps.push(pairedRow.gap);
      if(pairedRow)G=pairedRow.lines;
      var ms = [], startX = 0, prevDbl = false;
      if (pairedRow || G[0].x0 <= g0 * 3) { startX = G[0].x1 + 3; prevDbl = G[0].n >= 2; G = G.slice(1); }
      G.forEach(function (b) { ms.push({ a: startX, b: b.x1, dbl: prevDbl }); startX = b.x1 + 3; prevDbl = b.n >= 2; });   // +3: 마디선의 번진 가장자리가 다음 줄 첫머리에 세로줄로 남지 않게
      if (!pairedRow && W - startX > g0 * 4) ms.push({ a: startX, b: W - 1, dbl: prevDbl, open: true });
      // 첫 마디선과 마지막 마디선 밖으로 걸친 코드와 번호도 남긴다.
      if(pair && ms.length){ms[0].a=0;ms[ms.length-1].b=W-1;}
      info.measures += ms.length;
      var lines = [], cur = [];
      ms.forEach(function (m) {
        if (cur.length >= per || (opt.breakAtDouble !== false && m.dbl && cur.length >= Math.max(2, per - (per >= 6 ? 2 : 1)))) { if (cur.length < per) info.doubleBreaks++; lines.push(cur); cur = []; }
        cur.push(m);
      });
      if (cur.length) { if (cur.length === 1 && lines.length && lines[lines.length - 1].length < per) lines[lines.length - 1].push(cur[0]); else lines.push(cur); }
      var top = Math.round(A.staves[0].top), keyEnd = si === 0 || opt.headerAll ? (opt.keyEnd || 0) : (opt.keyEnd || 0), hdr = opt.header !== false && keyEnd > g0 * 2 && keyEnd < ms[0].b ? crop(strips[0], 0, 0, Math.min(strips[0].w, Math.round(keyEnd) - 2), strips[0].h) : null;
      var lineRows = new Uint8Array(H); A.staves.forEach(function (st) { st.lines.forEach(function (ly) { for (var q = Math.round(ly) - 2; q <= Math.round(ly) + 2; q++) if (q >= 0 && q < H) lineRows[q] = 1; }); });
      // 원래 묶음의 폭을 기준으로 삼아 긴 줄을 나눈 뒤에도 인쇄 배율이 달라지지 않게 한다.
      const head=hdr && hdr.h===H ? hdr.w : pair ? Math.round(g0*1.8) : 0;
      const span=L=>L.at(-1).b-L[0].a+1+(si===0 && L[0]===ms[0]?0:head);
      const widths=lines.filter(L=>L.length===per&&!L.at(-1).open).map(span);
      fullWidths.push(...widths);
      const normal=opt.target||median(widths);
      const balanced=new Set();
      function divide(L){
        if(L.length<2 || span(L)<normal*(opt.justify===false?1.25:1.7))return [L];
        // 마디 중간을 자르지 않고 두 줄 중 더 긴 쪽의 폭을 최소화한다.
        let cut=1,best=Infinity;
        for(let i=1;i<L.length;i++){
          const width=Math.max(span(L.slice(0,i)),span(L.slice(i)));
          if(width<best){cut=i;best=width;}
        }
        const pieces=divide(L.slice(0,cut)).concat(divide(L.slice(cut)));
        pieces.forEach(p=>balanced.add(p));
        info.extraLines++;
        return pieces;
      }
      if(opt.balance && normal)lines=lines.flatMap(divide);
      lines.forEach(function (L, li) {
        var a = L[0].a, b = L[L.length - 1].b, first = si === 0 && li === 0, useHdr = hdr && !first && hdr.h === H, hw = useHdr ? hdr.w : 0;
        // 머리 없이 새 줄로 넘어가도 마디 번호와 코드의 왼쪽 획을 놓치지 않는다.
        if(pair && !first && !hw)hw=Math.min(a,Math.round(g0*1.8));
        var f = newFrame(hw + (b - a + 1), H), x, y, k, sd = strip.data, od = f.data;
        // 음자리표를 반복하지 않는 줄도 번호 여백 안에서 두 보표를 같은 세로선으로 시작한다.
        if(opt.firstClefOnly && pairedRow && !first && !useHdr && hw>2){
          const stroke=Math.max(1,Math.round(pairedRow.gap*.14));
          const mark=(xx,yy)=>{const p=(yy*f.w+xx)*4;od[p]=od[p+1]=od[p+2]=48;};
          for(let yy=top;yy<=Math.round(A.staves[1].bot);yy++)for(let xx=0;xx<stroke;xx++)mark(xx,yy);
          for(const st of A.staves)for(const ly of st.lines)for(let xx=0;xx<hw;xx++){mark(xx,Math.round(ly));if(stroke>1 && ly>=1)mark(xx,Math.round(ly)-1);}
        }
        if (useHdr) { for (y = 0; y < H; y++) for (x = 0; x < hw; x++) { var p = (y * f.w + x) * 4, q = (y * hdr.w + x) * 4; od[p] = hdr.data[q]; od[p + 1] = hdr.data[q + 1]; od[p + 2] = hdr.data[q + 2]; } info.headers++; }
        for (y = 0; y < H; y++) for (x = a; x <= b; x++) { var p2 = (y * f.w + hw + x - a) * 4, q2 = (y * W + x) * 4; od[p2] = sd[q2]; od[p2 + 1] = sd[q2 + 1]; od[p2 + 2] = sd[q2 + 2]; }
        // 다음 줄로 복사되는 번호의 왼쪽 조각은 앞 줄 끝에 중복 표시하지 않는다.
        if(opt.firstClefOnly && pairedRow && li+1<lines.length){
          const gap=pairedRow.gap, next=lines[li+1][0].a;
          const x0=Math.max(a,next-Math.round(gap*1.6)), y0=Math.max(1,top-Math.round(gap*1.65)), y1=top-2;
          let isolated=y1>y0,near=false;
          for(let xx=x0;xx<=b && isolated;xx++){
            if(A.gray[y0*W+xx]<180 || A.gray[y1*W+xx]<180)isolated=false;
            for(let yy=y0;yy<=y1;yy++)if(A.gray[yy*W+xx]<180){
              if(xx===x0)isolated=false;
              if(b-xx<gap*.4)near=true;
            }
          }
          if(near && isolated)for(let yy=y0;yy<y1;yy++)od.fill(255,(yy*f.w+hw+x0-a)*4,(yy+1)*f.w*4);
        }
        /* 줄 첫 마디의 마디 번호(앞 마디선 위에 걸쳐 적혀 있음): 보표 위쪽에서 마디선 왼쪽으로 걸친 부분을 어두운 쪽으로 겹쳐 살림 */
        if (!first && a > 0) {
          var nw = Math.min(Math.round(g0 * 1.8), a, hw + 0 || Math.round(g0 * 1.8)), y0 = pair ? 0 : Math.max(0, Math.round(top - g0 * 3)), y1 = pair ? top : Math.max(0, Math.round(top - g0 * 0.35));
          if (hw >= nw) for (y = y0; y < y1; y++) for (x = 1; x <= nw; x++) { var sp = (y * W + a - x) * 4, dp = (y * f.w + hw - x) * 4; for (k = 0; k < 3; k++) if (sd[sp + k] < od[dp + k]) od[dp + k] = sd[sp + k]; }
        }
        f.g = strip.g || g0; f.stitched = true; f.bars = L.length;
        out.push({ f: f, n: L.length, balanced: balanced.has(L), keepL: first ? Math.round((opt.keyEnd || 0) + g0 * 3) : hw, lineRows: lineRows });
      });
    });
    /* 줄 길이 맞추기 */
    // 짧은 줄 판정은 여백을 늘리기 전의 폭을 기준으로 한다.
    const naturalWidth = opt.target || median(fullWidths);
    var target = naturalWidth;
    if(target && opt.staffWidth && opt.justify!==false)target=Math.max(target,Math.round(median(scoreGaps)*opt.staffWidth));
    var res = out.map(function (o) {
      var f = o.f;
      if (opt.justify !== false && target && o.lineRows && (o.balanced || o.n >= Math.max(2, Math.ceil(per * 0.6))) && f.w > naturalWidth * 0.38 && f.w < target * 1.7 && f.w !== target) { var nf = fitWidth(f, Math.round(target), o.lineRows, o.keepL); nf.g = f.g; nf.stitched = true; nf.bars = f.bars; f = nf; info.justified++; }
      else if (target && f.w < target * 0.8) f.short = true;
      return f;
    });
    if (opt.tidy !== false) res.forEach(function (f) { try { tidyLine(f, { leftEdge: true }); } catch (e) { /* 그대로 */ } });
    info.lines = res.length; info.target = Math.round(target || 0);
    return { lines: res, info: info };
  }
  /* 띠(또는 줄)들을 가로로 한 줄로 길게 잇는다 — 보표의 맨 윗줄 높이를 맞춰서. 「길게 확인하기·가로로 긴 PDF」용 */
  function longStrip(parts) {
    var tops = parts.map(function (f) { var st = staffOf(f); delete f._st; return st.lines.length ? Math.round(st.lines[0]) : 0; });
    var up = Math.max.apply(null, tops), H = 0, W = 0, i, y;
    parts.forEach(function (f, k) { H = Math.max(H, up - tops[k] + f.h); W += f.w; });
    var out = newFrame(W, H), x = 0;
    for (i = 0; i < parts.length; i++) { var f = parts[i], oy = up - tops[i]; for (y = 0; y < f.h; y++) out.data.set(f.data.subarray(y * f.w * 4, (y + 1) * f.w * 4), ((y + oy) * W + x) * 4); x += f.w; }
    return out;
  }

  /* 얼룩 빼기: 캡처한 그림에 남은 옅은 색(마디 강조색이 덜 지워진 누런·푸른 얼룩, 영상 압축으로 생긴 색 번짐)을 없앤다.
     밝은 화소는 세 색 가운데 가장 밝은 값으로 무채색을 만들고 흰 점(228)을 255 로 올림 — 옅은 색 얼룩은 흰 바탕이 된다.
     어두운 화소(잉크)는 색이 약하면 회색으로, 색이 뚜렷하면(빨간 표시 등) 그대로 둔다. */
  // 배경을 희게 만들기 전에 보표 바로 위의 회색 획을 살린다. 번호를 추정해 그리지 않는다.
  function enhanceNumbers(f) {
    const {w,h,data:d}=f, g=gray(f);
    const st=groupStaves(staffRows(g,w,h,0,w-1,.35)).staves.find(s=>s.n>=4 && s.n<=6);
    if(!st)return;
    const gap=(st.bot-st.top)/(st.n-1), end=Math.floor(st.top);
    const start=Math.max(0,Math.floor(st.top-2.4*gap));
    // 열마다 종이 밝기를 재서 노란 재생 강조와 회색 종이를 함께 처리한다.
    for(let x=0;x<w;x++){
      let paper=0;
      for(let y=start;y<end;y++)paper=Math.max(paper,g[y*w+x]);
      if(paper<210)continue;
      for(let y=start;y<end;y++){
        const i=y*w+x,p=i*4,v=g[i],diff=paper-v;
        if(diff<=12 || v<42 || Math.max(d[p],d[p+1],d[p+2])-Math.min(d[p],d[p+1],d[p+2])>70)continue;
        const ink=Math.max(32,Math.min(v,235-(diff-12)*3.4));
        d[p]=d[p+1]=d[p+2]=ink;
      }
    }
  }

  function detint(f) {
    var d = f.data, n = d.length, i;
    for (i = 0; i < n; i += 4) {
      var r = d[i], g = d[i + 1], b = d[i + 2], mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      if (mn > 105) { var v = mx >= 228 ? 255 : Math.round(mx * 255 / 228); d[i] = d[i + 1] = d[i + 2] = v; }
      else if (mx - mn < 70) { var l = (r * 77 + g * 150 + b * 29) >> 8; d[i] = d[i + 1] = d[i + 2] = l; }
    }
    return f;
  }

  /* ───────── 6. 전체 ───────── */
  async function run(src, opt, onP) {
    opt = opt || {};
    var P = function (a, b) { return function (t, f, detail) { if (onP) onP(t, a + (b - a) * Math.max(0, Math.min(1, f)), detail); }; };
    var sv = await survey(src, opt, P(0, 0.12)), res;
    if (sv.mode === 'flow') res = await runFlow(src, sv.region, opt, P(0.12, 1), sv.speed);
    else res = await runPage(src, sv.region, Object.assign({}, opt, { mode: 'page' }), P(0.12, 1));
    // 단독 기타에서 TAB이 생략된 쉼표 행도 양쪽 기타 단 사이에 있으면 보존한다.
    if(opt.guitar===1 && sv.mode==='page' && !res.info.otherParts){
      const first=res.systems.findIndex(s=>s.guitar===1);
      const last=res.systems.findLastIndex(s=>s.guitar===1);
      if(first>=0)for(let i=first+1;i<last;i++){
        const s=res.systems[i];
        if(s.lines===5 && s.multi && s.w>=sv.region.w*.9 && s.h<s.w*.14 &&
           res.systems.filter(x=>x.scene===s.scene).every(x=>x.lines===5))s.guitar=1;
      }
    }
    var selected = res.systems.filter(function(s){ return s.guitar; });
    if (selected.length || opt.guitar === 2) {
      res.info.guitar = opt.guitar;
      res.info.missing = (sv.mode === 'page' ? res.info.scenes-(res.info.otherParts||0)-(res.info.refreshed||0) : res.info.stripCount) -
        (res.strips ? res.strips.filter(function(s){ return s.guitar; }).length : selected.length);
      res.systems = selected;
      if (res.strips) res.strips = res.strips.filter(function(s){ return s.guitar; });
    }
    // 미리보기와 나중에 마디별로 다시 나누는 긴 띠 모두 같은 원본 획을 사용한다.
    if(opt.detint!==false){
      for(const f of new Set(res.systems.concat(res.strips||[])))enhanceNumbers(f);
    }
    res.systems.forEach(function (s) { delete s._sig; if (opt.detint !== false) detint(s); });
    return { mode: sv.mode, region: sv.region, autoRegion: sv.auto, speed: sv.speed, systems: res.systems, strips: res.strips || null, info: res.info, version: VERSION };
  }

  // 5단계. 악보를 자르기 전에 전체 줄의 실제 마디선과 반복 위치를 한 번만 조사한다.
  let rowDigits;
  function rowNumber(E,g,w,h,x,top,gap){
    // 줄 머리의 독립된 이탤릭 숫자. 음표 = 빠르기와 오선 안의 숫자는 범위에서 뺀다.
    if(!E.feature || top<gap*1.3)return null;
    if(!rowDigits){
      rowDigits=E.templates().filter(t=>/^\d$/.test(t.label)).slice();
      const c=document.createElement('canvas');c.width=88;c.height=96;
      const ctx=c.getContext('2d',{willReadFrequently:true});
      for(const style of ['italic','bold italic','normal','bold'])for(let n=0;n<=9;n++){
        ctx.fillStyle='white';ctx.fillRect(0,0,88,96);ctx.fillStyle='black';
        ctx.font=style+' 64px "Times New Roman",serif';ctx.fillText(String(n),12,70);
        const grey=E.gray(c),box=E.components(grey,88,96,0,0,87,95).sort((a,b)=>b.h-a.h)[0];
        if(!box)continue;
        const p=E.crop(grey,88,96,box.box);
        rowDigits.push({label:String(n),ratio:p.w/p.h,z:E.feature(p.a,p.w,p.h)});
      }
    }
    const l=Math.max(0,Math.floor(x-gap*1.45)),r=Math.min(w-1,Math.ceil(x+gap*5));
    const chunks=E.components(g,w,h,l,Math.max(0,Math.floor(top-gap*6)),r,Math.floor(top-gap*.3))
      .filter(c=>c.h>=gap*.48 && c.h<gap*2.05 && c.w<gap*1.7 && c.w>.1*gap && c.w<c.h*1.08)
      .sort((a,b)=>a.box[0]-b.box[0]);
    const first=chunks.find(c=>Math.abs(c.box[0]-x)<gap*.95);
    if(!first)return null;
    let right=first.box[2],digits=[first];
    for(const c of chunks){
      if(c.box[0]<=right || Math.abs(c.box[1]-first.box[1])>gap*.36 || Math.abs(c.h-first.h)>gap*.4)continue;
      if(c.box[0]-right>Math.max(.65*gap,first.h*.62))break;
      digits.push(c);right=c.box[2];
    }
    if(digits.length>3 || right>=r)return null;
    let s='';
    for(const c of digits){
      const hit=E.classify(E.crop(g,w,h,c.box),rowDigits);
      if(hit.score<.76 || hit.margin<.028)return null;
      s+=hit.label;
    }
    return /^[1-9]\d{0,2}$/.test(s)?Number(s):null;
  }
  function repeatRow(f,drums=false) {
    let grid=barGroups(f,.4);
    if(!grid.staves.length)grid=barGroups(f,.23);
    // 드럼의 라이드 X가 연속되면 그 줄을 TAB 여섯째 줄로 잘못 센다.
    if(drums && !grid.staves.some(s=>s.n===5)){
      for(const coverage of [.5,.58,.65]){
        const retry=barGroups(f,coverage);
        if(retry.staves.length===1 && retry.staves[0].n===5){grid=retry;break;}
      }
    }
    const {gray:g,staves,groups}=grid,w=f.w,h=f.h;
    if(drums&&scoreTabPair(g,w,staves))drums=false;
    const staff=staves.find(s=>s.n>=4 && s.n<=6);
    if(!staff)return null;
    const {top,bot,n}=staff, gap=(bot-top)/(n-1);
    if(!(gap>=3))return null;
    const dark=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&g[Math.round(y)*w+Math.round(x)]<164;
    let left=w,right=0;
    for(let x=0;x<w;x++){
      // 화면 틀과 자막의 세로획은 보표의 좌우 끝이 아니다.
      const d=Math.max(2,Math.round(gap*.22));
      if(staff.lines.filter(y=>{
        const k=Math.round(y)*w+x;
        return Math.min(g[k],g[k-w],g[k+w])+18<Math.min(g[k-d*w],g[k+d*w]);
      }).length<n-1)continue;
      left=Math.min(left,x);right=x;
    }
    if(right-left<6*gap)return null;
    const staffLeft=left;
    let edges=groups.filter(e=>e.x0>=left-gap && e.x1<=right+gap);
    // 드럼 타격과 연주 순서에 같은 경계를 쓴다. 겹세로줄은 점 검사에 필요한 원래 폭을 유지한다.
    if(drums && n===5 && root.SoohoDrums?.barStrokes){
      const {rules,stem}=root.SoohoDrums.barStrokes({left,right,top,gap,grey:g,w,h});
      edges=edges.filter(e=>e.x0-left<3*gap || right-e.x1<3*gap ||
        (e.n>1 && rules.some(x=>x>=e.x0-gap && x<=e.x1+gap)) ||
        (e.x0-left>=6*gap && !stem(e.x0,e.x1) &&
         (e.x1-e.x0+1>=gap*.10 || rules.some(x=>Math.abs(x-e.x0)<gap))));
      for(const x of rules){
        if(x-left<=6*gap || right-x<=4*gap || edges.some(e=>x>=e.x0-gap && x<=e.x1+gap))continue;
        const col=Math.round(x);
        edges.push({x0:col,x1:col,n:1});
      }
      edges.sort((a,b)=>a.x0-b.x0);
    }
    if(!edges.length || edges[0].x0>left+3*gap)edges.unshift({x0:left,x1:left,n:1});
    if(right-edges.at(-1).x1>3*gap)edges.push({x0:right,x1:right,n:1});
    // 음자리표와 드럼의 두 굵은 막대, 박자표는 독립된 마디로 세지 않는다.
    const lines=[];
    for(const e of edges){
      if(lines.length && e.x0-lines.at(-1).x1<3.5*gap){
        if(e.x1>=right-gap || e.n>1)lines[lines.length-1]=e;
        continue;
      }
      lines.push(e);
    }
    if(lines.length<2)return null;
    const erase=[];
    // 점은 같은 x의 두 칸에 있고 사방으로 떨어져 있어야 한다. 겹세로줄만으로 되돌리지 않는다.
    function dots(e,dir){
      if(e.n<2 && e.x1-e.x0+1<Math.max(2,gap*.26))return false;
      const x0=dir>0?e.x1:e.x0;
      const mid=(top+bot)*.5;
      const offsets=n%2?[.5]:[1,.5];
      for(const d of offsets){
        const spans=[];
        for(const y of [mid-d*gap,mid+d*gap]){
          let a=0,b=0,count=0;
          for(let i=Math.max(1,Math.round(.24*gap));i<=gap*1.65;i++){
            let hits=0;
            for(let j=-Math.floor(gap*.26);j<=Math.floor(gap*.26);j++)if(dark(x0+dir*i,y+j))hits++;
            if(hits>=Math.max(1,Math.floor(gap*.2))){if(!a)a=i;b=i;count+=hits;}
            else if(a)break;
          }
          if(!a||b-a+1<gap*.16||b-a+1>gap*.72||count<Math.max(2,.047*gap*gap))break;
          const cx=x0+dir*(a+b)/2;
          if(dark(cx,y-gap*.34)&&dark(cx,y+gap*.34))break;
          spans.push({a,b,y});
        }
        if(spans.length!==2||Math.abs(spans[0].a-spans[1].a)>.23*gap)continue;
        for(const p of spans)erase.push([x0+dir*(dir>0?p.a:p.b)-1,p.y-.34*gap,p.b-p.a+3,.68*gap]);
        return true;
      }
      return false;
    }
    const ink=(root.ScoreV3 && typeof document!=='undefined')?g.map(v=>v<224?0:255):null;
    // 1·2번 괄호는 긴 수평선과 왼쪽 세로획 아래의 숫자로만 판정한다.
    function ending(e,r){
      const E=root.ScoreV3;
      if(!E||typeof document==='undefined')return 0;
      const from=Math.max(0,Math.round(e.x0-gap)),to=Math.min(w-1,Math.round(e.x1+gap*2));
      for(let y=Math.max(0,Math.floor(top-9*gap));y<top-1.9*gap;y++){
        for(let x=from;x<=to;x++){
          if(!dark(x,y)||dark(x-1,y))continue;
          let end=x;
          while(end+1<w && g[y*w+end+1]<196)end++;
          if(end-x<Math.max(4*gap,.5*(r.x0-e.x1)))continue;
          let corner=0;
          while(corner<gap*3&&(dark(x,y+corner)||dark(x+1,y+corner)))corner++;
          if(corner<gap*.65)continue;
          const cs=E.components(ink,w,h,x+Math.max(2,Math.round(.3*gap)),y+1,x+3.3*gap,Math.min(top-1,y+2.8*gap));
          for(const c of cs){
            if(c.h<.6*gap||c.h>2.1*gap||c.w>1.45*gap||c.box[1]<=y+1)continue;
            const hit=E.classify(E.crop(ink,w,h,c.box),E.templates().filter(t=>/^\d$/.test(t.label)));
            if(!/^[12]$/.test(hit.label)||hit.score<.62||hit.margin<.018)continue;
            return {n:+hit.label,marks:[[x-1,y-1,end-x+3,Math.max(3,.22*gap+1)],[x-1,y,Math.max(3,gap*.26+1),corner+1],[c.box[0]-2,c.box[1]-2,c.w+4,c.h+4],[c.box[2]+1,c.box[3]-.32*gap,.34*gap,.46*gap]]};
          }
        }
      }
      return null;
    }
    for(const e of lines){
      e.start=dots(e,1);e.end=dots(e,-1);
      e.x=Math.round((e.x0+e.x1)/2);
    }
    // 음자리표 직후 박자표의 세로획은 별도 마디가 아니다. 반복 점은 보존한다.
    if(drums && n===5 && lines.length>2 && !lines[1].start && !lines[1].end &&
       lines[1].x-lines[0].x<6*gap && lines[2].x-lines[1].x>8*gap)lines.splice(1,1);
    const bars=lines.slice(1).map((r,i)=>{
      const e=lines[i],v=ending(e,r);
      return {start:e.start,end:r.end,ending:v?.n||0,marks:v?.marks||[],left:e.x,right:r.x};
    });
    // 번호는 확인용으로만 읽는다. 미확인 획도 원본에 남긴다.
    // 영상이 오선 위아래에 조금 들어온 경우 종이와 만나는 경계까지만 자른다.
    function margin(from,dir){
      let stop=from;
      for(let y=from;y>=0 && y<h && Math.abs(y-from)<h*.34;y+=dir){
        let paper=0;
        for(let x=0;x<w;x+=8)if(g[y*w+x]>=210)paper++;
        if(paper>=w/8*.82)break;
        stop=y+dir;
      }
      return stop;
    }
    let upper=margin(0,1),lower=margin(h-1,-1);
    if(upper>=top || lower<=bot){upper=0;lower=h-1;}
    // 영상 틀을 제외한 실제 악보 여백까지만 다듬는다.
    const white=y=>{
      for(let x=4;x<w-4;x++)if(g[y*w+x]<184)return false;
      return true;
    };
    const pageStart=upper,pageEnd=lower;
    while(upper+gap<top && white(upper))upper++;
    while(lower-gap>bot && white(lower))lower--;
    upper=Math.max(pageStart,upper-3);lower=Math.min(pageEnd,lower+3);
    const oldNumbers=[];
    const E=root.ScoreV3;
    if(E && typeof document!=='undefined'){
      const digits=E.templates().filter(t=>/^\d$/.test(t.label));

      // 작은 숫자의 번진 외곽 때문에 판독이 애매하면 같은 영역의 진한 획만 다시 비교한다.
      function digitOf(c){
        const hit=E.classify(E.crop(ink,w,h,c.box),digits);
        if(hit.score>=.76 && hit.margin>=.035)return hit.label;
        const raw=E.crop(g,w,h,c.box), votes=[];
        for(const level of [175,155,135]){
          const mask=Uint8Array.from(raw.a,v=>(1-v)*255<level?0:255);
          const cs=E.components(mask,raw.w,raw.h,0,0,raw.w-1,raw.h-1);
          if(cs.length!==1 || cs[0].h<raw.h*.75)continue;
          const r=E.classify(E.crop(mask,raw.w,raw.h,cs[0].box),digits);
          if(r.score>=.76 && r.margin>=.035)votes.push(r.label);
        }
        return votes.length>=2 && votes.every(d=>d===votes[0]) ? votes[0] : null;
      }
      for(const [i,b] of bars.entries()){
        const x=i?b.left:staffLeft;
        const L=Math.max(0,Math.floor(x-1.65*gap)),R=Math.min(w-1,Math.ceil(x+3.05*gap));
        const T=Math.max(0,Math.floor(top-3.6*gap)),B=Math.floor(top-.12*gap);
        const chunks=E.components(ink,w,h,L,T,R,B);
        const candidates=chunks.filter(c=>{
          const [l,t,r,u]=c.box;
          if(l===L || r===R || t===T || u===B || c.h<.43*gap || c.h>1.32*gap || c.w>gap || c.w<.12*gap || c.w>c.h*1.12)return false;
          if(b.ending && t<top-gap*1.5)return false;
          return E.classify(E.crop(ink,w,h,c.box),digits).score>=.55;
        }).sort((a,b)=>a.box[0]-b.box[0]);
        if(!candidates.length)continue;
        const first=candidates.find(c=>Math.abs(c.box[0]-x)<gap*.93);
        if(!first)continue;
        const [l,t]=first.box, parts=[first];
        let right=first.box[2],bottom=first.box[3],count=1;
        for(const c of candidates){
          const [a,v,r,u]=c.box;
          if(a>right && a-right<gap*.5 && Math.abs(t-v)<gap*.28 && count<3){parts.push(c);right=r;bottom=Math.max(bottom,u);count++;}
        }
        if(chunks.some(c=>c.box[0]>right && c.box[0]-right<.43*gap && c.box[1]<=bottom && c.box[3]>=t))continue;
        if(chunks.some(c=>c.box[2]<l && l-c.box[2]<.55*gap && c.box[1]<=bottom && c.box[3]>=t))continue;
        // 반복 구간의 첫 번호가 마디선 왼쪽에 걸쳐도 잘리지 않도록 위치를 기억한다.
        const pad=Math.max(2,Math.round(.19*gap));
        const box=[l-pad,t-pad,right-l+1+pad*2,Math.min(top-1,bottom+pad)-t+pad+1];
        if(chunks.some(c=>c.box[0]<=right+pad && c.box[2]>=l-pad && c.box[1]<=bottom+pad && c.box[3]>=t-pad && (c.box[0]<l || c.box[2]>right) && c.h>gap*.5))continue;
        oldNumbers.push(box); b.numberBox=box;
        for(const c of parts)c.digit=digitOf(c);
        if(parts.every(c=>c.digit!=null))b.sourceNumber=Number(parts.map(c=>c.digit).join(''));
      }
      if(!bars[0].sourceNumber){
        const first=rowNumber(E,g,w,h,staffLeft,top,gap);
        if(first)bars[0].sourceNumber=first;
      }
      // 첫 번호가 음자리표·박자표 다음에 있는 경우, 다른 번호와 높이가 같은 독립 숫자만 읽는다.
      if(!bars[0].sourceNumber && !bars[0].numberBox && oldNumbers.length>=2 && bars[0].right-staffLeft>6*gap){
        const y=median(oldNumbers.map(b=>b[1]+b[3]/2));
        const left=Math.floor(staffLeft+2*gap), right=Math.floor(Math.min(bars[0].right-2*gap,staffLeft+12*gap));
        const cs=E.components(ink,w,h,left,Math.floor(top-3*gap),right,Math.floor(top-1));
        const matches=cs.filter(c=>c.h>=.55*gap && c.h<=1.32*gap && c.w<=gap &&
          Math.abs(c.box[1]+c.h/2-y)<gap*.25 && c.box[0]>left && c.box[2]<right &&
          !cs.some(q=>q!==c && q.box[0]<=c.box[2]+gap*.55 && q.box[2]>=c.box[0]-gap*.55));
        if(matches.length===1){
          const digit=digitOf(matches[0]);
          if(digit!=null)bars[0].sourceNumber=Number(digit);
        }
      }
    }
    // 반복 시작이 똑같이 재등장했는지 보표 안쪽만 대조한다. 2절 가사는 다를 수 있다.
    const sig=[];
    if(bars[0].start){
      for(let i=0;i<128;i++)for(let j=0;j<8;j++)
        sig.push(+dark(left+(right-left)*(i+.5)/128,top+gap*(j+.5)/2));
    }
    return {bars,lines,erase,staves,gap,top,bot,w,h,staffLeft,oldNumbers,sig,upper,lower};

  }
  // 마디 번호는 입력만 1부터. 내부에서는 원본 인덱스를 순서대로 내보낸다.
  function repeatPlan(rows,manual=''){
    const bars=rows.flatMap(r=>r.bars),ranges=[],stack=[];
    let implicit=0;
    if(manual.trim()){
      for(const item of manual.split(/[,，]/)){
        const m=/^\s*(\d+)\s*[-~]\s*(\d+)(?:\s*[xX×*]\s*(\d+))?(?:\s*\/\s*(\d+))?\s*$/.exec(item);
        if(!m)throw Error('반복 구간을 5-12 또는 5-12×3처럼 적어 주세요.');
        ranges.push({a:+m[1]-1,b:+m[2]-1,count:m[3]?+m[3]:2,first:m[4]?+m[4]-1:null});
      }
    }else{
      for(let i=0;i<bars.length;i++){
        if(bars[i].start)stack.push(i);
        if(!bars[i].end)continue;
        const a=stack.length?stack.pop():implicit;
        let first=null;
        for(let j=a;j<=i;j++){
          if(bars[j].ending===1)first=j;
          else if(bars[j].ending===2)first=null; // 안쪽의 1번 끝은 바깥 반복에서 다시 쓰지 않는다.
        }
        if((first!=null)!==(bars[i+1]?.ending===2))
          throw Error((i+1)+'마디의 1·2번 엔딩을 함께 확인하지 못했어요. 반복 구간에 첫 엔딩 시작 마디도 적어 주세요.');
        ranges.push({a,b:i,count:Number.isInteger(bars[i].end) && bars[i].end>=2?bars[i].end:2,first});
        if(!stack.length)implicit=i+1;
      }
    }
    const starts=new Map(),nest=[];
    ranges.sort((x,y)=>x.a-y.a||y.b-x.b);
    for(const r of ranges){
      while(nest.length && nest.at(-1).b<r.a)nest.pop();
      if(r.a<0||r.b>=bars.length||r.b<r.a||r.count<2||r.count>16||
         (r.first!=null&&(r.first<=r.a||r.first>r.b||r.b+1>=bars.length)) ||
         starts.has(r.a)||nest.length>=8||nest.length && r.b>=(nest.at(-1).first??nest.at(-1).b))
        throw Error('반복 구간의 마디 번호와 겹치는 범위를 확인해 주세요.');
      nest.push(r);starts.set(r.a,r);
    }
    const order=[];
    function walk(a,b,parent){
      for(let i=a;i<=b;i++){
        const r=starts.get(i);
        if(r && r!==parent){
          for(let k=1;k<=r.count;k++)walk(i,k===r.count && r.first!=null?r.first-1:r.b,r);
          i=r.b;
        }else order.push(i);
        if(order.length>Math.max(4096,bars.length*8))throw Error('반복이 너무 많습니다. 구간을 확인해 주세요.');
      }
    }
    walk(0,bars.length-1,null);
    return {ranges,order,unclosed:manual.trim()?[]:stack,original:bars.length};
  }
  root.Cap7 = { pairedSheet, sceneClock, alignPairedRhythm, scoreTabGrid, pairedFrets, repeatRow, repeatPlan, reviewSaved: reviewSaved, trimVideoEdge: trimVideoEdge, eraseVLine: eraseVLine, tidyLine: tidyLine, engrave: engrave, barsOf: barsOf, _inkSig: inkSig, _sigDiff: sigDiff, stitch: stitch, longStrip: longStrip, detint: detint, findOverlap: findOverlap, version: VERSION, run: run, survey: survey, composite: composite, splitSystems: splitSystems, cutStrip: cutStrip, sameMeasures: sameMeasures, sameSystem: sameSystem, crop: crop, newFrame: newFrame };
})(typeof window !== 'undefined' ? window : globalThis);
