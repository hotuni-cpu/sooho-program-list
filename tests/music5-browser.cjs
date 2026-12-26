/* 5번 수호 뮤직 화면 시험: node tests/music5-browser.cjs [그림 둘 폴더]
 * 만든 소리만 쓰고, 공유 서버는 이 안에서 흉내 낸다(진짜 저장소·합주 신호에는 닿지 않는다). */
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert'), root = path.resolve(__dirname, '..'), shots = process.argv[2];
const { chromium } = require('playwright'), ORIGIN = 'http://127.0.0.1:47795', store = new Map(); let others = 1e9;
// 개인곡 저장소(둘째 계정 R2) 흉내: 서명까지 따로 계산해 맞는 것만 받는다
const R2 = 'https://' + 'ab'.repeat(16) + '.r2.cloudflarestorage.com', two = new Map(), box = new Map(), SECRET = 'fake-secret', { createHmac, createHash } = require('node:crypto'); let big = 0;
function signed(q, u) { const h = q.headers(), t = h['x-amz-date'], day = String(t).slice(0, 8), mac = (k, v) => createHmac('sha256', k).update(v).digest(), sc = day + '/auto/s3/aws4_request'; let k = 'AWS4' + SECRET; [day, 'auto', 's3', 'aws4_request'].forEach(v => { k = mac(k, v); });
  const c = [q.method(), u.pathname, u.search.slice(1), 'host:' + u.host, 'x-amz-content-sha256:' + h['x-amz-content-sha256'], 'x-amz-date:' + t, '', 'host;x-amz-content-sha256;x-amz-date', 'UNSIGNED-PAYLOAD'].join('\n'), g = mac(k, ['AWS4-HMAC-SHA256', t, sc, createHash('sha256').update(c).digest('hex')].join('\n')).toString('hex'); return h.authorization === `AWS4-HMAC-SHA256 Credential=fake-id/${sc}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${g}`; }
function fake2(r, q, u) { const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-amz-content-sha256, x-amz-date', 'access-control-allow-methods': 'GET, PUT, DELETE' }; if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h }); if (!signed(q, u)) return r.fulfill({ status: 403, headers: h });
  const nm = decodeURIComponent(u.pathname).replace(/^\/sooho-music\/?/, ''); if (!nm) { const p = u.searchParams.get('prefix') || '', all = [...two].filter(([n]) => n.startsWith(p)).map(([n, v]) => [n, v.b.length, v.at]); if (big && !p) all.push(['x', big, '']); const s0 = +(u.searchParams.get('continuation-token') || '0'), L = all.slice(s0, s0 + 4), more = s0 + 4 < all.length;   // 네 개씩 끊어 준다
    return r.fulfill({ headers: h, contentType: 'application/xml', body: `<?xml version="1.0"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>${more}</IsTruncated>${L.map(([n, z, a]) => `<Contents><Key>${n}</Key><Size>${z}</Size><LastModified>${a}</LastModified></Contents>`).join('')}${more ? `<NextContinuationToken>${s0 + 4}</NextContinuationToken>` : ''}</ListBucketResult>` }); }
  if (q.method() === 'PUT') { two.set(nm, { b: q.postDataBuffer(), at: new Date().toISOString() }); return r.fulfill({ headers: h }); } if (q.method() === 'DELETE') { two.delete(nm); return r.fulfill({ status: 204, headers: h }); } return two.has(nm) ? r.fulfill({ headers: h, body: two.get(nm).b }) : r.fulfill({ status: 404, headers: h }); }
const html = fs.readFileSync(path.join(root, 'music5.html'), 'utf8').replace(/\}\)\(\);\n<\/script>\n<\/body>/, 'window.T = { V, P, X, O, E, C, M, open, play, pause, seek, setPane, setTK, setLoop, analyze, upload, pull, reload, farList, pos, secs, show, chordAt, addFiles, tidy };\n})();\n</script>\n</body>');
assert(html.includes('window.T = '));
const TYPE = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.txt': 'text/plain', '.wasm': 'application/wasm', '.html': 'text/html' };
// 소리 일꾼(AudioWorklet)은 가로채기로 줄 수 없어서 이 컴퓨터 안의 작은 서버로 준다
const server = require('node:http').createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, ORIGIN).pathname), f = path.join(root, u); if (u === '/music5.html') { r.setHeader('Content-Type', 'text/html; charset=utf-8'); return r.end(html); } if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end(); } r.setHeader('Content-Type', TYPE[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
async function device(browser, o) {
  const cx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, o)), bad = [];
  await cx.routeWebSocket('**/*', s => s.close());
  await cx.route('**/*', async r => {
    const q = r.request(), u = new URL(q.url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (u.origin === R2) return fake2(r, q, u);
    if (u.hostname === 'sooho-guest.hotuni.workers.dev') return r.fulfill({ status: q.method() === 'OPTIONS' ? 204 : 503, headers: h, json: { error: '준비 전' } });   // 멤버 문은 tests/music5-guest.cjs 에서
    if (u.pathname === '/list') return r.fulfill({ headers: h, json: { items: [] } });
    if (u.hostname === 'sooho-sound.hotuni.workers.dev') {
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
      if (u.pathname === '/admin-room') { const ok = JSON.parse(q.postData()).key === 'test-key'; return r.fulfill({ status: ok ? 200 : 403, headers: h, json: { admin: ok } }); }
      if (u.pathname === '/r2/music-score') return r.fulfill({ headers: h, json: { items: [...store].map(([name, v]) => ({ name, size: v.b.length, at: v.at })), cursor: null } });
      if (/^\/r2\/music-(learn|notice|work)$/.test(u.pathname)) return r.fulfill({ headers: h, json: { items: /learn/.test(u.pathname) ? [{ name: 'x.json', size: others }] : [], cursor: null } });
      if (u.pathname === '/r2/secret/m5-store2.json') { if (q.method() === 'PUT') box.set('x', q.postData()); return box.size ? r.fulfill({ headers: h, body: box.get('x') }) : r.fulfill({ status: 404, headers: h }); }
      const nm = decodeURIComponent(u.pathname.replace('/r2/music-score/', '')); if (!/^m5__/.test(nm)) return r.abort();
      if (q.method() === 'PUT') { store.set(nm, { b: q.postDataBuffer(), at: new Date().toISOString() }); return r.fulfill({ headers: h, json: { ok: true } }); }
      if (q.method() === 'DELETE') { store.delete(nm); return r.fulfill({ headers: h, json: { ok: true } }); }
      return store.has(nm) ? r.fulfill({ headers: h, body: store.get(nm).b }) : r.fulfill({ status: 404, headers: h });
    }
    if (/\/tf\.min\.js$/.test(u.pathname) && process.env.TFJS) return r.fulfill({ path: process.env.TFJS, contentType: 'text/javascript', headers: h });
    return u.origin === ORIGIN ? r.continue() : r.abort();
  });
  const page = await cx.newPage(); page.on("pageerror", e => bad.push(e.message)); if (process.env.LOG) { page.on("console", m => console.log("  [" + m.type() + "]", m.text().slice(0, 200))); page.on("requestfailed", r => console.log("  실패", r.url().slice(0, 120), r.failure().errorText)); } page.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|\[W:onnxruntime/.test(m.text())) bad.push(m.text()); }); page.bad = bad; await page.goto(ORIGIN + '/music5.html'); return page;
}
// 32마디, ♩=120, C–G–Am–F. 앞 8마디는 노래 없음, 뒤 절반은 더 크다
const makeSong = () => {
  const SR = 44100, dur = 64, n = SR * dur, mk = () => [new Float32Array(n), new Float32Array(n)], S = { drums: mk(), bass: mk(), other: mk(), vocals: mk(), guitar: mk(), piano: mk() }, CH = [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]], hz = m => 440 * Math.pow(2, (m - 69) / 12);
  for (let i = 0; i < n; i++) { const t = i / SR, bar = Math.floor(t / 2), beat = Math.floor(t * 2) % 4, b = (t * 2) % 1 / 2, c = CH[bar % 4], loud = bar >= 16 && bar < 28 ? 1 : 0.5, env = Math.exp(-b * 5); let g = 0; c.forEach(m => { for (let h = 1; h < 5; h++) g += Math.sin(2 * Math.PI * hz(m + 12) * h * t) / h; });
    const kick = beat % 2 === 0 ? Math.sin(2 * Math.PI * 55 * b) * Math.exp(-b * 22) * (beat === 0 ? 0.8 : 0.5) : (Math.sin(i * 12.9898) * 43758.5453 % 1) * Math.exp(-b * 30) * 0.4;
    const put = (k, v) => { S[k][0][i] = v; S[k][1][i] = v; }; put('drums', kick * loud); put('bass', 0.25 * Math.sin(2 * Math.PI * hz(c[0] - 12) * t) * env); put('guitar', 0.06 * g * env * loud); put('piano', 0.02 * g); put('vocals', bar >= 8 && bar < 28 ? 0.15 * Math.sin(2 * Math.PI * hz(c[2] + 12) * t) : 0); }
  return S;
};
(async () => {
  await new Promise(ok => server.listen(47795, '127.0.0.1', ok));
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), shot = async (p, n) => { assert(!/\[object|undefined|NaN/.test(await p.evaluate(() => document.body.innerText)), n + ' 화면에 잘못된 글자'); if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  try {
    const pc = await device(browser, { viewport: { width: 1500, height: 900 } });
    await pc.waitForSelector('#gUs:not([hidden])'); await pc.click('#gWho'); await pc.fill('#gKey', 'wrong'); await pc.click('#gIn .cta'); await pc.waitForFunction(() => /맞지/.test(document.getElementById('gMsg').textContent)); await pc.fill('#gKey', 'test-key'); await pc.click('#gIn .cta'); await pc.waitForSelector('#gate', { state: 'hidden' });
    await pc.evaluate(async src => { const S = eval('(' + src + ')')(); await T.E.save({ name: '시험 노래.mp3', size: 111, dur: 64 }, S); await T.E.updateMeta('시험 노래.mp3|111', { m5add: 1, title: '시험 노래', artist: '만든 소리', genre: '시험', lyrics: { lines: ['첫 줄 노래가 시작되고', '둘째 줄이 이어진다', '셋째 줄 후렴처럼 크게'], times: [16.1, 20, 32] } }); await T.reload(); }, makeSong.toString());
    await shot(pc, 'pc-list'); await pc.click('.row.s'); await pc.waitForFunction(() => T.P.ready); console.log('열림');
    await pc.waitForFunction(() => T.P.d && !T.V.busy.size, null, { timeout: 280000 });
    const got = await pc.evaluate(() => ({ bpm: T.P.d.bpm, bars: T.P.bars.length, sec: T.P.d.sec, n: T.P.d.beats.length, first: T.P.d.beats[0], ch: T.P.ch.slice(0, 40), key: T.P.meta.keyName, has: !!T.P.d.ch })); console.log(JSON.stringify(got));
    assert(Math.abs(got.bpm - 120) <= 1); assert(got.sec.length >= 2); assert.strictEqual(got.sec[0].name, '인트로');
    if (got.has) { const say = i => got.ch[i]; assert.deepStrictEqual([say(1), say(5), say(9), say(13)], ['C', 'G', 'Am', 'F']); }
    else await pc.evaluate(async () => { const c = [0 * 14 + 1, 7 * 14 + 1, 9 * 14, 5 * 14 + 1]; T.P.d.ch = T.P.d.beats.map(t => c[Math.floor((t + 0.05) / 2) % 4]); await T.E.updateMeta(T.P.key, { m5: T.P.d }); T.setTK(1, 0); });
    // 재생: 카운트 한 마디 뒤에 움직인다
    await pc.evaluate(() => { T.seek(16); T.play(); }); await pc.waitForTimeout(1000); assert(Math.abs(await pc.evaluate(() => T.pos()) - 16) < 0.05, '세는 동안 멈춰 있어야 함'); await shot(pc, 'pc-count'); await pc.waitForTimeout(2600);
    const at = await pc.evaluate(() => T.pos()); assert(at > 16.8 && at < 18.8, '재생 위치 ' + at); await shot(pc, 'pc-play');
    // 반복·빠르기·조
    await pc.evaluate(() => { T.setLoop([16, 17]); T.setTK(0.8, 2); }); await pc.waitForTimeout(2500); const lp = await pc.evaluate(() => T.pos()); assert(lp >= 15.9 && lp <= 17.1, '반복 ' + lp); assert.strictEqual(await pc.evaluate(() => document.querySelector('.bd.on') && T.P.playing), true); assert.strictEqual(await pc.evaluate(() => T.P.ch[1]), 'D');
    await pc.evaluate(() => { T.setLoop(null); T.setTK(1, 0); T.pause(); T.seek(21); });
    await pc.click('[data-pane=lyrics]'); await pc.waitForTimeout(300); await shot(pc, 'pc-lyrics'); assert(await pc.locator('.w.on').count() > 3);
    await pc.click('[data-pane=chords]'); await pc.waitForTimeout(600); await shot(pc, 'pc-chords'); assert.strictEqual(await pc.locator('.ce.on').count(), 1);
    // 코드 고치기 → 저장 → 다시 열어도 남음
    await pc.click('#paneTop .cta'); await pc.locator('.br').nth(10).locator('.ce').first().click(); await pc.locator('#pop .gr12').first().locator('button', { hasText: /^E$/ }).click(); await pc.locator('#pop .q button', { hasText: /^7$/ }).click(); await shot(pc, 'pc-edit'); await pc.locator('#pop .cta').click(); await pc.waitForTimeout(300);
    const fx = await pc.evaluate(async () => { const m = await T.E.get(T.P.key), b = T.P.bars[10].at; return [m.m5.fix[b], T.P.ch[b]]; }); assert.deepStrictEqual(fx, [4 * 14 + 9, 'E7']);
    await pc.locator('#seg button').nth(1).click(); await pc.waitForTimeout(300); await shot(pc, 'pc-forms'); await pc.keyboard.press('Escape'); await pc.click('#bTK'); await shot(pc, 'pc-tk'); await pc.keyboard.press('Escape');
    // 메트로놈 창
    await pc.click('#bMetV'); await pc.click('.met5 [aria-label="강박 사운드 강조"]'); await pc.click('.met5 .sg button:last-child'); await pc.selectOption('.met5 select', 'wood'); await shot(pc, 'pc-metro'); assert.deepStrictEqual(await pc.evaluate(() => [T.O.acc, T.O.rate, T.O.snd]), [true, 2, 'wood']);
    await pc.click('.met5 [aria-label="메트로놈 트랙 표시"]'); assert.strictEqual(await pc.locator('.wv.met').count(), 0); await pc.click('.met5 [aria-label="메트로놈 트랙 표시"]'); await pc.click('.met5 .sg button:nth-child(2)'); await pc.keyboard.press('Escape'); await pc.click('#bSecs'); await shot(pc, 'pc-secs'); await pc.keyboard.press('Escape');
    // 악보 (TFJS=tf.min.js 자리를 주면 진짜 엔진으로)
    if (process.env.TFJS) {
      await pc.evaluate(() => { const f = T.E.stemMono; T.E.stemMono = async (...a) => { const x = await f(...a); return x && x.subarray(0, 44100 * 16); }; });   // 시험 기계에는 그래픽 장치가 없어 앞 16초만 읽는다
      await pc.click('[data-pane=tab]'); await pc.click('#paneIn .cta'); await pc.waitForSelector('.tr', { timeout: 400000 });
      const bass = await pc.evaluate(() => { const b = T.P.d.tab.bass.filter(x => x[0] >= 64 && x[0] < 128 && x[0] % 4 === 0), want = [36, 31, 33, 29]; return b.filter(x => x[1] === want[Math.floor(x[0] / 16) % 4]).length + '/' + b.length; });
      console.log('베이스 맞은 음', bass, await pc.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(T.P.d.tab).map(([k, v]) => [k, v.length])))));
      await shot(pc, 'pc-tab');
      for (const [i, n] of [[1, 'bass'], [2, 'vocal']]) { await pc.locator('#seg button').nth(i).click(); await pc.waitForTimeout(300); await shot(pc, 'pc-tab-' + n); }
      await pc.locator('#seg button').nth(0).click();
    }
    // 다른 기기로
    await pc.evaluate(() => T.upload(T.P.key)); assert.strictEqual(store.size, 6, '빈 악기(그 외)는 올리지 않는다'); console.log('올린 크기', [...store.values()].reduce((s, v) => s + v.b.length, 0)); await pc.evaluate(() => T.show('lib')); await shot(pc, 'pc-list2');
    // 개인곡 저장소: 틀린 열쇠는 저장하지 않고, 맞으면 잠가서 두고, 노래를 옮긴 뒤 휴대폰이 거기서 받는다
    // 뒤로 가기: 창 → 가사 → 곡 → 목록 차례로, 앞으로도
    { const st = () => pc.evaluate(() => [T.V.view, T.V.pane, !document.getElementById('pop').hidden || document.getElementById('dlg').open].join()), is = async w => { try { await pc.waitForFunction(w => [T.V.view, T.V.pane, !document.getElementById('pop').hidden || document.getElementById('dlg').open].join() === w, w, { timeout: 5000 }); } catch (e) { assert.strictEqual(await st(), w); } }, back = () => pc.evaluate(() => history.back()), k = await pc.evaluate(() => { T.setPane(''); T.show('lib'); return T.V.songs.find(m => !m.trash && (m.state || 'ready') === 'ready').key; });
      await is('lib,,false'); await pc.evaluate(k => T.open(k), k); await is('play,,false'); await pc.click('[data-pane=lyrics]'); await is('play,lyrics,false'); await pc.click('#bTK'); await is('play,lyrics,true'); await back(); await is('play,lyrics,false'); await pc.click('#bTK'); await pc.keyboard.press('Escape'); await is('play,lyrics,false'); await back(); await is('play,,false'); await back(); await is('lib,,false'); await pc.evaluate(() => history.forward()); await is('play,,false'); await back(); await is('lib,,false'); }
    await pc.click('#side :text("설정")'); await shot(pc, 'pc-set'); assert.strictEqual(await pc.locator('#pop .mi').count(), 11); await pc.click('#pop :text("저장소와 남은 공간")'); await pc.waitForFunction(() => /약 \d+곡/.test(document.querySelector('#dlg').textContent)); await shot(pc, 'pc-store'); await pc.click('#dlg :text("개인곡 저장소 연결")');
    const put = async s => { const I = pc.locator('#dlg input'); await I.nth(0).fill(R2); await I.nth(2).fill('fake-id'); await I.nth(3).fill(s); await pc.click('#dlg button:text-is("연결")'); }; await put('wrong'); await pc.waitForFunction(() => /받아 주지 않아요/.test(document.querySelector('#dlg').textContent)); assert.deepStrictEqual([two.size, box.size, await pc.evaluate(() => T.C.two())], [0, 0, false]); await shot(pc, 'pc-link');
    // 다른 프로그램 자료로 localStorage 가 가득 차 있어도 연결되고, 새로 열어도 남는다. 열쇠는 잠긴 채로만 둔다
    const stuffed = await pc.evaluate(() => { let t = 'x'.repeat(1 << 20), i = 0; while (t.length) { try { localStorage.setItem('other.' + i++, t); } catch (e) { t = t.slice(0, t.length >> 1); } } return Object.keys(localStorage).length; });
    await put(SECRET); await pc.waitForFunction(() => /새 노래를 둘 곳/.test(document.querySelector('#dlg').textContent)); await pc.waitForTimeout(400); await shot(pc, 'pc-store2'); assert(!/fake/.test(box.get('x')) && two.size === 0); assert.strictEqual(await pc.evaluate(() => T.C.target()), 2); await pc.click('#dlg :text("닫기")');
    const kept = await pc.evaluate(async () => { const o = await T.C.kv.all(); return JSON.stringify([o, Object.entries(localStorage).filter(([k]) => !/^other/.test(k))]); }); assert(!/fake-/.test(kept) && /"box"/.test(kept)); const page2 = await pc.context().newPage(); await page2.goto(ORIGIN + '/music5.html'); await page2.waitForFunction(() => window.T && T.C.two() && T.V.songs.length, null, { timeout: 20000 }); assert.strictEqual(await page2.evaluate(() => Object.keys(localStorage).filter(k => /^other/.test(k)).length) > 0 && stuffed > 0, true); await page2.close(); console.log('가득 찬 localStorage 에서도 연결');

    big = 9.8e9; assert.strictEqual(await pc.evaluate(async () => { await T.C.space(2, true); try { await T.C.move(T.P.meta.cloud, 2); } catch (e) { return e.full; } }), true); assert.deepStrictEqual([store.size, two.size], [6, 0]); big = 0; await pc.evaluate(() => T.C.space(2, true));
    assert.strictEqual(await pc.locator('.row.s').count(), 0); await pc.click('#side .sl:has-text("◆ 더노리 밴드")'); await pc.click('.row.s .ib:last-child'); await pc.click('#pop :text("개인곡 저장소로 옮기기")'); await pc.waitForFunction(() => /옮겼어요/.test(document.querySelector('#toast').textContent)); assert.deepStrictEqual([store.size, two.size], [0, 6]); await pc.click('#side :text-is("Play")'); await pc.waitForSelector('.row.s'); console.log('개인곡 저장소로 옮김');
    const ph = await device(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await ph.waitForSelector('#gUs:not([hidden])'); await ph.click('#gWho'); await ph.fill('#gKey', 'test-key'); await ph.click('#gIn .cta'); await ph.waitForFunction(() => T.V.far.length === 1); await shot(ph, 'ph-list'); await ph.click('.row.s'); await ph.waitForFunction(() => T.P.ready, null, { timeout: 60000 });
    const src = await pc.evaluate(async () => Array.from((await T.E.stemInt16('시험 노래.mp3|111', 'drums')).slice(44100 * 40, 44100 * 40 + 8000))), dst = await ph.evaluate(async () => Array.from((await T.E.stemInt16('시험 노래.mp3|111', 'drums')).slice(44100 * 40 - 400, 44100 * 40 + 8400)));
    let best = 0, bs = -1; for (let d = 0; d <= 800; d += 2) { let c = 0; for (let i = 0; i < 8000; i += 2) c += src[i] * dst[i + d]; if (c > bs) { bs = c; best = d; } } console.log('받은 뒤 밀림(표본)', (best - 400) / 2); assert(Math.abs(best - 400) <= 4);
    assert.strictEqual(await ph.evaluate(() => T.P.ch[T.P.bars[10].at]), 'E7'); await ph.evaluate(() => { T.seek(20); }); await ph.waitForTimeout(400); await shot(ph, 'ph-play'); await ph.tap('[data-pane=lyrics]'); await ph.waitForTimeout(400); await shot(ph, 'ph-lyrics'); await ph.tap('[data-pane=chords]'); await ph.waitForTimeout(400); await shot(ph, 'ph-chords');
    // 휴대폰: 코드 포지션 · 악보 고르기 · 아래에서 올라오는 창들
    const snap = async n => { await ph.waitForTimeout(250); await shot(ph, 'ph-' + n); }, close = () => ph.keyboard.press('Escape');
    await ph.locator('#seg button').nth(1).tap(); await snap('form'); assert.strictEqual(await ph.locator('.fp .two b').count(), 2); await ph.tap('#round button'); await snap('gear'); await close(); await ph.locator('#seg button').nth(0).tap(); await ph.tap('[data-pane=tab]'); await snap('tab'); assert.strictEqual(await ph.locator('.pick5 button').count(), 3);
    await ph.tap('#pill .mx'); await ph.tap('#pMet'); await snap('metro'); await ph.locator('.dial .rw button').nth(1).tap(); assert(Math.abs(await ph.evaluate(() => T.P.tempo) - 121 / 120) < 0.002); await ph.tap('.dial .rs'); await close();
    await ph.tap('#pKey'); await ph.locator('.dial .rw button').nth(1).tap(); await snap('key'); assert.strictEqual(await ph.locator('.dial .vl').textContent(), 'Db'); await ph.tap('.dial .rs'); assert.strictEqual(await ph.evaluate(() => T.P.semis), 0); await close();
    await ph.tap('#pMore'); await snap('opt'); await ph.tap('.op:has-text("박자 세기")'); await snap('count'); await ph.locator('.dial .rw button').nth(0).tap(); assert.strictEqual(await ph.locator('.dial .vl').textContent(), '3'); await ph.tap('.sh5 .lt'); await ph.tap('.op:has-text("섹션 편집하기")'); await snap('sect'); await close(); await ph.tap('.trk[data-n=drums] .n button'); await snap('track'); await close();
    await ph.tap('#pSec'); await snap('secs'); await ph.evaluate(() => { T.seek(16); T.play(); }); await ph.waitForTimeout(3200); assert((await ph.evaluate(() => T.pos())) > 16.3); await ph.evaluate(() => T.pause()); await ph.tap('#pSec');
    await ph.tap('#pBack'); await snap('home'); await ph.tap('#nav button:nth-child(2)'); await snap('sets'); await ph.tap('#nav button:nth-child(3)'); await snap('set'); await ph.tap('#nav button:nth-child(1)'); await ph.waitForSelector('.row.s');
    // 무료 공간: 저장소 전체가 10GB 가까이 차면 올리지 않는다
    others = 8.6e9; big = 9.8e9; const was = two.size, before = [...two.values()].map(v => v.at).join(); const full = await pc.evaluate(async () => { const a = await T.C.space(1, true), b = await T.C.space(2, true); let e = ''; try { await T.C.push(T.P.key); } catch (x) { e = x.full; } return [a.left, b.left, e]; }); assert.deepStrictEqual([full, two.size, [...two.values()].map(v => v.at).join()], [[0, 0, true], was, before]); others = 1e9; big = 0; await pc.evaluate(() => Promise.all([T.C.space(1, true), T.C.space(2, true)]));
    // 1번 악보에서 나눈 곡은 개인곡 저장소가 연결돼 있어도 원래 저장소로
    const one = await pc.evaluate(async () => { const n = 44100 * 6, w = () => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.sin(i / 20) * 0.3; return a; }, m = await T.E.save({ name: '1번 곡.mp3', size: 5, dur: 6, backend: 'webgpu' }, { vocals: [w(), w()], bass: [w(), w()] }), list = async () => { await T.reload(); return [...document.querySelectorAll('#side .sl')].find(b => /더노리 밴드/.test(b.textContent)).textContent.replace(/\D+/g, ''); }, before = await list(), r = await T.C.push(m.key), at = T.C.at(r.cloud), after = await list(), hero = (T.V.list = 'one', await T.reload(), document.querySelector('#hero').textContent + '|' + document.querySelectorAll('.row.s').length), t = T.C.target(); await T.C.remove(r.cloud); await T.E.remove(m.key); T.V.list = ''; return [at, t, before, after, await list(), (await T.E.lists()).some(l => l.id === 'one'), hero, T.C.fromOne(await T.E.get('시험 노래.mp3|111'))]; }); console.log('1번 곡', one); assert.deepStrictEqual(one.slice(0, 6), [1, 2, '1', '1', '0', false]); assert(/^◆ 더노리 밴드1개 파일/.test(one[6]) && /\|1$/.test(one[6])); await pc.click('#side .sl:has-text("더노리 밴드")'); await shot(pc, 'pc-one'); await pc.click('#side :text-is("Play")');
    // 밝은 화면 · 휴지통에 넣고 되돌리기
    await pc.evaluate(() => { document.documentElement.dataset.theme = 'light'; T.open('시험 노래.mp3|111'); }); await pc.waitForTimeout(600); await shot(pc, 'pc-light');
    await pc.evaluate(() => T.show('lib')); await pc.click('.row.s .ib:last-child'); await shot(pc, 'pc-menu'); await pc.click('#pop :text("휴지통")'); await pc.waitForFunction(() => !document.querySelector('.row.s'));
    assert(await pc.evaluate(async () => (await T.E.get('시험 노래.mp3|111')).trash > 0)); await pc.click('#side :text("휴지통")'); await pc.waitForSelector('.row.s'); await shot(pc, 'pc-trash'); await pc.click('.row.s'); await pc.click('#pop :text("되돌리기")'); await pc.waitForFunction(() => !document.querySelector('.row.s'));
    assert(!(await pc.evaluate(async () => (await T.E.get('시험 노래.mp3|111')).trash)));
    // 악기별 zip 넣기: 제목에 Bass 가 들어 있어도, 기타가 두 개여도 제자리에
    const zip = await pc.evaluate(async () => { const K = '시험 노래.mp3|111', E = T.E, w = n => E.stemWav(K, n), g = await w('guitar'), t = 'Bass Song-'; const files = [[t + 'vocals-C major-120bpm.wav', await w('vocals')], [t + 'drums-C major-120bpm.wav', await w('drums')], [t + 'bass-C major-120bpm.wav', await w('bass')], [t + 'lead guitar-C major-120bpm.wav', g], [t + 'rhythm guitar-C major-120bpm.wav', g], [t + 'metronome-C major-120bpm.wav', await w('drums')]];
      const f = new File([E.makeZip(files)], 'Bass Song.zip'); await T.addFiles([f]); for (let i = 0; i < 600; i++) { const m = await E.get(E.keyOf(f)); if (m.state !== 'wait') break; await new Promise(r => setTimeout(r, 100)); }
      const k = E.keyOf(f), m = await E.get(k), out = { state: m.state, err: m.err, dur: m.dur }; if (m.state !== 'ready') return out; for (const n of ['vocals', 'drums', 'bass', 'guitar']) { const a = await E.stemInt16(K, n), b = await E.stemInt16(k, n); let x = 0, y = 0; for (let i = 44100 * 60; i < 44100 * 80; i++) { x += a[i] * b[i]; y += a[i] * a[i]; } out[n] = Math.round(x / y * 100) / 100; } return out; });
    console.log('zip', JSON.stringify(zip)); assert.deepStrictEqual([zip.state, zip.vocals, zip.drums, zip.bass, zip.guitar], ['ready', 1, 1, 1, 2]);
    // 조와 BPM 이 빈 곡, 예전 방법으로 찾은 곡을 저절로 채운다
    await pc.waitForFunction(async () => { if (T.V.run || T.V.busy.size) return false; const m = (await T.E.list()).find(x => x.key !== '시험 노래.mp3|111'); return !!(m.m5 && m.m5.ch); }, null, { timeout: 120000, polling: 1000 }); await pc.waitForTimeout(1500);
    const filled = await pc.evaluate(async () => { const E = T.E, a = '시험 노래.mp3|111', b = (await E.list()).find(m => m.key !== a).key, A = await E.get(a); A.m5.v = 1; A.m5.bpm = 121; await E.updateMeta(a, { m5: A.m5, keyName: 'F#' }); await E.updateMeta(b, { bpm: 0, keyName: '', kv: 0, m5: null }); await T.reload(); await T.tidy(); const x = await E.get(a), y = await E.get(b); return [x.keyName, x.m5.bpm, y.keyName, y.bpm || (y.m5 && y.m5.bpm), !!y.m5, y.kv]; });
    console.log('조와 빠르기 채움', JSON.stringify(filled)); assert.deepStrictEqual(filled.slice(0, 2), ['C', 120]); assert(filled[2] && filled[3]); assert(await pc.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.strictEqual(await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.strictEqual(pc.bad.concat(ph.bad).join('\n'), ''); console.log('수호 뮤직 화면 통과');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
