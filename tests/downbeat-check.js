/* 첫 박자 AI — 마디 줄을 첫 박 위에 올리기(dbSnap) 시험. 실행: node tests/downbeat-check.js
   (모델 자체의 시험은 진짜 음원으로 따로 함 — AGENTS.md 「첫 박자 AI」 참고. 여기는 음원 없이 되는 계산만) */
const fs = require('fs'), src = fs.readFileSync(__dirname + '/../viewer.html', 'utf8');
const pick = n => { const i = src.indexOf('  function ' + n + '('); let j = src.indexOf('\n  function ', i + 5); const j2 = src.indexOf('\n  /*', i + 5); if (j2 > 0 && j2 < j) j = j2; return src.slice(i, j); };
const { dbSnap } = new Function(pick('dbNear') + '\n' + pick('dbSnap') + '\nreturn { dbSnap };')();
let bad = 0; const ok = (name, c, info) => { console.log((c ? '통과' : '실패') + ' · ' + name + (info ? ' — ' + info : '')); if (!c) bad++; };
let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
// 음원: 5초부터 3.28초 마디 80개(0.02초 칸으로 흔들림) + 마디 가운데 덧 첫 박 두 개
const dn = []; for (let i = 0; i < 80; i++) dn.push(Math.round((5 + i * 3.287) * 50) / 50); dn.push(dn[18] + 1.64, dn[49] + 1.64); dn.sort((a, b) => a - b);
const grid = k0 => { const o = []; for (let i = 0; i <= 60; i++) o.push(5 + (k0 + i) * 3.287); return o; };
const bs = []; for (let i = 0; i <= 60; i++) bs.push(i * 2);   // 악보: ♩120 으로 적힌 60마디
const far = (R, want) => Math.max(...R.pts.map((v, i) => Math.abs(v - want[i])));
[['맞는 줄에서 0.11초 어긋남', 5.11, 3.287 / 2, 0], ['한 박(0.82초) 늦음', 5.82, 3.287 / 2, 0], ['빠르기 2% 틀림(가운데는 맞음)', 5 + 30 * 3.287 * (1 - 1.02), 3.287 / 2 * 1.02, 0],
  ['빠르기 5% 틀림(가운데는 맞음)', 5 + 30 * 3.287 * (1 - 1.05), 3.287 / 2 * 1.05, 0], ['네 마디 뒤에서 시작', 5 + 4 * 3.287 + 0.3, 3.287 / 2, 4]].forEach(([name, off, r, k0]) => {
  const R = dbSnap(bs.map(s => off + s * r), bs, dn), d = R ? far(R, grid(k0)) : 99; ok(name, R && R.fit > 0.95 && d < 0.03, R ? 'fit ' + R.fit.toFixed(2) + ' · 정답과 최대 ' + d.toFixed(3) + '초' : 'null'); });
// 못갖춘마디(첫 마디가 한 박) + 가운데 2/4 마디 한 개
{ const b2 = [0]; for (let i = 0; i < 40; i++) b2.push(b2[b2.length - 1] + (i === 0 ? 0.5 : i === 20 ? 1 : 2));
  const d2 = []; let t = 5; for (let i = 1; i <= 45; i++) { d2.push(t); t += i === 20 ? 1.5 : 3; }
  const R = dbSnap(b2.map(s => 4.45 + s * 1.5), b2, d2); ok('못갖춘마디 + 2/4 마디', R && R.pts[0] === 4.25 && R.pts[1] === 5 && R.pts[20] === 62 && R.pts[21] === 63.5 && R.pts[22] === 66.5, R ? R.pts.slice(0, 3).join(' ') + ' … ' + R.pts.slice(20, 24).join(' ') : 'null'); }
// AI 가 곡의 앞 1/3 에서만 첫 박을 찾은 음원 → 올리지 않는다(fit 낮음)
{ const R = dbSnap(bs.map(s2 => 5.1 + s2 * 1.6435), bs, dn.filter(t => t < 70)); ok('첫 박이 조금뿐이면 쓰지 않음', !R || R.fit < 0.6, R ? 'fit ' + R.fit.toFixed(2) : 'null'); }
// 마디 박자 다시 세기(barRecount): 수호가 본 모양 — ♩72.1·69.5·72.9·72.9·73·73 (첫 두 마디의 줄이 0.2초쯤 일찍 놓임)
{ const { barRecount } = new Function(pick('barRecount') + '\nreturn { barRecount };')();
  const bpmOf = (P, b) => P.slice(1).map((v, i) => +(240 / ((v - P[i]) / ((b[i + 1] - b[i]) / 2))).toFixed(1));
  const b = []; for (let i = 0; i <= 40; i++) b.push(i * 2); const len = [240 / 72.1, 240 / 69.5]; const P = [1]; for (let i = 0; i < 40; i++) P.push(P[i] + (i < 2 ? len[i] : 240 / 73 + (i % 2 ? 0.004 : -0.004)));
  const R = barRecount(P, b, 0), t = bpmOf(R.pts, b);
  ok('곡 머리의 튀는 마디', R.fixed === 2 && Math.abs(t[0] - 73) < 0.5 && Math.abs(t[1] - 73) < 0.5 && Math.abs(R.pts[2] - P[2]) < 0.001 && Math.abs(R.pts[0] - (P[0] + 0.206)) < 0.03, '마디 빠르기 ' + t.slice(0, 5).join(' ') + ' · 첫 마디 ' + P[0] + ' → ' + R.pts[0]);
  const Q = P.slice(); Q[20] += 0.25; const R2 = barRecount(Q, b, 0), t2 = bpmOf(R2.pts, b);
  ok('가운데 마디 줄 하나가 0.25초 밀림', R2.fixed >= 2 && Math.abs(R2.pts[20] - P[20]) < 0.03, '20·21마디 ' + t2[19] + ' ' + t2[20]);
  const G = [0]; for (let i = 0; i < 40; i++) G.push(G[i] + (i < 20 ? 240 / 73 : 240 / 90)); const R3 = barRecount(G, b, 0);
  ok('정말 빠르기가 바뀌는 곡은 그대로', R3.fixed === 0); }
// 마디 박자 예상 최적화(barPredict)
{ const { barPredict } = new Function(pick('barPredict') + '\nreturn { barPredict };')();
  const bpmOf = (P, b) => P.slice(1).map((v, i) => +(240 / ((v - P[i]) / ((b[i + 1] - b[i]) / 2))).toFixed(1));
  const b = []; for (let i = 0; i <= 60; i++) b.push(i * 2);
  // ♩73 곡: 마디 줄이 0.02초 칸으로 흔들리고, 첫 두 마디 줄은 0.2·0.15초 일찍
  const P = []; for (let i = 0; i <= 60; i++) P.push(Math.round((5 + i * 240 / 73) * 50) / 50); P[0] -= 0.2; P[1] -= 0.15;
  const R = barPredict(P, b, 0), t = bpmOf(R.pts, b), uniq = [...new Set(t)];
  ok('같은 빠르기 곡: 모든 마디가 같은 빠르기로', R.segs === 1 && uniq.length <= 2 && Math.abs(t[0] - 73) < 0.2 && Math.abs(R.pts[0] - 5) < 0.02 && Math.abs(R.pts[60] - (5 + 60 * 240 / 73)) < 0.02, '마디 빠르기 ' + uniq.join('·') + ' · 첫 마디 ' + P[0] + ' → ' + R.pts[0]);
  // 30마디에서 ♩73 → ♩90 으로 바뀌는 곡
  const G = [3]; for (let i = 0; i < 60; i++) G.push(Math.round((G[i] + (i < 30 ? 240 / 73 : 240 / 90)) * 50) / 50 + (i % 3 === 0 ? 0.02 : 0));
  const R2 = barPredict(G, b, 0), t2 = bpmOf(R2.pts, b);
  ok('빠르기가 바뀌는 곡: 구간 둘, 구간마다 고르게', R2.segs === 2 && Math.abs(t2[10] - 73) < 0.6 && Math.abs(t2[50] - 90) < 0.8 && Math.abs(t2[5] - t2[20]) < 0.11 && Math.abs(t2[40] - t2[55]) < 0.11, '10마디 ' + t2[10] + ' · 28~32마디 ' + t2.slice(27, 32).join(' ') + ' · 50마디 ' + t2[50]); }
process.exit(bad ? 1 : 0);
