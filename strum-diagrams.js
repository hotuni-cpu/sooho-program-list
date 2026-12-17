/* 기타 운지표. 입력은 원본 RGBA, 좌표는 격자의 바깥 선 중심, 줄 순서는 낮은 E부터 높은 e까지. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StrumDiagrams = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const tuning = [40, 45, 50, 55, 59, 64];
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  // 화음의 근음에서 센 반음 간격. 기타 7화음에서 자주 생략하는 완전5도도 허용한다.
  const qualities = new Map([
    ['0,4,7', ''], ['0,3,7', 'm'], ['0,3,6', 'dim'], ['0,4,8', 'aug'],
    ['0,2,7', 'sus2'], ['0,5,7', 'sus4'], ['0,4,7,9', '6'], ['0,3,7,9', 'm6'],
    ['0,4,7,10', '7'], ['0,4,10', '7'], ['0,4,7,11', 'maj7'], ['0,4,11', 'maj7'],
    ['0,3,7,10', 'm7'], ['0,3,10', 'm7'], ['0,3,7,11', 'mMaj7'], ['0,3,6,9', 'dim7'],
    ['0,3,6,10', 'm7b5'], ['0,5,7,10', '7sus4'], ['0,2,4,7', 'add9'], ['0,2,3,7', 'madd9'],
    ['0,2,4,7,10', '9'], ['0,2,4,10', '9'], ['0,2,3,7,10', 'm9'], ['0,2,4,7,11', 'maj9']
  ]);
  function nameOf(frets) {
    if (!frets || frets.length !== 6) return '';
    const tones = new Set();
    let bass = Infinity;
    for (let i = 0; i < 6; i++) {
      const f = frets[i];
      if (!Number.isInteger(f) || f < -1 || f > 36) return '';
      if (f === -1) continue;
      const pitch = tuning[i] + f;
      tones.add(pitch % 12);
      bass = Math.min(bass, pitch);
    }
    const matches = [];
    for (const key of tones) {
      const type = qualities.get([...tones].map(p => (p - key + 12) % 12).sort((a, b) => a - b).join(','));
      if (type === undefined) continue;
      if (key === bass % 12) return names[key] + type;
      matches.push(names[key] + type);
    }
    return matches.length === 1 ? matches[0] + '/' + names[bass % 12] : '';
  }

  function read(image) {
    const { width: w, height: h, data } = image || {};
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 16 || h < 16 || !data || data.length < 4 * w * h) return [];
    const ink = new Uint8Array(w * h);
    let lo = 255, hi = 0, sum = 0;
    for (let i = 0, k = 0; i < ink.length; i++, k += 4) {
      const lum = (77 * data[k] + 150 * data[k + 1] + 29 * data[k + 2]) >> 8;
      const v = 255 - Math.round((255 - lum) * data[k + 3] / 255);
      ink[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v;
    }
    if (hi - lo < 32) return [];
    const light = sum / ink.length > (hi + lo) / 2;
    for (let i = 0; i < ink.length; i++) ink[i] = Math.round(255 * (light ? hi - ink[i] : ink[i] - lo) / (hi - lo));

    const hits = [];
    // u는 너트에서 다음 프렛으로 가는 축, v는 기타 줄을 차례로 만나는 축이다.
    function scan(sideways) {
      const width = sideways ? w : h, height = sideways ? h : w;
      const du = sideways ? 1 : w, dv = sideways ? w : 1;
      const pixel = (u, v) => u >= 0 && u < width && v >= 0 && v < height ? ink[u * du + v * dv] / 255 : 0;
      function sample(u, v) {
        const i = Math.floor(u), j = Math.floor(v), dx = u - i, dy = v - j;
        return (1 - dy) * ((1 - dx) * pixel(i, j) + dx * pixel(i + 1, j)) +
          dy * ((1 - dx) * pixel(i, j + 1) + dx * pixel(i + 1, j + 1));
      }
      // 여섯 줄을 가로지르는 프렛 선의 양 끝을 찾고 굵은 선은 하나로 합친다.
      const lines = [];
      const same = (a, b) => Math.max(Math.abs(a.top - b.top), Math.abs(a.bottom - b.bottom)) < (a.bottom - a.top) * 0.09;
      let prev = [];
      for (let u = 0; u < width; u++) {
        const here = [];
        let top = -1, mass = 0;
        for (let v = 0, pos = u * du; v <= height; v++, pos += dv) {
          if (v < height && ink[pos] >= 64) {
            if (top < 0) top = v;
            mass += ink[pos]; continue;
          }
          if (top < 0) continue;
          if (v - top >= 18) {
            const bar = { u, top, bottom: v - 1, first: u, last: u, mass };
            const p = prev.find(x => same(x, bar));
            if (p) {
              const k = mass / (p.mass + mass);
              p.u += (u - p.u) * k;
              p.top += (top - p.top) * k;
              p.bottom += (v - 1 - p.bottom) * k;
              p.mass += mass; p.last = u;
              here.push(p);
            } else { lines.push(bar); here.push(bar); }
          }
          top = -1; mass = 0;
        }
        prev = here;
      }
      const candidates = lines.filter(l => (l.last - l.first) < (l.bottom - l.top) * 0.10);
      // 가장자리부터 최소 세 칸이 같은 간격이어야 하고 첫 줄과 마지막 줄도 서로 맞아야 한다.
      for (let i = 0; i < candidates.length; i++) {
        const a = candidates[i], gap = (a.bottom - a.top) / 5, grid = [a];
        for (let j = i + 1; j < candidates.length; j++) {
          const b = candidates[j], dist = b.u - grid[grid.length - 1].u;
          if (dist > gap * 2.6) break;
          if (dist < gap * 0.65 || !same(a, b)) continue;
          if (grid.length > 1) {
            const step = (grid[grid.length - 1].u - a.u) / (grid.length - 1);
            if (Math.abs(dist - step) > Math.max(1.25, step * 0.18)) break;
          }
          grid.push(b);
          if (grid.length > 7) break;
        }
        if (grid.length < 4 || grid.length > 7) continue;
        const d = grid[1].u - a.u, tol = Math.max(1.25, d * 0.18);
        let partial = false;
        for (let j = i - 1; j >= 0 && a.u - candidates[j].u <= d + tol; j--) {
          if (same(a, candidates[j]) && a.u - candidates[j].u >= d - tol) { partial = true; break; }
        }
        if (partial) continue;
        inspect(grid);
      }

      function inspect(grid) {
        const first = grid[0], left = first.u, right = grid[grid.length - 1].u;
        const startV = Math.round(Math.min(...grid.map(g => g.top)));
        const span = Math.round(Math.max(...grid.map(g => g.bottom))) - startV, guess = span / 5;
        // 반대 축에도 여섯 줄이 있고 그 사이에는 흰 틈이 있는지 확인한다.
        const profile = new Float32Array(span + 1);
        for (let v = 0; v <= span; v++) {
          let total = 0;
          for (let u = Math.ceil(left); u <= Math.floor(right); u++) total += pixel(u, v + startV);
          profile[v] = total / (Math.floor(right) - Math.ceil(left) + 1);
        }
        const strings = [];
        for (let i = 0; i < 6; i++) {
          let best = 0;
          const start = Math.max(0, Math.ceil((i - 0.25) * guess)), end = Math.min(span, Math.floor((i + 0.25) * guess));
          for (let j = start; j <= end; j++) best = Math.max(best, profile[j]);
          if (best < 0.39) return;
          let m = 0, s = 0;
          for (let j = start; j <= end; j++) {
            const wt = Math.max(0, profile[j] - 0.4 * best);
            s += j * wt; m += wt;
          }
          const v = startV + s / m;
          if (i && profile[Math.round((strings[i - 1] + v) / 2 - startV)] > best - 0.10) return;
          strings.push(v);
        }
        const top = strings[0], bottom = strings[5], gap = (bottom - top) / 5;
        if (strings.some((v, i) => Math.abs(v - (top + i * gap)) > Math.max(0.68, gap * 0.13))) return;
        // 마지막 프렛 밖으로 선이 길게 계속되면 운지표가 아닌 타브 보표다.
        if (strings.filter(v => [0.35, 0.7, 1].every(k => sample(right + gap * k, v) > 0.35)).length >= 4) return;

        // 줄 자체가 검은색이므로 줄의 양쪽에 검은 점이 모두 채워진 칸만 누른 곳으로 본다.
        let dots = 0, marks = 0;
        const frets = [];
        for (const v of strings) {
          let fret = 0;
          for (let j = 1; j < grid.length; j++) {
            const x = (grid[j].u + grid[j - 1].u) / 2, size = Math.min(gap, grid[j].u - grid[j - 1].u);
            let fill = 0;
            for (const side of [-1, 1]) {
              const y = v + side * size * 0.24;
              fill += (sample(x - size * 0.13, y) + sample(x, y) + sample(x + size * 0.13, y)) / 3;
            }
            if (fill > 1.04) {
              if (fret) return;
              fret = j; dots++;
            }
          }
          if (!fret) {
            // 너트 바깥 표시의 무게중심. ○는 가운데가 비고 ×는 대각선이 가운데를 지난다.
            let mass = 0, sx = 0, sy = 0;
            for (let x = Math.ceil(left - 1.25 * gap); x < left - 0.17 * gap; x++) {
              for (let y = Math.ceil(v - 0.44 * gap); y <= v + 0.44 * gap; y++) {
                const z = pixel(x, y);
                mass += z; sx += z * x; sy += z * y;
              }
            }
            if (mass > gap * gap * 0.045) {
              marks++;
              if (sample(sx / mass, sy / mass) > 0.35) fret = -1;
            }
          }
          frets.push(fret);
        }
        if (!dots || (dots < 3 && !marks)) return;
        const bounds = sideways ? { left, right, top, bottom } : { left: top, right: bottom, top: left, bottom: right };
        if (sideways) frets.reverse();
        const name = nameOf(frets);
        hits.push({ ...bounds, frets, name, score: dots + marks + (name ? 1 : 0) + 0.1 * grid.length });
      }
    }
    scan(true); scan(false);
    const accepted = [];
    for (const hit of hits.sort((a, b) => b.score - a.score)) {
      if (accepted.some(b => Math.min(hit.right, b.right) > Math.max(hit.left, b.left) &&
          Math.min(hit.bottom, b.bottom) > Math.max(hit.top, b.top))) continue;
      delete hit.score; accepted.push(hit);
    }
    return accepted.sort((a, b) => Math.abs(a.top - b.top) < Math.min(a.bottom - a.top, b.bottom - b.top) * 0.4
      ? a.left - b.left : a.top - b.top);
  }
  return { read, nameOf };
});
