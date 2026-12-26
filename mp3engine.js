/* mp3engine.js — 2번(MP3 타브 변환기)의 엔진을 따로 뗀 공용 파일 (2026-12-06). 2번과 1번이 같이 쓴다. 고칠 때는 이 파일을 고친다 */
/* MP3 -> 기타 타브 엔진 (브라우저/Node 공용, 의존성 없음)
 * - Basic Pitch 모델 출력 -> 음표 (Spotify basic-pitch 후처리 포팅, Apache-2.0)
 * - 음표 -> 타브 (BPM 박자 맞추기, 카포, 운지 선택)
 * - 타브 -> Guitar Pro 7/8 (.gp) 파일
 */
(function (root) {
  'use strict';

  // ---------------- Basic Pitch 상수 ----------------
  const SAMPLE_RATE = 22050, FFT_HOP = 256;
  const ANNOT_N_FRAMES = 172, AUDIO_N_SAMPLES = 43844;
  const N_OVERLAP_FRAMES = 30, OVERLAP_LEN = N_OVERLAP_FRAMES * FFT_HOP;
  const HOP_SIZE = AUDIO_N_SAMPLES - OVERLAP_LEN;
  const MIDI_OFFSET = 21, N_PITCH = 88, MAX_FREQ_IDX = 87;
  const MAGIC_ALIGNMENT_OFFSET = 0.0018;

  /** 오디오(22050Hz 모노 Float32Array)를 모델 입력 창들로 나눈다. */
  function windowAudio(audio) {
    const padded = new Float32Array(audio.length + OVERLAP_LEN / 2);
    padded.set(audio, OVERLAP_LEN / 2);
    const wins = [];
    for (let i = 0; i < padded.length; i += HOP_SIZE) {
      const w = new Float32Array(AUDIO_N_SAMPLES);
      w.set(padded.subarray(i, i + AUDIO_N_SAMPLES));
      wins.push(w);
    }
    return wins;
  }

  /** 창별 출력(각 [172 x n])을 이어 붙인다. chunks: Float32Array[] (172*n 크기) */
  function unwrap(chunks, nCols, audioLen) {
    const olap = N_OVERLAP_FRAMES / 2;
    const keep = ANNOT_N_FRAMES - 2 * olap;
    const total = Math.floor((audioLen / HOP_SIZE) * (ANNOT_N_FRAMES - N_OVERLAP_FRAMES));
    const out = new Float32Array(Math.min(total, keep * chunks.length) * nCols);
    let row = 0;
    for (const c of chunks) {
      for (let r = olap; r < olap + keep && row * nCols < out.length; r++, row++) {
        out.set(c.subarray(r * nCols, (r + 1) * nCols), row * nCols);
      }
    }
    return { data: out, rows: out.length / nCols, cols: nCols };
  }

  function framesToTime(n) {
    const t = new Float64Array(n);
    const winOffset = (FFT_HOP / SAMPLE_RATE) * (ANNOT_N_FRAMES - AUDIO_N_SAMPLES / FFT_HOP) + MAGIC_ALIGNMENT_OFFSET;
    for (let i = 0; i < n; i++) t[i] = (i * FFT_HOP) / SAMPLE_RATE - winOffset * Math.floor(i / ANNOT_N_FRAMES);
    return t;
  }

  /**
   * 모델 출력 -> 음표 목록 [{start,end,pitch,amplitude,onset}]
   * an = {note:{data,rows,cols}, onset:{...}}
   */
  function decodeNotes(an, opt) {
    opt = opt || {};
    const onsetThresh = opt.onsetThreshold ?? 0.5;
    const frameThresh = opt.frameThreshold ?? 0.3;
    const minLen = Math.round(((opt.minNoteMs ?? 50) / 1000) * (SAMPLE_RATE / FFT_HOP));
    const energyTol = 11;
    const n = an.note.rows, F = N_PITCH;
    const frames = Float32Array.from(an.note.data);
    const rawOn = an.onset.data;
    const onsets = Float32Array.from(rawOn);
    const lo = opt.minPitch != null ? Math.max(0, opt.minPitch - MIDI_OFFSET) : 0;
    const hi = opt.maxPitch != null ? Math.max(0, opt.maxPitch - MIDI_OFFSET + 1) : F;
    for (let t = 0; t < n; t++) for (let f = 0; f < F; f++) {
      if (f < lo || f >= hi) { frames[t * F + f] = 0; onsets[t * F + f] = 0; }
    }
    // 작은 소리 무시: 원곡 음량이 기준보다 작은 순간에는 음을 찾지 않는다
    let gated = 0;
    if (opt.gate && opt.gate.env) {
      const { env, thr } = opt.gate, tt = framesToTime(n), hopS = 256 / SAMPLE_RATE;
      for (let t = 0; t < n; t++) {
        const c = Math.round(tt[t] / hopS);
        let m = -999;
        for (let k = Math.max(0, c - 3); k <= Math.min(env.length - 1, c + 3); k++) if (env[k] > m) m = env[k];
        if (m < thr) { gated++; for (let f = 0; f < F; f++) { frames[t * F + f] = 0; onsets[t * F + f] = 0; } }
      }
    }
    // 프레임 변화량으로 시작점 보강 (infer onsets)
    let maxOn = 0, maxDiff = 0;
    const diff = new Float32Array(n * F);
    for (let t = 0; t < n; t++) for (let f = 0; f < F; f++) {
      const i = t * F + f;
      if (onsets[i] > maxOn) maxOn = onsets[i];
      if (t < 2) continue;
      const d1 = frames[i] - frames[(t - 1) * F + f];
      const d2 = frames[i] - frames[(t - 2) * F + f];
      let d = Math.min(d1, d2);
      if (d < 0) d = 0;
      diff[i] = d;
      if (d > maxDiff) maxDiff = d;
    }
    if (maxDiff > 0) for (let i = 0; i < diff.length; i++) {
      const v = (maxOn * diff[i]) / maxDiff;
      if (v > onsets[i]) onsets[i] = v;
    }
    const strength = (t, f) => {
      let m = 0;
      for (let k = Math.max(0, t - 2); k < Math.min(n, t + 3); k++) m = Math.max(m, rawOn[k * F + f]);
      return m;
    };
    // 박자 격자(마디 첫 박 정보로 만든 16분음표 위치)가 있으면, 격자 가까운 곳은 약한 음도 받고 먼 곳은 더 엄격하게
    const times0 = framesToTime(n);
    let thrAt = null;
    if (opt.grid && opt.grid.length > 1) {
      const g = opt.grid, fac = new Float32Array(n);
      let gi = 0;
      for (let t = 0; t < n; t++) {
        const x = times0[t];
        while (gi + 1 < g.length && g[gi + 1] <= x) gi++;
        const d = Math.min(Math.abs(x - g[gi]), gi + 1 < g.length ? Math.abs(g[gi + 1] - x) : 9);
        const step = gi + 1 < g.length ? g[gi + 1] - g[gi] : 0.1;
        const near = Math.min(0.035, step * 0.3);
        fac[t] = d <= near ? 0.72 : d <= step * 0.5 * 0.8 ? 1.0 + 0.4 * (d - near) / Math.max(1e-3, step * 0.4 - near) : 1.4;
      }
      thrAt = t => onsetThresh * fac[t];
    }
    // 시간축 극대값 중 임계값 넘는 것 (뒤에서부터)
    const peaks = [];
    for (let t = 1; t < n - 1; t++) {
      const th = thrAt ? thrAt(t) : onsetThresh;
      for (let f = 0; f < F; f++) {
        const v = onsets[t * F + f];
        if (v >= th && v > onsets[(t - 1) * F + f] && v > onsets[(t + 1) * F + f]) peaks.push([t, f]);
      }
    }
    peaks.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const rem = Float32Array.from(frames);
    const notes = [];
    const mean = (a, b, f) => { let s = 0; for (let t = a; t < b; t++) s += frames[t * F + f]; return b > a ? s / (b - a) : 0; };
    const zero3 = (t, f) => {
      rem[t * F + f] = 0;
      if (f < MAX_FREQ_IDX) rem[t * F + f + 1] = 0;
      if (f > 0) rem[t * F + f - 1] = 0;
    };
    for (const [s, f] of peaks) {
      if (s >= n - 1) continue;
      let i = s + 1, k = 0;
      while (i < n - 1 && k < energyTol) { k = rem[i * F + f] < frameThresh ? k + 1 : 0; i++; }
      i -= k;
      if (i - s <= minLen) continue;
      for (let t = s; t < i; t++) zero3(t, f);
      notes.push([s, i, f + MIDI_OFFSET, mean(s, i, f), strength(s, f)]);
    }
    // melodia trick: 남은 에너지가 큰 순서대로 (값은 줄어들기만 하므로 한 번 정렬로 충분)
    const cand = [];
    for (let i = 0; i < rem.length; i++) if (rem[i] > frameThresh) cand.push(i);
    cand.sort((a, b) => rem[b] - rem[a] || a - b);
    for (const idx of cand) {
      if (!(rem[idx] > frameThresh)) continue;
      const iMid = Math.floor(idx / F), f = idx % F;
      rem[idx] = 0;
      let i = iMid + 1, k = 0;
      while (i < n - 1 && k < energyTol) { k = rem[i * F + f] < frameThresh ? k + 1 : 0; zero3(i, f); i++; }
      const iEnd = i - 1 - k;
      i = iMid - 1; k = 0;
      while (i > 0 && k < energyTol) { k = rem[i * F + f] < frameThresh ? k + 1 : 0; zero3(i, f); i--; }
      const iStart = i + 1 + k;
      if (iEnd - iStart <= minLen) continue;
      notes.push([iStart, iEnd, f + MIDI_OFFSET, mean(iStart, iEnd, f), strength(iStart, f)]);
    }
    const times = times0;
    return notes
      .map(([s, e, p, a, o]) => ({ start: times[s], end: times[e], pitch: p, amplitude: a, onset: o }))
      .sort((x, y) => x.start - y.start || x.pitch - y.pitch);
  }

  // ---------------- 타브 만들기 ----------------
  const STANDARD_TUNING = [40, 45, 50, 55, 59, 64];

  // 배음 거르기 단계: 0 끄기 · 1 약하게 · 2 보통 · 3 강하게 · 4 아주 강하게
  // r: 배음으로 볼 세기 비율(바탕음 대비), w: 바탕음보다 늦게 시작해도 되는 시간(초), set: 바탕음과의 간격(반음)
  const HARM_LEVELS = [null,
    { r: 0.45, w: 0.06, set: [12, 19, 24] },
    { r: 0.65, w: 0.06, set: [12, 19, 24, 28, 31, 36] },
    { r: 0.95, w: 0.12, set: [12, 19, 24, 28, 31, 34, 36], ringing: true },
    { r: 1.4, w: 0.18, set: [12, 19, 24, 28, 31, 34, 36, 38, 40, 43], ringing: true, highCut: true }];
  function cleanEvents(events, lo, hi, harm = 2) {
    let ev = events.filter(e => e.pitch >= lo && e.pitch <= hi);
    // (1) 끊김 없이 이어지는 같은 음 중 약하게 다시 잡힌 것은 '계속 울림'으로 합친다
    // 다른 음이 새로 시작하는 순간에 같이 잡힌 '다시 시작'은 울리던 음의 잔향일 가능성이 크다.
    // 혼자서 다시 시작하면 같은 음을 빠르게 연타한 것이므로 합치지 않는다.
    const byStart = ev.slice().sort((a, b) => a.start - b.start);
    const coincides = e => {
      let lo = 0, hi = byStart.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (byStart[m].start < e.start - 0.04) lo = m + 1; else hi = m; }
      for (let i = lo; i < byStart.length && byStart[i].start <= e.start + 0.04; i++) {
        const o = byStart[i];
        if (o !== e && o.pitch !== e.pitch && o.onset >= e.onset - 0.05) return true;
      }
      return false;
    };
    ev.sort((a, b) => a.pitch - b.pitch || a.start - b.start);
    const merged = [];
    for (const e of ev) {
      const m = merged[merged.length - 1];
      if (m && m.pitch === e.pitch && e.start - m.end < 0.04) {
        const weak = (e.onset < m.onset - 0.08 || e.onset < 0.65) && e.amplitude <= m.amplitude + 0.05;
        const continuation = weak && coincides(e);
        const fragment = m.end - m.start < 0.05 || (m.end - m.start < 0.13 && (coincides(e) || e.onset < m.onset - 0.2));
        if (continuation || fragment) {
          merged[merged.length - 1] = { start: m.start, end: Math.max(m.end, e.end), pitch: m.pitch,
            amplitude: Math.max(m.amplitude, e.amplitude), onset: Math.max(m.onset, e.onset) };
          continue;
        }
      }
      merged.push(e);
    }
    // (2) 아주 짧고 퉁기는 소리도 약한 음은 잔향/잡음으로 보고 버린다 (빠른 진짜 음은 시작 소리가 뚜렷함)
    for (let i = merged.length - 1; i >= 0; i--) {
      const e = merged[i];
      if (e.end - e.start < 0.09 && e.onset < 0.5) merged.splice(i, 1);
    }
    // (3) 함께 울리는 더 강한 음의 배음으로 보이는 약한 음 제거
    merged.sort((a, b) => a.start - b.start);
    const L = HARM_LEVELS[harm];
    let keep = merged;
    if (L) {
      const H = new Set(L.set);
      // 강하게: 바탕음이 먼저 울리고 있는 동안 생긴 약한 배음도 뺀다
      keep = merged.filter(e => !merged.some(o => o !== e && o.start <= e.start + L.w && o.end >= e.start + 0.03
        && (L.ringing || o.start >= e.start - 0.06) && H.has(e.pitch - o.pitch) && e.amplitude < o.amplitude * L.r));
      // 아주 강하게: 가장 높은 음역(C7 위)의 약한 음과, 곡 전체 음역보다 훨씬 높은 외톨이 음을 뺀다
      if (L.highCut && keep.length > 8) {
        const ps = keep.map(e => e.pitch).sort((a, b) => a - b), p90 = ps[Math.floor(ps.length * 0.9)];
        keep = keep.filter(e => !((e.pitch > 96 && e.amplitude < 0.6) || (e.pitch > p90 + 14 && e.amplitude < 0.5)));
      }
    }
    keep.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    return keep;
  }

  function candidates(pitches, tuning, capo, maxFret, maxSpan = 4, limit = 24) {
    const open = tuning.map(t => t + capo);
    const options = pitches.map(p => {
      const o = [];
      for (let s = 0; s < tuning.length; s++) { const f = p - open[s]; if (f >= 0 && f <= maxFret) o.push([s, f]); }
      return o;
    });
    const out = [];
    const combo = [];
    const rec = (i, used) => {
      if (i === pitches.length) {
        const fretted = combo.filter(c => c[1] > 0).map(c => c[1]);
        const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
        if (span > maxSpan + 1) return;
        let cost = 0;
        if (span > maxSpan) cost += 6;
        if (fretted.length) { cost += 0.2 * (fretted.reduce((a, b) => a + b, 0) / fretted.length); cost += 0.35 * span; cost += 0.15 * fretted.filter(f => f > 12).length; }
        cost -= 0.25 * (combo.length - fretted.length);
        out.push({ notes: combo.map((c, j) => ({ string: c[0], fret: c[1], pitch: pitches[j] })), cost,
          pos: fretted.length ? Math.min(...fretted) : null });
        return;
      }
      for (const [s, f] of options[i]) {
        if (used & (1 << s)) continue;
        combo.push([s, f]); rec(i + 1, used | (1 << s)); combo.pop();
      }
    };
    rec(0, 0);
    out.sort((a, b) => a.cost - b.cost);
    return out.slice(0, limit);
  }

  function assignFrets(groups, tuning, capo, maxFret) {
    const all = [];
    let dropped = 0;
    // 버릴 순서: 같은 묶음 안 다른 음의 배음(옥타브 위 등)으로 보이는 음 먼저, 그다음 약한 음
    const order = g => {
      const isHarm = x => g.some(y => y !== x && [12, 19, 24].includes(x[0] - y[0]));
      return g.slice().sort((a, b) => (isHarm(a) - isHarm(b)) || b[1] - a[1]);
    };
    for (let g of groups) {
      g = order(g);
      while (g.length > tuning.length) { g = order(g.slice(0, -1)); dropped++; }
      // 배음으로 보이는 위쪽 음 때문에 손 위치가 멀리 가면, 그 음을 빼는 쪽을 고른다
      const harm = g.filter(x => g.some(y => y !== x && [12, 19, 24].includes(x[0] - y[0]) && x[1] <= y[1] * 1.1));
      if (harm.length) {
        const free = g.filter(x => !harm.includes(x));
        const cf = candidates(g.map(x => x[0]).sort((a, b) => a - b), tuning, capo, maxFret);
        const cr = candidates(free.map(x => x[0]).sort((a, b) => a - b), tuning, capo, maxFret);
        if (cr.length && (!cf.length || cr[0].cost + 0.8 * harm.length < cf[0].cost)) g = free;   // 배음은 '칠 수 없는 음'으로 세지 않음
      }
      let c = [];
      while (g.length) {
        c = candidates(g.map(x => x[0]).sort((a, b) => a - b), tuning, capo, maxFret);
        if (c.length) break;
        g = order(g.slice(0, -1)); dropped++;
      }
      all.push(c);
    }
    const result = all.map(() => []);
    const idx = all.map((c, i) => (c.length ? i : -1)).filter(i => i >= 0);
    if (!idx.length) return { result, dropped };
    const best = [];
    idx.forEach((i, si) => {
      best.push(all[i].map(c => {
        if (si === 0) return [c.cost, -1, c.pos];
        let choice = null;
        best[si - 1].forEach(([tot, , ppos], j) => {
          let t = 0;
          if (c.pos !== null && ppos !== null) { const jump = Math.abs(c.pos - ppos); t = 0.3 * jump + (jump > 4 ? 1.5 : 0); }
          const v = tot + c.cost + t;
          if (!choice || v < choice[0]) choice = [v, j, c.pos !== null ? c.pos : ppos];
        });
        return choice;
      }));
    });
    let k = 0;
    const last = best[best.length - 1];
    last.forEach((b, j) => { if (b[0] < last[k][0]) k = j; });
    for (let si = idx.length - 1; si >= 0; si--) { result[idx[si]] = all[idx[si]][k].notes; k = best[si][k][1]; }
    return { result, dropped };
  }


  // ---------------- 박 추적 · 마디 첫 박 추정 ----------------
  /** 누른 박(다듬은 것)을 곡 앞뒤로 이어 간다. 예상 위치 근처의 뚜렷한 음 시작이 있으면 거기에 맞추며 템포 변화를 따라간다. */
  function extendBeats(beats, events, tStart, tEnd) {
    const ons = events.filter(e => e.onset >= 0.45).map(e => [e.start, e.onset * (0.5 + e.amplitude)]).sort((a, b) => a[0] - b[0]);
    const pick = (pred, iv) => {
      const win = iv * 0.15;
      let lo = 0, hi = ons.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (ons[m][0] < pred - win) lo = m + 1; else hi = m; }
      let best = null, bestS = 0;
      for (let i = lo; i < ons.length && ons[i][0] <= pred + win; i++) {
        const sc = ons[i][1] * (1 - Math.abs(ons[i][0] - pred) / win);
        if (sc > bestS) { bestS = sc; best = ons[i][0]; }
      }
      return best;
    };
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const out = beats.slice();
    let iv = med(out.slice(-9).slice(1).map((x, i, a) => x - out.slice(-9)[i]));
    let guard = 0;
    while (out[out.length - 1] < tEnd && guard++ < 5000) {
      const last = out[out.length - 1], pred = last + iv;
      const hit = pick(pred, iv);
      const nb = hit !== null ? hit : pred;
      iv = 0.8 * iv + 0.2 * Math.min(iv * 1.15, Math.max(iv * 0.85, nb - last));
      out.push(nb);
    }
    const first9 = out.slice(0, 9);
    iv = med(first9.slice(1).map((x, i) => x - first9[i]));
    guard = 0;
    while (out[0] > tStart && guard++ < 5000) {
      const first = out[0], pred = first - iv;
      const hit = pick(pred, iv);
      const nb = hit !== null ? hit : pred;
      iv = 0.8 * iv + 0.2 * Math.min(iv * 1.15, Math.max(iv * 0.85, first - nb));
      out.unshift(nb);
    }
    return out;
  }

  /**
   * 박 목록에서 마디 첫 박이 몇 번째 박마다 오는지(위상)를 찾는다.
   * 마디 첫 박에는 보통 베이스(가장 낮은 음)가 나오고 화음이 바뀌며 소리가 세다.
   */
  function inferDownbeat(beats, events, perBar) {
    if (perBar <= 1 || beats.length < perBar * 2) return { phase: 0, confidence: 0 };
    // 각 음을 가장 가까운 박에 붙인다 (박 간격의 30% 안쪽만)
    const feats = beats.map(() => ({ low: 999, lowAmp: 0, str: 0, pcs: new Array(12).fill(0) }));
    let maxStr = 0;
    const nearestBeat = t => {
      let lo = 0, hi = beats.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (beats[m] <= t) lo = m; else hi = m; }
      return Math.abs(beats[lo] - t) <= Math.abs(beats[hi] - t) ? lo : hi;
    };
    for (const e of events) {
      const k = nearestBeat(e.start);
      const iv = (beats[Math.min(beats.length - 1, k + 1)] - beats[Math.max(0, k - 1)]) / (k > 0 && k < beats.length - 1 ? 2 : 1) || 0.5;
      if (Math.abs(e.start - beats[k]) > 0.3 * iv) continue;
      const f = feats[k];
      f.pcs[e.pitch % 12] += e.amplitude;
      f.str += e.onset * e.amplitude;
      if (e.pitch < f.low) { f.low = e.pitch; f.lowAmp = e.amplitude; }
      // 길게 울리는 음은 다음 박들의 화음에도 조금 남긴다
      for (let j = k + 1; j < beats.length && beats[j] < e.end - 0.05; j++) feats[j].pcs[e.pitch % 12] += 0.3 * e.amplitude;
    }
    for (const f of feats) maxStr = Math.max(maxStr, f.str);
    const cos = (a, b) => { let n = 0, x = 0, y = 0; for (let i = 0; i < 12; i++) { n += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return x && y ? n / Math.sqrt(x * y) : 1; };
    const score = feats.map((f, k) => {
      let bass = 0;
      if (f.low < 999) {
        let neighLow = 999;
        for (let j = Math.max(0, k - 2); j <= Math.min(feats.length - 1, k + 2); j++) if (j !== k) neighLow = Math.min(neighLow, feats[j].low);
        if (f.low <= neighLow) bass = 1;
        if (f.low < neighLow - 2) bass += 0.5;
      }
      const change = k > 0 ? 1 - cos(f.pcs, feats[k - 1].pcs) : 0;
      return bass + 1.2 * change + 0.5 * (maxStr ? f.str / maxStr : 0);
    });
    const tot = new Array(perBar).fill(0), cnt = new Array(perBar).fill(0);
    score.forEach((v, k) => { tot[k % perBar] += v; cnt[k % perBar]++; });
    const avg = tot.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
    const order = avg.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
    return { phase: order[0][1], confidence: order[0][0] > 0 ? (order[0][0] - order[1][0]) / order[0][0] : 0, avg };
  }

  /**
   * 누른 시각들(몇 개든, 되감아 다시 누른 것도 섞여도 됨) → 마디 길이(초)
   * 간격이 마디 길이의 정수배(쉬었다 누름)라고 보고, 가장 많은 간격을 설명하는 길이를 고른다.
   * 다른 박에서 잘못 누른 간격(정수배가 아닌 것)은 저절로 덜 믿게 된다.
   */
  function tapBarInterval(taps, minIv = 0.5, maxIv = 6) {
    const t = taps.slice().sort((a, b) => a - b);
    const gaps = [];
    for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1]; if (d > 0.12) gaps.push(d); }
    if (!gaps.length) return null;
    const cands = [];
    for (const g of gaps) for (const k of [1, 2, 3, 4]) { const c = g / k; if (c >= minIv && c <= maxIv) cands.push(c); }
    if (!cands.length) return null;
    const fit = iv => {
      let sc = 0;
      for (const g of gaps) {
        const k = Math.round(g / iv);
        if (k < 1 || k > 4) continue;                       // 너무 긴 간격(멈췄다 누름, 건너뜀)은 쓰지 않음
        const e = (g - k * iv) / iv;                        // 마디 길이 대비 어긋남
        sc += Math.exp(-(e * e) / (2 * 0.06 * 0.06)) / k;   // 바로 다음 마디를 누른 간격일수록 더 믿음
      }
      return sc;
    };
    let best = null, bs = -1;
    for (const c of cands) { const v = fit(c) + 1e-3 * c; if (v > bs) { bs = v; best = c; } }   // 비슷하면 긴 쪽(마디)을
    // 잘 맞는 간격들로 다시 평균
    let num = 0, den = 0, used = 0;
    for (const g of gaps) {
      const k = Math.round(g / best);
      if (k < 1 || k > 4 || Math.abs(g - k * best) > best * 0.12) continue;
      num += g; den += k; used++;
    }
    return { interval: den ? num / den : best, used, total: gaps.length };
  }

  /**
   * 누른 곳은 '마디 첫 박일 확률이 높은 곳'(확실하지는 않음)으로 보고,
   * 음악 점수(베이스·화음 변화)와 합쳐 어느 박이 마디 첫 박인지 고른다.
   * pTap: 누른 박 하나가 정말 마디 첫 박일 확률
   */
  function downbeatPhase(beats, taps, events, perBar, pTap = 0.8) {
    const b = beats.slice().sort((x, y) => x - y);
    const logp = new Array(perBar).fill(0), votes = new Array(perBar).fill(0);
    let music = null;
    if (events && events.length && b.length >= perBar * 2) {
      music = inferDownbeat(b, events, perBar);
      const mx = Math.max(...music.avg) || 1;
      for (let ph = 0; ph < perBar; ph++) logp[ph] += 3 * (music.avg[ph] - mx) / mx;
    }
    const near = x => {
      let lo = 0, hi = b.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= x) lo = m; else hi = m; }
      return Math.abs(b[lo] - x) <= Math.abs(b[hi] - x) ? lo : hi;
    };
    const other = (1 - pTap) / Math.max(1, perBar - 1);
    let used = 0;
    for (const t of taps) {
      if (b.length < 2) break;
      const k = near(t);
      const iv = k > 0 ? b[k] - b[k - 1] : b[1] - b[0];
      const off = Math.abs(b[k] - t) / iv;
      if (off > 0.45) continue;                               // 박과 박 사이를 누른 것은 쓰지 않음
      const w = off < 0.25 ? 1 : 0.5;                         // 박에서 조금 벗어나면 덜 믿음
      used++; votes[k % perBar] += w;
      for (let ph = 0; ph < perBar; ph++) logp[ph] += w * Math.log(k % perBar === ph ? pTap : other);
    }
    const mx = Math.max(...logp);
    const pr = logp.map(v => Math.exp(v - mx)), z = pr.reduce((a, c) => a + c, 0);
    const prob = pr.map(v => v / z);
    const phase = prob.indexOf(Math.max(...prob));
    const tot = votes.reduce((a, c) => a + c, 0);
    return { phase, prob, agree: tot ? votes[phase] / tot : 0, used, musicPhase: music ? music.phase : null };
  }

  /** 중간에 누른 박 → 곡 전체의 박 목록(첫 원소가 1마디 첫 박) */
  function beatGridFromTaps(taps, events, timeSig, duration) {
    const r = refineBeats(taps, events);
    if (!r) return null;
    const firstNote = events.length ? Math.min(...events.map(e => e.start)) : 0;
    const lastEnd = events.length ? Math.max(...events.map(e => e.end)) : duration;
    const perBar = timeSig[0];
    let beats = extendBeats(r.beats, events, Math.min(firstNote, 0) - 0.01, Math.max(lastEnd, duration || 0));
    // 곡 처음보다 한 마디 더 앞까지 박이 있게
    while (beats[0] > firstNote - perBar * r.interval * 1.01) beats.unshift(beats[0] - r.interval);
    const tapIdx0 = beats.findIndex(b => Math.abs(b - r.beats[0]) < 1e-6);
    const db = inferDownbeat(beats, events, perBar);
    // 첫 음 이전(또는 같은 때)의 마지막 '마디 첫 박'에서 1마디 시작
    let i0 = 0;
    for (let k = 0; k < beats.length; k++) if (k % perBar === db.phase && beats[k] <= firstNote + 0.06) i0 = k;
    const grid = beats.slice(i0);
    const tappedBeatInBar = tapIdx0 >= 0 ? ((tapIdx0 - i0) % perBar + perBar) % perBar : null;
    return { beats: grid, interval: r.interval, snapped: r.snapped, filled: r.filled, latency: r.latency,
      confidence: db.confidence, firstTapBeat: tappedBeatInBar };
  }

  /**
   * 마디 첫 박마다 누른 시각 → 곡 처음부터 끝까지의 박 목록 (첫 원소 = 1마디 첫 박)
   * 1) 두 번 눌림은 버리고 쉬었다 누른 곳은 빠진 마디를 채움
   * 2) 각 마디 첫 박을 근처의 뚜렷한 음 시작(특히 낮은 음)에 맞추고, 못 맞춘 것은 평균 늦음만큼 보정
   * 3) 누른 구간 앞뒤로 마디선을 이어 가며 곡 전체를 덮음
   * 4) 마디를 박 수로 나눠 박 목록을 만듦
   */
  function barGridFromTaps(taps, events, timeSig, duration, tempoHints) {
    const t = taps.slice().sort((a, b) => a - b);
    if (t.length < 2) return null;
    const perBar = timeSig[0];
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor((s.length - 1) / 2)]; };
    // 마디 길이: 간격들의 아래쪽 중앙값을 기준으로, 쉬었다 누른 간격(2배·3배)까지 나눠 평균
    const ti = tapBarInterval(t);
    if (!ti) return null;
    let iv0 = ti.interval;
    const parts = { length: ti.used };
    // 누른 마디가 적으면 손 박자가 들쭉날쭉하므로, 음악에서 찾은 템포 후보 중 가까운 것(6% 안)을 더 믿는다
    let hintUsed = null;
    if (tempoHints && tempoHints.length) {
      const toIv = bpm => (60 * perBar * 4) / (timeSig[1] * bpm);
      let best = null;
      for (const h of tempoHints) for (const m of [1, 2, 0.5]) {
        const iv = toIv(h * m), d = Math.abs(iv - iv0) / iv0;
        if (d < 0.06 && (!best || d < best.d)) best = { iv, d, bpm: h * m };
      }
      if (best) {
        const wTap = Math.min(1, parts.length / 8);
        iv0 = wTap * iv0 + (1 - wTap) * best.iv;
        hintUsed = best.bpm;
      }
    }
    // 마디 길이와 안 맞는 곳에서 누른 박(다른 박을 눌렀을 가능성)은 마디선 만들 때 빼고, 이웃 다수와 맞는 것만 쓴다
    const fits = (a, c) => { const d = Math.abs(c - a), k = Math.round(d / iv0); return k >= 1 && Math.abs(d - k * iv0) < iv0 * Math.min(0.3, 0.12 + 0.03 * k); };
    const keep = t.filter((x, i) => {
      let ok = 0, bad = 0;
      for (let j = Math.max(0, i - 4); j <= Math.min(t.length - 1, i + 4); j++) {
        if (j === i || Math.abs(t[j] - x) > iv0 * 8) continue;
        if (fits(x, t[j])) ok++; else bad++;
      }
      return ok >= bad;
    });
    const tk = keep.length >= 2 ? keep : t;
    const filled = [tk[0]];
    let added = 0;
    for (let i = 1; i < tk.length; i++) {
      const last = filled[filled.length - 1], d = tk[i] - last;
      if (d < iv0 * 0.5) continue;
      const k = Math.round(d / iv0);
      for (let j = 1; j < k; j++) { filled.push(last + (d * j) / k); added++; }
      filled.push(tk[i]);
    }
    // 마디 첫 박 후보: 뚜렷하게 시작하는 음, 낮은 음일수록 가중
    const ons = events.filter(e => e.onset >= 0.4).map(e => [e.start, e.onset * (0.5 + e.amplitude) * (e.pitch < 52 ? 1.8 : e.pitch < 60 ? 1.3 : 1)])
      .sort((a, b) => a[0] - b[0]);
    const pick = (pred, win) => {
      let lo = 0, hi = ons.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (ons[m][0] < pred - win) lo = m + 1; else hi = m; }
      let best = null, bs = 0;
      for (let i = lo; i < ons.length && ons[i][0] <= pred + win; i++) {
        const sc = ons[i][1] * (1 - 0.7 * Math.abs(ons[i][0] - pred) / win);
        if (sc > bs) { bs = sc; best = ons[i][0]; }
      }
      return best;
    };
    const win0 = Math.min(0.12, iv0 / perBar * 0.35);
    const diffs = [];
    const hits = filled.map(b => { const h = pick(b, win0); if (h !== null) diffs.push(h - b); return h; });
    const lat = diffs.length ? med(diffs) : 0;
    let bars = filled.map((b, i) => (hits[i] !== null ? hits[i] : b + lat));
    // 앞뒤로 이어 가기
    const firstNote = events.length ? Math.min(...events.map(e => e.start)) : bars[0];
    const lastEnd = Math.max(duration || 0, events.length ? Math.max(...events.map(e => e.end)) : 0);
    let iv = iv0, guard = 0;
    while (bars[bars.length - 1] + iv * 0.5 < lastEnd && guard++ < 3000) {
      const last = bars[bars.length - 1], pred = last + iv;
      const h = pick(pred, Math.min(0.1, iv / perBar * 0.25));
      const nb = h !== null ? h : pred;
      iv = 0.85 * iv + 0.15 * Math.min(iv * 1.08, Math.max(iv * 0.92, nb - last));
      bars.push(nb);
    }
    iv = iv0; guard = 0;
    while (bars[0] > firstNote - 0.06 && guard++ < 3000) {
      const first = bars[0], pred = first - iv;
      const h = pick(pred, Math.min(0.1, iv / perBar * 0.25));
      const nb = h !== null ? h : pred;
      iv = 0.85 * iv + 0.15 * Math.min(iv * 1.08, Math.max(iv * 0.92, first - nb));
      bars.unshift(nb);
    }
    // 첫 음 직전(또는 같은 때)의 마디부터 시작
    let i0 = 0;
    for (let k = 0; k < bars.length; k++) if (bars[k] <= firstNote + 0.06) i0 = k;
    bars = bars.slice(i0);
    const beats = [];
    for (let k = 0; k < bars.length - 1; k++) for (let j = 0; j < perBar; j++) beats.push(bars[k] + ((bars[k + 1] - bars[k]) * j) / perBar);
    beats.push(bars[bars.length - 1]);
    const barIv = med(bars.slice(1).map((x, i) => x - bars[i]));
    const bpm = (60 / (barIv / perBar)) * (4 / timeSig[1]);
    const tappedFrom = bars.findIndex(b => Math.abs(b - (hits[0] !== null ? hits[0] : filled[0] + lat)) < 1e-6);
    return { beats, bars, bpm, barInterval: barIv, snapped: diffs.length, filled: added, latency: lat, tappedFromBar: tappedFrom, hintUsed,
      droppedTaps: t.length - tk.length, tapIv: iv0 };
  }

  /** 모델 출력 → 음이 새로 시작하는 정도의 곡선 (표준화) + 프레임 시각 */
  function noveltyCurve(an) {
    const n = an.onset.rows, F = an.onset.cols;
    const nov = new Float64Array(n);
    for (let t = 0; t < n; t++) {
      let s = 0;
      for (let f = 0; f < F; f++) {
        const o = an.onset.data[t * F + f];
        if (o > 0.15) s += o * (f < 31 ? 1.4 : 1);           // 낮은 음(베이스 쪽)은 박을 더 잘 알려 줌
        if (t > 0) { const d = an.note.data[t * F + f] - an.note.data[(t - 1) * F + f]; if (d > 0) s += 0.5 * d; }
      }
      nov[t] = s;
    }
    const w = 40, out = new Float64Array(n);
    let acc = 0;
    for (let t = 0; t < n + w; t++) {
      if (t < n) acc += nov[t];
      if (t - 2 * w - 1 >= 0 && t - 2 * w - 1 < n) acc -= nov[t - 2 * w - 1];
      const c = t - w;
      if (c >= 0 && c < n) out[c] = Math.max(0, nov[c] - acc / (2 * w + 1));
    }
    let m = 0, v = 0;
    for (let t = 0; t < n; t++) m += out[t];
    m /= n;
    for (let t = 0; t < n; t++) v += (out[t] - m) ** 2;
    const sd = Math.sqrt(v / n) || 1;
    for (let t = 0; t < n; t++) out[t] /= sd;
    return { nov: out, times: framesToTime(n) };
  }

  /**
   * 음악 소리로 곡 전체의 박을 찾는다 (동적계획법 박 추적, Ellis 2007 방식).
   * beatSec: 예상 박 길이(누른 마디나 템포 추정에서), anchors: 마디 첫 박이라고 누른 시각(약한 힌트)
   * 박 사이 간격이 예상에서 벗어날수록 벌점을 주되 템포가 서서히 변하는 것은 따라간다.
   */
  function trackBeats(an, beatSec, anchors, tightness = 300) {
    const { nov, times } = noveltyCurve(an);
    const n = nov.length;
    const fps = (ANNOT_N_FRAMES - N_OVERLAP_FRAMES) * SAMPLE_RATE / HOP_SIZE;
    const p = beatSec * fps;
    const local = Float64Array.from(nov);
    // 누른 곳 근처는 박이 올 가능성을 조금 높여 줌 (강제하지 않음)
    if (anchors) for (const a of anchors) {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= a) lo = m; else hi = m; }
      for (let d = -6; d <= 6; d++) { const k = lo + d; if (k >= 0 && k < n) local[k] += 1.2 * Math.exp(-(d * d) / 8); }
    }
    const C = new Float64Array(n), back = new Int32Array(n).fill(-1);
    const lo = Math.max(1, Math.round(p * 0.6)), hi = Math.round(p * 1.6);
    for (let t = 0; t < n; t++) {
      let best = -Infinity, bi = -1;
      for (let d = lo; d <= hi && t - d >= 0; d++) {
        const r = Math.log(d / p), v = C[t - d] - tightness * r * r;
        if (v > best) { best = v; bi = t - d; }
      }
      C[t] = local[t] + (bi >= 0 ? Math.max(0, best) : 0);
      back[t] = bi >= 0 && best > 0 ? bi : -1;
    }
    // 마지막 한 박 길이 안에서 가장 높은 곳에서 거꾸로 따라감
    let t = n - 1, bestV = -Infinity;
    for (let k = Math.max(0, n - Math.round(p)); k < n; k++) if (C[k] > bestV) { bestV = C[k]; t = k; }
    const frames = [];
    while (t >= 0) { frames.push(t); t = back[t]; }
    frames.reverse();
    return frames.map(f => times[f]);
  }

  /**
   * 마디 첫 박 누른 정보 + 음악 소리 → 곡 전체 박 목록(첫 원소 = 1마디 첫 박)
   * 누른 마디는 템포와 '어느 박이 마디 첫 박인지'만 정하고, 박 위치는 음악에서 찾는다.
   */
  function barGridFromMusic(an, taps, events, timeSig, duration, tempoHints) {
    const g0 = barGridFromTaps(taps, events, timeSig, duration, tempoHints);
    if (!g0) return null;
    const perBar = timeSig[0];
    const beatSec = g0.barInterval / perBar;
    const anchors = taps.map(x => x + (g0.latency || 0));
    let beats = trackBeats(an, beatSec, anchors);
    if (beats.length < perBar * 2) return g0;
    // 곡 시작 전에도 박을 이어서 못갖춘마디를 담을 수 있게
    const firstNote = events.length ? Math.min(...events.map(e => e.start)) : beats[0];
    while (beats[0] > firstNote - perBar * beatSec) beats.unshift(beats[0] - (beats[1] - beats[0]));
    // 어느 박이 마디 첫 박인가: 누른 곳(첫 박일 확률 높음) + 음악(베이스·화음 변화) 점수를 확률로 합침
    const dp = downbeatPhase(beats, anchors, events, perBar);
    const phase = dp.phase, music = { phase: dp.musicPhase };
    let i0 = phase;
    for (let k = phase; k < beats.length; k += perBar) if (beats[k] <= firstNote + 0.06) i0 = k;
    const grid = beats.slice(i0);
    const bars = grid.filter((_, k) => k % perBar === 0);
    const ivs = grid.slice(1).map((x, k) => x - grid[k]).sort((a, b) => a - b);
    const bpm = (60 / ivs[Math.floor(ivs.length / 2)]) * (4 / timeSig[1]);
    const agree = dp.agree;
    const t0 = Math.min(...taps);
    let tapped = 0;
    bars.forEach((b, k) => { if (Math.abs(b - t0) < Math.abs(bars[tapped] - t0)) tapped = k; });
    return { ...g0, beats: grid, bars, bpm, musicPhase: music.phase, tapAgree: agree, phaseProb: dp.prob[phase], tracked: true, tappedFromBar: tapped };
  }

  /** 앞뒤 음과 동떨어진 외톨이 옥타브 튐을 고친다 (배음/저음을 한 옥타브 잘못 잡는 흔한 오류) */
  function octaveFix(ev) {
    const s = ev.slice().sort((a, b) => a.start - b.start);
    let fixed = 0;
    for (let i = 0; i < s.length; i++) {
      const e = s[i];
      const alone = !s.some((o, j) => j !== i && Math.abs(o.start - e.start) < 0.04);
      if (!alone) continue;
      let p = null, n = null;
      for (let j = i - 1; j >= 0; j--) if (e.start - s[j].start < 0.5 && !(Math.abs(s[j].start - e.start) < 0.04)) { p = s[j]; break; } else if (e.start - s[j].start >= 0.5) break;
      for (let j = i + 1; j < s.length; j++) if (s[j].start - e.start < 0.5 && !(Math.abs(s[j].start - e.start) < 0.04)) { n = s[j]; break; } else if (s[j].start - e.start >= 0.5) break;
      if (!p || !n) continue;
      for (const d of [12, -12]) {
        const q = e.pitch - d;
        if (Math.abs(e.pitch - p.pitch) >= 10 && Math.abs(e.pitch - n.pitch) >= 10 && Math.abs(q - p.pitch) <= 7 && Math.abs(q - n.pitch) <= 7) {
          s[i] = { ...e, pitch: q }; fixed++; break;
        }
      }
    }
    return { events: s, fixed };
  }

  // ---- 시간(초) <-> 악보 위치(16분음표 단위) ----
  function timeToUnitMap(map, t) {
    if (map.mode === 'fixed') return (t - map.offset) / map.spu + map.shift;
    const b = map.beats, n = b.length, upb = map.upb;
    const avg = (b[n - 1] - b[0]) / (n - 1);
    let k;
    if (t < b[0]) return ((t - b[0]) / (b[1] - b[0])) * upb + map.shift;
    if (t >= b[n - 1]) {
      const tail = n >= 5 ? (b[n - 1] - b[n - 5]) / 4 : avg;
      return ((n - 1) + (t - b[n - 1]) / tail) * upb + map.shift;
    }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= t) lo = m; else hi = m; }
    k = lo;
    return (k + (t - b[k]) / (b[k + 1] - b[k])) * upb + map.shift;
  }
  function unitToTimeMap(map, u) {
    u -= map.shift;
    if (map.mode === 'fixed') return map.offset + u * map.spu;
    const b = map.beats, n = b.length, x = u / map.upb;
    if (x < 0) return b[0] + x * (b[1] - b[0]);
    if (x >= n - 1) {
      const tail = n >= 5 ? (b[n - 1] - b[n - 5]) / 4 : (b[n - 1] - b[0]) / (n - 1);
      return b[n - 1] + (x - (n - 1)) * tail;
    }
    const k = Math.floor(x);
    return b[k] + (x - k) * (b[k + 1] - b[k]);
  }
  const timeToUnit = (tab, t) => timeToUnitMap(tab.map, t);

  /**
   * 원곡을 들으며 누른 박(초)을 다듬는다.
   * - 두 번 눌린 박은 버리고, 쉬었다 누른 구간은 빠진 박을 채운다
   * - 각 박을 가까운 '음 시작'에 맞추고, 못 맞춘 박은 평균 늦음/빠름만큼 보정한다
   */
  function refineBeats(taps, events) {
    const t = taps.slice().sort((a, b) => a - b);
    if (t.length < 2) return null;
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const iv0 = med(t.slice(1).map((x, i) => x - t[i]));
    const filled = [t[0]];
    let added = 0;
    for (let i = 1; i < t.length; i++) {
      const last = filled[filled.length - 1], d = t[i] - last;
      if (d < iv0 * 0.5) continue;
      const k = Math.round(d / iv0);
      for (let j = 1; j < k; j++) { filled.push(last + (d * j) / k); added++; }
      filled.push(t[i]);
    }
    const ons = events.filter(e => e.onset >= 0.5).map(e => e.start).sort((a, b) => a - b);
    const win = Math.min(0.08, iv0 * 0.25);
    const nearest = x => {
      let lo = 0, hi = ons.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (ons[m] < x) lo = m + 1; else hi = m; }
      let best = null;
      for (const j of [lo - 1, lo]) if (j >= 0 && j < ons.length && Math.abs(ons[j] - x) <= win && (best === null || Math.abs(ons[j] - x) < Math.abs(best - x))) best = ons[j];
      return best;
    };
    const diffs = [];
    const hits = filled.map(b => { const n = nearest(b); if (n !== null) diffs.push(n - b); return n; });
    const lat = diffs.length ? med(diffs) : 0;
    let beats = filled.map((b, i) => (hits[i] !== null ? hits[i] : b + lat));
    for (let i = 1; i < beats.length; i++) if (beats[i] <= beats[i - 1] + 0.05) beats[i] = beats[i - 1] + iv0 * 0.5;
    const iv = med(beats.slice(1).map((x, i) => x - beats[i]));
    return { beats, interval: iv, snapped: diffs.length, filled: added, latency: lat };
  }
  const unitToTime = (tab, u) => unitToTimeMap(tab.map, u);

  const DURS = [16, 12, 8, 6, 4, 3, 2, 1];
  const ALIGN = { 16: 16, 12: 4, 8: 4, 6: 2, 4: 2, 3: 1, 2: 1, 1: 1 };
  function splitLength(pos, len, barUnits) {
    const out = [];
    while (len > 0) {
      let d = 1;
      for (const c of DURS) if (c <= len && pos % ALIGN[c] === 0 && c <= barUnits - (pos % barUnits)) { d = c; break; }
      out.push(d); pos += d; len -= d;
    }
    return out;
  }

  /**
   * opt: {bpm, capo, timeSig:[n,d], grid:16|8, offset (초|null), tuning, maxFret, title}
   * 결과: {bars:[{beats:[{units, notes:[{string,fret,pitch}], tieOrigin, tieDest}]}], ...}
   */
  function buildTab(events, opt) {
    const piano = !!opt.piano;
    const tuning = opt.tuning || STANDARD_TUNING, capo = piano ? 0 : opt.capo || 0, maxFret = opt.maxFret ?? 20;
    const timeSig = opt.timeSig || [4, 4];
    // 피아노: 88건반(A0~C8) 전부, 줄·프렛 배정 없음
    const lo = piano ? 21 : Math.min(...tuning) + capo, hi = piano ? 108 : Math.max(...tuning) + capo + maxFret;
    let src = events;
    // 악기 음역보다 낮은 음은 옥타브를 올려 적는다 (예: 5현 베이스 곡을 4현으로)
    let folded = 0;
    if (opt.foldLow) src = src.map(e => { if (e.pitch >= lo) return e; const k = Math.ceil((lo - e.pitch) / 12); folded++; return { ...e, pitch: e.pitch + 12 * k }; });
    let octFixed = 0;
    if (opt.octaveFix !== false) { const r = octaveFix(src.filter(e => e.pitch >= lo - 12 && e.pitch <= hi + 12)); src = r.events; octFixed = r.fixed; }
    const ev = cleanEvents(src, lo, hi, opt.harm ?? 2);
    const maxPoly = opt.maxPoly || (piano ? 10 : tuning.length);
    const step = 16 / (opt.grid || 16);
    const secPerUnit = 60 / opt.bpm / 4;
    const barUnits = (timeSig[0] * 16) / timeSig[1];
    const base = { bpm: Math.round(opt.bpm), capo, timeSig, tuning, title: opt.title || '', instrument: opt.instrument || 'acoustic', piano };
    if (!ev.length) return { ...base, bars: [{ beats: [{ units: barUnits, notes: [] }] }], dropped: 0, simplified: 0, noteCount: 0, key: null };
    const useTaps = Array.isArray(opt.beatTimes) && opt.beatTimes.length >= 2;
    let downbeat = null;
    let offset = useTaps ? opt.beatTimes[0] : opt.offset;
    if (!useTaps && offset == null) {
      // BPM만 있을 때: 첫 음부터 박을 깔고 마디 첫 박 위치를 추정 (못갖춘마디면 앞에 쉼표)
      const beat = (60 / opt.bpm) * (4 / timeSig[1]);
      const f0 = ev[0].start, endT = ev[ev.length - 1].end;
      const grid = [];
      for (let t = f0; t <= endT + beat; t += beat) grid.push(t);
      if (opt.autoDownbeat !== false && grid.length >= timeSig[0] * 4) {
        downbeat = inferDownbeat(grid, ev, timeSig[0]);
        // 확신이 낮으면 첫 음을 마디 첫 박으로 둔다
        if (downbeat.confidence < 0.12) downbeat = { ...downbeat, phase: 0, applied: false }; else downbeat.applied = true;
        offset = f0 + downbeat.phase * beat - (downbeat.phase ? timeSig[0] * beat : 0);
      } else offset = f0;
    }
    const map = useTaps
      ? { mode: 'taps', beats: opt.beatTimes.slice().sort((a, b) => a - b), upb: 16 / timeSig[1], shift: opt.unitShift || 0, offset }
      : { mode: 'fixed', offset, spu: secPerUnit, shift: opt.unitShift || 0 };
    const toU = t => timeToUnitMap(map, t);
    const groups = new Map(), ends = new Map();
    // 함께 시작하는 음 묶기(격자 0.35칸 이내) → 같은 칸에 두 묶음이 오면 뒤 묶음을 다음 칸으로 밀어 빠른 음을 살린다
    const sorted = ev.map(e => ({ e, r: toU(e.start) / step })).sort((a, b) => a.r - b.r);
    let prevSlot = -Infinity, clusterR = null, clusterSlot = null;
    for (const { e, r } of sorted) {
      if (clusterR === null || r - clusterR > 0.35) {
        let slot = Math.round(r);
        if (slot <= prevSlot) slot = prevSlot + 1;
        clusterR = r; clusterSlot = slot; prevSlot = slot;
      }
      const s = clusterSlot * step;
      if (s < 0) continue;
      const en = Math.max(s + step, Math.round(toU(e.end) / step) * step);
      if (!groups.has(s)) groups.set(s, new Map());
      const g = groups.get(s);
      g.set(e.pitch, Math.max(g.get(e.pitch) || 0, e.amplitude));
      ends.set(s, Math.max(ends.get(s) || 0, en));
    }
    const starts = [...groups.keys()].sort((a, b) => a - b);
    let simplified = 0;
    const groupList = starts.map(s => {
      let g = [...groups.get(s).entries()];
      if (g.length > maxPoly) {
        // 쉬운 악보: 가장 높은 음(멜로디)과 가장 낮은 음(베이스)을 먼저 남기고 나머지는 센 음 순서
        const hiN = g.reduce((a, b) => (b[0] > a[0] ? b : a)), loN = g.reduce((a, b) => (b[0] < a[0] ? b : a));
        const rest = g.filter(x => x !== hiN && x !== loN).sort((a, b) => b[1] - a[1]);
        const first = opt.preferLow ? [loN, ...(hiN !== loN ? [hiN] : [])] : [hiN, ...(loN !== hiN ? [loN] : [])];
        const keep = [...first, ...rest].slice(0, maxPoly);
        simplified += g.length - keep.length;
        g = keep;
      }
      return g;
    });
    const { result: fretted, dropped } = piano
      ? { result: groupList.map(g => g.map(([pitch]) => ({ pitch, string: -1, fret: -1 })).sort((a, b) => a.pitch - b.pitch)), dropped: 0 }
      : assignFrets(groupList, tuning, capo, maxFret);
    const segs = [];
    let cursor = 0;
    starts.forEach((s, i) => {
      const notes = fretted[i];
      const nxt = i + 1 < starts.length ? starts[i + 1] : null;
      let end = nxt === null ? ends.get(s) : Math.min(ends.get(s), nxt);
      if (nxt !== null && nxt - end > 0 && nxt - end <= step) end = nxt;
      if (!notes.length) return;
      if (s > cursor) segs.push([cursor, s - cursor, []]);
      segs.push([s, end - s, notes]);
      cursor = end;
    });
    const total = Math.ceil(cursor / barUnits) * barUnits;
    if (total > cursor) segs.push([cursor, total - cursor, []]);
    const bars = Array.from({ length: total / barUnits }, () => ({ beats: [] }));
    for (const [start, length, notes] of segs) {
      let pos = start, remaining = length;
      const pieces = [];
      while (remaining > 0) {
        const inBar = pos % barUnits;
        const chunk = Math.min(remaining, barUnits - inBar);
        for (const d of splitLength(inBar, chunk, barUnits)) { pieces.push([pos, d]); pos += d; }
        remaining -= chunk;
      }
      pieces.forEach(([p, d], i) => {
        const beat = { units: d, notes: notes.slice(), tieOrigin: false, tieDest: false };
        if (notes.length) { beat.tieDest = i > 0; beat.tieOrigin = i < pieces.length - 1; }
        bars[Math.floor(p / barUnits)].beats.push(beat);
      });
    }
    let noteCount = 0;
    for (const b of bars) for (const bt of b.beats) if (!bt.tieDest) noteCount += bt.notes.length;
    const tab = { ...base, bars, dropped, simplified, noteCount, offset, map, downbeat, folded, octFixed, instrument: opt.instrument || 'acoustic', barsPerLine: opt.barsPerLine || 4 };
    // 직접 센 박자: 마디마다 실제 템포를 계산(기타 프로에서 원곡과 맞게 재생되도록)
    tab.barTempos = bars.map((_, i) => {
      const t0 = unitToTimeMap(map, i * barUnits), t1 = unitToTimeMap(map, (i + 1) * barUnits);
      return t1 > t0 ? (barUnits / 4) * 60 / (t1 - t0) : opt.bpm;
    });
    if (useTaps) {
      const sortedT = tab.barTempos.slice().sort((a, b) => a - b);
      tab.bpm = Math.round(sortedT[Math.floor(sortedT.length / 2)]);
    }
    analyzeHarmony(tab, opt.chords !== false);
    return tab;
  }

  /**
   * 모델의 '음 시작' 출력(모든 음높이 합)으로 템포를 추정한다.
   * 박마다 반복되는 세기 변화를 자기상관으로 찾고, 2배·3배·4배 간격도 같이 맞는 템포를 고른다.
   * 결과: { bpm, candidates: [{bpm, score}] }
   */
  function estimateTempo(an, lo = 55, hi = 210) {
    // 창마다 겹친 부분을 잘라 이어 붙였으므로 실제 프레임 속도는 (172-30)프레임 / (창 간격) 이다
    const n = an.onset.rows, F = an.onset.cols, fps = (ANNOT_N_FRAMES - N_OVERLAP_FRAMES) * SAMPLE_RATE / HOP_SIZE;
    if (n < fps * 4) return null;
    const nov = new Float64Array(n);
    for (let t = 0; t < n; t++) {
      let s = 0;
      for (let f = 0; f < F; f++) {
        const o = an.onset.data[t * F + f];
        if (o > 0.15) s += o;
        if (t > 0) { const d = an.note.data[t * F + f] - an.note.data[(t - 1) * F + f]; if (d > 0) s += 0.5 * d; }
      }
      nov[t] = s;
    }
    // 1초 이동평균을 빼서 큰 흐름은 없애고 '튀는 순간'만 남김
    const w = Math.round(fps * 0.5), hp = new Float64Array(n);
    let acc = 0;
    for (let t = 0; t < n; t++) {
      acc += nov[t]; if (t - 2 * w - 1 >= 0) acc -= nov[t - 2 * w - 1];
      const cnt = Math.min(t + 1, 2 * w + 1);
      hp[t] = Math.max(0, nov[Math.max(0, t - w)] - acc / cnt);
    }
    const sig = hp.subarray(0, Math.max(0, n - w));
    const mean = sig.reduce((a, b) => a + b, 0) / sig.length;
    const x = Float64Array.from(sig, v => v - mean);
    const L = x.length;
    const cache = new Map();
    const ac = lag => {
      const k = Math.round(lag * 4) / 4;
      if (cache.has(k)) return cache.get(k);
      const l0 = Math.floor(lag), fr = lag - l0;
      let sum = 0;
      for (let i = 0; i + l0 + 1 < L; i++) sum += x[i] * (x[i + l0] * (1 - fr) + x[i + l0 + 1] * fr);
      const v = sum / (L - l0);
      cache.set(k, v);
      return v;
    };
    const ac0 = ac(0) || 1;
    const cands = [];
    for (let bpm = lo; bpm <= hi; bpm += 0.5) {
      const lag = (60 / bpm) * fps;
      let sc = 0;
      for (const [m, wgt] of [[1, 1], [2, 0.6], [3, 0.35], [4, 0.45], [0.5, 0.25]]) if (lag * m < L / 2 && lag * m >= 2) sc += wgt * Math.max(0, ac(lag * m));
      sc = sc / ac0 * Math.exp(-0.5 * (Math.log2(bpm / 115) / 1.1) ** 2);
      cands.push({ bpm, score: sc });
    }
    // 봉우리만 남겨 순위
    const peaks = cands.filter((c, i) => (i === 0 || c.score >= cands[i - 1].score) && (i === cands.length - 1 || c.score >= cands[i + 1].score));
    peaks.sort((a, b) => b.score - a.score);
    if (!peaks.length) return null;
    // 봉우리 주변 포물선 보간으로 소수점 템포
    const best = peaks[0], bi = cands.indexOf(best);
    let bpm = best.bpm;
    if (bi > 0 && bi < cands.length - 1) {
      const y0 = cands[bi - 1].score, y1 = best.score, y2 = cands[bi + 1].score, den = y0 - 2 * y1 + y2;
      if (den < 0) bpm += 0.5 * 0.5 * (y0 - y2) / den;
    }
    return { bpm, candidates: peaks.slice(0, 5) };
  }

  function estimateBpm(events, lo = 60, hi = 180) {
    const onsets = [...new Set(events.map(e => Math.round(e.start * 100) / 100))].sort((a, b) => a - b);
    if (onsets.length < 8) return null;
    const fps = 100, len = Math.floor(onsets[onsets.length - 1] * fps) + 2;
    const sig = new Float64Array(len);
    for (const t of onsets) sig[Math.floor(t * fps)] = 1;
    const win = [0, 0.25, 0.75, 1, 0.75, 0.25, 0];
    const sm = new Float64Array(len);
    for (let i = 0; i < len; i++) for (let k = -3; k <= 3; k++) { const j = i + k; if (j >= 0 && j < len) sm[i] += sig[j] * win[k + 3]; }
    const ac = lag => { let s = 0; for (let i = 0; i + lag < len; i++) s += sm[i] * sm[i + lag]; return s; };
    const cache = new Map();
    const acc = l => { if (!cache.has(l)) cache.set(l, ac(l)); return cache.get(l); };
    let best = -1, bestBpm = null;
    for (let bpm = lo; bpm <= hi; bpm += 0.5) {
      const lag = (60 / bpm) * fps;
      let score = 0;
      for (const [m, w] of [[1, 1], [2, 0.5], [0.5, 0.5], [4, 0.25]]) {
        const l = Math.round(lag * m);
        if (l > 0 && l < len) score += w * acc(l);
      }
      score *= Math.exp(-0.5 * (Math.log2(bpm / 110) / 0.9) ** 2);
      if (score > best) { best = score; bestBpm = bpm; }
    }
    return bestBpm;
  }


  // ---------------- 악기 ----------------
  const GUITAR_TUNINGS = [
    ['표준 (E A D G B E)', [40, 45, 50, 55, 59, 64]],
    ['반음 내림 (Eb Ab Db Gb Bb Eb)', [39, 44, 49, 54, 58, 63]],
    ['온음 내림 (D G C F A D)', [38, 43, 48, 53, 57, 62]],
    ['드롭 D (D A D G B E)', [38, 45, 50, 55, 59, 64]],
    ['DADGAD', [38, 45, 50, 55, 57, 62]],
    ['오픈 G (D G D G B D)', [38, 43, 50, 55, 59, 62]],
  ];
  const INSTRUMENTS = {
    acoustic:  { name: '어쿠스틱 기타', family: 'guitar', program: 25, set: ['Steel Guitar', 'steelGuitar'], icon: 1, clef: 'G2', octave: -1, tInst: 'Guitar', maxFret: 20, tunings: GUITAR_TUNINGS },
    electric:  { name: '일렉 기타', family: 'guitar', program: 27, set: ['Electric Guitar', 'electricGuitar'], icon: 4, clef: 'G2', octave: -1, tInst: 'Guitar', maxFret: 22, tunings: GUITAR_TUNINGS },
    classical: { name: '클래식 기타', family: 'guitar', program: 24, set: ['Nylon Guitar', 'nylonGuitar'], icon: 23, clef: 'G2', octave: -1, tInst: 'Guitar', maxFret: 19, tunings: GUITAR_TUNINGS },
    bass4: { name: '베이스 (4현)', family: 'bass', program: 33, set: ['Electric Bass', 'electricBass'], icon: 5, clef: 'F4', octave: -1, tInst: 'Bass', maxFret: 20,
      tunings: [['표준 (E A D G)', [28, 33, 38, 43]], ['반음 내림 (Eb Ab Db Gb)', [27, 32, 37, 42]], ['드롭 D (D A D G)', [26, 33, 38, 43]]] },
    bass5: { name: '베이스 (5현)', family: 'bass', program: 33, set: ['Electric Bass', 'electricBass'], icon: 5, clef: 'F4', octave: -1, tInst: 'Bass', maxFret: 20,
      tunings: [['표준 (B E A D G)', [23, 28, 33, 38, 43]]] },
    ukulele: { name: '우쿨렐레', family: 'ukulele', program: 24, set: ['Nylon Guitar', 'nylonGuitar'], icon: 7, clef: 'G2', octave: 0, tInst: 'Guitar', maxFret: 15,
      tunings: [['표준 (G C E A, 높은 G)', [67, 60, 64, 69]], ['낮은 G (G C E A)', [55, 60, 64, 69]]] },
    piano: { name: '피아노', family: 'piano', program: 0, set: ['Grand Piano', 'grandPiano'], icon: 10, clef: 'G2', octave: 0, tInst: 'Piano', maxFret: 0,
      tunings: [['88건반 (A0 ~ C8)', [21, 108]]] },
  };
  const isPiano = tab => !!(tab && INSTRUMENTS[tab.instrument] && INSTRUMENTS[tab.instrument].family === 'piano');
  /** 피아노 악보: 가운데 도(C4) 이상은 높은음자리표(0), 아래는 낮은음자리표(1) */
  const pianoStaff = p => (p >= 60 ? 0 : 1);
  // 음 이름 붙이기 [글자(0=C..6=B), 변화(-1 플랫, 1 샤프)]
  const SPELL_SHARP = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
  const SPELL_FLAT = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
  function spell(p, flats) {
    const [letter, acc] = (flats ? SPELL_FLAT : SPELL_SHARP)[p % 12];
    const octave = Math.floor(p / 12) - 1;
    return { letter, acc, octave, step: octave * 7 + letter };
  }

  /** 음역과 동시음 수로 악기를 추정한다. events 는 넓은 음역(21~108)으로 뽑은 것. */
  function detectInstrument(events) {
    if (events.length < 6) return { id: 'acoustic', sure: false, reason: '음이 너무 적어서 기타로 두었어요.', mixed: false };
    const items = events.map(e => [e.pitch, Math.max(0.05, e.end - e.start) * e.amplitude]);
    const total = items.reduce((a, b) => a + b[1], 0);
    const share = f => items.filter(([p]) => f(p)).reduce((a, b) => a + b[1], 0) / total;
    const pct = q => {
      const s = items.slice().sort((a, b) => a[0] - b[0]);
      let acc = 0;
      for (const [p, w] of s) { acc += w; if (acc >= q * total) return p; }
      return s[s.length - 1][0];
    };
    const p10 = pct(0.1), p90 = pct(0.9);
    const low = share(p => p < 40), veryLow = share(p => p < 28);
    // 50ms 안에 함께 시작하는 음 개수의 평균
    // 배음·잔향을 걷어 낸 음으로 동시음 수를 센다
    const st = cleanEvents(events, 21, 108).map(e => e.start).sort((a, b) => a - b);
    let groups = 0;
    for (let i = 0; i < st.length; i++) if (i === 0 || st[i] - st[i - 1] > 0.05) groups++;
    const poly = st.length / groups;
    const mixed = p10 < 40 && p90 > 76 && poly > 2.6;
    if (low >= 0.5 && p90 <= 62) {
      const id = veryLow > 0.04 ? 'bass5' : 'bass4';
      return { id, sure: low > 0.7 && poly < 1.6, mixed: false,
        reason: id === 'bass5' ? '아주 낮은 B음까지 내려가요.' : '음이 낮고 한 음씩 연주돼요.' };
    }
    // 높은 음역의 '한 줄 멜로디'는 기타 리드일 때가 많아서, 화음(동시음)이 많을 때만 우쿨렐레로 본다
    if (p10 >= 57 && p90 <= 86 && low < 0.02 && poly >= 1.8) return { id: 'ukulele', sure: p10 >= 60 && poly >= 2.5, mixed: false, reason: '높은 음역에서 화음으로 연주돼요.' };
    return { id: 'acoustic', sure: !mixed && p10 >= 38, mixed,
      reason: mixed ? '여러 악기가 섞인 것 같아요. 기타 음역만 골라 적어요.' : '기타 음역에서 연주돼요. 어쿠스틱/일렉/클래식은 소리만 다르니 직접 고르세요.' };
  }

  // ---------------- 조·코드 ----------------
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const MAJOR_ACC = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
  const PROF_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const PROF_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const CHORDS = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]],
    ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['dim', [0, 3, 6]], ['5', [0, 7]]];

  function corr(a, b) {
    const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? n / Math.sqrt(da * db) : 0;
  }

  /** tab 에 조(key)와 코드 이름(beat.chord)을 붙인다. */
  function analyzeHarmony(tab, withChords) {
    const all = [];
    let u = 0;
    tab.bars.forEach(bar => bar.beats.forEach(b => { all.push([u, b]); u += b.units; }));
    const hist = new Array(12).fill(0);
    for (const [, b] of all) {
      if (!b.notes.length || b.tieDest) continue;
      const low = Math.min(...b.notes.map(n => n.pitch));
      for (const n of b.notes) hist[n.pitch % 12] += b.units * (n.pitch === low ? 3 : 1);
    }
    let best = null;
    for (let t = 0; t < 12; t++) for (const [mode, prof] of [['major', PROF_MAJ], ['minor', PROF_MIN]]) {
      const rot = prof.map((_, i) => prof[(i - t + 12) % 12]);
      const c = corr(hist, rot);
      if (!best || c > best.c) best = { tonic: t, mode, c };
    }
    if (!best || hist.every(v => v === 0)) { tab.key = null; return; }
    const acc = MAJOR_ACC[best.mode === 'major' ? best.tonic : (best.tonic + 3) % 12];
    const names = acc < 0 ? FLAT : SHARP;
    tab.key = { tonic: best.tonic, mode: best.mode, accidentals: acc, name: names[best.tonic] + (best.mode === 'minor' ? 'm' : ''),
      korean: `${names[best.tonic]} ${best.mode === 'major' ? '장조' : '단조'}` };
    for (const [, b] of all) delete b.chord;
    if (!withChords) return;
    const barUnits = (tab.timeSig[0] * 16) / tab.timeSig[1];
    const win = tab.timeSig[0] === 4 || tab.timeSig[0] === 12 ? barUnits / 2 : barUnits;
    let prev = null;
    for (let w0 = 0; w0 < u; w0 += win) {
      const w = new Array(12).fill(0);
      let bassPitch = 999, simult = 0;
      const pcs = new Set();
      for (const [s, b] of all) {
        const e = s + b.units;
        if (e <= w0 || s >= w0 + win || !b.notes.length) continue;
        const ov = Math.min(e, w0 + win) - Math.max(s, w0);
        if (b.notes.length >= 2) simult++;
        for (const n of b.notes) { w[n.pitch % 12] += ov; pcs.add(n.pitch % 12); bassPitch = Math.min(bassPitch, n.pitch); }
      }
      const tot = w.reduce((a, b) => a + b, 0);
      if (!tot || pcs.size < 3 && !(pcs.size === 2 && simult)) { continue; }
      let bestC = null;
      for (let r = 0; r < 12; r++) for (const [suf, iv] of CHORDS) {
        const set = new Set(iv.map(i => (r + i) % 12));
        if (!set.has(r) || w[r] === 0) continue;
        let sc = 0;
        for (let pc = 0; pc < 12; pc++) sc += set.has(pc) ? w[pc] : -0.6 * w[pc];
        sc -= (iv.length - 3) * 0.06 * tot;
        if (suf === '5') sc -= 0.1 * tot;
        if (bassPitch % 12 === r) sc += 0.18 * tot;
        if (!bestC || sc > bestC.sc) bestC = { sc, name: names[r] + suf };
      }
      if (!bestC || bestC.sc < 0.45 * tot) continue;
      if (bestC.name === prev) continue;
      prev = bestC.name;
      // 창 시작에 걸친 박에 코드 이름을 단다
      const hit = all.find(([s, b]) => s + b.units > w0);
      if (hit) hit[1].chord = bestC.name;
    }
  }

  // ---------------- MIDI 읽기 (MuScriptor 등에서 만든 .mid) ----------------
  const GM_FAMILY = p => (p >= 24 && p <= 31 ? 'guitar' : p >= 32 && p <= 39 ? 'bass' : 'other');

  /** 표준 MIDI 파일(형식 0/1)을 읽는다. */
  function parseMidi(buf) {
    const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let p = 0;
    const str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d[p + i]); return s; };
    const u32 = () => { const v = (d[p] << 24 | d[p + 1] << 16 | d[p + 2] << 8 | d[p + 3]) >>> 0; p += 4; return v; };
    const u16 = () => { const v = d[p] << 8 | d[p + 1]; p += 2; return v; };
    const vlq = () => { let v = 0, b; do { b = d[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80 && p < d.length); return v; };
    if (d.length < 14 || str(4) !== 'MThd') throw new Error('MIDI 파일이 아니에요.');
    const hlen = (d[4] << 24 | d[5] << 16 | d[6] << 8 | d[7]) >>> 0;
    p = 8;
    const format = u16(), ntrk = u16(), div = u16();
    p = 8 + hlen;
    if (div & 0x8000) throw new Error('시간 단위가 SMPTE인 MIDI는 아직 읽지 못해요.');
    const ppq = div;
    const tempos = [], timeSigs = [], markers = [], raw = [];
    const decoder = new TextDecoder('utf-8');
    for (let t = 0; t < ntrk && p < d.length; t++) {
      while (p + 8 <= d.length && str(4) !== 'MTrk') { p += 4; p += u32(); }   // 모르는 덩어리는 건너뜀
      if (p + 8 > d.length) break;
      p += 4;
      const len = u32(), end = Math.min(d.length, p + len);
      let tick = 0, running = 0, name = '';
      const notes = [], programs = {}, open = new Map();
      while (p < end) {
        tick += vlq();
        let st = d[p];
        if (st & 0x80) { p++; if (st < 0xf0) running = st; } else st = running;
        if (st === 0xff) {
          const type = d[p++], l = vlq(), data = d.subarray(p, p + l); p += l;
          if (type === 0x51 && l === 3) tempos.push({ tick, uspq: data[0] << 16 | data[1] << 8 | data[2] });
          else if (type === 0x58 && l >= 2) timeSigs.push({ tick, num: data[0], den: Math.pow(2, data[1]) });
          else if (type === 0x03) name = decoder.decode(data);
          else if (type === 0x06 || type === 0x01) markers.push({ tick, text: decoder.decode(data) });
          else if (type === 0x2f) break;
        } else if (st === 0xf0 || st === 0xf7) { const l = vlq(); p += l; }
        else {
          const hi = st & 0xf0, ch = st & 0x0f;
          const a = d[p++], b = (hi === 0xc0 || hi === 0xd0) ? 0 : d[p++];
          if (hi === 0x90 && b > 0) {
            const k = ch * 128 + a;
            if (!open.has(k)) open.set(k, []);
            open.get(k).push({ tick, vel: b, ch, pitch: a });
          } else if (hi === 0x80 || (hi === 0x90 && b === 0)) {
            const q = open.get(ch * 128 + a);
            if (q && q.length) { const n = q.shift(); notes.push({ ...n, endTick: Math.max(tick, n.tick + 1) }); }
          } else if (hi === 0xc0) { if (!(ch in programs)) programs[ch] = a; else if (!notes.length) programs[ch] = a; }
        }
      }
      for (const q of open.values()) for (const n of q) notes.push({ ...n, endTick: Math.max(tick, n.tick + 1) });
      p = end;
      raw.push({ name, notes, programs });
    }
    // 트랙을 '악기'로 정리: 한 트랙에 여러 채널이 섞여 있으면(형식 0) 채널마다 나눈다
    const tracks = [];
    raw.forEach((r, ti) => {
      const chs = [...new Set(r.notes.map(n => n.ch))].sort((a, b) => a - b);
      for (const ch of chs) {
        const notes = r.notes.filter(n => n.ch === ch).sort((a, b) => a.tick - b.tick || a.pitch - b.pitch);
        const isDrum = ch === 9;
        const program = r.programs[ch] != null ? r.programs[ch] : 0;
        const nm = (r.name || '').trim();
        const lower = nm.toLowerCase();
        let family = isDrum ? 'drums' : /guitar|기타/.test(lower) ? 'guitar' : /\bbass\b|베이스/.test(lower) && !/bassoon/.test(lower) ? 'bass'
          : /piano|피아노/.test(lower) || (r.programs[ch] != null && program <= 7) ? 'piano' : GM_FAMILY(program);
        if (!isDrum && /drum|perc/.test(lower)) family = 'drums';
        const gmName = isDrum ? 'drums' : family === 'guitar' ? ['nylon guitar', 'acoustic guitar', 'jazz guitar', 'clean electric guitar', 'muted guitar', 'overdriven guitar', 'distorted guitar', 'guitar harmonics'][program - 24]
          : family === 'bass' ? (program === 32 ? 'acoustic bass' : 'electric bass') : family === 'piano' ? 'piano' : `악기 ${program + 1}번`;
        const label = chs.length > 1 ? `${gmName} (채널 ${ch + 1})` : (nm || gmName);
        tracks.push({ id: tracks.length, name: label,
          channel: ch, program, isDrum: family === 'drums', family, notes,
          minPitch: notes.length ? Math.min(...notes.map(n => n.pitch)) : 0, maxPitch: notes.length ? Math.max(...notes.map(n => n.pitch)) : 0 });
      }
    });
    tempos.sort((a, b) => a.tick - b.tick);
    const tmap = [];
    for (const t of tempos) { const l = tmap[tmap.length - 1]; if (l && l.tick === t.tick) l.uspq = t.uspq; else if (!l || l.uspq !== t.uspq) tmap.push({ ...t }); }
    if (!tmap.length || tmap[0].tick > 0) tmap.unshift({ tick: 0, uspq: 500000 });
    // 템포 구간마다 시작 시각(초)
    let sec = 0;
    tmap.forEach((t, i) => { if (i) sec += ((t.tick - tmap[i - 1].tick) * tmap[i - 1].uspq) / 1e6 / ppq; t.sec = sec; });
    timeSigs.sort((a, b) => a.tick - b.tick);
    const lastTick = Math.max(0, ...tracks.map(t => t.notes.length ? t.notes[t.notes.length - 1].endTick : 0), ...tracks.flatMap(t => t.notes.map(n => n.endTick)));
    let barOffset = null;
    for (const m of markers) { const k = m.text.indexOf('muscriptor:bar_offset='); if (k >= 0) { const v = parseFloat(m.text.slice(k + 22)); if (!isNaN(v)) barOffset = v; } }
    return { format, ppq, tracks, tempoMap: tmap, timeSigs, markers, lastTick, barOffset,
      fromMuscriptor: barOffset !== null || tracks.some(t => /electric guitar|acoustic guitar|electric bass|acoustic bass/.test(t.name)) };
  }

  function midiTickToSec(m, tick) {
    const tm = m.tempoMap;
    let i = tm.length - 1;
    while (i > 0 && tm[i].tick > tick) i--;
    return tm[i].sec + ((tick - tm[i].tick) * tm[i].uspq) / 1e6 / m.ppq;
  }

  /** MIDI의 박자표·템포로 만든 박 시각 목록 (첫 원소 = 1마디 첫 박 = 0틱). 박자표가 없으면 null */
  function midiBeatGrid(m, tsOverride) {
    if (!m.timeSigs.length) return null;
    const ts = tsOverride ? { num: tsOverride[0], den: tsOverride[1] } : m.timeSigs[0];
    const tpb = (m.ppq * 4) / ts.den;
    const endTick = m.lastTick + tpb * ts.num * 2;
    const beats = [];
    for (let k = 0; k * tpb <= endTick; k++) beats.push(midiTickToSec(m, k * tpb));
    const bpm = 60e6 / m.tempoMap[0].uspq;
    return { beats, timeSig: [ts.num, ts.den], bpm, changes: m.timeSigs.length > 1 && m.timeSigs.some(t => t.num !== ts.num || t.den !== ts.den) };
  }

  /** 고른 트랙의 음 → 변환기 음 목록 (초 단위, MIDI 시간) */
  function midiEvents(m, trackIds) {
    const ids = new Set(trackIds), ev = [];
    for (const t of m.tracks) {
      if (!ids.has(t.id) || t.isDrum) continue;
      for (const n of t.notes) ev.push({ start: midiTickToSec(m, n.tick), end: midiTickToSec(m, n.endTick), pitch: n.pitch,
        amplitude: Math.max(0.3, n.vel / 127), onset: 1, track: t.id });
    }
    return ev.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  }

  /** 트랙 악기 → 변환기 악기 */
  function instrumentForTrack(t) {
    const n = t.name.toLowerCase();
    if (t.family === 'bass') return t.minPitch < 28 ? 'bass5' : 'bass4';
    if (t.family === 'piano') return 'piano';
    if (t.family === 'guitar') {
      if (/electric|distort|overdrive|clean/.test(n) || (t.program >= 26 && t.program <= 31)) return 'electric';
      if (/nylon|classical/.test(n) || t.program === 24 && !/acoustic|steel/.test(n)) return 'classical';
      return 'acoustic';
    }
    return null;
  }

  /**
   * 원곡에서 찾은 음과 MIDI 음을 맞춰 시간 차이를 구한다 (원곡 시각 = MIDI 시각 + shift).
   * 같은 음높이끼리 시간 차이를 투표해 가장 많이 겹치는 값을 고른다.
   */
  function alignMidiToAudio(midiEv, audioEv, expected) {
    if (!midiEv.length || !audioEv.length) return null;
    const byPitch = new Map();
    for (const e of audioEv) { if (!byPitch.has(e.pitch)) byPitch.set(e.pitch, []); byPitch.get(e.pitch).push(e.start); }
    const BIN = 0.01, votes = new Map();
    const sample = midiEv.length > 3000 ? midiEv.filter((_, i) => i % Math.ceil(midiEv.length / 3000) === 0) : midiEv;
    for (const e of sample) {
      const arr = byPitch.get(e.pitch);
      if (!arr) continue;
      for (const a of arr) {
        const dlt = a - e.start;
        if (Math.abs(dlt) > 120) continue;
        const b = Math.round(dlt / BIN);
        votes.set(b, (votes.get(b) || 0) + 1);
      }
    }
    if (!votes.size) return null;
    let bestB = 0, bestV = -1;
    for (const [b, v] of votes) {
      let sc = v + 0.6 * ((votes.get(b - 1) || 0) + (votes.get(b + 1) || 0));
      if (expected != null) sc *= 1 + 0.25 * Math.exp(-Math.abs(b * BIN - expected) / 0.3);
      if (sc > bestV) { bestV = sc; bestB = b; }
    }
    // 봉우리 근처 차이들의 중앙값으로 다듬기
    const near = [];
    for (const e of sample) {
      const arr = byPitch.get(e.pitch);
      if (!arr) continue;
      let best = null;
      for (const a of arr) { const dlt = a - e.start; if (Math.abs(dlt - bestB * BIN) <= 0.05 && (best === null || Math.abs(dlt - bestB * BIN) < Math.abs(best - bestB * BIN))) best = dlt; }
      if (best !== null) near.push(best);
    }
    near.sort((a, b) => a - b);
    const shift = near.length ? near[Math.floor(near.length / 2)] : bestB * BIN;
    return { shift, matched: near.length, total: sample.length, ratio: near.length / sample.length };
  }

  // ---------------- 내 컴퓨터 엔진 결과 ----------------
  const ENGINE_NAMES = {
    acoustic_guitar: '어쿠스틱 기타', clean_electric_guitar: '일렉 기타 (클린)', distorted_electric_guitar: '일렉 기타 (디스토션)',
    acoustic_bass: '어쿠스틱 베이스', electric_bass: '일렉 베이스', contrabass: '콘트라베이스', drums: '드럼',
    acoustic_piano: '피아노', electric_piano: '일렉 피아노', organ: '오르간', voice: '보컬', violin: '바이올린', viola: '비올라',
    cello: '첼로', string_ensemble: '현악 합주', synth_strings: '신스 현악', synth_lead: '신스 리드', synth_pad: '신스 패드',
    trumpet: '트럼펫', trombone: '트롬본', tuba: '튜바', french_horn: '호른', brass_section: '금관 합주', soprano_and_alto_sax: '알토 색소폰',
    tenor_sax: '테너 색소폰', baritone_sax: '바리톤 색소폰', oboe: '오보에', english_horn: '잉글리시 호른', bassoon: '바순', clarinet: '클라리넷',
    flutes: '플루트', orchestral_harp: '하프', timpani: '팀파니', chromatic_percussion: '건반 타악기', orchestra_hit: '오케스트라 히트',
  };
  const ENGINE_PROGRAM = { acoustic_guitar: 25, clean_electric_guitar: 27, distorted_electric_guitar: 30, acoustic_bass: 32, electric_bass: 33, contrabass: 43 };

  /** 엔진이 찾은 음([{instrument, pitch, start, end}]) → 악기별 트랙 */
  function engineTracks(notes) {
    const groups = new Map();
    for (const n of notes) { if (!groups.has(n.instrument)) groups.set(n.instrument, []); groups.get(n.instrument).push(n); }
    const tracks = [];
    for (const [inst, list] of groups) {
      const isDrum = inst === 'drums';
      const family = isDrum ? 'drums' : /guitar/.test(inst) ? 'guitar' : /(^|_)bass$|contrabass/.test(inst) ? 'bass' : /piano/.test(inst) ? 'piano' : 'other';
      const ns = list.map(n => ({ start: n.start, end: n.end, pitch: n.pitch, vel: 100 })).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      tracks.push({ id: tracks.length, key: inst, name: ENGINE_NAMES[inst] || inst.replace(/_/g, ' '), family, isDrum,
        program: ENGINE_PROGRAM[inst] != null ? ENGINE_PROGRAM[inst] : 0, notes: ns, secs: true,
        minPitch: Math.min(...ns.map(n => n.pitch)), maxPitch: Math.max(...ns.map(n => n.pitch)) });
    }
    // 기타·베이스를 위에, 그다음 음이 많은 순
    const rank = t => (t.family === 'guitar' ? 0 : t.family === 'bass' ? 1 : t.isDrum ? 3 : 2);
    tracks.sort((a, b) => rank(a) - rank(b) || b.notes.length - a.notes.length);
    tracks.forEach((t, i) => { t.id = i; });
    return tracks;
  }

  /**
   * 박 추적 결과 → 1마디 첫 박부터 시작하는 박 목록.
   * phase: 원래 박 목록에서 k % perBar === phase 인 박이 마디 첫 박 (null이면 downbeats로 투표)
   */
  function engineGrid(beats, downbeats, perBar, firstNote, lastNote, phase) {
    if (!beats || beats.length < 4) return null;
    const b = beats.slice().sort((x, y) => x - y);
    const per = Math.max(1, perBar || 4);
    const near = x => {
      let lo = 0, hi = b.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= x) lo = m; else hi = m; }
      return Math.abs(b[lo] - x) <= Math.abs(b[hi] - x) ? lo : hi;
    };
    const ivs = b.slice(1).map((x, i) => x - b[i]).sort((x, y) => x - y);
    const med = ivs[Math.floor(ivs.length / 2)];
    let votesUsed = 0;
    if (phase == null) {
      const votes = new Array(per).fill(0);
      for (const d of downbeats || []) { const k = near(d); if (Math.abs(b[k] - d) < med * 0.35) { votes[k % per]++; votesUsed++; } }
      phase = votes.indexOf(Math.max(...votes));
      if (!votesUsed) phase = 0;
    }
    // 앞쪽: 첫 음보다 한 마디 이상 앞까지 박을 이어 붙임 (못갖춘마디를 담을 수 있게)
    const head = b.slice(0, Math.min(5, b.length));
    const ivHead = (head[head.length - 1] - head[0]) / (head.length - 1);
    const ext = b.slice();
    let added = 0;
    while (ext[0] > firstNote - per * ivHead && added < 4000) { ext.unshift(ext[0] - ivHead); added++; }
    // 뒤쪽: 마지막 음 뒤로 두 마디
    const tail = b.slice(-5);
    const ivTail = (tail[tail.length - 1] - tail[0]) / (tail.length - 1);
    let guard = 0;
    while (ext[ext.length - 1] < lastNote + 2 * per * ivTail && guard++ < 4000) ext.push(ext[ext.length - 1] + ivTail);
    const ph = (((phase + added) % per) + per) % per;
    let i0 = ph;
    for (let k = ph; k < ext.length; k += per) if (ext[k] <= firstNote + 0.06) i0 = k;
    const grid = ext.slice(i0);
    return { beats: grid, bpm: 60 / med, phase, perBar: per, fromDownbeats: votesUsed > 0 };
  }

  /** 누른 마디 첫 박들 → 박 목록에서 어느 박이 마디 첫 박인지 (phase) */
  function phaseFromTaps(beats, taps, perBar, events) {
    const r = downbeatPhase(beats, taps, events || null, perBar);
    return { phase: r.phase, agree: r.agree, prob: r.prob[r.phase] };
  }

  // ---------------- 텍스트 타브 / MIDI ----------------
  const DUR_KO = { 16: '온음표', 12: '점2분', 8: '2분', 6: '점4분', 4: '4분', 3: '점8분', 2: '8분', 1: '16분' };
  function pianoText(tab) {
    const flats = !!(tab.key && tab.key.accidentals < 0);
    const nm = p => { const s = spell(p, flats); return 'CDEFGAB'[s.letter] + (s.acc > 0 ? '#' : s.acc < 0 ? 'b' : '') + s.octave; };
    const out = [tab.title, `피아노 · ${tab.bpm} BPM · ${tab.timeSig.join('/')}` + (tab.key ? ` · ${tab.key.korean}` : ''), ''];
    tab.bars.forEach((bar, bi) => {
      out.push(`${bi + 1}마디`);
      for (const [label, st] of [['  오른손', 0], ['  왼손  ', 1]]) {
        const cells = bar.beats.map(b => {
          const ns = b.notes.filter(n => pianoStaff(n.pitch) === st);
          const body = ns.length ? (b.tieDest ? '~' : '') + ns.map(n => nm(n.pitch)).join('+') : '쉼';
          return `${body}(${DUR_KO[b.units] || b.units})`;
        });
        out.push(label + ' | ' + cells.join('  '));
      }
      if (bar.beats.some(b => b.chord)) out.push('  코드   | ' + bar.beats.filter(b => b.chord).map(b => b.chord).join(' '));
      out.push('');
    });
    return out.join('\n');
  }

  // ---------------- MusicXML (피아노 큰보표) ----------------
  const MX_TYPE = { 16: ['whole', 0], 12: ['half', 1], 8: ['half', 0], 6: ['quarter', 1], 4: ['quarter', 0], 3: ['eighth', 1], 2: ['eighth', 0], 1: ['16th', 0] };
  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function buildMusicXml(tab) {
    const flats = !!(tab.key && tab.key.accidentals < 0);
    const o = [];
    o.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    o.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
    o.push('<score-partwise version="4.0">');
    o.push(`<work><work-title>${xmlEsc(tab.title)}</work-title></work>`);
    o.push('<identification><encoding><software>MP3 타브 변환기 (자동 채보)</software></encoding></identification>');
    o.push('<part-list><score-part id="P1"><part-name>Piano</part-name><score-instrument id="P1-I1"><instrument-name>Piano</instrument-name></score-instrument>' +
      '<midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list>');
    o.push('<part id="P1">');
    const per = Math.max(1, tab.barsPerLine || 4);
    tab.bars.forEach((bar, bi) => {
      o.push(`<measure number="${bi + 1}">`);
      if (bi > 0 && bi % per === 0) o.push('<print new-system="yes"/>');
      if (bi === 0) {
        o.push(`<attributes><divisions>4</divisions><key><fifths>${tab.key ? tab.key.accidentals : 0}</fifths><mode>${tab.key && tab.key.mode === 'minor' ? 'minor' : 'major'}</mode></key>` +
          `<time><beats>${tab.timeSig[0]}</beats><beat-type>${tab.timeSig[1]}</beat-type></time><staves>2</staves>` +
          '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>');
        o.push(`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tab.bpm}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${tab.bpm}"/></direction>`);
      }
      const barLen = bar.beats.reduce((a, b) => a + b.units, 0);
      [0, 1].forEach(st => {
        if (st === 1) o.push(`<backup><duration>${barLen}</duration></backup>`);
        const voice = st === 0 ? 1 : 5;
        for (const b of bar.beats) {
          const [type, dot] = MX_TYPE[b.units] || ['16th', 0];
          const tail = `<voice>${voice}</voice><type>${type}</type>${dot ? '<dot/>' : ''}`;
          const ns = b.notes.filter(n => pianoStaff(n.pitch) === st).sort((a, c) => a.pitch - c.pitch);
          if (st === 0 && b.chord) o.push(`<direction placement="above"><direction-type><words>${xmlEsc(b.chord)}</words></direction-type><staff>1</staff></direction>`);
          if (!ns.length) { o.push(`<note><rest/><duration>${b.units}</duration>${tail}<staff>${st + 1}</staff></note>`); continue; }
          ns.forEach((n, i) => {
            const s = spell(n.pitch, flats);
            const ties = (b.tieDest ? '<tie type="stop"/>' : '') + (b.tieOrigin ? '<tie type="start"/>' : '');
            const tied = (b.tieDest ? '<tied type="stop"/>' : '') + (b.tieOrigin ? '<tied type="start"/>' : '');
            o.push(`<note>${i ? '<chord/>' : ''}<pitch><step>${'CDEFGAB'[s.letter]}</step>${s.acc ? `<alter>${s.acc}</alter>` : ''}<octave>${s.octave}</octave></pitch>` +
              `<duration>${b.units}</duration>${ties}${tail}<staff>${st + 1}</staff>${tied ? `<notations>${tied}</notations>` : ''}</note>`);
          });
        }
      });
      if (bi === tab.bars.length - 1) o.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>');
      o.push('</measure>');
    });
    o.push('</part></score-partwise>');
    return o.join('\n');
  }

  function toAscii(tab, barsPerLine = 4) {
    if (isPiano(tab)) return pianoText(tab);
    const n = tab.tuning.length, out = [];
    const names = tab.tuning.map(p => FLAT[p % 12]);
    out.push(tab.title, `${INSTRUMENTS[tab.instrument] ? INSTRUMENTS[tab.instrument].name : ''} · ${tab.bpm} BPM · ${tab.timeSig.join('/')}` +
      (tab.capo ? ` · 카포 ${tab.capo}` : '') + (tab.key ? ` · ${tab.key.korean}` : ''), '');
    for (let b0 = 0; b0 < tab.bars.length; b0 += barsPerLine) {
      const rows = Array.from({ length: n }, (_, r) => names[n - 1 - r].padEnd(2) + '|');
      let chordRow = '   ';
      for (const bar of tab.bars.slice(b0, b0 + barsPerLine)) {
        for (const beat of bar.beats) {
          const width = Math.max(2, beat.units) + 1;
          const cells = {};
          for (const nt of beat.notes) cells[nt.string] = beat.tieDest ? `(${nt.fret})` : String(nt.fret);
          const cw = Math.max(width, ...Object.values(cells).map(c => c.length + 1));
          for (let r = 0; r < n; r++) rows[r] += ((cells[n - 1 - r] || '') + '-'.repeat(cw)).slice(0, cw);
          chordRow += ((beat.chord || '') + ' '.repeat(cw)).slice(0, Math.max(cw, (beat.chord || '').length + 1));
        }
        for (let r = 0; r < n; r++) rows[r] += '|';
        chordRow += ' ';
      }
      if (chordRow.trim()) out.push(chordRow.trimEnd());
      out.push(...rows, '');
    }
    return out.join('\n');
  }

  function writeMidi(tab) {
    const PPQ = 480, TPU = PPQ / 4, prog = (INSTRUMENTS[tab.instrument] || INSTRUMENTS.acoustic).program;
    const evs = [];
    const all = tab.bars.flatMap(b => b.beats);
    let u = 0;
    all.forEach((beat, i) => {
      if (!beat.tieDest) for (const n of beat.notes) {
        let len = beat.units;
        for (let j = i + 1; j < all.length && all[j - 1].tieOrigin; j++) len += all[j].units;
        evs.push([u * TPU, 0x90, n.pitch, 90], [(u + len) * TPU - 1, 0x80, n.pitch, 0]);
      }
      u += beat.units;
    });
    evs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const vlq = v => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
    const us = Math.round(60000000 / tab.bpm);
    const den = Math.log2(tab.timeSig[1]);
    const trk = [0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255,
      0, 0xff, 0x58, 4, tab.timeSig[0], den, 24, 8, 0, 0xc0, prog];
    let t = 0;
    for (const [at, st, p, v] of evs) { trk.push(...vlq(at - t), st, p, v); t = at; }
    trk.push(0, 0xff, 0x2f, 0);
    const len = trk.length;
    return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (PPQ >> 8) & 255, PPQ & 255,
      0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...trk]);
  }

  // ---------------- .gp (Guitar Pro 7/8) 쓰기 ----------------
  // 2026-11-29: 쓰기 코드는 1·2·3번 공용 엔진 tabgp.js 로 옮김. 여기서는 악기 정보만 넘긴다.
  function buildGpif(tab) { return root.TabGP.buildGpif(tab, { instrumentInfo: INSTRUMENTS[tab.instrument] || INSTRUMENTS.acoustic, tabber: 'MP3 타브 변환기 (자동 채보)' }); }
  function bytes(arr) { return new Uint8Array(arr); }
  const utf8 = s => new TextEncoder().encode(s);

  // ---- zip (무압축) ----
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function makeZip(files) { // files: [[name, Uint8Array]]
    const le16 = v => [v & 255, (v >>> 8) & 255], le32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    const parts = [], central = [];
    let offset = 0;
    for (const [name, data] of files) {
      const nb = utf8(name), crc = crc32(data);
      const head = bytes([...le32(0x04034b50), ...le16(20), ...le16(0x0800), ...le16(0), ...le16(0), ...le16(0x21),
        ...le32(crc), ...le32(data.length), ...le32(data.length), ...le16(nb.length), ...le16(0)]);
      parts.push(head, nb, data);
      central.push(bytes([...le32(0x02014b50), ...le16(20), ...le16(20), ...le16(0x0800), ...le16(0), ...le16(0), ...le16(0x21),
        ...le32(crc), ...le32(data.length), ...le32(data.length), ...le16(nb.length), ...le16(0), ...le16(0), ...le16(0), ...le16(0),
        ...le32(name.endsWith('/') ? 0x10 : 0), ...le32(offset)]), nb);
      offset += head.length + nb.length + data.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = bytes([...le32(0x06054b50), 0, 0, 0, 0, ...le16(files.length), ...le16(files.length), ...le32(csize), ...le32(offset), 0, 0]);
    const all = [...parts, ...central, end];
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  function writeGp(tab) {
    return root.TabGP.writeGp(tab, { instrumentInfo: INSTRUMENTS[tab.instrument] || INSTRUMENTS.acoustic, tabber: 'MP3 타브 변환기 (자동 채보)' });
  }


  root.Mp3Tab = { assignFrets, SAMPLE_RATE, AUDIO_N_SAMPLES, STANDARD_TUNING, INSTRUMENTS, timeToUnit, unitToTime, refineBeats, extendBeats, inferDownbeat, tapBarInterval, downbeatPhase, beatGridFromTaps, barGridFromTaps, barGridFromMusic, trackBeats, octaveFix, windowAudio, unwrap, decodeNotes, cleanEvents,
    buildTab, estimateBpm, estimateTempo, detectInstrument, analyzeHarmony, toAscii, writeMidi, buildGpif, writeGp, makeZip,
    isPiano, pianoStaff, spell, buildMusicXml,
    parseMidi, midiTickToSec, midiBeatGrid, midiEvents, instrumentForTrack, alignMidiToAudio,
    engineTracks, engineGrid, phaseFromTaps, ENGINE_NAMES };
})(typeof window !== 'undefined' ? window : globalThis);



/* ---------------- 듣기(Mp3Listen): 소리 → 음표 — 2번(MP3 타브 변환기)과 1번(기타프로 뷰어)이 같이 쓴다 (2026-12-06) ----------------
 * 수호: 「2번 엔진을 이용하는 방법도 만들어, 공용 엔진이 되면 좋겠어」
 *   Mp3Listen.notes(mono, sr, { minPitch, maxPitch, onProgress }) → [{start,end,pitch,amplitude,onset}]  (초 단위, mono 의 처음이 0초)
 *   Mp3Listen.listen(mono22k, onProgress) → 모델 출력 { note, onset }   ·   Mp3Listen.to22k(mono, sr)
 * 모델(Basic Pitch): 그 쪽에 #bpModel·#bpWeights 가 들어 있으면(2번) 그것을, 없으면 mp3-model/ 폴더의 파일을 받아 쓴다. tf.js 가 없으면 CDN 에서 받는다 */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const VERSION = '1.2.0';   // 1.2.0: 소리 크기(levels)·꼬리표(tag)·거르기(sift), 공부 기록 v2
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.slice(0, s.lastIndexOf('/') + 1) : ''; } catch (e) { return ''; } })();
  let modelP = null;
  const loadScript = u => new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = () => res(); s.onerror = () => rej(new Error('불러오지 못했어요: ' + u)); document.head.appendChild(s); });
  function b64ToBuf(b64) { const bin = atob(String(b64).replace(/\s+/g, '')), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out.buffer; }
  async function parts() {
    const a = document.getElementById('bpModel'), b = document.getElementById('bpWeights');
    if (a && b) return { json: JSON.parse(a.textContent), w: b64ToBuf(b.textContent) };
    const rj = await fetch(BASE + 'mp3-model/bp-model.json'), rw = await fetch(BASE + 'mp3-model/bp-weights.b64.txt');
    if (!rj.ok || !rw.ok) throw new Error('음 검출 모델을 받지 못했어요. 인터넷 연결을 확인해 주세요.');
    return { json: await rj.json(), w: b64ToBuf(await rw.text()) };
  }
  function getModel() {
    if (modelP) return modelP;
    modelP = (async () => {
      if (!root.tf) await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
      const tf = root.tf; if (!tf) throw new Error('음 검출 라이브러리를 불러오지 못했어요.');
      try { await tf.setBackend('webgl'); } catch (e) { await tf.setBackend('cpu'); }
      await tf.ready();
      const p = await parts(), json = p.json;
      return tf.loadGraphModel(tf.io.fromMemory({ modelTopology: json.modelTopology, format: json.format, generatedBy: json.generatedBy, convertedBy: json.convertedBy, signature: json.signature, weightSpecs: json.weightsManifest[0].weights, weightData: p.w }));
    })();
    modelP.catch(() => { modelP = null; });
    return modelP;
  }
  async function listen(audio, onProgress) {
    const M = root.Mp3Tab, tf = (await getModel(), root.tf), model = await getModel(), wins = M.windowAudio(audio), out = { note: [], onset: [] };
    for (let i = 0; i < wins.length; i++) {
      const res = tf.tidy(() => model.execute(tf.tensor3d(wins[i], [1, M.AUDIO_N_SAMPLES, 1]), ['Identity_1', 'Identity_2']));
      out.note.push(await res[0].data()); out.onset.push(await res[1].data()); res.forEach(t => t.dispose());
      if (onProgress) onProgress((i + 1) / wins.length);
      if (i % 4 === 3) await new Promise(r => setTimeout(r, 0));
    }
    return { note: M.unwrap(out.note, 88, audio.length), onset: M.unwrap(out.onset, 88, audio.length) };
  }
  /* 아무 표본율의 모노 소리 → 22050Hz (상자 평균으로 거른 뒤 솎기), 가장 큰 소리가 1 에 가깝게 */
  function to22k(mono, sr) {
    const R = 22050, r = sr / R, n = Math.floor(mono.length / r), out = new Float32Array(n), w = Math.max(1, Math.round(r));
    if (Math.abs(r - 1) < 1e-6) out.set(mono.subarray(0, n));
    else for (let i = 0; i < n; i++) { const c = i * r, a = Math.max(0, Math.floor(c - w / 2)), b = Math.min(mono.length, a + w); let s = 0; for (let k = a; k < b; k++) s += mono[k]; out[i] = s / Math.max(1, b - a); }
    let peak = 0; for (let i = 0; i < n; i++) { const v = Math.abs(out[i]); if (v > peak) peak = v; }
    if (peak > 0) for (let i = 0; i < n; i++) out[i] /= peak * 1.05;
    return out;
  }
  async function notes(mono, sr, opt) {
    opt = opt || {}; const an = await listen(to22k(mono, sr), opt.onProgress);
    return root.Mp3Tab.decodeNotes(an, { minPitch: opt.minPitch == null ? 21 : opt.minPitch, maxPitch: opt.maxPitch == null ? 108 : opt.maxPitch });
  }
  /* 소리 크기 재기 (1.2.0, 2026-12-06 수호: 「그 음원의 어느 정도 볼륨이 정말 맞는 음표인지가 가장 중요한 포인트 — 컴퓨터는 사람이 못 듣는 소리도 듣더라」).
     levels(mono, sr) → { ref, at(초) } : 0.02초마다의 세기(dB)와, 그 곡에서 「큰 소리」의 기준(ref = 위에서 5% 자리). at(t) = 그 시각부터 0.1초 동안 가장 큰 세기 − ref (0 = 그 곡의 큰 소리, −30 = 아주 약함).
     곡마다 녹음 크기가 달라도 같은 눈금으로 볼 수 있다 */
  function levels(mono, sr) {
    const hop = Math.max(1, Math.round(sr * 0.02)), n = Math.floor(mono.length / hop), db = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; const o = i * hop; for (let k = 0; k < hop; k++) { const v = mono[o + k]; s += v * v; } db[i] = 10 * Math.log10(s / hop + 1e-12); }
    const srt = Array.from(db).sort((a, b) => a - b), ref = srt[Math.floor(n * 0.95)] || 0;
    return { ref, at: t => { const i0 = Math.max(0, Math.floor(t / 0.02)), i1 = Math.min(n - 1, i0 + 5); let m = -200; for (let i = i0; i <= i1; i++) if (db[i] > m) m = db[i]; return m - ref; } };
  }
  const LV_BINS = 16, LV_LO = -45, LV_STEP = 3;   // 세기 칸: −45dB 부터 3dB 씩 16칸 (맨 위 칸 = 0dB 이상)
  const lvBin = lv => Math.max(0, Math.min(LV_BINS - 1, Math.floor((lv - LV_LO) / LV_STEP)));
  const band = p => p < 45 ? 0 : p < 57 ? 1 : 2;   // 음 높이 구간: 낮은 음 / 가운데 / 높은 음 (기준을 따로 배운다)
  /* 음마다 꼬리표 달기: lv(세기) · bd(높이 구간) · hm(같은 순간에 한 옥타브·옥타브+5도·두 옥타브 아래에 더 센 음이 있다 = 배음일 가능성) */
  function tag(events, LV, t0) {
    events.forEach(e => { e.lv = LV.at((t0 || 0) + e.start); e.bd = band(e.pitch); });
    events.forEach(e => { e.hm = events.some(o => o !== e && Math.abs(o.start - e.start) <= 0.06 && (e.pitch - o.pitch === 12 || e.pitch - o.pitch === 19 || e.pitch - o.pitch === 24) && (o.amplitude || 0) >= (e.amplitude || 0) * 0.8); });
    return events;
  }
  /* 쉬는 동안 공부한 값 (1번 뷰어가 「싱크 완료」 곡으로 엔진이 읽은 음과 악보의 음을 견줘 쌓음 — localStorage 'sooho.engineLearn.v2', 1번·2번이 같이 씀).
     learned('bass') → { songs, notes, hitRate, dt(초), lvMin[3](높이 구간마다: 이 세기(dB)보다 약한 음은 지어낸 음일 때가 훨씬 많음 → 버림), actMin(모델 확신도 기준), harm(배음 꼬리표가 붙은 음을 버릴지), oct }
     곡 2개·음 150개보다 적으면 아직 믿지 않고 「아무것도 안 버림」 */
  function learned(stem) {
    const z = { songs: 0, notes: 0, hitRate: 0, dt: 0, lvMin: [-99, -99, -99], actMin: 0, harm: false, oct: 0 };
    try { const all = JSON.parse(localStorage.getItem('sooho.engineLearn.v2') || '{}') || {}, A = all[stem]; if (!A || !(A.n > 0)) return z;
      z.songs = A.songs || 0; z.notes = A.n; z.hitRate = A.hit / A.n; if (z.songs < 2 || A.n < 150) return z;
      if (A.hit > 30) z.dt = Math.max(-0.1, Math.min(0.1, A.dt / A.hit));
      /* 아래 칸부터 쌓아 올려서 「지어낸 음이 맞은 음의 두 배가 넘는」 동안은 버리는 쪽으로 */
      for (let b = 0; b < 3; b++) { const H = A.hl[b], X = A.xl[b]; let h = 0, x = 0, cut = -1; for (let i = 0; i < LV_BINS - 2; i++) { h += H[i] || 0; x += X[i] || 0; if (x > h * 2 && x >= 8) cut = i; } if (cut >= 0) z.lvMin[b] = LV_LO + (cut + 1) * LV_STEP; }
      { let h = 0, x = 0, cut = -1; for (let i = 0; i < 14; i++) { h += A.ah[i] || 0; x += A.ax[i] || 0; if (x > h * 2 && x >= 8) cut = i; } if (cut >= 0) z.actMin = (cut + 1) / 20; }
      z.harm = (A.harmX || 0) >= 10 && (A.harmX || 0) > (A.harmH || 0) * 3;
      if (A.up > A.hit * 1.5 && A.up > 40) z.oct = 12; else if (A.down > A.hit * 1.5 && A.down > 40) z.oct = -12;
    } catch (e2) { /* 무시 */ }
    /* Claude 의 지시(1번 뷰어가 프로그램 기록 engineRules/bass 를 읽어 기기에 적어 둔 것 — gpv.engineRules): 세기·확신도의 바닥값 (2026-12-07) */
    try { const R = JSON.parse(localStorage.getItem('gpv.engineRules') || 'null'); if (R && (!R.stem || R.stem === stem)) { if (typeof R.lvMin === 'number') z.lvMin = z.lvMin.map(v => Math.max(v, R.lvMin)); if (typeof R.actMin === 'number') z.actMin = Math.max(z.actMin, R.actMin); if (!z.dt && typeof R.dt === 'number') z.dt = Math.max(-0.1, Math.min(0.1, R.dt)); z.rules = R.v || 1; } } catch (e3) { /* 무시 */ }
    return z;
  }
  /* 공부한 기준으로 거르기 (꼬리표를 단 음들) */
  function sift(events, L) { return events.filter(e => e.lv >= L.lvMin[e.bd] && (e.amplitude || 0) >= L.actMin && !(L.harm && e.hm)); }
  root.Mp3Listen = { VERSION, getModel, listen, to22k, notes, learned, levels, tag, sift, lvBin, LV_BINS };
})(typeof window !== 'undefined' ? window : globalThis);
