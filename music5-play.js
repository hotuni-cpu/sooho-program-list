/* 수호의 프로그램 리스트 — 5번 수호 뮤직 재생기 (AudioWorklet)
 * 3번 음원 분리기의 재생기(stems-play.js: 섞기·빠르기·키)를 그대로 이어 쓰고 다음을 더한다. stems-play.js 를 먼저 올려야 한다.
 *   좌우(pan)      악기마다 −1(왼쪽) ~ 1(오른쪽). 한쪽을 줄이기만 하므로 소리가 원래보다 커지지 않는다
 *   메트로놈       노래의 박 시각에 맞춰 딱 소리. 빠르기를 바꾸거나 반복해도 같은 자리에서 난다
 *   카운트         재생을 누르면 한 마디를 세고 시작한다(반복할 때는 세지 않는다)
 *   정확한 반복    빠르기를 바꾼 때에도 구간 끝까지 다 들려주고 돌아간다
 * 받는 말: load{stems,sr} play{pos,count:{n,gap,first}} pause seek{pos} gains{g} pans{p} tempo{v} pitch{semis,keepDrums} loop{a,b} master{v} clicks{t,strong} metro{on,v,pan} unload
 * 보내는 말: pos{pos,playing} · count{left} · ended — 모두 ep(화면 쪽 동작 번호)를 붙인다 */
(function (g) {
  'use strict';
  const BASE = typeof module !== 'undefined' && module.exports ? require('./stems-play.js') : g.StemPlay;
  const { StemStretch, StemMixer } = BASE;

  class PanStretch extends StemStretch {
    read(s, step, n, outL, outR) {
      if (!this.pan || !this.pan.some(Boolean)) return super.read(s, step, n, outL, outR);
      outL.fill(0, 0, n); outR.fill(0, 0, n);
      for (let k = 0; k < this.data.length; k++) {
        const g0 = this.gain[k] / 32768, p = this.pan[k] || 0; if (!g0) continue;
        const gl = g0 * (p > 0 ? 1 - p : 1), gr = g0 * (p < 0 ? 1 + p : 1), d = this.data[k];
        for (let j = 0; j < n; j++) { const q = s + j * step, i = Math.floor(q); if (i < 0 || i + 1 >= this.len) continue; const f = q - i, o = i * 2; outL[j] += gl * (d[o] + (d[o + 2] - d[o]) * f); outR[j] += gr * (d[o + 1] + (d[o + 3] - d[o + 1]) * f); }
      }
    }
  }

  class Player {
    constructor() {
      const mx = this.mx = new StemMixer(); mx.A = new PanStretch(); mx.B = new PanStretch();
      this.sr = 44100; this.pans = {}; this.loop = null; this.playing = false; this.count = null;
      this.clicks = new Float64Array(0); this.strong = new Uint8Array(0); this.metro = { on: false, v: 0.7, pan: 0, kind: 'click', accent: true }; this.next = 0; this.tones = [];
    }
    // 지금 귀에 들리는 자리(표본). 조각째 만들어 두고 쓰므로 남은 만큼 뺀다
    at() { const m = this.mx; return m.plain ? m.pos : m.pos - (m.have - m.at) * m.tempo; }
    panned() { for (const S of [this.mx.A, this.mx.B]) S.pan = S.data.map(d => +this.pans[this.mx.names.find(k => this.mx.stems[k] === d)] || 0); }
    seek(p) { this.mx.seek(p); this.aim(this.mx.pos); }
    aim(p) { let a = 0, b = this.clicks.length; while (a < b) { const m = (a + b) >> 1; if (this.clicks[m] * this.sr < p - 1) a = m + 1; else b = m; } this.next = a; }
    tone(off, strong) { strong = strong && this.metro.accent; this.tones.push({ i: -off, f: strong ? 1760 : 1175, v: strong ? 1 : 0.7 }); }
    handle(m) {
      const mx = this.mx;
      switch (m.type) {
        case 'load': this.sr = m.sr || 44100; mx.load(m.stems); this.panned(); this.playing = false; this.count = null; this.loop = null; this.aim(0); break;
        case 'play': {
          if (m.pos != null) this.seek(m.pos * this.sr);
          this.playing = true; const c = m.count;
          // 세는 소리의 마지막 간격이 노래의 박과 이어지게 첫 소리부터 거꾸로 놓는다
          this.count = c && c.n > 0 ? { n: c.n, gap: c.gap * this.sr, i: 0, k: 0, len: Math.max(0, c.n * c.gap - (c.first || 0)) * this.sr } : null; break; }
        case 'pause': this.playing = false; this.count = null; this.tones = []; break;
        case 'seek': this.seek(m.pos * this.sr); break;
        case 'gains': mx.setGains(m.g); break;
        case 'pans': this.pans = m.p || {}; if (mx.stems) this.panned(); break;
        case 'tempo': mx.tempo = Math.max(0.25, Math.min(2, +m.v || 1)); mx.setup(); if (mx.stems) this.panned(); break;
        case 'pitch': mx.semis = Math.max(-12, Math.min(12, Math.round(+m.semis || 0))); mx.keepDrums = m.keepDrums !== false; mx.A.reset(); mx.B.reset(); mx.have = 0; mx.at = 0; mx.fade = 256; mx.setup(); if (mx.stems) this.panned(); break;
        case 'loop': this.loop = m.a != null && m.b > m.a ? [Math.round(m.a * this.sr), Math.round(m.b * this.sr)] : null; break;
        case 'master': mx.master = Math.max(0, Math.min(1, +m.v)); break;
        case 'clicks': this.clicks = Float64Array.from(m.t); this.strong = Uint8Array.from(m.strong); this.aim(this.at()); break;
        case 'metro': Object.assign(this.metro, { on: !!m.on, v: Math.max(0, Math.min(1, +m.v)), pan: +m.pan || 0, kind: m.kind || 'click', accent: m.accent !== false }); break;
        case 'unload': mx.stems = null; mx.names = []; mx.len = 0; mx.A.data = []; mx.B.data = []; this.playing = false; this.count = null; break;
      }
    }
    // 노래 m 표본을 만들고, 그동안 지나간 박에 딱 소리를 건다
    song(L, R, off, m) {
      // 늘이고 줄인 소리는 조각을 겹치는 만큼 타격이 조금 일찍(느릴 때)·늦게(빠를 때) 들린다 → 딱 소리도 그만큼 옮긴다
      const lead = this.mx.plain ? 0 : BASE.H * (1 - this.mx.tempo), end = this.loop ? this.loop[1] : Infinity;
      const a = this.at() + lead, alive = this.mx.render(L.subarray(off, off + m), R.subarray(off, off + m), m), b = this.at() + lead;
      while (this.next < this.clicks.length) { const t = this.clicks[this.next] * this.sr; if (t >= b || t >= end - 1) break; if (this.metro.on) this.tone(off + Math.max(0, Math.round((t - a) / this.mx.tempo)), this.strong[this.next]); this.next++; }
      return alive;
    }
    // 한 덩어리 채우기 → false 면 곡이 끝남. 숫자를 세는 중이면 셀 때마다 onCount(남은 수)
    render(L, R, onCount) {
      const n = L.length; let i = 0, alive = true;
      L.fill(0); R.fill(0);
      while (i < n && this.count) {
        const c = this.count, m = Math.min(n - i, Math.round(c.len) - c.i);
        while (c.k < c.n && Math.round(c.k * c.gap) < c.i + m) { this.tone(i + Math.max(0, Math.round(c.k * c.gap) - c.i), c.k === 0); if (onCount) onCount(c.n - c.k); c.k++; }
        c.i += m; i += m; if (c.i >= Math.round(c.len)) this.count = null;
      }
      while (i < n && alive) {
        let m = n - i;
        if (this.loop) { const left = (this.loop[1] - this.at()) / this.mx.tempo; if (left <= 0.5) { this.seek(this.loop[0]); continue; } m = Math.max(1, Math.min(m, Math.ceil(left))); }
        alive = this.song(L, R, i, m); i += m;
      }
      this.ring(L, R); return alive;
    }
    // 메트로놈 소리 네 가지: 딱(기본) · 나무 · 삐 · 카우벨. f 는 센 박과 여린 박의 높이
    wave(f, t) {
      const k = this.metro.kind, w = 2 * Math.PI * t;
      if (k === 'wood') return (Math.sin(w * f * 0.62) + 0.5 * Math.sin(w * f * 1.55) * Math.exp(-t / 0.004)) * Math.exp(-t / 0.013) * 0.85;
      if (k === 'beep') return Math.sin(w * f * 0.8) * Math.min(1, t / 0.001, Math.max(0, 0.045 - t) / 0.008) * 0.6;
      if (k === 'bell') return (Math.sign(Math.sin(w * f * 0.36)) + Math.sign(Math.sin(w * f * 0.54))) * 0.28 * Math.exp(-t / 0.014);
      return Math.sin(w * f) * Math.exp(-t / 0.009);
    }
    ring(L, R) {
      const n = L.length, len = this.sr * 0.05, v = this.metro.v * 0.5, vl = v * (this.metro.pan > 0 ? 1 - this.metro.pan : 1), vr = v * (this.metro.pan < 0 ? 1 + this.metro.pan : 1);
      for (const t of this.tones) { for (let j = 0; j < n; j++, t.i++) { if (t.i < 0 || t.i >= len) continue; const s = this.wave(t.f, t.i / this.sr) * t.v; L[j] = Math.max(-1, Math.min(1, L[j] + s * vl)); R[j] = Math.max(-1, Math.min(1, R[j] + s * vr)); } }
      this.tones = this.tones.filter(t => t.i < len);
    }
  }

  if (typeof registerProcessor === 'function' && typeof AudioWorkletProcessor !== 'undefined') {
    registerProcessor('music5-player', class extends AudioWorkletProcessor {
      constructor() {
        super(); this.p = new Player(); this.ep = 0; this.tick = 0;
        this.port.onmessage = e => { const m = e.data || {}; if (m.ep != null) this.ep = m.ep; this.p.handle(m); if (/^(load|pause|seek)$/.test(m.type)) this.say('pos'); };
      }
      say(type, x) { this.port.postMessage(Object.assign({ type, pos: this.p.at() / this.p.sr, playing: this.p.playing, ep: this.ep }, x)); }
      process(inputs, outputs) {
        const L = outputs[0][0], R = outputs[0][1] || L, p = this.p;
        if (!p.playing || !p.mx.stems) { L.fill(0); R.fill(0); p.ring(L, R); return true; }
        if (!p.render(L, R, left => this.say('count', { left }))) { p.playing = false; this.say('ended'); }
        else if ((this.tick += L.length) >= 2048) { this.tick = 0; if (!p.count) this.say('pos'); }
        return true;
      }
    });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { Player };
  else g.Music5Player = Player;   // 화면 쪽: 소리 파일로 저장할 때
})(typeof globalThis !== 'undefined' ? globalThis : this);
