/* 빗금과 한 줄 박자선이 있는 기타 스트로크 악보를 읽는다.
 * read(ImageData) → 단 배열. 좌표는 원본 그림 기준, 음 길이 1은 16분음표.
 * 완전한 4/4 마디만 반환한다. 빈 박을 임의로 늘리거나 채우지 않는다. */
(function (root) {
  'use strict';
  const mid = a => a.sort((u, v) => u - v)[a.length >> 1];
  function runs(first, last, ink) {
    const out = [];
    for (let x = first; x <= last; x++) {
      if (!ink(x)) continue;
      const a = x;
      while (x < last && ink(x + 1)) x++;
      out.push({ a, b: x, n: x - a + 1, center: (a + x) / 2 });
    }
    return out;
  }

  // 박자선은 가로로 이어진 가는 선이다. 여러 단과 좌우 여백을 허용한다.
  function lines(w, h, pixels) {
    const rows = [];
    for (let y = 0; y < h; y++) {
      const i = y * w;
      let left = 0, right = -1, start = 0;
      for (let x = 0; x < w; x++) {
        if (pixels[i + x] >= 236) start = x + 1;
        else if (x - start > right - left) { left = start; right = x; }
      }
      if (right - left < Math.max(32, w * .22)) continue;
      const last = rows.at(-1);
      if (last && last.bottom + 1 === y) {
        last.bottom = y;
        if (right - left > last.right - last.left) Object.assign(last, { left, right });
      } else rows.push({ top: y, bottom: y, left, right });
    }
    return rows;
  }

  // 빗금의 중심을 따라 오른쪽 위와 왼쪽 아래로 잉크 길이를 잰다.
  // 박자선 위·가운데·아래로 높이가 바뀌어도 기울기와 길이는 같다.
  function slashes(line, ink) {
    const y = Math.floor((line.top + line.bottom) / 2), tracks = [];
    for (let x = line.left; x <= line.right; x++) {
      let a = line.top, b = line.bottom;
      while (ink(x + y - a + 1, a - 1)) a--;
      while (ink(x + y - b - 1, b + 1)) b++;
      if (b - a >= 5) tracks.push({ x, a, b, len: b - a + 1 });
    }
    if (tracks.length < 6) return;
    const lengths = tracks.map(t => t.len).sort((a, b) => a - b);
    const g = lengths[Math.floor(lengths.length * .75)];
    if (line.bottom - line.top > .25 * g || line.right - line.left < 4 * g) return;
    const groups = [];
    for (const t of tracks) {
      if (t.len < .72 * g || t.len > 1.35 * g) continue;
      const group = groups.at(-1), prev = group?.at(-1);
      if (prev && t.x === prev.x + 1 && Math.abs(t.a - prev.a) < g * .42) group.push(t);
      else groups.push([t]);
    }
    const notes = [];
    for (const group of groups) {
      if (group.length < g * .11 || group.length > g * .50) continue;
      const top = mid(group.map(t => t.a)), bottom = mid(group.map(t => t.b));
      const center = (top + bottom) / 2, x = (group[0].x + group.at(-1).x) / 2 + y - center;
      notes.push({ x, y: center, top, bottom });
    }
    if (notes.length < 4) return;
    // 붙임줄이 빗금 끝에 닿은 곳은 나머지 빗금 길이로 중심을 보정한다.
    const size = mid(notes.map(n => n.bottom - n.top));
    for (const n of notes) if (n.bottom - n.top > size + 1) {
      n.bottom = n.top + size;
      n.x += n.y - (n.top + n.bottom) / 2;
      n.y = (n.top + n.bottom) / 2;
    }
    return { g: size + 1, notes, y };
  }

  // 빗금 윗끝에서 기둥을 찾고 그 좌우에 닿은 가로 빔의 겹수를 센다.
  // 점8분 뒤 짧은 16분 빔도 찾아야 하므로 기둥 가까이에서 검사한다.
  function rhythm(note, g, ink) {
    const { x, top } = note;
    let stem, best = 0;
    for (let i = Math.round(x + .4*g); i <= Math.round(x + .8*g); i++) {
      let height = 0;
      for (let j = 1; j <= g * .87; j++) if (ink(i, top - j, 221)) height++;
      const score = height - Math.abs(i - x - .6*g);
      if (score > best) { best = score; stem = i; }
    }
    if (best < .5 * g) return;
    let count = 0, high = top;
    for (const side of [-1, 1]) {
      const a = Math.max(1, Math.round(g * .15)), b = Math.round(g * .46);
      const beams = runs(Math.round(top - g * 1.35), Math.round(top - g * .14), y => {
        let n = 0;
        for (let i = a; i <= b; i++) if (ink(stem + side * i, y, 148)) n++;
        return n >= (b - a + 1) * .72;
      }).filter(r => r.n >= .1*g);
      if (!beams.length) continue;
      high = Math.min(high, beams[0].a);
      count = Math.max(count, beams.reduce((n, r) => n + (r.n > .43*g ? 2 : 1), 0));
    }
    if (count > 2) return;
    return { units: 4 >> count, high: count ? high : top - g };
  }

  // 아래쪽의 ㄇ 표시는 윗변이 차 있고 V 표시는 아래로 갈수록 좁아진다.
  function strokeMark(note, g, ink) {
    const l = Math.round(note.x - .35*g), r = Math.round(note.x + .35*g);
    const rows = [];
    for (let y = note.bottom + Math.max(1, Math.round(.12*g)); y <= note.bottom + 1.6*g; y++) {
      const spans = runs(l, r, x => ink(x, y, 205));
      if (spans.length) rows.push({ y, width: spans.at(-1).b - spans[0].a + 1,
        full: spans.some(s => s.n >= .41*g) });
    }
    if (rows.length < g * .42) return;
    const bottom = rows.at(-1).y;
    const upper = rows.slice(0, Math.ceil(rows.length / 2));
    const tip = mid(rows.slice(-Math.ceil(rows.length / 4)).map(t => t.width));
    if (rows.length >= .6*g && upper.some(t => t.width >= .35*g) && tip < .38*g)
      return { stroke: 'up', bottom };
    if (upper.some(t => t.full)) return { stroke: 'down', bottom };
  }

  // 음표 오른쪽 작은 점, 도돌이표의 위아래 두 점. 주변이 빈 작은 덩어리여야 한다.
  function dot(x, y, g, ink) {
    const r = Math.max(1, Math.round(.10*g));
    for (let j = Math.round(y)-r; j <= Math.round(y)+r; j++) {
      const parts = runs(Math.round(x)-3*r, Math.round(x)+3*r, i => ink(i,j));
      for (const p of parts) {
        if (p.n < .09*g || p.n > .31*g || Math.abs(p.center-x) > .14*g) continue;
        const cx = Math.round(p.center);
        let a = j, b = j;
        while (ink(cx,a-1)) a--;
        while (ink(cx,b+1)) b++;
        if (Math.abs((a+b)/2-y) < .15*g && b-a+1 >= .09*g && b-a+1 <= .31*g) return true;
      }
    }
    return false;
  }

  function boundaries(line, y, g, notes, ink) {
    const half = Math.round(.43*g);
    const bars = runs(line.left, line.right, x => {
      let n = 0;
      for (let j = -half; j <= half; j++) if (ink(x, y + j, 216)) n++;
      return n >= (2*half + 1) * .87;
    }).filter(b => b.n <= g * .4).map(b => b.center);
    const first = notes[0].x, last = notes.at(-1).x;
    const outside = (x, sign) => {
      const side = bars.filter(p => (x-p)*sign > .42*g).sort((a,b) => sign*(b-a));
      const repeat = side.find(p => side.some(q => (p-q)*sign > .16*g && (p-q)*sign < .65*g) &&
        [-1,1].every(d => dot(p + sign*.34*g, y + d*.25*g, g, ink)));
      return { edge: repeat ?? side[0] ?? (sign > 0 ? line.left : line.right), repeat: repeat != null };
    };
    const start = outside(first, 1), end = outside(last, -1);
    const inner = [];
    for (const x of bars) {
      if (x < first || x > last || notes.some(n => Math.abs(x-n.x) < g*.45)) continue;
      if (!inner.length || x - inner.at(-1) > .75*g) inner.push(x);
    }
    return { edges: [start.edge, ...inner, end.edge], repeatStart: start.repeat, repeatEnd: end.repeat };
  }

  // 같은 높이의 빗금 두 개 아래에 양끝보다 가운데가 낮은 곡선이 있을 때만 붙인다.
  function tie(a, b, g, ink) {
    if (Math.abs(a.y-b.y) > .25*g || b.x-a.x > 3*g) return false;
    const center = (a.y+b.y)/2;
    for (let off = .55; off <= .76; off += .05) {
      const peak = center + off*g;
      const at = (t, y) => ink(Math.round(a.x + t*(b.x-a.x)), Math.round(y), 175);
      if (at(.06,peak) || at(.94,peak) || at(.5,peak+.18*g)) continue;
      let hits = 0;
      for (let j = 1; j <= 9; j++) {
        const t = j/10, y = peak - .22*g*(2*t-1)**2;
        if (at(t,y) || at(t,y-1) || at(t,y+1)) hits++;
      }
      if (hits >= 8 && at(.5,peak)) return true;
    }
    return false;
  }

  function readLine(line, all, ink) {
    const scan = slashes(line, ink);
    if (!scan) return;
    const { notes, g, y } = scan;
    // 오선 및 타브의 여러 평행선은 한 줄 박자선에서 제외한다.
    if (all.some(l => l !== line && Math.abs(y-l.top) <= g * 1.5)) return;
    const { edges, repeatStart, repeatEnd } = boundaries(line, y, g, notes, ink);
    const bars = [];
    let top = y, bottom = y, previous;
    for (let i = 1; i < edges.length; i++) {
      const left = edges[i-1], right = edges[i], beats = [];
      for (const n of notes) {
        if (n.x < left || n.x >= right) continue;
        const length = rhythm(n, g, ink);
        if (!length) return;
        const mark = strokeMark(n, g, ink);
        const beat = { x: n.x, units: length.units, stroke: mark?.stroke ?? null };
        const dotX = n.x + .94*g;
        const nearRepeat = repeatEnd && Math.abs(dotX - (edges.at(-1) - .34*g)) < .25*g;
        if (beat.units >= 2 && !nearRepeat && dot(dotX, n.y - .26*g, g, ink)) beat.units *= 1.5;
        if (!mark && previous && tie(previous, n, g, ink)) beat.tieDest = true;
        top = Math.min(top, length.high);
        bottom = Math.max(bottom, mark?.bottom ?? n.bottom);
        beats.push(beat);
        previous = n;
      }
      if (beats.reduce((n,b) => n + b.units, 0) !== 16) return;
      bars.push({ left, right, beats });
    }
    return { top: Math.max(0, Math.round(top)), bottom, left: edges[0], right: edges.at(-1), repeatStart, repeatEnd, bars };
  }

  function read(image) {
    const { width: w, height: h, data } = image || {};
    if (!data || !Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || data.length !== w*h*4) return [];
    const pixels = new Uint8Array(w*h);
    let lo = 255, hi = 0, sum = 0;
    for (let i = 0, j = 0; i < pixels.length; i++, j+=4) {
      const v = (data[j] * 77 + data[j+1] * 150 + data[j+2] * 29) >> 8;
      pixels[i] = 255 - (255-v)*data[j+3]/255;
      lo = Math.min(lo, pixels[i]);
      hi = Math.max(hi, pixels[i]);
      sum += pixels[i];
    }
    // 흰 종이와 어두운 배경의 화면 캡처를 같은 명암 기준으로 읽는다.
    if (hi - lo < 32) return [];
    const dark = sum / pixels.length < (hi + lo) / 2;
    if (dark || hi < 255 || lo > 0) {
      const factor = 255 / (hi - lo);
      for (let i = 0; i < pixels.length; i++)
        pixels[i] = Math.round(factor * (dark ? hi - pixels[i] : pixels[i] - lo));
    }
    const ink = (x,y,t=165) => x >= 0 && x < w && y >= 0 && y < h && pixels[y*w+x] < t;
    const all = lines(w, h, pixels);
    return all.map(l => readLine(l, all, ink)).filter(Boolean);
  }

  const api = { read };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StrumRhythm = api;
})(typeof window !== 'undefined' ? window : globalThis);
