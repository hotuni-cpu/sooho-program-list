// 12번(ytweb12.html) 화면 시험: 기기별 화면, 유튜브 주소 거르기, a-Shell 명령·안드로이드 앱 주소 만들기. 진짜 a-Shell·앱·유튜브는 쓰지 않는다.
// 실행: node tests/ytweb12-check.cjs  (playwright 필요)
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
const root = path.resolve(__dirname, '..');
(async () => {
  const site = http.createServer((q, s) => { fs.readFile(path.join(root, decodeURIComponent(q.url.split('?')[0])), (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': 'text/html; charset=utf-8' }); s.end(e ? '' : d); }); }).listen(47402);
  const browser = await chromium.launch();
  const open = async as => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(String(e)));
    page.went = [];
    await page.addInitScript(() => { window.__went = []; window.__yt12go = u => window.__went.push(u); });   // 다른 앱을 여는 주소를 붙잡아 적어 둔다
    await page.goto('http://127.0.0.1:47402/ytweb12.html?as=' + as);
    return page;
  };
  const went = p => p.evaluate(() => window.__went);
  // ── 아이폰
  let p = await open('ios');
  const y = await p.evaluate(() => ({
    ok: ['https://youtu.be/jNQXAC9IVRw?si=x', 'https://www.youtube.com/watch?v=jNQXAC9IVRw&t=3', 'https://m.youtube.com/shorts/jNQXAC9IVRw', 'https://music.youtube.com/watch?v=jNQXAC9IVRw'].map(window.__yt12.videoId),
    bad: ['https://evil.example/watch?v=jNQXAC9IVRw', 'https://youtube.com.evil.example/watch?v=jNQXAC9IVRw', 'https://youtu.be/abc";rm -rf ~;"', 'https://www.youtube.com/watch?v=jNQXAC9IVRw";ls;"', 'jNQXAC9IVRw', ''].map(window.__yt12.videoId),
    mp4: window.__yt12.iosCommand('jNQXAC9IVRw', 'mp4', 720), m4a: window.__yt12.iosCommand('jNQXAC9IVRw', 'm4a', 720), odd: window.__yt12.iosCommand('jNQXAC9IVRw', 'mp4', 99999),
    setup: window.__yt12.SETUP
  }));
  assert.deepEqual(y.ok, Array(4).fill('jNQXAC9IVRw'));
  assert.deepEqual(y.bad, Array(6).fill(''));                                   // 명령에 딴 글자를 섞으려는 주소는 버린다
  assert.equal(y.mp4, 'yt-dlp --no-playlist -f "bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]/b[ext=mp4][height<=720]/b[ext=mp4]" --merge-output-format mp4 -P ~/Documents/YouTube -o "%(title).80B.%(ext)s" "https://www.youtube.com/watch?v=jNQXAC9IVRw"');
  assert.equal(y.m4a, 'yt-dlp --no-playlist -f "ba[ext=m4a]" -P ~/Documents/YouTube -o "%(title).80B.%(ext)s" "https://www.youtube.com/watch?v=jNQXAC9IVRw"');
  assert.ok(y.odd.includes('[height<=720]'));
  assert.equal(y.setup, 'python3 -m pip install -U "yt-dlp[default]" yt-dlp-apple-webkit-jsi');
  assert.equal(await p.isVisible('.card.only.ios'), true); assert.equal(await p.isVisible('.card.only.android'), false); assert.equal(await p.isVisible('.card.only.pc'), false);
  const top = () => p.evaluate(() => document.getElementById('go').getBoundingClientRect().top + scrollY);
  const y0 = await top();
  await p.click('#go'); assert.match(await p.textContent('#msg'), /유튜브 주소를 넣어/);
  await p.fill('#url', 'https://example.com/a'); await p.click('#go'); assert.deepEqual(await went(p), []);
  await p.fill('#url', 'https://youtu.be/jNQXAC9IVRw?si=abc'); await p.click('#go');
  assert.deepEqual(await went(p), ['ashell:' + encodeURIComponent(y.mp4)]);     // a-Shell 로 넘기는 주소
  assert.equal(decodeURIComponent((await went(p))[0].slice(7)), y.mp4);          // a-Shell 이 % 글자를 풀면 원래 명령
  await p.click('#seg button[data-kind=m4a]'); await p.click('#go');
  assert.equal((await went(p))[1], 'ashell:' + encodeURIComponent(y.m4a));
  await p.click('#iosSetup'); assert.equal((await went(p))[2], 'ashell:' + encodeURIComponent(y.setup));
  assert.equal(Math.round(await top()), Math.round(y0));   // 단추 자리가 밀리지 않음
  assert.equal(await p.getAttribute('#btnHome', 'href'), 'index.html');
  await p.screenshot({ path: '/tmp/ytweb12-ios.png', fullPage: true }); assert.deepEqual(p.errors, []);
  // ── 안드로이드
  p = await open('android');
  assert.equal(await p.isVisible('.card.only.android'), true); assert.equal(await p.isVisible('#seg'), false);
  await p.fill('#url', 'https://www.youtube.com/watch?v=yBtUn_RAEt0&list=PL1'); await p.click('#go');
  assert.deepEqual(await went(p), ['sooho://download11?url=' + encodeURIComponent('https://www.youtube.com/watch?v=yBtUn_RAEt0')]);
  await p.screenshot({ path: '/tmp/ytweb12-android.png', fullPage: true }); assert.deepEqual(p.errors, []);
  // ── PC
  p = await open('pc');
  await p.fill('#url', 'https://youtu.be/jNQXAC9IVRw'); await p.click('#go');
  assert.match(await p.textContent('#msg'), /9번이나 10번/); assert.deepEqual(await went(p), []); assert.deepEqual(p.errors, []);
  await browser.close(); site.close();
  console.log('ytweb12 화면 시험 통과');
})().catch(e => { console.error(e); process.exit(1); });
