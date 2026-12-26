/* 수호의 프로그램 리스트 — 줄기 재생기 (AudioWorklet)
 * 나눠 둔 네 줄기(보컬·베이스·드럼·그 외)를 크기대로 섞어 재생하면서, 빠르기와 키(음높이)를 따로 바꾼다.
 *   빠르기: 음높이는 그대로 두고 50~150% (느리게 연습)
 *   키:     빠르기는 그대로 두고 반음 단위로 (노래방에서 내 목소리에 맞추기). 드럼은 음높이가 없으므로 키를 바꿔도 그대로 둔다 → 드럼 소리가 뭉개지지 않는다.
 * 방법(WSOLA): 소리를 1/20초쯤의 조각으로 잘라, 앞 조각과 가장 자연스럽게 이어지는 자리를 찾아(파형 닮음) 반씩 겹쳐 붙인다.
 * 빠르기 100%·키 0 이면 아무 처리 없이 원래 소리를 그대로 낸다.
 * 화면 쪽과 주고받는 말:
 *   → { type:'load', stems:{ vocals:Int16Array, … } (좌우 번갈아), sr }   { type:'play', pos? }  { type:'pause' }  { type:'seek', pos }
 *     { type:'gains', g:{vocals:1,…} }  { type:'tempo', v }  { type:'pitch', semis, keepDrums }  { type:'loop', a, b }  { type:'master', v }
 *   ← { type:'pos', pos(초), playing }  { type:'ended' }
 * 시험(node)에서는 StemStretch 만 꺼내 쓴다. */
(function (g) {
  'use strict';
  const N = 2048, H = N / 2, SEEK = 640, CMP = 512, CSTEP = 4;
  const WIN = new Float32Array(N); for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / N);

  /* 줄기 묶음 하나를 늘이고 줄이는 장치. src: { len(표본 수), data:[Int16Array…], gain:[…] } — 섞은 소리를 그 자리에서 읽는다 */
  class StemStretch {
    constructor() { this.data = []; this.gain = []; this.len = 0; this.prev = null; this.tailL = new Float32Array(H); this.tailR = new Float32Array(H); this.gL = new Float32Array(N); this.gR = new Float32Array(N); this.cmpT = new Float32Array(CMP / CSTEP); this.pitch = 1; }
    reset() { this.prev = null; this.tailL.fill(0); this.tailR.fill(0); }
    // 자리 p(소수)의 한쪽 소리(섞은 것, 모노) — 닮음 비교용
    mono(p) {
      const i = Math.floor(p); if (i < 0 || i + 1 >= this.len) return 0; const f = p - i; let v = 0;
      for (let k = 0; k < this.data.length; k++) { const gk = this.gain[k]; if (!gk) continue; const d = this.data[k], a = d[i * 2] + d[i * 2 + 1], b = d[i * 2 + 2] + d[i * 2 + 3]; v += gk * (a + (b - a) * f); }
      return v;
    }
    // s 에서 시작해 step 간격으로 n 개를 outL/outR 에 읽는다(섞기 + 사이값 채우기)
    read(s, step, n, outL, outR) {
      outL.fill(0, 0, n); outR.fill(0, 0, n);
      for (let k = 0; k < this.data.length; k++) {
        const gk = this.gain[k] / 32768; if (!gk) continue; const d = this.data[k], len = this.len;
        if (step === 1 && Number.isInteger(s)) { for (let j = 0; j < n; j++) { const i = s + j; if (i < 0 || i >= len) continue; outL[j] += gk * d[i * 2]; outR[j] += gk * d[i * 2 + 1]; } continue; }
        for (let j = 0; j < n; j++) { const p = s + j * step, i = Math.floor(p); if (i < 0 || i + 1 >= len) continue; const f = p - i, o = i * 2; outL[j] += gk * (d[o] + (d[o + 2] - d[o]) * f); outR[j] += gk * (d[o + 1] + (d[o + 3] - d[o + 1]) * f); }
      }
    }
    /* 다음 조각을 만들어 H 개의 소리를 outL/outR[off…] 에 「더한다」. nominal = 이 조각이 놓일 원래 자리(표본, 소수) */
    grain(nominal, outL, outR, off) {
      const p = this.pitch; let s = nominal;
      if (this.prev != null) {
        const want = this.prev + H * p;   // 앞 조각이 자연스럽게 이어졌다면 여기서 시작했을 것
        if (Math.abs(want - nominal) > 0.5) {
          // 앞 조각의 자연스러운 다음 부분(want…)과 가장 닮은 곳을 nominal ± SEEK 에서 찾는다
          const T = this.cmpT, M = T.length; let te = 0; for (let j = 0; j < M; j++) { T[j] = this.mono(want + j * CSTEP * p); te += T[j] * T[j]; }
          if (te > 1e-3) {
            const score = d => { let c = 0, e = 0; for (let j = 0; j < M; j++) { const v = this.mono(nominal + d + j * CSTEP * p); c += v * T[j]; e += v * v; } return c / Math.sqrt(e * te + 1e-9); };
            let best = 0, bs = -2; for (let d = -SEEK; d <= SEEK; d += 16) { const sc = score(d); if (sc > bs) { bs = sc; best = d; } }
            const b0 = best; for (let d = b0 - 15; d <= b0 + 15; d++) { const sc = score(d); if (sc > bs) { bs = sc; best = d; } }
            s = nominal + best;
          }
        } else s = want;
      }
      this.read(s, p, N, this.gL, this.gR); this.prev = s;
      for (let j = 0; j < H; j++) { outL[off + j] += this.tailL[j] + this.gL[j] * WIN[j]; outR[off + j] += this.tailR[j] + this.gR[j] * WIN[j]; this.tailL[j] = this.gL[j + H] * WIN[j + H]; this.tailR[j] = this.gR[j + H] * WIN[j + H]; }
    }
  }

  /* 네 줄기를 두 묶음(음높이 있는 것 / 드럼)으로 나눠 같은 빠르기로 내보내는 재생기. render(outL, outR, n) 이 n 개를 채운다 */
  class StemMixer {
    constructor() { this.A = new StemStretch(); this.B = new StemStretch(); this.names = []; this.len = 0; this.pos = 0; this.tempo = 1; this.semis = 0; this.keepDrums = true; this.gains = {}; this.bufL = new Float32Array(H); this.bufR = new Float32Array(H); this.have = 0; this.at = 0; this.loop = null; this.master = 1; this.plain = true; this.fade = 0; }
    load(stems) {
      this.stems = stems; this.names = Object.keys(stems); this.len = 0; this.names.forEach(n => { this.len = Math.max(this.len, stems[n].length >> 1); });
      this.pos = 0; this.have = 0; this.at = 0; this.setup();
    }
    setup() {
      const p = Math.pow(2, this.semis / 12), split = this.keepDrums && this.semis !== 0 && this.stems && this.stems.drums;
      const mk = (S, list, pitch) => { S.data = list.map(n => this.stems[n]); S.gain = list.map(n => (this.gains[n] == null ? 1 : +this.gains[n])); S.len = this.len; S.pitch = pitch; };
      if (!this.stems) return;
      if (split) { mk(this.A, this.names.filter(n => n !== 'drums'), p); mk(this.B, ['drums'], 1); } else { mk(this.A, this.names, p); mk(this.B, [], 1); }
      const plain = this.tempo === 1 && this.semis === 0;
      if (plain !== this.plain) { this.plain = plain; this.pos = Math.round(this.pos); this.A.reset(); this.B.reset(); this.have = 0; this.at = 0; this.fade = 256; }
    }
    setGains(gm) { this.gains = gm || {}; const set = S => { S.gain = S.data.map(d => { const n = this.names.find(k => this.stems[k] === d); return this.gains[n] == null ? 1 : +this.gains[n]; }); }; set(this.A); set(this.B); }
    seek(t) { this.pos = Math.max(0, Math.min(this.len, Math.round(t))); this.A.reset(); this.B.reset(); this.have = 0; this.at = 0; this.fade = 256; }
    // n 개를 채우고, 끝에 닿았으면 false
    render(outL, outR, n) {
      let i = 0, alive = true;
      while (i < n) {
        if (this.loop && this.pos >= this.loop[1]) this.seek(this.loop[0]);
        if (this.pos >= this.len) { alive = false; break; }
        if (this.plain) {   // 아무 처리 없이 그대로
          const m = Math.min(n - i, this.len - this.pos, this.loop ? Math.max(1, this.loop[1] - this.pos) : n);
          this.A.read(this.pos, 1, m, this.bufL.length >= m ? this.bufL : (this.bufL = new Float32Array(m)), this.bufR.length >= m ? this.bufR : (this.bufR = new Float32Array(m)));
          for (let j = 0; j < m; j++) { outL[i + j] = this.bufL[j]; outR[i + j] = this.bufR[j]; }
          i += m; this.pos += m; continue;
        }
        if (this.at >= this.have) {   // 다음 조각 한 마디(H 개) 만들기
          if (this.bufL.length < H) { this.bufL = new Float32Array(H); this.bufR = new Float32Array(H); }
          this.bufL.fill(0, 0, H); this.bufR.fill(0, 0, H);
          this.A.grain(this.pos, this.bufL, this.bufR, 0); if (this.B.data.length) this.B.grain(this.pos, this.bufL, this.bufR, 0);
          this.pos += H * this.tempo; this.have = H; this.at = 0;
        }
        const m = Math.min(n - i, this.have - this.at);
        for (let j = 0; j < m; j++) { outL[i + j] = this.bufL[this.at + j]; outR[i + j] = this.bufR[this.at + j]; }
        i += m; this.at += m;
      }
      for (; i < n; i++) { outL[i] = 0; outR[i] = 0; }
      // 넘치는 소리는 부드럽게 누르고(0.85 아래는 그대로), 자리를 옮긴 직후에는 아주 짧게 키워 들어온다(딱 소리 방지)
      const T = 0.85, mg = this.master;
      for (let j = 0; j < n; j++) {
        let f = 1; if (this.fade > 0) { f = 1 - this.fade / 256; this.fade--; }
        let l = outL[j] * f, r = outR[j] * f; const al = l < 0 ? -l : l, ar = r < 0 ? -r : r;
        if (al > T) l = (l < 0 ? -1 : 1) * (T + (1 - T) * Math.tanh((al - T) / (1 - T))); if (ar > T) r = (r < 0 ? -1 : 1) * (T + (1 - T) * Math.tanh((ar - T) / (1 - T)));
        outL[j] = l * mg; outR[j] = r * mg;
      }
      return alive;
    }
  }

  if (typeof registerProcessor === 'function' && typeof AudioWorkletProcessor !== 'undefined') {
    class StemPlayer extends AudioWorkletProcessor {
      constructor() {
        super(); this.mx = new StemMixer(); this.playing = false; this.tick = 0; this.sr = 44100;
        this.ep = 0;
        this.port.onmessage = e => { const m = e.data || {}, mx = this.mx; if (m.ep != null) this.ep = m.ep;   // 화면 쪽 동작 번호: 오래된 알림을 화면이 버릴 수 있게
          if (m.type === 'load') { this.sr = m.sr || 44100; mx.load(m.stems); this.playing = false; this.say(); }
          else if (m.type === 'play') { if (m.pos != null) mx.seek(m.pos * this.sr); else if (mx.pos >= mx.len) mx.seek(0); this.playing = true; }
          else if (m.type === 'pause') { this.playing = false; this.say(); }
          else if (m.type === 'seek') { mx.seek(m.pos * this.sr); this.say(); }
          else if (m.type === 'gains') mx.setGains(m.g);
          else if (m.type === 'tempo') { mx.tempo = Math.max(0.25, Math.min(2, +m.v || 1)); mx.setup(); }
          else if (m.type === 'pitch') { mx.semis = Math.max(-12, Math.min(12, Math.round(+m.semis || 0))); mx.keepDrums = m.keepDrums !== false; mx.A.reset(); mx.B.reset(); mx.have = 0; mx.at = 0; mx.fade = 256; mx.setup(); }
          else if (m.type === 'loop') mx.loop = (m.a != null && m.b != null && m.b > m.a) ? [Math.round(m.a * this.sr), Math.round(m.b * this.sr)] : null;
          else if (m.type === 'master') mx.master = Math.max(0, Math.min(2, +m.v));
          else if (m.type === 'unload') { mx.stems = null; mx.names = []; mx.len = 0; mx.A.data = []; mx.B.data = []; this.playing = false; }
        };
      }
      say(ended) { this.port.postMessage({ type: ended ? 'ended' : 'pos', pos: this.mx.pos / this.sr, playing: this.playing, ep: this.ep }); }
      process(inputs, outputs) {
        const out = outputs[0], L = out[0], R = out[1] || out[0];
        if (!this.playing || !this.mx.stems) { L.fill(0); if (R !== L) R.fill(0); return true; }
        const alive = this.mx.render(L, R, L.length);
        if (!alive) { this.playing = false; this.say(true); }
        else if ((this.tick += L.length) >= 2048) { this.tick = 0; this.say(); }
        return true;
      }
    }
    registerProcessor('stem-player', StemPlayer);
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { StemStretch, StemMixer, H, N };
  else if (typeof window !== 'undefined') window.StemPlay = { StemStretch, StemMixer, H, N };   // 화면 쪽: 소리 파일로 저장할 때·일꾼을 못 쓸 때
  else g.StemPlay = { StemStretch, StemMixer, H, N };   // 소리 일꾼 안: 5번 수호 뮤직의 재생기(music5-play.js)가 이어 쓴다
})(typeof globalThis !== 'undefined' ? globalThis : this);
