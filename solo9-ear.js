/* 9번 일렉 솔로 레슨 — 귀. 마이크 소리에서 「언제 어떤 음을 쳤는지」를 적는다.
   음 높이 재기는 8번 튜너(tuner.js)의 엔진을 그대로 쓴다. 소리를 키우거나 누르지 않는다(증폭·압축 없음). */
(function (root) {
  'use strict';
  function Ear(pitchOf, refine) { this.pitch = pitchOf; this.refine = refine; this.floor = 0.003; this.reset(); }
  Ear.prototype.reset = function () { this.notes = []; this.cur = null; this.cand = null; this.att = 0; this.last = 0; this.quiet = 0; this.rmsHist = []; this.level = 0; this.now = null; };
  /* buf: 최근 소리(4096칸 안팎), sr: 표본 빠르기, t: 지금 시각(초). 약 25ms 마다 부른다 */
  Ear.prototype.step = function (buf, sr, t) {
    var N = buf.length, S = Math.min(N, Math.round(sr * 0.021)), i, j, s, e = 0;
    for (i = N - S; i < N; i++) e += buf[i] * buf[i];
    var rms = Math.sqrt(e / S); this.level = rms;
    this.floor = rms < this.floor ? Math.max(rms, 0.0001) : this.floor + (rms - this.floor) * 0.0008;
    var gate = Math.max(0.0012, this.floor * 2.5), h = this.rmsHist, low = Infinity;
    for (i = 0; i < h.length; i++) if (h[i] < low) low = h[i];
    if (h.length > 2 && rms > gate * 1.5 && rms > low * 1.6 && t - this.last > 0.09 && !this.att) this.att = t;
    if (this.att && t - this.att > 0.3) this.att = 0;
    h.push(rms); if (h.length > 6) h.shift();
    var f = 0;
    if (rms > gate) {
      var D = Math.max(1, Math.round(sr / 12000)), n = Math.floor(N / D), x = this.x && this.x.length === n ? this.x : (this.x = new Float32Array(n));
      for (i = 0; i < n; i++) { s = 0; for (j = 0; j < D; j++) s += buf[i * D + j]; x[i] = s / D; }
      f = this.pitch(x, sr / D);
      if (f > 350 && D > 1) f = this.refine(buf, sr, f);
    }
    if (!f || f < 75 || f > 1400) {
      this.now = null; this.cand = null;
      if (++this.quiet >= 6 && this.cur) { this.cur.end = t - 0.15; this.cur = null; }
      return;
    }
    this.quiet = 0;
    var mf = 69 + 12 * Math.log(f / 440) / Math.LN2, m = Math.round(mf); this.now = { midi: m, cents: (mf - m) * 100 };
    if (this.cand && this.cand.m === m) this.cand.n++; else this.cand = { m: m, n: 1, t: t };
    if (this.cur && this.cur.midi === m) this.cur.end = t;
    if (this.cand.n < 3) return;
    var fresh = !this.cur || this.cur.midi !== m, again = !fresh && this.att && this.att > this.cur.start + 0.09;
    if (!fresh && !again) return;
    var start = this.att || Math.max(0, this.cand.t - 0.03), prev = this.notes[this.notes.length - 1];
    if (this.cur) this.cur.end = start;
    /* 줄을 짚거나 떼며 스친 아주 짧은 음은 새 음으로 세지 않는다 */
    if (prev && fresh && !this.att && start - prev.start < 0.12) this.notes.pop();
    this.cur = { midi: m, start: start, end: t }; this.notes.push(this.cur); this.last = start; this.att = 0;
  };
  root.SoloEar = Ear; if (typeof module !== 'undefined') module.exports = Ear;
})(typeof window !== 'undefined' ? window : globalThis);
