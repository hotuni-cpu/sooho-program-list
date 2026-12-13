/* 가사 낱말 시각 자동 고치기 시험 (2026-12-13 수호: 「오류 수정 완료한 패턴을 보고 학습해서 클로드가 알고리즘을 변화시켜 줘」)
   viewer.html 에서 lyReadW·lyWriteW·lyJoinShort·lyWordFix 를 그대로 떼어 와, 수호가 고친 모양(정답)이 나오는지 본다.
   새 패턴을 배우면 CASES 에 「고치기 전 글 → 수호가 고친 모양」을 더한다(곡 가사 전체가 아니라 그 몇 줄만).
   실행: 저장소 폴더에서  node tests/ly-fix-check.js   (모두 통과해야 0) */
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(process.env.VIEWER || path.join(__dirname, '..', 'viewer.html'), 'utf8');
const a = src.indexOf('  /* 문장마다 [[초, 낱말], …] → 가사 칸 글'), b = src.indexOf('  async function lySttRun(p) {');
if (a < 0 || b < 0) { console.error('viewer.html 에서 가사 고치기 코드를 찾지 못했어요'); process.exit(1); }
const CASES = [
  { name: 'So kiss | me — 나뉜 문장 잇기(완성 자막 있음)', user: ['So kiss me'],
    text: '63마디 [02:41.16] So <02:41.48>kiss\n\n64마디 [02:42.10] me',
    want: [['So', 'kiss', 'me']] },
  { name: 'me 가 다음 줄보다 늦게 찍힘 — 순서 그대로, 앞 낱말 가까이', user: ['So kiss me'],
    text: '71마디 [03:00.34] So <03:00.68>kiss\n75마디 [03:10.30] me\n\n75마디 [03:09.96] So <03:10.30>kiss\n76마디 [03:10.92] me',
    want: [['So', 'kiss', 'me'], ['So', 'kiss', 'me']], check: W => W[0][2][0] > W[0][1][0] && W[0][2][0] < W[1][0][0] && W[0][2][0] - W[0][1][0] < 1.5 },
  { name: '원래 따로인 줄은 잇지 않음', user: ['Lead me', 'out on the moonlit floor'],
    text: '15마디 [00:44.80] Lead\n15마디 [00:45.42] me\n\n16마디 [00:46.00] out <00:46.30>on',
    want: [['Lead', 'me'], ['out', 'on']] },
  { name: '싱크 다시 맞추기가 마디마다 나눈 문장 — 오류 수정 완료 때 줄로 다시 잇기(12-13 21:13)', fix: ['You wear those shoes and I will', 'wear that dress Oh', 'Strike up the band Make the fireflies dance Silver moon sparkling'], user: ['wear', 'that dress Oh'],
    text: '11마디 [00:35.20] You <00:35.50>wear\n\n12마디 [00:37.66] wear\n\n12마디 [00:37.68] that <00:38.22>dress <00:38.88>Oh\n\n18마디 [00:51.92] Strike <00:52.52>up <00:52.60>the <00:52.74>band\n\n18마디 [00:53.38] Make\n\n18마디 [00:53.40] the\n\n18마디 [00:53.85] fireflies\n\n19마디 [00:54.34] dance\n\n19마디 [00:55.24] Silver <00:55.78>moon <00:56.20>sparkling',
    want: [['You', 'wear'], ['wear', 'that', 'dress', 'Oh'], ['Strike', 'up', 'the', 'band', 'Make', 'the', 'fireflies', 'dance', 'Silver', 'moon', 'sparkling']] },
];
let all = true;
(async () => {
  for (const c of CASES) {
    const env = { S: { fileName: 't.gp', score: null }, AUX: { name: 'a' }, STT: { busy: false }, LY_FRESH: {}, localStorage: { setItem() {}, getItem(k) { return /lyFixLines/.test(k) && c.fix ? JSON.stringify(c.fix) : null; } },
      loadJs: async () => {}, lySttAudio: async () => null, recHash: s => String(s), lyBarFinder: () => null, lyHistPush() {}, lyDraftSave() {}, lyChips() {}, lySyncApply: async () => {},
      voxUserGet: () => c.user || null, voxUserKey: () => 'k', voxUserLines: t => [t], window: {}, console };
    const f = new Function(...Object.keys(env), src.slice(a, b) + '; return { lyReadW, lyWriteW, lyJoinShort, lyWordFix };');
    const k = f(...Object.values(env));
    const W = k.lyReadW(c.text); k.lyJoinShort(W); await k.lyWordFix(W, () => {});
    const got = W.map(s => s.map(q => q[1]));
    let ok = JSON.stringify(got) === JSON.stringify(c.want);
    W.forEach(s => { for (let i = 1; i < s.length; i++) if (!(s[i][0] >= s[i - 1][0])) ok = false; });   // 낱말 순서·시각 차례
    if (ok && c.check) ok = !!c.check(W);
    console.log((ok ? '통과 ' : '실패 ') + c.name + (ok ? '' : '  → ' + JSON.stringify(W)));
    all = all && ok;
  }
  process.exit(all ? 0 : 1);
})();
