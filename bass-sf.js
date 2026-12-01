/* 수호의 프로그램 리스트 — 클린 베이스 음색 (직접 만든 소리 묶음)
 * 2026-12-01 수호: 「베이스 음원 좀 더 넣어줘, 드라이브 계열 말고 어쿠스틱 클린 톤이 부족해」.
 * 들어 있는 기본 소리 묶음(GM, 1MB)에는 베이스가 8가지뿐이라, 줄을 튕기는 소리를 계산으로 만들어(Karplus-Strong 줄 모형 + 몸통 울림, 배음 합성)
 * 작은 SoundFont(SF2)를 그 자리에서 만들어 alphaTab 에 덧붙인다(api.loadSoundFont(bytes, true)). 파일을 받지 않는다.
 * 소리는 뱅크 5 의 프로그램 32~37 에 둔다(기본 GM 베이스 32~39 와 겹치지 않게 뱅크만 다르게).
 *   window.BassSF.bytes() → Uint8Array(SF2)   window.BassSF.list → [{ bank, program, name }] */
(function (root) {
  'use strict';
  var SR = 22050, BANK = 5, LEN = 4.0;
  var ROOTS = [31, 43];   // 낮은 줄용(G1) · 높은 줄용(G2) 두 번 녹음 → 늘이는 폭을 줄여 소리가 덜 뭉개짐
  var LIST = [
    { program: 32, key: 'acoustic', name: '어쿠스틱 베이스 기타 (클린)' },
    { program: 33, key: 'upright', name: '업라이트 베이스 (콘트라베이스 손가락)' },
    { program: 34, key: 'warm', name: '클린 핑거 (따뜻한)' },
    { program: 35, key: 'bright', name: '클린 피크 (맑은)' },
    { program: 36, key: 'flat', name: '플랫와운드 (둥근 옛날 톤)' },
    { program: 37, key: 'mute', name: '클린 뮤트 (팜뮤트)' }
  ];
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; }; }
  function biquadBP(f, q) { var w = 2 * Math.PI * f / SR, a = Math.sin(w) / (2 * q), b0 = a, b2 = -a, a0 = 1 + a, a1 = -2 * Math.cos(w), a2 = 1 - a; return { b0: b0 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, x1: 0, x2: 0, y1: 0, y2: 0 }; }
  function bq(F, x) { var y = F.b0 * x + F.b2 * F.x2 - F.a1 * F.y1 - F.a2 * F.y2; F.x2 = F.x1; F.x1 = x; F.y2 = F.y1; F.y1 = y; return y; }
  /* 줄 모형: 지연선(길이 = 한 주기) 안을 흔들리는 소리가 돌며 조금씩 줄고 어두워진다.
     o.decay: 1초에 줄어드는 정도(dB/초, 낮은 음 기준), o.bright: 0~1 손실 필터의 밝기, o.pick: 0 손가락(부드러운 시작)~1 피크(날카로운), o.pos: 튕기는 자리(0~0.5) */
  function ks(midi, o, seed) {
    var f = 440 * Math.pow(2, (midi - 69) / 12), n = Math.round(SR * LEN), out = new Float32Array(n), r = rng(seed);
    var P = SR / f, N = Math.floor(P - 0.5), frac = P - 0.5 - N;   // 남는 소수 부분은 전대역통과(allpass) 로 맞춘다
    var C = (1 - frac) / (1 + frac), buf = new Float32Array(N), i, k;
    // 처음 흔들림: 잡음을 부드럽게 걸러(손가락) 또는 그대로(피크), 튕기는 자리만큼 빗살 걸러 배음 모양을 만든다
    var lp = 0, a = 0.15 + 0.8 * o.pick;
    for (i = 0; i < N; i++) { lp += a * (r() - lp); buf[i] = lp; }
    var pp = Math.max(1, Math.round(N * o.pos)), ex = new Float32Array(N);
    for (i = 0; i < N; i++) ex[i] = buf[i] - buf[(i + N - pp) % N];
    var m = 0; for (i = 0; i < N; i++) m += ex[i]; m /= N; for (i = 0; i < N; i++) ex[i] -= m;
    var mx = 0; for (i = 0; i < N; i++) if (Math.abs(ex[i]) > mx) mx = Math.abs(ex[i]); for (i = 0; i < N; i++) buf[i] = ex[i] / (mx || 1);
    // 한 바퀴마다 곱할 값: decay dB/초 → 주기당 (높은 음일수록 빨리 줄도록 조금 더)
    var dbPerSec = o.decay * Math.pow(f / 55, 0.35), g = Math.pow(10, -dbPerSec / 20 / f);
    var b = 0.5 + 0.48 * o.bright, apx = 0, apy = 0, prev = 0, idx = 0;
    for (k = 0; k < n; k++) {
      var x = buf[idx];
      var y = g * (b * x + (1 - b) * prev); prev = x;         // 손실(어두워짐)
      var z = C * (y - apy) + apx; apx = y; apy = z;          // 소수 지연 맞추기 (1차 allpass)
      buf[idx] = z; out[k] = x; idx = (idx + 1) % N;
    }
    return out;
  }
  /* 배음 합성: 기본음 + 배음마다 크기와 줄어드는 빠르기를 정한다 (전기 베이스 픽업 소리처럼 고른 소리) */
  function additive(midi, o) {
    var f = 440 * Math.pow(2, (midi - 69) / 12), n = Math.round(SR * LEN), out = new Float32Array(n);
    for (var h = 1; h <= o.amps.length; h++) {
      var fh = f * h * (1 + 0.0004 * h * h); if (fh > SR * 0.45) break;
      var A = o.amps[h - 1], d = o.decay * (1 + o.tilt * (h - 1)), w = 2 * Math.PI * fh / SR, ph = h * 0.7;
      for (var k = 0; k < n; k++) out[k] += A * Math.sin(w * k + ph) * Math.pow(10, -d * k / SR / 20);
    }
    return out;
  }
  function make(key, midi) {
    var o, s, i, n;
    if (key === 'acoustic') s = ks(midi, { decay: 7, bright: 0.55, pick: 0.35, pos: 0.18 }, midi * 7 + 1);
    else if (key === 'upright') s = ks(midi, { decay: 14, bright: 0.25, pick: 0.05, pos: 0.3 }, midi * 7 + 2);
    else if (key === 'bright') s = ks(midi, { decay: 6, bright: 0.85, pick: 0.95, pos: 0.12 }, midi * 7 + 3);
    else if (key === 'mute') s = ks(midi, { decay: 34, bright: 0.2, pick: 0.3, pos: 0.25 }, midi * 7 + 4);
    else if (key === 'warm') s = additive(midi, { amps: [1, 0.55, 0.32, 0.2, 0.12, 0.07, 0.04, 0.02], decay: 6, tilt: 0.35 });
    else s = additive(midi, { amps: [1, 0.3, 0.12, 0.05, 0.02], decay: 9, tilt: 0.9 });   // flat
    n = s.length;
    // 몸통 울림(어쿠스틱·업라이트): 나무통이 울리는 낮은 봉우리 두 개를 살짝 섞는다
    if (key === 'acoustic' || key === 'upright') {
      var B1 = biquadBP(key === 'upright' ? 95 : 120, 3), B2 = biquadBP(key === 'upright' ? 210 : 260, 4), mixb = key === 'upright' ? 0.9 : 0.6;
      for (i = 0; i < n; i++) s[i] = s[i] + mixb * (bq(B1, s[i]) + 0.6 * bq(B2, s[i]));
    }
    // 시작(어택): 손가락은 5ms, 피크는 1ms 동안 올라오고, 끝 0.3초는 0 으로 접는다
    var att = Math.round(SR * (key === 'bright' ? 0.001 : key === 'warm' || key === 'flat' ? 0.006 : 0.003));
    for (i = 0; i < att && i < n; i++) s[i] *= i / att;
    var fade = Math.round(SR * 0.3); for (i = 0; i < fade; i++) s[n - 1 - i] *= i / fade;
    var mx = 0; for (i = 0; i < n; i++) if (Math.abs(s[i]) > mx) mx = Math.abs(s[i]);
    var pcm = new Int16Array(n), k2 = 0.82 * 32767 / (mx || 1); for (i = 0; i < n; i++) pcm[i] = Math.round(s[i] * k2);
    return pcm;
  }
  // 실제로 만들어진 소리의 높이(줄 모형은 반올림 때문에 조금 어긋날 수 있다) → SF2 의 음 보정(센트)
  function pitchOf(pcm, midi) {
    var f0 = 440 * Math.pow(2, (midi - 69) / 12), best = f0, bs = -1, a = Math.round(SR * 0.3), b = Math.min(pcm.length, a + Math.round(SR * 0.5));
    for (var c = -40; c <= 40; c += 2) { var f = f0 * Math.pow(2, c / 1200), re = 0, im = 0, w = 2 * Math.PI * f / SR; for (var i = a; i < b; i++) { re += pcm[i] * Math.cos(w * i); im += pcm[i] * Math.sin(w * i); } var p = re * re + im * im; if (p > bs) { bs = p; best = f; } }
    return 69 + 12 * Math.log2(best / 440);
  }

  /* ---------- SF2 쓰기 ---------- */
  function sf2(presets) {
    var samples = [], shdr = [], insts = [];
    presets.forEach(function (p) {
      var zones = [];
      ROOTS.forEach(function (rk, ri) {
        var pcm = make(p.key, rk), real = pitchOf(pcm, rk), root = Math.round(real), corr = Math.round((root - real) * 100);
        var start = samples.reduce(function (s, x) { return s + x.length + 46; }, 0);
        samples.push(pcm);
        shdr.push({ name: (p.key + rk).slice(0, 19), start: start, end: start + pcm.length, sl: start + pcm.length - 8, el: start + pcm.length - 2, rate: SR, pitch: root, corr: corr });
        zones.push({ lo: ri === 0 ? 0 : 38, hi: ri === 0 ? 37 : 127, sample: shdr.length - 1 });
      });
      insts.push({ name: p.key, zones: zones });
    });
    var enc = function (str, len) { var b = new Uint8Array(len); for (var i = 0; i < Math.min(len - 1, str.length); i++) b[i] = str.charCodeAt(i) & 127; return b; };
    var parts = [];
    var chunk = function (id, data) { var h = new Uint8Array(8), dv = new DataView(h.buffer); for (var i = 0; i < 4; i++) h[i] = id.charCodeAt(i); dv.setUint32(4, data.length, true); var pad = data.length & 1 ? new Uint8Array(1) : new Uint8Array(0); return concat([h, data, pad]); };
    var list = function (type, kids) { var body = concat([enc(type, 5).subarray(0, 4)].concat(kids)); return chunk('LIST', body); };
    function concat(a) { var n = 0, i; for (i = 0; i < a.length; i++) n += a[i].length; var o = new Uint8Array(n), p2 = 0; for (i = 0; i < a.length; i++) { o.set(a[i], p2); p2 += a[i].length; } return o; }
    function rec(size, fill) { var b = new Uint8Array(size); fill(new DataView(b.buffer), b); return b; }
    // INFO
    var ifil = rec(4, function (dv) { dv.setUint16(0, 2, true); dv.setUint16(2, 1, true); });
    var info = list('INFO', [chunk('ifil', ifil), chunk('isng', enc('EMU8000', 8)), chunk('INAM', enc('Sooho Clean Basses', 20))]);
    // sdta
    var total = samples.reduce(function (s, x) { return s + x.length + 46; }, 0), sm = new Int16Array(total), off = 0;
    samples.forEach(function (x) { sm.set(x, off); off += x.length + 46; });
    var sdta = list('sdta', [chunk('smpl', new Uint8Array(sm.buffer))]);
    // pdta
    var phdr = [], pbag = [], pgen = [], ibag = [], igen = [], ihdr = [];
    presets.forEach(function (p, pi) {
      phdr.push(rec(38, function (dv, b) { b.set(enc(p.name.replace(/[^\x20-\x7e]/g, '') || ('Bass ' + pi), 20)); dv.setUint16(20, p.program, true); dv.setUint16(22, BANK, true); dv.setUint16(24, pbag.length, true); }));
      pbag.push(rec(4, function (dv) { dv.setUint16(0, pgen.length, true); dv.setUint16(2, 0, true); }));
      pgen.push(rec(4, function (dv) { dv.setUint16(0, 41, true); dv.setUint16(2, pi, true); }));   // instrument
    });
    phdr.push(rec(38, function (dv, b) { b.set(enc('EOP', 20)); dv.setUint16(24, pbag.length, true); }));
    pbag.push(rec(4, function (dv) { dv.setUint16(0, pgen.length, true); }));
    pgen.push(new Uint8Array(4));
    insts.forEach(function (ins) {
      ihdr.push(rec(22, function (dv, b) { b.set(enc(ins.name, 20)); dv.setUint16(20, ibag.length, true); }));
      ins.zones.forEach(function (z) {
        ibag.push(rec(4, function (dv) { dv.setUint16(0, igen.length, true); }));
        igen.push(rec(4, function (dv, b) { dv.setUint16(0, 43, true); b[2] = z.lo; b[3] = z.hi; }));          // keyRange (맨 처음)
        igen.push(rec(4, function (dv) { dv.setUint16(0, 38, true); dv.setInt16(2, -2400, true); }));          // releaseVolEnv ≈ 0.25초
        igen.push(rec(4, function (dv) { dv.setUint16(0, 54, true); dv.setUint16(2, 0, true); }));             // sampleModes: 되풀이 없음
        igen.push(rec(4, function (dv) { dv.setUint16(0, 53, true); dv.setUint16(2, z.sample, true); }));      // sampleID (맨 끝)
      });
    });
    ihdr.push(rec(22, function (dv, b) { b.set(enc('EOI', 20)); dv.setUint16(20, ibag.length, true); }));
    ibag.push(rec(4, function (dv) { dv.setUint16(0, igen.length, true); }));
    igen.push(new Uint8Array(4));
    var shd = shdr.map(function (h) { return rec(46, function (dv, b) { b.set(enc(h.name, 20)); dv.setUint32(20, h.start, true); dv.setUint32(24, h.end, true); dv.setUint32(28, h.sl, true); dv.setUint32(32, h.el, true); dv.setUint32(36, h.rate, true); b[40] = h.pitch; dv.setInt8(41, h.corr); dv.setUint16(42, 0, true); dv.setUint16(44, 1, true); }); });
    shd.push(rec(46, function (dv, b) { b.set(enc('EOS', 20)); }));
    var pdta = list('pdta', [chunk('phdr', concat(phdr)), chunk('pbag', concat(pbag)), chunk('pmod', new Uint8Array(10)), chunk('pgen', concat(pgen)),
      chunk('inst', concat(ihdr)), chunk('ibag', concat(ibag)), chunk('imod', new Uint8Array(10)), chunk('igen', concat(igen)), chunk('shdr', concat(shd))]);
    var body = concat([enc('sfbk', 5).subarray(0, 4), info, sdta, pdta]);
    return chunk('RIFF', body);
  }
  var cache = null;
  root.BassSF = {
    BANK: BANK,
    list: LIST.map(function (p) { return { bank: BANK, program: p.program, name: p.name }; }),
    bytes: function () { if (!cache) cache = sf2(LIST); return cache; },
    _make: make, _pitchOf: pitchOf, SR: SR
  };
})(typeof window !== 'undefined' ? window : globalThis);
