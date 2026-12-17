// node tests/horizontal-check.js
const { chromium, viewerPage } = require('./viewer-browser');
async function check(browser, canvas) {
  const page = await viewerPage(browser, canvas);
  await page.evaluate(() => {
    const { AT, S, el, loadScore } = viewerTest;
    el.selProfile.value = 'scoretab';
    const bars = fn => Array.from({ length: 44 }, (_, i) => fn(i)).join(' | ');
    const notes = bars(i => i % 7 === 2 ? '0.3.1' : i % 4 ? '0.3.4 2.2.4 2.1.4 2.2.4'
      : '0.3.8 0.3.8 2.1.8 0.3.8 2.2.8 0.3.8 2.1.8 2.2.8');
    const tex = ['\\title "Horizontal"', '\\tempo 120', '.',
      '\\track "Vocal"', '\\staff {score} \\tuning piano \\instrument 0', bars(() => 'r.1'),
      '\\track "Bass"', '\\staff {score tabs} \\tuning G2 D2 A1 E1 \\clef F4 \\instrument 33', notes,
      '\\track "Piano"', '\\staff {score} \\tuning piano \\instrument 0', bars(() => 'a3.2 d4.2'),
      '\\track "Guitar"', '\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 25', notes].join('\n');
    const sc = AT.importer.ScoreLoader.loadAlphaTex(tex, S.api.settings);
    sc.masterBars[5].isDoubleBar = true;
    sc.masterBars[8].isRepeatStart = true;
    sc.masterBars[11].repeatCount = 2;
    sc.tracks[1].staves[0].bars[14].barLineRight = AT.model.BarLineStyle.LightLight;
    viewerTest.signature = () => JSON.stringify(sc.tracks.map(t => t.staves[0].bars.map(b => [b.barLineLeft, b.barLineRight])));
    viewerTest.before = viewerTest.signature();
    loadScore(sc, '', true);
  });
  await page.waitForFunction(() => viewerTest.S.layoutReady && viewerTest.S.score.title === 'Horizontal' && viewerTest.entries().length >= 44);
  for (const scale of [0.65, 0.85, 1, 1.25, 1.65]) {
    await page.evaluate(z => {
      const { S } = viewerTest;
      S.layoutReady = false;
      S.api.settings.display.scale = S.scale = z;
      S.api.updateSettings();
      S.api.render();
    }, scale);
    await page.waitForFunction(() => viewerTest.S.layoutReady);
    await page.evaluate(({ canvas, scale }) => {
      const { S, el, signature, before } = viewerTest, row = S.systems[0], surface = el.at.querySelector('.at-surface');
      const verify = (ok, what) => { if (!ok) throw Error(scale + '× ' + what); };
      verify(S.hz && S.systems.length === 1 && row.staffs.length === 6 && row.bars.length === 44, '4파트 6보표');
      verify(signature() === before && !document.querySelector('.hzdbl'), '원본 수정 또는 중복 선');
      const last = row.barBounds.at(-1), pad = surface.clientWidth - last.x - last.w;
      verify(pad >= 0 && pad < 20, '마지막 마디 잘림 또는 과도한 여백 ' + pad);
      const tiles = [...surface.children];
      if (canvas) {
        verify(tiles.length > 1 && tiles.every(t => t.querySelector('canvas')?.width >= parseFloat(t.style.width) - 0.01), '캔버스 경계 잘림');
        return;
      }
      const lines = tiles.flatMap(tile => [...tile.querySelectorAll('rect[fill="#111111"]')].map(r => ({
        x: parseFloat(tile.style.left) + +r.getAttribute('x'), y: +r.getAttribute('y'),
        w: +r.getAttribute('width'), h: +r.getAttribute('height')
      })).filter(r => r.h > scale * 25));
      for (const b of row.barBounds) {
        const n = b.index + 1, edge = b.x + b.w;
        // H는 굵은 선, T는 가는 선. 8마디 뒤는 도돌이표 시작, 12마디 뒤는 끝, 44마디 뒤는 끝세로줄.
        const shape = n === 8 ? 'HT' : n === 12 || n === 44 ? 'TH' : n % 4 === 0 || n === 6 || n === 15 ? 'TT' : 'T';
        const near = lines.filter(r => Math.abs(r.x - edge) < 14 * scale).sort((a, b) => a.x - b.x);
        verify(near.length === 6 * shape.length, n + '마디 선 개수 ' + near.length);
        for (let i = 0; i < shape.length; i++) {
          const group = near.slice(i * 6, i * 6 + 6);
          verify(new Set(group.map(r => r.y)).size === 6 && group.every(r => Math.abs(r.x - group[0].x) < 0.05 &&
            (r.w > scale * 3 ? 'H' : 'T') === shape[i]), n + '마디 세로선 위치 또는 굵기');
        }
      }
    }, { canvas, scale });
  }
  const results = await page.evaluate(() => {
    const { S, el, entries, drawCursor, cursorFast } = viewerTest;
    const start = entries().find(e => e.index === 16).start, paper = el.paper;
    const anchor = paper.getBoundingClientRect().left + paper.clientWidth * 0.3, top = el.clip.getBoundingClientRect().top;
    let now = 5000;
    performance.now = () => now;
    S.playing = true;
    try {
      const jumps = [16.67, 33, 50, 80, 100].map(dt => {
        S.hzMotion = S.hzUserT = null;
        let first, prev, max = 0;
        for (let frame = 0; frame * dt < 20000; frame++) {
          now += dt;
          (frame % 3 ? cursorFast : drawCursor)(start + 1.92 * frame * dt);
          const x = paper.scrollLeft, cursor = document.querySelector('.curbeat').getBoundingClientRect();
          if (!frame) first = prev = x;
          if (x < prev || el.clip.getBoundingClientRect().top !== top) throw Error(dt + 'ms 역방향 또는 수직 이동');
          if (!cursor.width || Math.abs(cursor.left + 1 - anchor) > 1) throw Error(dt + 'ms 커서 고정 실패');
          max = Math.max(max, x - prev); prev = x;
        }
        const widest = Math.max(...S.systems[0].barBounds.map(b => b.w));
        if (prev - first < 1000 || max > widest * dt / 2000 + 2) throw Error(dt + 'ms 정지 또는 급이동 ' + max);
        return dt + 'ms ' + max + 'px';
      });
      paper.dispatchEvent(new WheelEvent('wheel', { deltaX: -100, cancelable: true }));
      const moved = paper.scrollLeft;
      now += 2000;
      drawCursor(start);
      if (paper.scrollLeft !== moved) throw Error('수동 스크롤 중 자동 이동');
      now += 600;
      drawCursor(start);
      if (paper.scrollLeft >= moved) throw Error('따라가기 재개 실패');
      drawCursor(entries().at(-1).end - 1);
      if (Math.abs(paper.scrollLeft + paper.clientWidth - paper.scrollWidth) > 1) throw Error('마지막 마디 이동 실패');
      drawCursor(0);
      if (paper.scrollLeft !== 0) throw Error('처음으로 돌아가기 실패');
      return jumps;
    } finally { delete performance.now; S.playing = false; }
  });
  await page.click('#btnHz');
  await page.waitForFunction(() => !viewerTest.S.hz && viewerTest.S.layoutReady && viewerTest.S.systems.length > 1);
  if (!await page.evaluate(() => viewerTest.signature() === viewerTest.before)) throw Error('페이지 전환 후 악보 변경');
  console.log(canvas ? 'Canvas' : 'SVG', '확대율 5종과 페이지 전환 통과, 프레임당 최대 이동', results.join(', '));
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try { for (const canvas of [false, true]) await check(browser, canvas); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
