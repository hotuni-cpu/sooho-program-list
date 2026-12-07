const fs = require('fs'), cp = require('child_process');
function load(src) { const pick = (n, asy) => { const k = '  ' + (asy ? 'async ' : '') + 'function ' + n + '('; const i = src.indexOf(k); if (i < 0) return ''; let j = src.indexOf('\n  function ', i + 10), j2 = src.indexOf('\n  async function ', i + 10), j3 = src.indexOf('\n  /*', i + 10), j4 = src.indexOf('\n  //', i + 10); const c = [j, j2, j3, j4].filter(x => x > 0); return src.slice(i, Math.min(...c)); };
  return new Function(pick('auxFft') + '\n' + pick('auxDtwWindow') + '\n' + pick('auxDtw', true) + '\nreturn auxDtw;')(); }
const NEW = load(fs.readFileSync(__dirname + '/../viewer.html', 'utf8')), OLD = load(cp.execSync('git -C ' + __dirname + '/.. show HEAD~1:viewer.html', { maxBuffer: 1e9 }).toString());
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const sr = 11025, bpm = 100, beat = 60 / bpm;
function song(nBars) { const notes = []; for (let b = 0; b < nBars; b++) for (let k = 0; k < 4; k++) { if (rnd() < 0.15) continue; const d = rnd() < 0.3 ? 0.5 : 1; notes.push({ t: (b * 4 + k) * beat, d: d * beat * 0.9, p: 28 + Math.floor(rnd() * 20) }); } return notes; }
function render(buf, notes, at, rate) { for (const n of notes) { const f = 440 * Math.pow(2, (n.p - 69) / 12), s = Math.round((at + n.t / rate) * sr), L = Math.round(n.d / rate * sr); for (let i = 0; i < L && s + i < buf.length; i++) if (s + i >= 0) buf[s + i] += 0.5 * Math.sin(2 * Math.PI * f * i / sr) * Math.exp(-3 * i / L) + 0.2 * Math.sin(4 * Math.PI * f * i / sr) * Math.exp(-3 * i / L); } }
(async () => {
  for (const [name, at, rate, pre, post] of [['곡 처음부터', 2.0, 1.0, 0, 0], ['중간(40초)부터 · 앞뒤에 다른 연주', 40.0, 1.0, 14, 10], ['중간(52.3초)부터 · 3% 빠른 음원', 52.3, 1.03, 20, 6]]) {
    const score = song(32), bars = [...Array(33)].map((_, k) => k * 4 * beat), len = 32 * 4 * beat / rate;
    const buf = new Float32Array(Math.round((at + len + (post ? post * 4 * beat + 4 : 3)) * sr));
    if (pre) render(buf, song(pre), Math.max(0, at - pre * 4 * beat - 0.0), 1); render(buf, score, at, rate); if (post) render(buf, song(post), at + len, 1);
    for (const [nm, f] of [['예전', OLD], ['새것', NEW]]) { const r = await f(buf, sr, score, bars, null); console.log(name, '|', nm, r ? '첫 마디 ' + r.pts[0].toFixed(2) + '초 (정답 ' + at.toFixed(2) + ') · 끝 마디 ' + r.pts[32].toFixed(2) + ' (정답 ' + (at + len).toFixed(2) + ') · 빠르기 비 ' + (1 / r.rate).toFixed(3) : 'null'); }
  }
})();
