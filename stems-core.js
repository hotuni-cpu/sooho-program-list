/* 수호의 프로그램 리스트 — 음원 분리 핵심 계산 (StemCore)
 *
 * 한 덩어리로 섞인 노래를 드럼·베이스·그 외·보컬 4가지로 나누는 계산이다.
 * 신경망(HTDemucs v4, ONNX)이 하는 일의 앞뒤 — 소리를 7.8초 조각으로 자르기, 주파수 그림(스펙트로그램) 만들기,
 * 신경망 결과를 다시 소리로 되돌리기, 조각을 겹쳐 붙이기 — 를 맡는다. 신경망 실행은 stems-worker.js 가 한다.
 *
 * 계산 순서는 bakkot/demucs-js (MIT License, Copyright (c) Kevin Gibbons and contributors) 의 apply.ts·dsp.ts 를 따랐고,
 * 그 코드는 Meta 의 Demucs (MIT) 를 옮긴 것이다. 여기서는 빠르게 돌도록 다시 썼다(FFT 표 미리 계산, 중간 배열 줄이기).
 * 한 가지 고친 점: 되돌리기(ispec)의 출력 길이를 PyTorch 의 istft(length=…) 와 같게 맞췄다(조각 끝부분).
 *
 * 브라우저(워커)와 Node(시험) 양쪽에서 쓴다.
 */
(function (root) {
  'use strict';
  var SR = 44100, SEGMENT = 7.8, NFFT = 4096, HL = 1024;
  var SOURCES = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'];
  var TRAIN = Math.floor(SEGMENT * SR);          // 343980 표본 = 신경망이 한 번에 받는 길이
  var LE = Math.ceil(TRAIN / HL);                // 336 프레임
  var FR = NFFT / 2;                             // 2048 주파수 칸(마지막 칸은 버림)
  var PAD = Math.floor(HL / 2) * 3;              // 1536

  /* ---------- FFT: 2의 거듭제곱 길이, 표를 미리 만들어 제자리에서 계산 ---------- */
  function makeFFT(n) {
    var rev = new Uint32Array(n), cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), bits = Math.round(Math.log2(n));
    for (var i = 0; i < n; i++) { var r = 0; for (var b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; }
    for (var k = 0; k < n / 2; k++) { cos[k] = Math.cos(-2 * Math.PI * k / n); sin[k] = Math.sin(-2 * Math.PI * k / n); }
    // re, im: 길이 n 의 Float32Array. 제자리에서 정방향 변환(e^{-i…}).
    function forward(re, im) {
      var i, j, t;
      for (i = 0; i < n; i++) { j = rev[i]; if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (var len = 2; len <= n; len <<= 1) {
        var half = len >> 1, step = n / len;
        for (i = 0; i < n; i += len) {
          for (j = 0; j < half; j++) {
            var wr = cos[j * step], wi = sin[j * step], a = i + j, b2 = a + half;
            var tr = wr * re[b2] - wi * im[b2], ti = wr * im[b2] + wi * re[b2];
            re[b2] = re[a] - tr; im[b2] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
    }
    return { n: n, forward: forward };
  }
  var FFT = makeFFT(NFFT);
  var WIN = (function () { var w = new Float32Array(NFFT); for (var i = 0; i < NFFT; i++) w[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / NFFT)); return w; })();

  /* 끝을 거울처럼 접어 붙이기(PyTorch reflect: 가장자리 표본은 되풀이하지 않음) */
  function reflectPad(src, srcOff, len, left, right, out) {
    var i;
    for (i = 0; i < len; i++) out[left + i] = src[srcOff + i];
    for (i = 0; i < left; i++) out[i] = out[2 * left - i];
    for (i = 0; i < right; i++) out[left + len + i] = out[left + len - 2 - i];
    return out;
  }

  /* ---------- 앞쪽: 조각(채널×TRAIN) → 주파수 그림 [채널*2(실수·허수), 2048, 336] ---------- */
  var _padA = null, _padB = null, _re = new Float32Array(NFFT), _im = new Float32Array(NFFT);
  function magspec(chunk, channels) {
    var right = PAD + LE * HL - TRAIN, l1 = TRAIN + PAD + right, half = NFFT / 2, l2 = l1 + NFFT;
    if (!_padA || _padA.length !== l1) { _padA = new Float32Array(l1); _padB = new Float32Array(l2); }
    var out = new Float32Array(channels * 2 * FR * LE), norm = 1 / Math.sqrt(NFFT);
    for (var c = 0; c < channels; c++) {
      reflectPad(chunk, c * TRAIN, TRAIN, PAD, right, _padA);       // 조각 앞뒤로 조금 늘림
      reflectPad(_padA, 0, l1, half, half, _padB);                  // 프레임 가운데 맞춤용
      var oRe = (c * 2) * FR * LE, oIm = (c * 2 + 1) * FR * LE;
      for (var t = 0; t < LE; t++) {                                // 전체 340 프레임 중 2..337 번만 쓴다
        var start = (t + 2) * HL, i;
        for (i = 0; i < NFFT; i++) { _re[i] = _padB[start + i] * WIN[i] * norm; _im[i] = 0; }
        FFT.forward(_re, _im);
        for (var f = 0; f < FR; f++) { out[oRe + f * LE + t] = _re[f]; out[oIm + f * LE + t] = _im[f]; }
      }
    }
    return out;
  }

  /* ---------- 뒤쪽: 신경망의 주파수 결과 [S, C*2, 2048, 336] → 소리 [S, C, TRAIN] 에 더하기 ---------- */
  var _acc = null, _wsum = null;
  function addIspec(outX, sources, channels, dst) {
    // PyTorch: z 를 주파수 +1칸·시간 앞뒤 2칸 0으로 늘리고 istft(n_fft, hop, 길이 le2) 한 뒤 [PAD, PAD+TRAIN) 만 쓴다.
    var frames = LE + 4, le2 = HL * LE + 2 * PAD, half = NFFT / 2, scale = Math.sqrt(NFFT);
    if (!_acc || _acc.length !== le2) {
      _acc = new Float32Array(le2); _wsum = new Float32Array(le2);
      for (var fr0 = 0; fr0 < frames; fr0++) { var st0 = fr0 * HL - half; for (var q = 0; q < NFFT; q++) { var k0 = st0 + q; if (k0 >= 0 && k0 < le2) _wsum[k0] += WIN[q] * WIN[q]; } }
    }
    var C2 = channels * 2, plane = FR * LE;
    for (var s = 0; s < sources; s++) {
      for (var c = 0; c < channels; c++) {
        var baseRe = (s * C2 + c * 2) * plane, baseIm = (s * C2 + c * 2 + 1) * plane, acc = _acc, i;
        acc.fill(0);
        for (var t = 0; t < LE; t++) {                              // 늘린 프레임 0,1,338,339 는 0 이라 건너뜀
          var frame = t + 2, start = frame * HL - half;
          // 켤레를 넣어 정방향 FFT 를 돌리면 역변환(÷n)이 된다. 음의 주파수는 켤레 대칭으로 채움. 2048번 칸(나이퀴스트)은 0.
          _re[0] = outX[baseRe + t]; _im[0] = -outX[baseIm + t];
          for (var f = 1; f < FR; f++) { var r = outX[baseRe + f * LE + t], m = outX[baseIm + f * LE + t]; _re[f] = r; _im[f] = -m; _re[NFFT - f] = r; _im[NFFT - f] = m; }
          _re[FR] = 0; _im[FR] = 0;
          FFT.forward(_re, _im);
          var g = scale / NFFT;
          for (i = 0; i < NFFT; i++) { var k = start + i; if (k >= 0 && k < le2) acc[k] += _re[i] * g * WIN[i]; }
        }
        var o = (s * channels + c) * TRAIN;
        for (i = 0; i < TRAIN; i++) { var w = _wsum[PAD + i]; dst[o + i] += w > 1e-8 ? acc[PAD + i] / w : acc[PAD + i]; }
      }
    }
  }

  /* ---------- 전체: 스테레오 소리(44.1kHz) → 4가지 소리 ----------
   * left, right: Float32Array (같은 길이). forward(mixChunk[2*TRAIN], mag[4*2048*336]) → Promise<{ outX, outXt }>
   * opt.overlap: 조각 겹침(0~0.9, 기본 0.25). opt.onProgress(done, total). opt.cancelled(): true 면 멈춤.
   * 결과: { drums:[L,R], bass:[L,R], other:[L,R], vocals:[L,R] } */
  async function separate(left, right, forward, opt) {
    opt = opt || {};
    var channels = 2, S = SOURCES.length, length = left.length;
    var overlap = Math.max(0, Math.min(0.9, opt.overlap == null ? 0.25 : +opt.overlap));
    var stride = Math.max(1, Math.floor((1 - overlap) * TRAIN));
    var out = new Float32Array(S * channels * length), sumW = new Float32Array(length);
    var weight = new Float32Array(TRAIN), i, mx = 0;
    for (i = 0; i < Math.floor(TRAIN / 2) + 1; i++) weight[i] = i + 1;
    for (i = Math.floor(TRAIN / 2) + 1; i < TRAIN; i++) weight[i] = TRAIN - i;
    for (i = 0; i < TRAIN; i++) if (weight[i] > mx) mx = weight[i];
    for (i = 0; i < TRAIN; i++) weight[i] /= mx;
    var total = Math.ceil(length / stride), done = 0, chunk = new Float32Array(channels * TRAIN), src = [left, right];
    if (opt.onProgress) opt.onProgress(0, total);
    for (var offset = 0; offset < length; offset += stride) {
      if (opt.cancelled && opt.cancelled()) throw new Error('cancelled');
      var clen = Math.min(TRAIN, length - offset), delta = TRAIN - clen, padL = Math.floor(delta / 2);
      // 조각을 TRAIN 길이의 가운데에 놓는다(앞뒤는 소리의 실제 이웃 표본, 소리 밖은 0)
      var start = offset - padL;
      chunk.fill(0);
      for (var c = 0; c < channels; c++) {
        var a = Math.max(0, start), b = Math.min(length, start + TRAIN), sc = src[c];
        for (i = a; i < b; i++) chunk[c * TRAIN + (i - start)] = sc[i];
      }
      // Rebuild the overlap in order, reusing completed inference chunks.
      var sum=opt.progress4?await opt.progress4.read(done):null;
      if(!(sum instanceof Float32Array)||sum.length!==S*channels*TRAIN){
        var mag = magspec(chunk, channels);
        var r = await forward(chunk, mag);
        sum = new Float32Array(r.outXt);          // 시간 가지 결과 [S, C, TRAIN]
        addIspec(r.outX, S, channels, sum);           // + 주파수 가지 결과
        if(opt.progress4)await opt.progress4.save(done,sum);
      }
      for (var s = 0; s < S; s++) for (c = 0; c < channels; c++) {
        var so = (s * channels + c) * TRAIN + padL, oo = (s * channels + c) * length + offset;
        for (i = 0; i < clen; i++) out[oo + i] += weight[i] * sum[so + i];
      }
      for (i = 0; i < clen; i++) sumW[offset + i] += weight[i];
      done++;
      if (opt.onProgress) opt.onProgress(done, total);
    }
    var res = {};
    for (var s2 = 0; s2 < S; s2++) {
      var chs = [];
      for (var c2 = 0; c2 < channels; c2++) {
        var arr = out.subarray((s2 * channels + c2) * length, (s2 * channels + c2 + 1) * length);
        for (i = 0; i < length; i++) arr[i] /= sumW[i];
        chs.push(arr);
      }
      res[SOURCES[s2]] = chs;
    }
    return res;
  }

  var api = { SR: SR, SEGMENT: SEGMENT, TRAIN: TRAIN, LE: LE, FR: FR, NFFT: NFFT, HL: HL, SOURCES: SOURCES, makeFFT: makeFFT, magspec: magspec, addIspec: addIspec, separate: separate, chunks: function (length, overlap) { return Math.ceil(length / Math.max(1, Math.floor((1 - (overlap == null ? 0.25 : overlap)) * TRAIN))); } };
  root.StemCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
