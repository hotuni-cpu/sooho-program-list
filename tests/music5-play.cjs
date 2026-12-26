/* 5번 수호 뮤직 재생기 시험: node tests/music5-play.cjs — 만든 소리만 쓴다 */
const assert = require('node:assert'), { Player } = require('../music5-play.js');
const SR = 44100, sec = 8, n = SR * sec;
function make() {   // 0.5초마다 짧은 소리가 나는 드럼, 사인파 기타
  const drums = new Int16Array(n * 2), guitar = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) { const t = i % (SR / 2); const d = t < 400 ? Math.round(12000 * Math.exp(-t / 90) * Math.sin(t * 0.4)) : 0; drums[i * 2] = drums[i * 2 + 1] = d; guitar[i * 2] = guitar[i * 2 + 1] = Math.round(6000 * Math.sin(2 * Math.PI * 220 * i / SR)); }
  const p = new Player(); p.handle({ type: 'load', stems: { drums, guitar }, sr: SR }); return p;
}
const beats = Array.from({ length: 16 }, (_, i) => i / 2);
function run(p, seconds) { const N = Math.floor(seconds * SR / 128), L = new Float32Array(N * 128), R = new Float32Array(N * 128), log = []; let alive = true;
  for (let k = 0; k < N && alive; k++) alive = p.render(L.subarray(k * 128, k * 128 + 128), R.subarray(k * 128, k * 128 + 128), c => log.push([k * 128 / SR, c])); return { L, R, log, alive }; }
const rises = L => { const out = []; for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) > 0.02 && (!out.length || i - out[out.length - 1] > SR * 0.12)) out.push(i); return out.map(i => i / SR); };
const only = p => { p.handle({ type: 'gains', g: { drums: 0, guitar: 0 } }); p.handle({ type: 'metro', on: true, v: 1, pan: 0 }); p.handle({ type: 'clicks', t: beats, strong: beats.map((_, i) => +(i % 4 === 0)) }); };

// 메트로놈: 원래 빠르기와 절반·1.5배 빠르기에서 박 자리에 난다
for (const v of [1, 0.5, 1.5]) { const p = make(); only(p); p.handle({ type: 'tempo', v }); p.handle({ type: 'play', pos: 0 });
  const r = rises(run(p, 3).L); r.forEach((t, i) => assert(Math.abs(t - i * 0.5 / v) < 0.03, `빠르기 ${v} 박 ${i}: ${t}`)); assert(r.length >= 3); }
// 빠르기를 바꿔도 메트로놈이 노래의 드럼과 0.02초 안에서 같이 난다
for (const v of [0.5, 0.7, 1.3]) { const p = make(), q = make(); p.handle({ type: 'gains', g: { drums: 1, guitar: 0 } }); only(q);
  const [d, m] = [p, q].map(x => { x.handle({ type: 'tempo', v }); x.handle({ type: 'play', pos: 0.25 }); return rises(run(x, 4).L); });
  m.forEach(t => assert(d.some(u => Math.abs(u - t) < 0.02), `${v}: 메트로놈 ${t}, 드럼 ${d}`)); assert(m.length >= 3); }
// 반복: 구간 길이 그대로 돌고, 카운트는 처음에만
for (const v of [1, 0.8]) { const p = make(); only(p); p.handle({ type: 'tempo', v }); p.handle({ type: 'loop', a: 1, b: 3 }); p.handle({ type: 'play', pos: 1, count: { n: 4, gap: 0.5 / v, first: 0 } });
  const o = run(p, 9), r = rises(o.L); assert.deepStrictEqual(o.log.map(x => x[1]), [4, 3, 2, 1]); r.forEach((t, i) => assert(Math.abs(t - i * 0.5 / v) < 0.03, `반복 ${v} ${i}: ${t}`)); assert(p.at() / SR >= 1 && p.at() / SR <= 3.01); }
// 박 사이에서 시작해도 세는 소리가 노래의 박과 이어진다 (1.2초에서 시작 → 다음 박 1.5초)
{ const p = make(); only(p); p.handle({ type: 'play', pos: 1.2, count: { n: 4, gap: 0.5, first: 0.3 } }); rises(run(p, 4).L).forEach((t, i) => assert(Math.abs(t - i * 0.5) < 0.004, '카운트 ' + i + ' ' + t)); }
// 좌우: 오른쪽 끝이면 왼쪽은 조용하고 오른쪽은 그대로
{ const p = make(); p.handle({ type: 'gains', g: { drums: 0, guitar: 1 } }); p.handle({ type: 'pans', p: { guitar: 1 } }); p.handle({ type: 'play', pos: 0 }); const o = run(p, 1), top = a => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert(top(o.L) < 1e-6); assert(Math.abs(top(o.R) - 6000 / 32768) < 0.002); }
// 손대지 않으면 원래 소리 그대로
{ const p = make(); p.handle({ type: 'play', pos: 0 }); const o = run(p, 1), d = p.mx.stems; for (let i = 300; i < SR - 200; i++) assert(Math.abs(o.L[i] - (d.drums[i * 2] + d.guitar[i * 2]) / 32768) < 1e-5); }
// 끝나면 알린다
{ const p = make(); p.handle({ type: 'play', pos: sec - 0.2 }); assert.strictEqual(run(p, 1).alive, false); }
console.log('수호 뮤직 재생기 통과');
