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
process.exit(bad ? 1 : 0);
