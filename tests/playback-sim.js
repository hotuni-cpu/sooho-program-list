/* 재생 커서 흉내 시험 (2026-12-08 수호: 「재생할 때 조금 버벅이는 것 같아」 → 「다 해줘」)
   음원을 연결해 재생할 때 커서는 연주기의 자리 알림(0.05초쯤마다)을 viewer.html 의 bkNote / bkNow 로 이어 그린다.
   이 시험은 viewer.html 에서 그 코드를 그대로 떼어 와, 들쭉날쭉한 알림을 흉내 내고 커서가 얼마나 매끄러운지 잰다.
   실행: 저장소 폴더에서  node tests/playback-sim.js
   기준(넘으면 실패): 뒤로 움찔(0.3초 안쪽) 0번 · 크게 건너뛰기(한 화면에 0.06초 넘게) 20번 이하 · 커서가 소리보다 평균 0.05초 넘게 앞서거나 뒤지지 않음 */
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(process.env.VIEWER || path.join(__dirname, '..', 'viewer.html'), 'utf8');   // VIEWER=다른 파일 로 예전 판과 견줄 수 있음
const a = src.indexOf('const BK = {'), b = src.indexOf('function bkFrame');
if (a < 0 || b < 0) { console.error('viewer.html 에서 bkNote/bkNow 를 찾지 못했어요'); process.exit(1); }
const code = 'function bkFrame() {}\n' + src.slice(a, b);

function run(name, opt) {
  let now = 0, seed = opt.seed || 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const env = { performance: { now: () => now }, S: { playing: true, endTick: 0, loop: null, api: null, mode: 'gp', pendingSeek: null },
    CLK: { active: false, silent: false }, btDelayMs: () => 0, requestAnimationFrame: () => 1 };
  const f = new Function(...Object.keys(env), code + '; return { bkNote, bkNow, bkOn, BK };');
  const k = f(...Object.values(env));
  const TPM = 1.92;   // 틱/ms (♩=120 · 960틱)
  let audio = 0, nextEv = 0, last = -1, back = 0, jumps = 0, errSum = 0, errN = 0;
  for (now = 0; now < (opt.ms || 20000); now += 16.7) {
    if (opt.seekAt && Math.abs(now - opt.seekAt) < 8.4) { audio = 2000; last = -1; }
    audio += 16.7 * (opt.rate ? opt.rate(now) : 1);
    if (now >= nextEv) {
      const lag = rnd() * (opt.lag || 30), rep = rnd() < (opt.rep || 0.15);
      if (!rep) k.bkNote(Math.round((audio - lag) * TPM)); else k.bkNote(k.BK.tick);
      nextEv = now + 50 + rnd() * (opt.jit || 20);
    }
    const c = k.bkOn() ? k.bkNow() : k.BK.tick;
    if (last >= 0) { if (c < last - 0.5 && last - c < TPM * 300) back++; if (c - last > TPM * 60) jumps++; }   // 0.3초 넘게 뒤로 = 자리를 옮긴 것(정상)
    if (now > 1000) { errSum += (c - audio * TPM) / TPM; errN++; }
    last = c;
  }
  const lead = errSum / errN;
  const ok = back === 0 && jumps <= 20 && Math.abs(lead) <= 50;
  console.log((ok ? '통과 ' : '실패 ') + name.padEnd(22), JSON.stringify({ back, jumps, avgLeadMs: Math.round(lead) }));
  return ok;
}
let all = true;
all = run('보통', {}) && all;
all = run('알림이 많이 늦음', { lag: 60, jit: 40, seed: 11 }) && all;
all = run('같은 자리 자주', { rep: 0.35, seed: 3 }) && all;
all = run('빠르기 바뀜(악보대로)', { rate: t => 1 + 0.2 * Math.sin(t / 3000), seed: 5 }) && all;
all = run('중간에 자리 옮김', { seekAt: 8000, seed: 9 }) && all;
process.exit(all ? 0 : 1);
