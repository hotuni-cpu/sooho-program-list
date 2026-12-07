/* AI 화질 높이기 (2026-12-08 수호: 「AI로 화질 업스케일링 할 수 있게 해봐」)
   Real-ESRGAN 의 작은 모델(realesr-general-x4v3, SRVGGNetCompact)을 tfjs 로 직접 계산한다 — 변환 도구·다른 라이브러리 없이.
   구조: [합성곱 3×3 → PReLU] × 33 → 합성곱(48채널) → 픽셀 섞기(4배) → 원본을 4배로 키운 것에 더함.  가중치: sr-model/gen.txt (README 참고) */
window.SR = (function(){
  var M = {};
  function f16(u){ var o = new Float32Array(u.length), i, h, e, f, v; for(i = 0; i < u.length; i++){ h = u[i]; e = (h >> 10) & 31; f = h & 1023; v = e === 0 ? f * 5.960464477539063e-8 : e === 31 ? 0 : (1 + f / 1024) * Math.pow(2, e - 15); o[i] = (h & 32768) ? -v : v; } return o; }
  function load(base){
    if(M[base]) return M[base];
    return (M[base] = (async function(){
      var man = await (await fetch(base + '.json')).json(), s = atob((await (await fetch(base + '.txt')).text()).trim()), b = new Uint8Array(s.length), i;
      for(i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      var u = new Uint16Array(b.buffer), L = [], cur = null;
      man.forEach(function(m){ var n = m.s.reduce(function(a, c){ return a * c; }, 1), t = tf.tensor(f16(u.subarray(m.o / 2, m.o / 2 + n)), m.s);
        if(m.s.length === 4){ cur = { w: t }; L.push(cur); } else if(/bias$/.test(m.k)) cur.b = t; else L.push({ a: t }); });
      /* 파이토치의 픽셀 섞기(채널 = 색×16 + 행×4 + 열)를 tfjs 의 depthToSpace(채널 = (행×4 + 열)×3 + 색) 차례로 */
      var idx = []; for(var r = 0; r < 4; r++) for(var c = 0; c < 4; c++) for(var k = 0; k < 3; k++) idx.push(k * 16 + r * 4 + c);
      return { L: L, idx: tf.tensor1d(idx, 'int32') };
    })().catch(function(e){ delete M[base]; throw e; }));
  }
  /* x: [1,h,w,3] 0~1 → [1,4h,4w,3] 0~1 */
  function run(m, x){ return tf.tidy(function(){ var y = x; m.L.forEach(function(l){ y = l.w ? tf.add(tf.conv2d(y, l.w, 1, 'same'), l.b) : tf.prelu(y, l.a); });
    y = tf.depthToSpace(tf.gather(y, m.idx, 3), 4, 'NHWC'); var s = x.shape; return tf.add(y, tf.image.resizeNearestNeighbor(x, [s[1] * 4, s[2] * 4])).clipByValue(0, 1); }); }
  return { load: load, run: run };
})();
