// node tests/melody-cursor-check.js — 보컬과 반주가 다른 리듬을 연주할 때 실제 음표 위치와 커서를 대조한다.
const { chromium, viewerPage } = require('./viewer-browser');
async function check(browser, canvas) {
  const page = await viewerPage(browser, canvas);
  await page.evaluate(() => {
    const { AT, S, el, loadScore } = viewerTest;
    el.selProfile.value = 'scoretab';
    const bass = '0.3.4 2.2.4 2.1.4 2.2.16 2.1.16 2.2.16 3.1.16';
    const tex = ['\\title "Melody"', '\\tempo 120', '.',
      '\\track "Vocal"', '\\staff {score} \\tuning piano \\instrument 0', 'r.1 | a3.1 | a3.2 d4.2 | a3.4 b3.4 r.2',
      '\\track "Bass"', '\\staff {score tabs} \\tuning G2 D2 A1 E1 \\clef F4 \\instrument 33', Array(4).fill(bass).join(' | '),
      '\\track "Piano"', '\\staff {score} \\tuning piano \\instrument 0', Array(4).fill('a3.2 d4.2').join(' | ')].join('\n');
    const sc = AT.importer.ScoreLoader.loadAlphaTex(tex, S.api.settings);
    loadScore(sc, '', true);
  });
  await page.waitForFunction(() => viewerTest.S.layoutReady && viewerTest.S.score.title === 'Melody' && viewerTest.entries().length === 4);
  if (await page.evaluate(() => viewerTest.S.hz)) await page.click('#btnHz');
  await page.waitForFunction(() => !viewerTest.S.hz && viewerTest.S.layoutReady);
  const error = await page.evaluate(() => {
    const { S, drawCursor, cursorFast, entries } = viewerTest;
    const rows = S.api.boundsLookup.staffSystems.flatMap(s => s.bars);
    let worst = 0;
    S.playing = true;
    try {
      for (const e of entries()) {
        // 보컬 뒤에 건반이 오는 화면에서도 실제 베이스와 비교한다.
        const bars = rows.find(m => m.index === e.index).bars;
        const vocal = bars.find(b => b.bar.staff.track.name === 'Vocal');
        const bass = bars.find(b => b.bar.staff.track.name === 'Bass');
        for (let k = 0; k < 4; k++) {
          const start = k * 960;
          const note = vocal.beats.find(b => b.beat.playbackStart === start && !b.beat.isRest) ||
            bass.beats.find(b => b.beat.playbackStart === start);
          (k ? cursorFast : drawCursor)(e.start + start);
          const actual = +document.querySelector('.curbeat').dataset.x;
          worst = Math.max(worst, Math.abs(actual - note.onNotesX));
        }
      }
    } finally { S.playing = false; }
    return worst;
  });
  await page.close();
  if (!(error < 0.06)) throw Error('멜로디 박 위치 오차 ' + error + 'px');
  console.log(canvas ? 'Canvas' : 'SVG', '보컬과 반주 16박 커서 최대 오차', error.toFixed(3), 'px');
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try { for (const canvas of [false, true]) await check(browser, canvas); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
