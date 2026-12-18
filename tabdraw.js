/* 타브 악보 새로 그리기 — 수호가 고른 기본 모양 (2026-12-08 수호: 「지금 이 스타일이 딱 좋네, 앞으로 이걸 디폴트로, 프로그램에도 적용시켜 줘」)
 * 타브 자료(tabgp.js 와 같은 형식)를 받아 A4 쪽 그림(캔버스)으로 그린다. 타브만(오선 없음).
 *   TabDraw.pages(tab, { perRow: 4 | [줄마다 마디 수], scale: 2, lyric: true, solfa: false, title, artist }) -> [canvas, ...]
 * 모양 (샘플 「새로 그리기 샘플 4.pdf」 그대로, 단위는 포인트 · A4 = 595.28 × 841.89):
 *   - 음표 꼬리(기둥)는 보표 위쪽에서 내려와 맨 윗줄에 닿을 듯 말 듯(2.6 띄움), 길이는 모두 12로 같게. 가로 빔은 꼬리 위 끝에, 끝은 각지게.
 *   - 이음표·해머링(H)·풀링(P)은 숫자 아래쪽. 슬라이드 아웃은 짧은 빗금(물결 아님). 스타카토 점은 보표 아래.
 *   - 4/4 박자표는 그리지 않는다. 코드 이름은 꼬리 바로 위, Cm 의 m 은 올리지 않고 같은 줄·같은 크기(뒤의 7·6 같은 것만 작게 위로).
 *   - 한 장에 7줄, 가사가 많으면 6줄. 가사는 보표 아래 넓은 자리에.
 *   - 붙임줄 뒤 음은 괄호 숫자 (3). */
(function (root) {
  'use strict';
  var PW = 595.276, PH = 841.89, X0 = 42, X1 = 553.3, SP = 7.6, STEM = 12, NEAR = 2.6, CLEF = 22;
  var FONT = 'Arial, Helvetica, "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  var WU = function (u) { return u <= 1 ? 1 : u === 2 ? 1.4 : u === 3 ? 1.7 : u === 4 ? 2 : u === 6 ? 2.4 : u === 8 ? 2.8 : u === 12 ? 3.3 : 3.8; };
  var isRest = function (bt) { return !!bt.rest || !(bt.notes && bt.notes.length); };
  var dotted = function (u) { return u === 3 || u === 6 || u === 12; };

  function rows(tab, per) {
    var n = tab.bars.length, out = [], i = 0;
    if (Array.isArray(per) && per.length && per.reduce(function (a, b) { return a + b; }, 0) === n) { per.forEach(function (k) { out.push([i, k]); i += k; }); return out; }
    var k = Math.max(1, +per || 4); for (; i < n; i += k) out.push([i, Math.min(k, n - i)]); return out;
  }
  function manyLyrics(tab) { var a = 0, l = 0; tab.bars.forEach(function (b) { (b.beats || []).forEach(function (bt) { if (isRest(bt)) return; a++; if (bt.lyric && String(bt.lyric).trim()) l++; }); }); return a > 0 && l >= a * 0.2; }

  function pages(tab, o) {
    o = o || {};
    var SC = (o.scale || 2) * 1654 / PW, W = Math.round(PW * SC), H = Math.round(PH * SC);
    var N = (tab.tuning || [0, 0, 0, 0]).length, SH = SP * (N - 1), R = rows(tab, o.perRow), showLy = o.lyric !== false, showSf = !!o.solfa;
    var hasLy = showLy && tab.bars.some(function (b) { return (b.beats || []).some(function (bt) { return bt.lyric && String(bt.lyric).trim(); }); });
    var PER = hasLy && manyLyrics(tab) ? 6 : 7, title = String(o.title != null ? o.title : (tab.title || '')).trim(), artist = String(o.artist != null ? o.artist : (tab.artist || '')).trim();
    var np = Math.max(1, Math.ceil(R.length / PER)), out = [], carry = {};   // carry: 줄(현)마다 앞 시스템에서 이어지는 붙임줄
    for (var p = 0; p < np; p++) {
      var c = document.createElement('canvas'); c.width = W; c.height = H; var x = c.getContext('2d'); x.scale(SC, SC); x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH);
      x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineCap = 'butt'; x.lineJoin = 'round';
      var T0 = 120;
      if (p === 0) {
        if (title) { x.font = 'bold 17px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(title, PW / 2, 50, X1 - X0); }
        if (artist) { x.font = '10.5px ' + FONT; x.textAlign = 'right'; x.fillText(artist, X1, title ? 66 : 54, X1 - X0); }
        if (title || artist) T0 = 148;
        if (tab.bpm) { var ty = T0 - 44; x.beginPath(); x.ellipse(65.2, ty, 3.3, 2.4, -0.35, 0, Math.PI * 2); x.fill(); line(x, 68.1, ty - 0.6, 68.1, ty - 14, 0.9); x.font = '9px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillText('= ' + Math.round(tab.bpm), 75, ty + 2.6); }
      }
      var PITCH = PER > 1 ? (PH - T0 - 82) / (PER - 1) : 100;
      for (var k = 0; k < PER && p * PER + k < R.length; k++) system(x, tab, R[p * PER + k], T0 + k * PITCH, N, SH, showLy, showSf, carry);
      x.fillStyle = '#737373'; x.font = '8px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText((p + 1) + ' / ' + np, PW / 2, PH - 30); x.fillStyle = '#000';
      out.push(c);
    }
    return out;
  }
  function line(x, a, b, c, d, w) { x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); }
  function dot(x, cx, cy, r) { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  function arc(x, xa, xb, y, w) { var d = 4.2; x.lineWidth = w; x.beginPath(); x.moveTo(xa, y); x.bezierCurveTo(xa + (xb - xa) * 0.25, y + d, xa + (xb - xa) * 0.75, y + d, xb, y); x.stroke(); }

  /* 코드 이름: 뿌리음(+m)은 큰 글씨로 같은 줄에, 나머지(7·6·sus4…)는 작게 위로, /베이스음은 다시 큰 글씨 */
  function chord(x, s, cx, y) {
    s = String(s || '').trim(); if (!s) return;
    var m = /^([A-G][#b♯♭]?)(m(?!aj))?([^\/]*)(\/.*)?$/.exec(s), px = cx - 3.6;
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    if (!m) { x.font = '10.8px ' + FONT; x.fillText(s, px, y); return; }
    x.font = '10.8px ' + FONT; var a = m[1] + (m[2] || ''); x.fillText(a, px, y); px += x.measureText(a).width;
    if (m[3]) { x.font = '7.2px ' + FONT; x.fillText(m[3], px + 0.4, y - 3.4); px += x.measureText(m[3]).width + 0.6; }
    if (m[4]) { x.font = '10.8px ' + FONT; x.fillText(m[4], px, y); }
  }
  /* 쉼표 (보표 안) */
  function rest(x, u, cx, t, SH) {
    var my = t + SH / 2, l2 = t + SP * Math.max(1, Math.floor(SH / SP / 2));
    if (u >= 16) { x.fillRect(cx - 4, l2 - SP, 8, 3.2); return; }
    if (u >= 8) { x.fillRect(cx - 4, l2 - 3.2, 8, 3.2); if (u === 12) dot(x, cx + 7, l2 - 4.6, 0.95); return; }
    if (u >= 4) { x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx - 1.4, my - 7); x.lineTo(cx + 2, my - 2.8); x.lineTo(cx - 1.6, my + 0.8); x.lineTo(cx + 1.4, my + 3.8); x.quadraticCurveTo(cx - 3.2, my + 2.6, cx - 0.6, my + 7.4); x.stroke(); if (u === 6) dot(x, cx + 5.5, my - 1.5, 0.95); return; }
    var n = u >= 2 ? 1 : 2, tx = cx + 2.2, ty = my - 6; line(x, tx, ty, tx - (n === 1 ? 2.9 : 3.9), ty + (n === 1 ? 9 : 12.2), 1.0);
    for (var i = 0; i < n; i++) { var ox = tx - 4.3 - 1.1 * i, oy = ty + 1.4 + 3.6 * i; dot(x, ox, oy, 1.25); x.lineWidth = 0.8; x.beginPath(); x.moveTo(ox, oy + 1.1); x.quadraticCurveTo(ox + 2.4, oy + 0.9, ox + 3.4, oy - 0.9); x.stroke(); }
    if (u === 3) dot(x, cx + 6, my - 1.5, 0.95);
  }

  function system(x, tab, row, t, N, SH, showLy, showSf, carry) {
    var b = t + SH, bars = tab.bars.slice(row[0], row[0] + row[1]), xs = X0 + CLEF, i, j;
    /* 가로 자리: 마디 폭은 든 음표의 길이(가중치)에 비례 */
    var wb = bars.map(function (br) { return 9 + (br.beats || []).reduce(function (a, bt) { return a + WU(bt.units || 4); }, 0); }), tot = wb.reduce(function (a, c) { return a + c; }, 0) || 1;
    /* 보표 줄·마디선·TAB·마디 번호 */
    for (i = 0; i < N; i++) line(x, X0, t + i * SP, X1, t + i * SP, 0.55);
    line(x, X0, t, X0, b, 0.9);
    x.font = 'bold 8.4px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
    ['T', 'A', 'B'].forEach(function (ch, q) { var cy = t + SH / 2 + (q - 1) * Math.min(7.3, SH / 3.1); x.fillStyle = '#fff'; x.fillRect(47.2, cy - 3.6, 7.2, 7.2); x.fillStyle = '#000'; x.fillText(ch, 50.8, cy + 0.3); });
    x.font = '6.3px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillText(String(row[0] + 1), X0 + 1, t - 3.2);
    var bx = xs, ev = [];   // ev: 이 시스템의 박(차례대로) {x, bt, bar, pos}
    bars.forEach(function (br, bi) {
      if(bi){x.save();x.font='6.3px '+FONT;x.textAlign='left';x.textBaseline='alphabetic';x.fillText(String(row[0]+bi+1),bx+1,t-3.2);x.restore();}
      var w = (X1 - xs) * wb[bi] / tot, beats = br.beats || [], sw = beats.reduce(function (a, bt) { return a + WU(bt.units || 4); }, 0) || 1, acc = 0, pos = 0;
      var whole = beats.length === 1 && isRest(beats[0]);
      beats.forEach(function (bt) { var u = bt.units || 4, bxx = whole ? bx + w / 2 : bx + 8.5 + (w - 11) * acc / sw; ev.push({ x: bxx, bt: bt, bar: bi, pos: pos, u: u }); acc += WU(u); pos += u; });
      bx += w; line(x, bx, t, bx, b, 0.9);
    });
    var yOf = function (s) { return t + (N - 1 - s) * SP; };
    /* 숫자 */
    x.font = 'bold 9.2px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    ev.forEach(function (e) {
      if (isRest(e.bt)) { rest(x, e.u, e.x, t, SH); return; }
      e.bt.notes.forEach(function (n) {
        var s = Math.max(0, Math.min(N - 1, n.string | 0)), y = yOf(s), tied = !!(n.tieDest || e.bt.tieDest), txt = n.dead ? 'x' : String(n.fret); if (tied && !n.dead) txt = '(' + txt + ')';
        var tw = x.measureText(txt).width; n.__w = tw; x.fillStyle = '#fff'; x.fillRect(e.x - tw / 2 - 1, y - 3.6, tw + 2, 7.2); x.fillStyle = '#000'; x.fillText(txt, e.x, y + 3.25);
      });
    });
    /* 꼬리·빔·깃발·점 (보표 위) */
    var near = t - NEAR, top = near - STEM, notes = ev.filter(function (e) { return !isRest(e.bt); });
    ev.forEach(function (e) { if (isRest(e.bt) || e.u >= 16) return; line(x, e.x, near, e.x, top, 1.0); if (dotted(e.u)) dot(x, e.x + 4.4, near - 4.9, 0.95); });
    for (i = 0; i < ev.length;) {
      var e0 = ev[i]; if (isRest(e0.bt) || e0.u > 3) { i++; continue; }
      j = i; while (j + 1 < ev.length && !isRest(ev[j + 1].bt) && ev[j + 1].u <= 3 && ev[j + 1].bar === e0.bar && Math.floor(ev[j + 1].pos / 4) === Math.floor(e0.pos / 4)) j++;
      var g = ev.slice(i, j + 1); i = j + 1;
      if (g.length === 1) {   // 깃발
        var nf = g[0].u <= 1 ? 2 : 1; for (var f = 0; f < nf; f++) { var fy = top + 0.6 + f * 4; x.lineWidth = 1.5; x.beginPath(); x.moveTo(g[0].x, fy); x.bezierCurveTo(g[0].x + 2.5, fy + 2, g[0].x + 5.5, fy + 5, g[0].x + 4.6, fy + 10 - f * 2); x.stroke(); }
        continue;
      }
      line(x, g[0].x - 0.5, top + 1.2, g[g.length - 1].x + 0.5, top + 1.2, 2.4);
      g.forEach(function (e, q) {
        if (e.u > 1) return; var nx = g[q + 1], pv = g[q - 1], y2 = top + 5.4;
        if (nx && nx.u <= 1) line(x, e.x - 0.5, y2, nx.x + 0.5, y2, 2.4);
        else if (!(pv && pv.u <= 1)) { if (pv) line(x, e.x - 5.5, y2, e.x + 0.5, y2, 2.4); else if (nx) line(x, e.x - 0.5, y2, e.x + 5.5, y2, 2.4); }
      });
    }
    /* 이음표·해머링·풀링·슬라이드 (숫자 아래) */
    var lowest = {};   // 박마다 가장 아래로 내려간 표시(가사 자리 잡기)
    ev.forEach(function (e, q) {
      if (isRest(e.bt)) return;
      e.bt.notes.forEach(function (n) {
        var s = Math.max(0, Math.min(N - 1, n.string | 0)), y = yOf(s), hw = (n.__w || 5) / 2;
        if (n.tieDest || e.bt.tieDest) {   // 앞 음에서 이어짐
          var pv = null; for (var r = q - 1; r >= 0 && !pv; r--) if (!isRest(ev[r].bt) && ev[r].bt.notes.some(function (m) { return (m.string | 0) === s; })) pv = ev[r];
          arc(x, pv ? pv.x + 1 : Math.max(xs - 3, e.x - 22), e.x - 1, y + 6.4, 0.9);
        }
        if (n.hopoOrigin) {
          var nx = null, nn = null; for (var r2 = q + 1; r2 < ev.length && !nx; r2++) if (!isRest(ev[r2].bt)) { nn = ev[r2].bt.notes.filter(function (m) { return (m.string | 0) === s; })[0]; if (nn) nx = ev[r2]; else break; }
          if (nx) { arc(x, e.x + 1, nx.x - 1, y + 6.4, 0.8); x.font = 'bold 5.8px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(nn.fret < n.fret ? 'P' : 'H', (e.x + nx.x) / 2, y + 6.4 + 3.2 + 6.4); }
        }
        if (n.slide === 4) line(x, e.x + hw + 2.2, y - 2.2, e.x + hw + 9.2, y + 3, 0.9);
        else if (n.slide === 8) line(x, e.x + hw + 2.2, y + 2.6, e.x + hw + 9.2, y - 2.6, 0.9);
        else if (n.slide === 2) { var nx2 = ev[q + 1]; if (nx2 && !isRest(nx2.bt)) { var m2 = nx2.bt.notes.filter(function (m) { return (m.string | 0) === s; })[0] || nx2.bt.notes[0], up = m2 && m2.fret > n.fret; line(x, e.x + hw + 1.8, y + (up ? 2 : -2), nx2.x - ((m2 && m2.__w) || 5) / 2 - 1.8, yOf(Math.max(0, Math.min(N - 1, (m2 ? m2.string : s) | 0))) + (up ? -2 : 2), 0.9); } }
      });
      if (e.bt.notes.some(function (n) { return n.staccato; })) dot(x, e.x, b + 11.5, 0.95);
    });
    /* 코드 이름 (꼬리 바로 위) */
    x.fillStyle = '#000'; ev.forEach(function (e) { if (e.bt.chord) chord(x, e.bt.chord, e.x, t - 19); });
    /* 계이름(빨강)·가사 (보표 아래) */
    if (showSf) { x.fillStyle = '#d32020'; x.font = 'bold 6.6px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; ev.forEach(function (e) { if (e.bt.solfa && !isRest(e.bt)) x.fillText(String(e.bt.solfa), e.x, b + 21); }); x.fillStyle = '#000'; }
    if (showLy) { x.font = '9.6px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; var lastR = -1e9; ev.forEach(function (e) { var s = e.bt.lyric && String(e.bt.lyric).trim(); if (!s) return; var w = x.measureText(s).width, cx = Math.max(e.x, lastR + w / 2 + 1.5); cx = Math.min(cx, X1 - w / 2); x.fillText(s, cx, b + (showSf ? 33 : 30)); lastR = cx + w / 2; }); }
  }
  root.TabDraw = { pages: pages, version: '1.0.0' };
})(typeof window !== 'undefined' ? window : this);
