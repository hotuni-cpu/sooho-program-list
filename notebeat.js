/* notebeat.js — 오선보(음표 악보)의 박자 읽기 (공용 엔진의 한 부분, 2026-12-06)
 *
 * 수호: 「엔진이 박자를 셀 수 있도록 업그레이드 해 줘」
 *   타브 줄에 박자 기둥이 없는 악보(박자가 위쪽 오선보에만 있는 악보 — 유튜브 커버 영상에 흔함)는
 *   공용 인식 엔진(tabscan.js)이 박자를 잴 수 없었다. 이 파일은 오선보의 음표·쉼표 모양을 보고
 *   하나하나의 길이(16분음표 단위)를 읽어 마디마다 박자 합을 낸다.
 *
 *   NoteBeat.read(그림) → { ok, g, staff:{top,bot,lines}, bars:[{x0,x1,units,full,events:[{x,units,kind,rest,dots}]}], unit }
 *     그림: {w,h,data(RGBA)} 또는 canvas.   units: 16분음표 = 1 (4/4 한 마디 = 16).   full: 온쉼표 한 개뿐인 마디(= 한 마디 전체)
 *   NoteBeat.sums(그림) → 마디별 합만 [16, 16, …]  (온쉼표 마디는 null)
 *
 * 읽는 방법 (그림만 보고, 추측으로 채우지 않는다)
 *   1) 다섯 줄 보표를 찾고(이웃보다 어두운 가로줄 5개가 같은 간격), 줄을 지운다.
 *   2) 기둥(길고 가는 세로줄) + 그 끝의 머리(검은 머리·흰 머리·X 머리) = 음표 하나(화음도 하나).
 *      기둥의 반대쪽 끝에 붙은 굵은 가로띠(빔)·꼬리 수로 8분·16분·32분을 가린다. 빔·꼬리가 없으면 검은 머리 = 4분, 흰 머리 = 2분.
 *   3) 기둥 없는 흰 머리 = 온음표. 머리 오른쪽의 작은 점 = 점음표(×1.5, 두 개면 ×1.75).
 *   4) 기둥에 붙지 않은 덩어리 가운데 모양으로 쉼표를 가린다: 네모(온·2분), 지그재그(4분), 갈고리 하나(8분)·둘(16분).
 *   임시표(♭ ♮ ♯)·음자리표·붙임줄·글씨는 음표가 아니므로 건너뛴다.
 */
(function (root) {
  'use strict';
  var VERSION = '1.3.5';
  function toFrame(src) {
    if (src && src.data && src.w) return src;
    if (src && src.getContext) { var im = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height); return { w: src.width, h: src.height, data: im.data }; }
    throw new Error('NoteBeat: 그림이 아니에요');
  }
  function luma(f) { var n = f.w * f.h, g = new Uint8Array(n), d = f.data, i, j; for (i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; return g; }
  function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }

  /* 가로줄: 바로 위아래보다 뚜렷이 어두운 화소가 가로로 길게 이어진 줄 (옅은 회색 줄도 찾음) */
  function lineRows(g, W, H, frac) {
    var lines = [], y, x, d = 3, need = W * frac, on = new Uint8Array(H);
    for (y = d; y < H - d; y++) { var c = 0, r = y * W, u = (y - d) * W, dn = (y + d) * W; for (x = 0; x < W; x++) { var v = g[r + x], a = g[u + x], b = g[dn + x]; if (v < (a < b ? a : b) - 18) c++; } if (c >= need) on[y] = 1; }
    for (y = 0; y < H; y++) if (on[y]) { var s = y; while (y + 1 < H && on[y + 1]) y++; if (y - s < 6) lines.push({ y: (s + y) / 2, t: y - s + 1 }); }
    return lines;
  }
  /* 같은 간격으로 놓인 줄 묶음 = 보표 */
  function staves(lines) {
    var out = [], i = 0;
    while (i < lines.length) {
      var j = i, gap = 0;
      while (j + 1 < lines.length) { var d = lines[j + 1].y - lines[j].y; if (!gap) { if (d < 4 || d > 60) break; gap = d; j++; } else if (Math.abs(d - gap) <= Math.max(1.5, gap * 0.22)) j++; else break; }
      if (j - i + 1 >= 4) { var ls = lines.slice(i, j + 1); out.push({ n: ls.length, top: ls[0].y, bot: ls[ls.length - 1].y, gap: (ls[ls.length - 1].y - ls[0].y) / (ls.length - 1), lines: ls }); i = j + 1; } else i++;
    }
    return out;
  }

  function read(src, opt) {
    opt = opt || {};
    var f = toFrame(src), W = f.w, H = f.h, g = luma(f), x, y, i, k;
    var ST = staves(lineRows(g, W, H, 0.4));
    /* 오선보 = 다섯 줄 보표 가운데 맨 위 것(줄 간격이 가장 좁은 쪽). 타브(4·6줄, 또는 간격이 넓은 5줄)는 아님 */
    var five = ST.filter(function (s) { return s.n === 5; });
    if (!five.length) return { ok: false, why: '다섯 줄 보표를 찾지 못함', bars: [] };
    var st = five[0]; five.forEach(function (s) { if (s.gap < st.gap * 0.85) st = s; });
    var G = st.gap, top = st.top, bot = st.bot, others = ST.filter(function (s) { return s !== st; });
    var ya = Math.max(0, Math.round(top - G * 4.2)), yb = Math.min(H - 1, Math.round(bot + G * 4.2));
    others.forEach(function (s) { if (s.top > bot && s.top - G * 1.2 < yb) yb = Math.max(Math.round(bot + G), Math.round(s.top - G * 1.2)); if (s.bot < top && s.bot + G * 1.2 > ya) ya = Math.min(Math.round(top - G), Math.round(s.bot + G * 1.2)); });
    /* 검은 것만 (기호는 검고, 옅은 줄·강조색은 빠짐) */
    /* 잉크 = 바탕보다 뚜렷이 어두운 화소. 기둥·X 머리 같은 가는 획은 보표 줄처럼 옅은 회색으로 찍히기도 해서 「검은 것만」 고르면 사라진다 → 넉넉히 잡고 줄은 따로 지운다 */
    var smp = []; for (y = ya; y <= yb; y += 3) for (x = 0; x < W; x += 11) smp.push(g[y * W + x]);
    var bg = median(smp) || 240, T = Math.max(90, bg - 42), B = new Uint8Array(W * H);
    /* K = 진짜 검은 것만(빔 두 겹 사이의 좁은 틈이 번져 붙지 않게, 빔·꼬리 셀 때 씀) */
    var K = new Uint8Array(W * H), K2 = new Uint8Array(W * H), TK = Math.max(80, bg - 95), TK2 = Math.max(60, Math.min(130, bg * 0.5));
    for (y = ya; y <= yb; y++) for (x = 0; x < W; x++) { var v0 = g[y * W + x]; if (v0 < T) B[y * W + x] = 1; if (v0 < TK) K[y * W + x] = 1; if (v0 < TK2) K2[y * W + x] = 1; }
    /* 마디선: 오선보를 위에서 아래까지 빈틈없이 지나고(아래에 타브가 있으면 타브도), 보표 밖으로는 나가지 않는 가는 세로줄 */
    var t0 = Math.round(top), t1 = Math.round(bot), barX = [], run = -1;
    var tab = others.filter(function (s) { return s.top > bot; })[0];
    /* 세로줄 화소: 검거나, 옅더라도 좌우(3화소 옆)보다 뚜렷이 어두움. 보표 줄 자리의 행은 어차피 어두우니 세지 않는다 */
    var onLine = new Uint8Array(H); ST.forEach(function (s5) { s5.lines.forEach(function (ln) { for (var q = Math.round(ln.y) - 2; q <= Math.round(ln.y) + 2; q++) if (q >= 0 && q < H) onLine[q] = 1; }); });
    var vdark = function (xx, a, b) { var n = 0, tot = 0, yy; for (yy = a; yy <= b; yy++) { if (onLine[yy]) continue; tot++; var v = g[yy * W + xx]; if (v < 140 || (xx >= 3 && xx < W - 3 && v < Math.min(g[yy * W + xx - 3], g[yy * W + xx + 3]) - 18)) n++; } return tot ? n / tot : 0; };
    for (x = 0; x <= W; x++) {
      var ok = x < W;
      if (ok) ok = vdark(x, t0, t1) >= 0.95;
      if (ok && tab) ok = vdark(x, Math.round(tab.top), Math.round(tab.bot)) >= 0.9;
      if (ok && !tab) {
        var up = Math.round(top - G * 0.9), dn = Math.round(bot + G * 0.9);
        ok = !(up >= 0 && g[up * W + x] < 140) && !(dn < H && g[dn * W + x] < 140);
        // 빔 아래로 길게 내려오는 기둥은 맨 아랫줄 가까이에서 끝나기도 한다.
        // 보표 밖으로 이어진 기둥과 반대쪽 끝의 빈틈이 함께 보이면 마디선이 아니다.
        if (ok) {
          var over = function (edge, dir) {
            var n = Math.max(3, Math.round(G * .3));
            for (var q = 1; q <= n; q++) {
              var yy = edge + dir*q;
              if (yy < 0 || yy >= H || g[yy*W+x] >= 170) return false;
            }
            return true;
          };
          var endpointGap = function (edge, dir) {
            var run = 0;
            for (var q = 2; q <= Math.max(4, Math.round(G*.45)); q++) {
              var yy = edge + dir*q, v = g[yy*W+x];
              var ink = v < 140 || (x >= 3 && x < W-3 && v < Math.min(g[yy*W+x-3],g[yy*W+x+3])-18);
              run = ink ? 0 : run+1;
              if (run >= Math.max(2,Math.round(G*.12))) return true;
            }
            return false;
          };
          if ((over(t0,-1) && endpointGap(t1,-1)) || (over(t1,1) && endpointGap(t0,1))) ok = false;
        }
      }
      if (ok) { if (run < 0) run = x; } else if (run >= 0) { if (x - run <= Math.max(5, G * 0.8)) barX.push((run + x - 1) / 2); run = -1; }
    }
    var rawBars = barX.slice();   // 겹세로줄의 두 줄 모두(둘째 줄을 음표 기둥으로 보지 않게)
    barX = barX.filter(function (v, n) { return n === barX.length - 1 || barX[n + 1] - v > G * 2.2; });
    var isBarCol = function (xx) { for (var n = 0; n < rawBars.length; n++) if (Math.abs(rawBars[n] - xx) <= Math.max(3, G * 0.35)) return true; return false; };
    /* 보표 줄 지우기: 줄 자리에서 위아래로 짧게만 검은 곳(= 줄뿐인 곳)은 지운다. 기호가 지나가는 곳은 세로로 길어서 남는다 */
    st.lines.forEach(function (ln) {
      var yy = Math.round(ln.y), lim = ln.t + 2;
      for (x = 0; x < W; x++) {
        var a = yy, b = yy; if (!B[yy * W + x]) { if (B[(yy - 1) * W + x]) a = b = yy - 1; else if (B[(yy + 1) * W + x]) a = b = yy + 1; else continue; }
        while (a - 1 >= ya && B[(a - 1) * W + x]) a--; while (b + 1 <= yb && B[(b + 1) * W + x]) b++;
        if (b - a + 1 <= lim) for (y = a; y <= b; y++) B[y * W + x] = 0;
      }
    });
    var dark = function (xa, y0, xb2, y1) { var n = 0, tot = 0, xx, yy; xa = Math.max(0, Math.round(xa)); xb2 = Math.min(W - 1, Math.round(xb2)); y0 = Math.max(ya, Math.round(y0)); y1 = Math.min(yb, Math.round(y1)); for (yy = y0; yy <= y1; yy++) for (xx = xa; xx <= xb2; xx++) { tot++; if (B[yy * W + xx]) n++; } return tot ? n / tot : 0; };
    var rowsOn = function (xa, y0, xb2, y1) { var n = 0, xx, yy; xa = Math.max(0, Math.round(xa)); xb2 = Math.min(W - 1, Math.round(xb2)); for (yy = Math.max(ya, Math.round(y0)); yy <= Math.min(yb, Math.round(y1)); yy++) { for (xx = xa; xx <= xb2; xx++) if (B[yy * W + xx]) { n++; break; } } return n; };

    /* 덩어리 찾기(기둥 없는 것: 쉼표·온음표·점) */
    var lab = new Int32Array(W * H), comps = [], stack = [];
    for (y = ya; y <= yb; y++) for (x = 0; x < W; x++) {
      if (!B[y * W + x] || lab[y * W + x]) continue;
      var id = comps.length + 1, c = { x0: x, x1: x, y0: y, y1: y, n: 0 }; lab[y * W + x] = id; stack.push(y * W + x);
      while (stack.length) {
        var p = stack.pop(), px = p % W, py = (p / W) | 0; c.n++;
        if (px < c.x0) c.x0 = px; if (px > c.x1) c.x1 = px; if (py < c.y0) c.y0 = py; if (py > c.y1) c.y1 = py;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var qx = px + dx, qy = py + dy; if (qx < 0 || qx >= W || qy < ya || qy > yb) continue; var q = qy * W + qx; if (B[q] && !lab[q]) { lab[q] = id; stack.push(q); } }
      }
      comps.push(c);
    }
    /* 줄 머리(음자리표 · 조표 · 박자표)는 음표가 아니다: 줄 맨 앞의 큰 덩어리(음자리표)에서 시작해, 바짝 붙어 이어지는 임시표 모양·박자표 숫자까지를 머리로 본다 */
    var headEnd = -1, keyEnd = -1;
    (function () {
      /* 줄 머리를 찾는 시작점 = 보표 줄이 실제로 시작하는 곳. 전에는 그림 왼쪽 끝(0)이라, 쪽 여백이 있는 악보(PDF·기타프로식 그림)에서는
         음자리표가 5칸보다 멀어 못 찾고 음자리표·조표 ♭ 을 음표로 셌다(자습 2026-12-07 (나): 줄마다 첫 마디 박 21~22.5) */
      var lineX = function (yy) { yy = Math.round(yy); for (var xs = 0; xs < W * 0.3; xs++) { var ok2 = true; for (var q = 0; q < G * 3; q++) { var r3 = g[yy * W + xs + q], r4 = yy > 0 ? g[(yy - 1) * W + xs + q] : 255, r5 = yy + 1 < H ? g[(yy + 1) * W + xs + q] : 255; if (Math.min(r3, r4, r5) >= T) { ok2 = false; xs += q; break; } } if (ok2) return xs; } return 0; };
      var lx = st.lines.map(function (ln) { return lineX(ln.y); }).sort(function (a, b) { return a - b; })[st.lines.length >> 1] || 0;
      var x0h = barX.length && barX[0] < G * 3 ? barX[0] : (lx > G * 3 ? lx : 0), clef = null;
      comps.forEach(function (c, n) {
        var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1; if (c.x0 >= x0h + G * 5 || c.y1 <= top || c.y0 >= bot || w > G * 3.6 || h > G * 8.5) return;
        var big = w >= G * 1.9 && h >= G * 4.5, bass = w >= G * 1.25 && h >= G * 2.5 && h <= G * 3.7 && c.n / (w * h) < 0.55 && c.y0 > top - G * 0.6 && c.y1 < bot + G * 0.6;
        if (bass) { var st3 = 0, xx, yy, r2; for (xx = c.x0; xx <= c.x1; xx++) { r2 = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === n + 1) { r2++; if (r2 > st3) st3 = r2; } else r2 = 0; } } if (st3 >= G * 2.6 && st3 >= h * 0.9) bass = false; }   // 기둥 달린 음표는 세로획이 덩어리 높이와 거의 같음. 낮은음자리표 몸통은 2.65칸이어도 높이의 0.8 쯤(자습 2026-12-07)
        /* 캡처 자리의 왼쪽 끝에 걸려 잘린 음자리표 */
        var cut = c.x0 <= x0h + 2 && h >= G * 1.3 && w >= G * 0.6 && c.y0 > top - G * 0.8 && c.y1 < bot + G * 0.8;
        if ((big || bass || cut) && (!clef || c.x0 < clef.x0)) clef = c;
      });
      /* 줄 지우기로 낮은음자리표가 두세 조각으로 갈라진 때: 줄 시작 바로 뒤의 붙어 있는 조각을 합쳐 한 번 더 본다 (자습 2026-12-07) */
      if (!clef) {
        var pcs = comps.filter(function (c) { var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1; return c.x0 >= x0h - 2 && c.x0 < x0h + G * 3 && c.y0 > top - G * 0.6 && c.y1 < bot + G * 0.6 && h >= G * 0.8 && w <= G * 2; }).sort(function (a, b) { return a.x0 - b.x0; });
        if (pcs.length >= 2) {
          var u = { x0: pcs[0].x0, x1: pcs[0].x1, y0: pcs[0].y0, y1: pcs[0].y1, n: pcs[0].n }, np = 1;
          for (var pi = 1; pi < pcs.length && pcs[pi].x0 <= u.x1 + G * 0.35; pi++) { var pc = pcs[pi]; u.x1 = Math.max(u.x1, pc.x1); u.y0 = Math.min(u.y0, pc.y0); u.y1 = Math.max(u.y1, pc.y1); u.n += pc.n; np++; }
          var uw = u.x1 - u.x0 + 1, uh = u.y1 - u.y0 + 1;
          if (np >= 2 && uw >= G * 1.25 && uw <= G * 3 && uh >= G * 2.5 && uh <= G * 3.7 && u.n / (uw * uh) < 0.55) clef = u;
        }
      }
      if (!clef) return;
      headEnd = clef.x1;
      /* 음자리표의 다른 조각(같은 자리에서 시작해 더 오른쪽까지 가는 덩어리) */
      comps.forEach(function (c) { var h = c.y1 - c.y0 + 1; if (c !== clef && c.x0 <= headEnd + G * 0.5 && c.x1 > headEnd && c.x1 < clef.x0 + G * 4 && h >= G * 1.5 && c.y0 > top - G && c.y1 < bot + G) headEnd = c.x1; });
      var again = true, firstKey = true;
      while (again) {
        again = false;
        comps.forEach(function (c, n) {
          if (c.x0 <= headEnd || c.x0 > headEnd + G * (firstKey ? 3.6 : 1.7) || c.y1 < top - G || c.y0 > bot + G) return;
          var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, ok = false;
          if (w <= G * 0.6 && h <= G * 0.6) ok = c.x0 <= headEnd + G * 0.8;                       // 낮은음자리표의 두 점
          else if (w <= G * 1.4 && h >= G * 1.9 && h <= G * 3.4) {                                  // 임시표: 곧고 가는 세로획이 있음
            var st2 = 0, xx, yy, r2; for (xx = c.x0; xx <= c.x1; xx++) { r2 = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === n + 1) { r2++; if (r2 > st2) st2 = r2; } else r2 = 0; } }
            ok = st2 >= G * 1.7 && c.n / (w * h) < 0.62;
            /* 줄 지우기로 ♭ 이 세로획과 둥근 배로 갈라진 때: 가는 세로획 바로 오른쪽 아래에 배 조각이 붙어 있으면 ♭ 하나 (자습 2026-12-07) */
            if (!ok && w <= G * 0.45) comps.forEach(function (o) { var ow = o.x1 - o.x0 + 1, oh = o.y1 - o.y0 + 1; if (o !== c && o.x0 >= c.x1 - 1 && o.x0 <= c.x1 + G * 0.4 && Math.abs(o.y1 - c.y1) <= G * 0.4 && oh >= G * 0.8 && oh <= G * 1.6 && ow <= G * 0.9) { ok = true; if (o.x1 > headEnd) headEnd = o.x1; } });
          }
          var vrun = function () { var st4 = 0, xx, yy, r4; for (xx = c.x0; xx <= c.x1; xx++) { r4 = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === n + 1) { r4++; if (r4 > st4) st4 = r4; } else r4 = 0; } } return st4; };
          if (!ok && w >= G * 0.8 && w <= G * 2.1 && h >= G * 3.6 && h <= G * 4.5 && Math.abs(c.y0 - top) < G * 0.5 && Math.abs(c.y1 - bot) < G * 0.6 && vrun() < h * 0.75) {   // 위아래 숫자가 붙어 한 덩어리가 된 박자표 (기둥이 위로 선 음표는 세로획이 덩어리 높이만큼 길어서 뺌, 자습 2026-12-07)
            if (keyEnd < 0) keyEnd = headEnd; headEnd = c.x1; again = true; firstKey = false; return;
          }
          if (!ok && w >= G * 0.8 && w <= G * 1.9 && h >= G * 1.6 && h <= G * 2.3) {                 // 박자표 숫자: 보표 위 절반 또는 아래 절반을 꼭 채움
            var mid = (top + bot) / 2; ok = (Math.abs(c.y0 - top) < G * 0.5 && Math.abs(c.y1 - mid) < G * 0.5) || (Math.abs(c.y0 - mid) < G * 0.5 && Math.abs(c.y1 - bot) < G * 0.5);
            if (ok) { if (keyEnd < 0) keyEnd = headEnd; headEnd = Math.max(headEnd, c.x1); comps.forEach(function (o) { var ow = o.x1 - o.x0 + 1; if (o !== c && Math.abs((o.x0 + o.x1) / 2 - (c.x0 + c.x1) / 2) < G * 0.6 && ow >= G * 0.8 && ow <= G * 1.9) headEnd = Math.max(headEnd, o.x1); }); again = true; return; }
          }
          if (ok && c.x1 > headEnd) { headEnd = c.x1; again = true; if (w > G * 0.6) firstKey = false; }
        });
      }
      /* 박자표가 조금 떨어져 있어도(조표의 ♭ 이 줄 지우기로 조각나 이어 찾기가 끊긴 경우) 줄 맨 앞 12칸 안에서 따로 찾는다: 그 앞까지가 음자리표·조표 */
      if (keyEnd < 0) comps.forEach(function (c, n) {
        var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1; if (c.x0 <= headEnd || c.x0 > x0h + G * 12 || keyEnd >= 0) return;
        var fused = w >= G * 0.8 && w <= G * 2.1 && h >= G * 3.6 && h <= G * 4.5 && Math.abs(c.y0 - top) < G * 0.5 && Math.abs(c.y1 - bot) < G * 0.6;
        if (fused) { var st5 = 0, xx, yy, r5; for (xx = c.x0; xx <= c.x1; xx++) { r5 = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === n + 1) { r5++; if (r5 > st5) st5 = r5; } else r5 = 0; } } if (st5 >= h * 0.75) fused = false; }   // 기둥 선 음표는 박자표가 아님
        if (fused && c.n / (w * h) > 0.3) { keyEnd = c.x0 - 3; headEnd = c.x1; }
      });
      /* 조표(♭ ♯)는 줄을 지우면 조각나서 위 방법으로 못 잇는 때가 있다 → 세로줄 잉크로 한 번 더: 음자리표 뒤에 바짝 이어지는 좁은 잉크 덩어리들(긴 기둥이 없고 폭 2.2칸 이하)을 머리에 넣는다 */
      if (keyEnd < 0 && firstKey) {   // 임시표를 하나라도 이미 이었으면 하지 않음 — 붙임줄을 타고 첫 음표까지 머리로 먹는 일(자습 2026-12-07)
        var colHas = function (xx) { for (var yy = Math.max(ya, Math.round(top - G * 1.2)); yy <= Math.min(yb, Math.round(bot + G * 1.2)); yy++) if (B[yy * W + xx]) return true; return false; };
        var tallAt = function (xa2, xb2) { for (var xx = xa2; xx <= xb2; xx++) { var r = 0; for (var yy = ya; yy <= yb; yy++) { if (B[yy * W + xx]) { r++; if (r >= G * 3.1) return true; } else r = 0; } } return false; };
        var hx = headEnd, firstGap = true, guard = 0;
        while (guard++ < 9) {
          var a = hx + 1; while (a < W && !colHas(a)) a++;
          if (a >= W || a - hx > G * (firstGap ? 3.6 : 1.5)) break;
          var b = a, miss = 0, q; for (q = a + 1; q < W && miss <= G * 0.4; q++) { if (colHas(q)) { b = q; miss = 0; } else miss++; }
          if (b > x0h + G * 10 || tallAt(a, b)) break;
          hx = b; firstGap = false;
        }
        headEnd = hx;
      }
      if (keyEnd < 0) keyEnd = headEnd; headEnd += 2; keyEnd += 2;
    })();
    /* 기둥: 길고 가는 세로줄 */
    var stems = [], minLen = G * 2.3, col = [];
    for (x = 0; x < W; x++) {
      if (isBarCol(x) || x <= headEnd) continue;
      y = ya; while (y <= yb) { if (!B[y * W + x]) { y++; continue; } var s0 = y; while (y + 1 <= yb && B[(y + 1) * W + x]) y++; if (y - s0 + 1 >= minLen) col.push({ x: x, y0: s0, y1: y }); y++; }
    }
    col.forEach(function (c) {
      var m = stems[stems.length - 1];
      if (m && c.x - m.x1 <= 1 && Math.min(m.y1, c.y1) - Math.max(m.y0, c.y0) > minLen * 0.6) { m.x1 = c.x; m.y0 = Math.min(m.y0, c.y0); m.y1 = Math.max(m.y1, c.y1); }
      else stems.push({ x0: c.x, x1: c.x, y0: c.y0, y1: c.y1 });
    });
    stems = stems.filter(function (s) {
      if (s.x1 - s.x0 + 1 > Math.max(4, G * 0.42)) return false;
      /* 기둥은 길이의 가운데 절반에서 거의 내내 가늘다(4분쉼표의 굵은 지그재그와 구별) */
      var L = s.y1 - s.y0, thinRows = 0, tot = 0, yy, xa2, xb2, xm = (s.x0 + s.x1) >> 1;
      for (yy = Math.round(s.y0 + L * 0.25); yy <= Math.round(s.y1 - L * 0.25); yy++) { tot++; xa2 = xm; xb2 = xm; while (xa2 - 1 >= 0 && K2[yy * W + xa2 - 1]) xa2--; while (xb2 + 1 < W && K2[yy * W + xb2 + 1]) xb2++; if (xb2 - xa2 + 1 <= G * 0.45) thinRows++; }
      return tot > 0 && thinRows >= tot * 0.6;
    });
    /* 세로획 두 개짜리 좁은 덩어리 = 임시표 ♮ ♯ (자습 2026-12-07 (가): 음표 바로 왼쪽에 붙은 ♮ 를 16분쉼표로 읽고,
       그 잉크를 「머리 밖까지 이어진 빔」으로 봐서 옆 음표까지 놓쳤다 — 오선보+타브 연습 악보 4장에서 5번) */
    var accMemo = {};
    function isAcc(id) {
      if (!id) return false; if (accMemo[id] != null) return accMemo[id];
      var c = comps[id - 1], w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, res = false;
      if (w >= G * 0.45 && w <= G * 1.15 && h >= G * 1.8 && h <= G * 3.6) {
        var cols = [], xx, yy;
        for (xx = c.x0; xx <= c.x1; xx++) { var r = 0, best = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === id) { r++; if (r > best) best = r; } else r = 0; } if (best >= G * 1.2) cols.push(xx); }
        var cl = []; cols.forEach(function (v) { var m = cl[cl.length - 1]; if (m && v - m[1] <= 1) m[1] = v; else cl.push([v, v]); });
        res = cl.length >= 2 && cl.every(function (q) { return q[1] - q[0] + 1 <= G * 0.3; }) && (cl[cl.length - 1][0] + cl[cl.length - 1][1]) / 2 - (cl[0][0] + cl[0][1]) / 2 >= G * 0.3;
      }
      accMemo[id] = res; return res;
    }
    /* 머리: 기둥 아래 끝 왼쪽(기둥이 위로) 또는 위 끝 오른쪽(기둥이 아래로) */
    function head(s, down) {
      var hw = G * 1.3, hx0 = down ? s.x1 + 1 : s.x0 - hw, hx1 = down ? s.x1 + hw : s.x0 - 1, yc = down ? s.y0 : s.y1;
      var y0 = yc - G * (down ? 0.35 : 0.8), y1 = yc + G * (down ? 0.8 : 0.35);
      var r = dark(hx0, y0, hx1, y1), rows = rowsOn(hx0, y0, hx1, y1);
      /* X 머리(뮤트)는 작고 가늘다: 잉크가 적어도 기둥 끝 옆에 반 칸 넘게 있으면 머리 */
      if (r < 0.07 || rows < G * 0.45) return null;
      /* 빔 두 겹(16분의 짧은 토막 포함)은 사이에 빈 줄이 있다 — 머리는 속에 빈 줄이 없다 */
      var yy2, xx2, first = -1, last = -1, segs = [], cur = null;
      var ra = Math.round(down ? y0 : y0 - G * 0.9), rb = Math.round(down ? y1 + G * 0.9 : y1);
      for (yy2 = Math.max(ya, ra); yy2 <= Math.min(yb, rb) + 1; yy2++) {
        var any = false; if (yy2 <= Math.min(yb, rb)) for (xx2 = Math.max(0, Math.round(hx0)); xx2 <= Math.min(W - 1, Math.round(hx1)); xx2++) if (K[yy2 * W + xx2]) { any = true; break; }
        if (any) { if (!cur) cur = [yy2, yy2]; else cur[1] = yy2; } else if (cur) { segs.push(cur); cur = null; }
      }
      /* 기둥 끝에 가장 가까운 덩어리가 머리 후보. 그것이 얇고(0.7칸 미만) 바로 옆에 또 한 겹이 있으면 빔 두 겹 */
      var si = -1; segs.forEach(function (sg, n) { if (sg[1] >= y0 - 1 && sg[0] <= y1 + 1 && (si < 0 || Math.abs((sg[0] + sg[1]) / 2 - yc) < Math.abs((segs[si][0] + segs[si][1]) / 2 - yc))) si = n; });
      if (si >= 0) {
        first = Math.max(segs[si][0], Math.round(y0 - G * 0.2)); last = Math.min(segs[si][1], Math.round(y1 + G * 0.2));
        var thin = segs[si][1] - segs[si][0] + 1 < G * 0.7, nb2 = segs[down ? si + 1 : si - 1];
        if (thin && nb2 && (down ? nb2[0] - segs[si][1] : segs[si][0] - nb2[1]) <= G * 0.6 && nb2[1] - nb2[0] + 1 < G * 0.8) return null;
      }
      if (first < 0) { first = Math.round(y0); last = Math.round(y1); }
      /* 머리는 폭이 한 칸 남짓에서 끝난다 — 바로 바깥까지 같은 높이로 꽉 차 이어지면 빔이다 (옆의 임시표 ♮ 는 가는 획이라 꽉 차지 않는다) */
      var nx0 = down ? s.x1 + hw + G * 0.15 : s.x0 - hw - G * 0.5, nx1 = nx0 + G * 0.35, kn = 0, kt = 0;
      for (yy2 = first; yy2 <= last; yy2++) for (xx2 = Math.max(0, Math.round(nx0)); xx2 <= Math.min(W - 1, Math.round(nx1)); xx2++) { kt++; if (K[yy2 * W + xx2] && !isAcc(lab[yy2 * W + xx2])) kn++; }
      if (kt && kn / kt > 0.5) return null;
      var cy = (first + last) / 2, cx = (hx0 + hx1) / 2, cen = dark(cx - G * 0.22, cy - G * 0.18, cx + G * 0.22, cy + G * 0.18);
      var kind = r >= 0.5 ? 'fill' : (r >= 0.27 ? (rows >= G * 0.72 ? 'open' : '') : 'x');
      /* 오선 줄에 걸친 흰 머리(2분음표): 줄 지우기에 고리 위아래가 깎여 잉크가 0.27 아래로 떨어져 X 머리로 보였다(자습 2026-12-08 (가),
         오선보+타브 연습 악보 4장에서 6번 → 2분을 4분으로). 줄 위의 머리도, 칸에 든 머리(위아래 두 줄에 닿음)도 깎인다.
         머리 높이가 한 칸쯤이고 가운데가 비었고 오선 안(지우기를 한 곳)에 있으면 흰 머리. X 머리는 가운데에서 두 획이 엇갈려 가운데가 진하다 */
      if (kind === 'x' && r >= 0.15 && rows >= G * 0.72 && cen < 0.45 && cy >= top - G * 0.3 && cy <= bot + G * 0.3) kind = 'open';
      if (!kind) return null;
      return { kind: kind, r: r, y: cy, x: cx, xr: Math.max(hx1, s.x1) };
    }
    /* 빔·꼬리 수: 기둥의 머리 반대쪽 끝 옆에서 굵은 가로띠가 몇 겹인가 */
    function runsIn(M, xx, s, down, len, lo, hi2, split, pre) {
      var cnt = 0, step = down ? -1 : 1, yy = (down ? s.y1 : s.y0) - step * Math.round(G * (pre || 0.3)), end = down ? s.y1 - len : s.y0 + len, runL = 0;
      var add = function () { if (runL >= lo && runL <= hi2) cnt += runL > split ? 2 : 1; runL = 0; };
      for (; down ? yy >= end : yy <= end; yy += step) { if (yy >= ya && yy <= yb && M[yy * W + xx]) runL++; else add(); }
      add(); return cnt;
    }
    /* 두 가지 진하기로 세어 많은 쪽: 옅게 보면 두 겹 사이 틈이 메워지고, 진하게 보면 가는 토막이 끊긴다 */
    function runsAt(xx, s, down, len, lo, hi2, split, pre) { if (xx < 0 || xx >= W) return 0; return Math.max(runsIn(K, xx, s, down, len, lo, hi2, split, pre), runsIn(K2, xx, s, down, len, lo * 0.8, hi2, split, pre)); }
    /* 빔·꼬리 수: 기둥의 머리 반대쪽 끝 옆에서 굵은 띠가 몇 겹인가.
       빔(옆 음과 이어짐)은 멀리(1.5칸)까지 이어지고, 꼬리(혼자 선 음표의 깃발)는 기둥 오른쪽에만 짧게 붙는다 */
    function beams(s, down) {
      var len = Math.min(G * 1.9, (s.y1 - s.y0) - G * 0.9), far = Math.round(G * 1.5);
      var beamed = runsAt(s.x0 - far, s, down, len + G * 0.8, G * 0.2, G * 1.9, G * 9, 1.4) || runsAt(s.x1 + far, s, down, len + G * 0.8, G * 0.2, G * 1.9, G * 9, 1.4);
      var best = 0;
      if (beamed) {
        [-1, 1].forEach(function (side) { [Math.round(G * 0.4), Math.round(G * 0.62)].forEach(function (d) { var n2 = runsAt(side < 0 ? s.x0 - d : s.x1 + d, s, down, len, G * 0.2, G * 1.9, G * 0.85, 0.7); if (n2 > best) best = n2; }); });
      } else {
        /* 꼬리는 기둥에 붙은 자리 수로 센다: 바로 옆(2~3화소)에서 기둥을 따라 내려가며 붙어 있는 구간 */
        [Math.round(G * 0.3), Math.round(G * 0.42)].forEach(function (d) { var n2 = runsIn(K2, Math.min(W - 1, s.x1 + d), s, down, Math.min(G * 2.6, (s.y1 - s.y0) - G * 1.2), G * 0.25, G * 3, G * 1.3, 0.3); if (n2 > best) best = n2; });
      }
      return Math.min(best, 4);
    }
    var events = [];
    stems.forEach(function (s) {
      var up = head(s, false), dn = head(s, true), h, down;
      if (up && dn) { var su = up.kind === 'fill' ? 2 : 1, sd = dn.kind === 'fill' ? 2 : 1; if (su === sd) { down = dn.r > up.r; } else down = sd > su; h = down ? dn : up; }
      else if (up) { h = up; down = false; } else if (dn) { h = dn; down = true; }
      else {
        /* 머리를 못 찾았어도(X 머리가 보표 줄에 걸려 지워짐, 임시표가 바짝 붙음) 한쪽 끝에 옆 음과 이어진 빔이 있으면 음표다 — 머리는 반대쪽 끝 */
        var L2 = Math.min(G * 1.9, (s.y1 - s.y0) - G * 0.9);
        /* 빔은 길게 이어진다: 0.8 · 1.5 · 2.2칸 떨어진 세 곳 모두에 띠가 있어야(음표 머리 하나는 그만큼 넓지 않다) */
        var cont = function (dn2) { return [-1, 1].some(function (side) { return [0.8, 1.5, 2.2].every(function (k) { var xx = side < 0 ? s.x0 - Math.round(G * k) : s.x1 + Math.round(G * k); return runsAt(xx, s, dn2, L2, G * 0.2, G * 1.9, G * 9, 1.4) > 0; }); }); };
        var bt = cont(false), bb = cont(true);
        if (!!bt === !!bb) return;
        down = !!bb; h = { kind: 'x', r: 0, y: down ? s.y0 : s.y1, x: (s.x0 + s.x1) / 2, xr: s.x1 + G * 0.6 };
      }
      s.note = true;
      var nb = beams(s, down), units = nb ? 4 / Math.pow(2, nb) : (h.kind === 'open' ? 8 : 4);
      events.push({ x: (s.x0 + s.x1) / 2, units: units, kind: nb ? (nb === 1 ? '8' : nb === 2 ? '16' : '32') : (h.kind === 'open' ? '2' : '4'), head: h.kind, hy: h.y, hx: h.x, xr: h.xr, beams: nb, stem: s });
    });
    /* 음표 바로 왼쪽의 임시표(♭ ♮)를 X 머리 8분음표로 셌다(자습 2026-12-09 (가), 오선보+타브 연습 악보 4장에서 3마디 — 마디가 18 이 되어 고르게 나눔):
       임시표의 곧은 세로획이 기둥으로, 배·갈고리가 꼬리로 보였다. X 머리로 본 짧은 기둥(3.3칸 이하) 오른쪽 0.3~2.3칸 안에 진짜 머리(검은·흰)의 가운데가 있고
       그 머리 높이가 이 기둥 위아래 안에 들면 음표가 아니라 그 음의 임시표 */
    events = events.filter(function (e) {
      var s = e.stem; if (e.head !== 'x' || !s || s.y1 - s.y0 > G * 3.3) return true;
      var acc = events.some(function (o) { return o !== e && o.head && o.head !== 'x' && o.hx - e.x > G * 0.3 && o.hx - e.x <= G * 2.3 && o.hy >= s.y0 - G * 0.3 && o.hy <= s.y1 + G * 0.3; });
      if (acc) s.note = false;
      return !acc;
    });
    stems.forEach(function (s) { if (!s.note) return; var id2 = lab[((s.y0 + s.y1) >> 1) * W + s.x0]; if (id2) comps[id2 - 1].note = true; });
    var dots = [], accs = [];
    comps.forEach(function (c, n) {
      if (c.note || c.x0 <= headEnd) return;
      var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, fill = c.n / (w * h), cy = (c.y0 + c.y1) / 2, cx = (c.x0 + c.x1) / 2;
      if (isBarCol(cx) && w <= G * 0.8) return;
      if (w >= G * 0.18 && w <= G * 0.55 && h >= G * 0.18 && h <= G * 0.55 && fill > 0.55) { dots.push({ x: cx, y: cy }); return; }
      if (isAcc(n + 1)) { accs.push({ x1: c.x1, x0: c.x0, y: cy }); return; }
      if (c.y0 < top - G * 1.1 || c.y1 > bot + G * 1.1) {
        /* 보표 밖: 덧줄 위의 온음표만 본다 */
        if (!(w >= G * 1.2 && w <= G * 2.2 && h >= G * 0.7 && h <= G * 1.35)) return;
      }
      /* 긴 곧은 세로줄이 있으면 임시표(♭ ♮ ♯)나 글자 */
      var straight = 0, xx, yy; for (xx = c.x0; xx <= c.x1; xx++) { var r2 = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === n + 1) { r2++; if (r2 > straight) straight = r2; } else r2 = 0; } }
      /* 네모 쉼표(온·2분) */
      if (fill >= 0.8 && w >= G * 0.85 && w <= G * 1.8 && h >= G * 0.3 && h <= G * 0.8 && cy > top && cy < bot) {
        var l1 = st.lines[1].y, whole = cy < l1 + G * 0.5;
        events.push({ x: cx, units: whole ? 16 : 8, kind: whole ? 'R1' : 'R2', rest: true, hy: cy, xr: c.x1, whole: whole }); return;
      }
      /* 온음표: 기둥 없는 흰 머리 */
      if (w >= G * 1.2 && w <= G * 2.2 && h >= G * 0.7 && h <= G * 1.35 && fill < 0.8 && straight < G * 1.2 && cy > top - G * 2.3 && cy < bot + G * 2.3) {   // 보표에서 멀리 떨어진 동그란 글자(코드 이름 G·C·D·O)는 온음표가 아님
        var cen = dark(cx - G * 0.25, cy - G * 0.15, cx + G * 0.25, cy + G * 0.15);
        var ring = 0, inR = false, ry; for (ry = c.y0; ry <= c.y1; ry++) { var on2 = lab[ry * W + Math.round(cx)] === n + 1; if (on2 && !inR) ring++; inR = on2; }
        var ringH = 0, inH = false, rx; for (rx = c.x0; rx <= c.x1; rx++) { var on3 = lab[Math.round(cy) * W + rx] === n + 1; if (on3 && !inH) ringH++; inH = on3; }
        if (opt.trace && cx >= opt.trace[0] && cx <= opt.trace[1]) console.error('whole?', c.x0, c.y0, w, h, fill.toFixed(2), 'cen', cen.toFixed(2), ring, ringH, 'note', !!c.note);
        if (cen < 0.4 && (ring === 2 || ringH === 2) && fill >= 0.3) { events.push({ x: cx, units: 16, kind: '1', head: 'open', hy: cy, xr: c.x1 }); return; }
      }
      if (opt.trace && cx >= opt.trace[0] && cx <= opt.trace[1]) console.error('comp', c.x0, c.y0, w, h, 'fill', fill.toFixed(2), 'straight', straight);
      if (straight >= G * 1.7) {
        /* 곧고 가는 세로획이면 임시표·글자. 굵은 획(4분쉼표의 몸통)은 쉼표일 수 있다 */
        var bx = -1, br = 0, r0 = 0, r3; for (xx = c.x0; xx <= c.x1; xx++) { r3 = 0; for (yy = c.y0; yy <= c.y1; yy++) { if (lab[yy * W + xx] === n + 1) { r3++; if (r3 > br) { br = r3; bx = xx; r0 = yy - r3 + 1; } } else r3 = 0; } }
        var wsum = [], sy; for (sy = r0 + Math.round(br * 0.15); sy <= r0 + Math.round(br * 0.85); sy += Math.max(1, Math.round(br * 0.14))) { var l2 = bx, r4 = bx; while (l2 - 1 >= c.x0 && lab[sy * W + l2 - 1] === n + 1) l2--; while (r4 + 1 <= c.x1 && lab[sy * W + r4 + 1] === n + 1) r4++; wsum.push(r4 - l2 + 1); }
        if (median(wsum) <= G * 0.42) { if (h >= G * 1.8 && h <= G * 3.6 && w <= G * 1.5) accs.push({ x1: c.x1, x0: c.x0, y: cy }); return; }
      }
      if (c.y0 < top - G * 0.7 || c.y1 > bot + G * 0.7) return;
      if (w < G * 0.55 || w > G * 1.6 || h < G * 1.25 || h > G * 3.9) return;
      /* 갈고리 쉼표(8분·16분)는 아래쪽이 가는 빗금 하나, 4분쉼표는 아래가 굽은 갈고리(넓다) */
      var bw = 0, bn = 0; for (yy = Math.round(c.y1 - h * 0.28); yy <= c.y1; yy++) { var a3 = -1, b3 = -1; for (xx = c.x0; xx <= c.x1; xx++) if (lab[yy * W + xx] === n + 1) { if (a3 < 0) a3 = xx; b3 = xx; } if (a3 >= 0) { bw += b3 - a3 + 1; bn++; } }
      bw = bn ? bw / bn : 0;
      var thin = bw <= G * 0.45, kind, units;
      if (thin) { if (h < G * 2.25) { kind = 'R8'; units = 2; } else if (h < G * 3.3) { kind = 'R16'; units = 1; } else { kind = 'R32'; units = 0.5; } }
      else if (h >= G * 2.2 && h <= G * 3.6 && w <= G * 1.35) { kind = 'R4'; units = 4; }
      else return;
      events.push({ x: cx, units: units, kind: kind, rest: true, hy: (top + bot) / 2, xr: c.x1 });
    });
    /* 온음표가 보표 줄에 위아래로 닿아 있으면 줄을 지울 때 고리의 가는 위·아래가 같이 지워져 좌우 두 조각( ( ) )으로 남는다 → 둘을 하나로 */
    var halves = comps.filter(function (c) { if (c.note) return false; var w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1; return c.x0 > headEnd && w >= G * 0.4 && w <= G * 0.95 && h >= G * 0.85 && h <= G * 1.4 && c.n / (w * h) >= 0.5 && c.y0 > top - G * 3.5 && c.y1 < bot + G * 3.5; });
    halves.forEach(function (a) { halves.forEach(function (b) {
      if (b.x0 <= a.x1 || Math.abs(a.y0 - b.y0) > G * 0.3 || Math.abs(a.y1 - b.y1) > G * 0.3) return;
      var gap = b.x0 - a.x1 - 1, tw = b.x1 - a.x0 + 1; if (gap < G * 0.2 || gap > G * 1.0 || tw < G * 1.2 || tw > G * 2.2) return;
      if (stems.some(function (s) { return s.note && s.x1 >= a.x0 - G * 0.4 && s.x0 <= b.x1 + G * 0.4 && s.y1 >= a.y0 - G * 0.5 && s.y0 <= a.y1 + G * 0.5; })) return;
      events.push({ x: (a.x0 + b.x1) / 2, units: 16, kind: '1', head: 'open', hy: (a.y0 + a.y1) / 2, xr: b.x1 });
    }); });
    /* 온음표 화음(위아래로 겹친 머리)은 하나로 */
    events.sort(function (a, b) { return a.x - b.x; });
    events = events.filter(function (e, n) { if (e.kind !== '1') return true; var p = events[n - 1]; return !(p && p.kind === '1' && Math.abs(p.x - e.x) < G * 0.9); });
    /* 점: 머리(쉼표) 오른쪽 바로 옆의 작은 점. 화음이면 머리마다 점이 있으므로 같은 가로 자리의 점은 한 번만 */
    events.forEach(function (e) {
      var ds = dots.filter(function (d) { return d.x > e.xr + G * 0.1 && d.x < e.xr + G * 2.0 && (e.rest ? (d.y > top - G * 0.3 && d.y < bot + G * 0.3) : Math.abs(d.y - e.hy) <= G * 0.75 || (e.stem && d.y >= e.stem.y0 - G * 0.5 && d.y <= e.stem.y1 + G * 0.8)); }).map(function (d) { return d.x; }).sort(function (a, b) { return a - b; });
      var xs = []; ds.forEach(function (v) { if (!xs.length || v - xs[xs.length - 1] > G * 0.3) xs.push(v); });
      /* 다음 음표보다 앞에 있는 점만 */
      xs = xs.filter(function (v) { return !events.some(function (o) { return o !== e && o.x > e.x + G * 0.3 && o.x - G * 1.2 < v; }); });
      if (xs.length && xs[0] - e.xr > G * 1.6) xs = [];
      if (xs.length >= 2 && xs[1] - xs[0] > G * 1.7) xs = [xs[0]];
      e.dots = Math.min(2, xs.length); if (e.dots === 1) e.units *= 1.5; else if (e.dots === 2) e.units *= 1.75;
    });
    /* 음높이 자리(step: 맨 아랫줄 = 0, 칸·줄마다 1씩 위로)와 임시표 여부 — 타브 숫자 검산용 */
    stems.forEach(function (s) { if (!s.note) accs.push({ x0: s.x0, x1: s.x1 + G * 0.9, y: (s.y0 + s.y1) / 2 }); });
    events.forEach(function (e) {
      if (e.rest || e.hy == null || (e.head === 'x')) return;
      e.step = Math.round((bot - e.hy) / (G / 2));
      var hx = e.stem ? (e.xr - G * 0.65) : e.x;
      e.acc = accs.some(function (a) { return a.x1 < hx + G * 0.2 && a.x1 > hx - G * 2.6 && Math.abs(a.y - e.hy) < G * 1.6; });
    });
    /* 마디로 나누기 */
    var edges = barX.slice(); if (!edges.length || edges[0] > G * 3) edges.unshift(0); if (W - 1 - edges[edges.length - 1] > G * 3) edges.push(W - 1);
    var bars = [];
    for (i = 1; i < edges.length; i++) {
      var ev = events.filter(function (e) { return e.x > edges[i - 1] && e.x <= edges[i]; }), sum = ev.reduce(function (a, e) { return a + e.units; }, 0);
      var full = ev.length === 1 && ev[0].whole;
      bars.push({ x0: edges[i - 1], x1: edges[i], units: sum, full: full, cutL: i === 1 && edges[0] === 0, cutR: i === edges.length - 1 && edges[i] === W - 1,
        events: ev.map(function (e) { return { x: e.x, units: e.units, kind: e.kind, rest: !!e.rest, dots: e.dots || 0, head: e.head || '', step: e.step == null ? null : e.step, acc: !!e.acc }; }) });
    }
    /* 이 악보의 한 마디 길이: 가장 흔한 합 */
    var cnt = {}, unit = 0, mc = 0; bars.forEach(function (b) { if (b.full || !b.units) return; cnt[b.units] = (cnt[b.units] || 0) + 1; });
    Object.keys(cnt).forEach(function (u) { if (cnt[u] > mc) { mc = cnt[u]; unit = +u; } });
    if (opt.debug) opt.debug({ G: G, top: top, bot: bot, ya: ya, yb: yb, T: T, bg: bg, barX: barX, stems: stems.map(function (s) { return [s.x0, s.x1, s.y0, s.y1, !!s.note, head(s, false), head(s, true)]; }), W: W, H: H, B: B, ST: ST.map(function (s) { return [s.n, s.top, s.bot, s.gap]; }) });
    return { head: headEnd > 0 ? { end: headEnd, keyEnd: keyEnd } : null, ok: bars.length > 0 && events.length > 0, version: VERSION, g: G, staff: { top: top, bot: bot }, bars: bars, unit: unit, events: events.length };
  }
  /* 한 쪽에 악보 줄이 여러 개인 그림(사진·PDF 쪽): 오선보마다 따로 읽는다 → { systems:[{top,bot,g,unit,bars}] } (좌표는 원래 그림 기준) */
  function readAll(src) {
    var f = toFrame(src), g = luma(f), ST = staves(lineRows(g, f.w, f.h, 0.4)), five = ST.filter(function (s) { return s.n === 5; }), out = [];
    if (!five.length) return { systems: out };
    var mg = Math.min.apply(null, five.map(function (s) { return s.gap; })), nota = five.filter(function (s) { return s.gap <= mg * 1.15; });
    if (nota.length === 1 && ST.length <= 2) { var r1 = read(f); if (r1.ok) out.push({ top: r1.staff.top, bot: r1.staff.bot, g: r1.g, unit: r1.unit, bars: r1.bars, headEnd: r1.head ? r1.head.end : 0 }); return { systems: out }; }
    nota.forEach(function (st, k) {
      var prev = nota[k - 1], next = nota[k + 1], below = ST.filter(function (s) { return s.top > st.bot && (!next || s.top < next.top); });
      var y0 = Math.max(0, Math.round(prev ? Math.max((prev.bot + st.top) / 2, st.top - st.gap * 6) : st.top - st.gap * 6));
      if (prev) { var pb = ST.filter(function (s) { return s.top > prev.bot && s.top < st.top; }); if (pb.length) y0 = Math.max(y0, Math.round(pb[pb.length - 1].bot + st.gap)); }
      var y1 = Math.min(f.h - 1, Math.round(below.length ? below[below.length - 1].bot + st.gap * 2 : (next ? next.top - st.gap * 5 : st.bot + st.gap * 6)));
      if (y1 - y0 < st.gap * 5) return;
      var hh = y1 - y0 + 1, crop = { w: f.w, h: hh, data: f.data.subarray(y0 * f.w * 4, (y1 + 1) * f.w * 4) }, r;
      try { r = read(crop); } catch (e) { return; }
      if (r.ok) out.push({ top: r.staff.top + y0, bot: r.staff.bot + y0, g: r.g, unit: r.unit, bars: r.bars, headEnd: r.head ? r.head.end : 0 });
    });
    return { systems: out };
  }
  function sums(src) { return read(src).bars.map(function (b) { return b.full ? null : b.units; }); }
  root.NoteBeat = { read: read, readAll: readAll, sums: sums, version: VERSION };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
if (typeof module !== 'undefined' && module.exports) module.exports = (typeof globalThis !== 'undefined' ? globalThis : this).NoteBeat;
