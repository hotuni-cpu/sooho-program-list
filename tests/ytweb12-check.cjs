// 12번(ytweb12.html) 화면 시험: 가짜 중계 서버(tests/yt-relay-mock.mjs)와 가짜 PC 로 맡기기 → 진행 → 파일 저장까지. 진짜 서버·유튜브에는 닿지 않는다.
// 실행: node tests/ytweb12-check.cjs  (playwright 필요)
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), { createHash } = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT || '/opt/npm-tools/node_modules/playwright');
const root = path.resolve(__dirname, '..'), RELAY = 'http://127.0.0.1:47401', REAL = 'https://sooho-sound.hotuni.workers.dev';
const token = 'p'.repeat(43), hash = createHash('sha256').update(token).digest('hex'), claim = '11111111-1111-4111-8111-111111111111';
const pc = (p, body, extra) => fetch(RELAY + p, { method: extra ? 'PUT' : 'POST', headers: Object.assign({ 'x-yt-worker': token, 'content-type': 'application/json' }, extra && extra.headers),
  body: extra ? extra.body : JSON.stringify(body) }).then(r => r.json());
(async () => {
  const mock = await import('./yt-relay-mock.mjs');
  const relay = await mock.serve(47401, { ADMIN_KEY: 'test-admin', VIEW_KEY: 'member', MODELS: mock.makeStore() });
  const site = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': 'text/html; charset=utf-8' }); s.end(e ? '' : d); }); }).listen(47402);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  // 진짜 서버 주소로 가는 요청을 가짜 서버로 돌린다(깃허브 화면에서 온 것처럼)
  await ctx.route(REAL + '/**', async route => {
    const q = route.request();
    const r = await fetch(RELAY + new URL(q.url()).pathname, { method: q.method(), headers: { origin: 'https://hotuni-cpu.github.io', 'content-type': 'application/json' }, body: q.postData() || undefined });
    route.fulfill({ status: r.status, headers: Object.assign(Object.fromEntries(r.headers), { 'access-control-allow-origin': '*' }), body: Buffer.from(await r.arrayBuffer()) });
  });
  const msg = () => page.textContent('#msg'), U = 'http://127.0.0.1:47402/ytweb12.html';
  await page.goto(U); await page.waitForTimeout(300);
  assert.match(await msg(), /관리자 암호/);                                  // 암호 없는 기기
  const box0 = await page.locator('#go').boundingBox();
  await page.evaluate(() => localStorage.setItem('sooho.shKey', 'wrong')); await page.reload(); await page.waitForTimeout(1500);
  assert.match(await msg(), /관리자 암호/);
  await page.evaluate(() => localStorage.setItem('sooho.shKey', 'test-admin')); await page.reload(); await page.waitForTimeout(600);
  assert.match(await msg(), /아직 이어지지 않았어요/);                        // 짝짓기 전
  await fetch(RELAY + '/yt/pair', { method: 'POST', headers: { origin: 'https://hotuni-cpu.github.io', 'content-type': 'application/json' }, body: JSON.stringify({ key: 'test-admin', hash }) });
  await page.reload(); await page.waitForTimeout(600);
  assert.match(await msg(), /주소를 넣고/);
  await page.fill('#url', 'https://example.com/x'); await page.click('#go');
  assert.match(await msg(), /유튜브 주소를/);
  await page.click('#seg button[data-kind=mp3]');
  await page.fill('#url', 'https://youtu.be/jNQXAC9IVRw'); await page.click('#go'); await page.waitForTimeout(500);
  assert.match(await msg(), /기다리고 있어요/);
  assert.equal(await page.isDisabled('#go'), true); assert.equal(await page.isDisabled('#cancelBtn'), false);
  const job = (await pc('/yt/claim', { claim })).job; assert.equal(job.kind, 'mp3');
  await pc('/yt/progress', { claim, id: job.id, pct: 45, step: 'pc' });
  await page.waitForTimeout(3500);
  assert.match(await msg(), /집 PC가 받고 있어요 · 45%/);
  await page.screenshot({ path: '/tmp/ytweb12-run.png' });
  await page.reload(); await page.waitForTimeout(800);                       // 다시 열어도 이어서 보임
  assert.match(await msg(), /45%/);
  const bytes = Buffer.alloc(50000, 7);
  await pc('/yt/part/' + job.id + '/0', null, { headers: { 'x-yt-claim': claim, 'content-type': 'application/octet-stream' }, body: bytes });
  await pc('/yt/finish', { claim, id: job.id, state: 'done', parts: 1, size: bytes.length, name: '노래.mp3' });
  const download = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.waitForTimeout(100)]).then(a => a[0]);
  // 저절로 내려받기가 시작됨. 파일 이름 머리말은 가짜 서버에 직접 물어 확인한다(시험 도구의 가로채기는 내려받기 이름을 전하지 않음)
  const head = await fetch(download.url().replace(REAL, RELAY), { method: 'HEAD' });
  assert.match(head.headers.get('content-disposition'), /filename\*=UTF-8''%EB%85%B8%EB%9E%98\.mp3$/);
  assert.equal(fs.statSync(await download.path()).size, 50000);
  await page.waitForTimeout(500);
  assert.match(await msg(), /다 됐어요 · 노래\.mp3/);
  assert.match(await page.getAttribute('#saveLink', 'href'), /\/yt\/file\//);
  assert.equal(await page.isDisabled('#go'), false);
  const box1 = await page.locator('#go').boundingBox();
  assert.equal(Math.round(box0.y), Math.round(box1.y));                      // 단추 자리가 밀리지 않음
  await page.screenshot({ path: '/tmp/ytweb12-done.png' });
  // 취소
  await page.fill('#url', 'https://www.youtube.com/watch?v=yBtUn_RAEt0'); await page.click('#seg button[data-kind=mp4]'); await page.click('#go'); await page.waitForTimeout(500);
  await page.click('#cancelBtn'); await page.waitForTimeout(500);
  assert.match(await msg(), /취소했어요/);
  assert.equal((await pc('/yt/claim', { claim })).job, null);
  assert.deepEqual(errors, []);
  await browser.close(); relay.close(); site.close();
  console.log('ytweb12 화면 시험 통과');
})().catch(e => { console.error(e); process.exit(1); });
