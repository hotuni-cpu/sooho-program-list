/* 소리 공유 서버(worker/sound-worker.js) 시험 — GitHub 을 흉내 낸 가짜 fetch 로 경로·암호·크기·덮어쓰기를 확인한다.
 *   node tests/sound-worker.js  */
const path = require('path');
const worker = require(path.join(__dirname, '..', 'worker', 'sound-worker.js')).default;
const NAME = 'a'.repeat(24) + '.audio';
const calls = [];
let assets = [];          // 릴리스 첨부 파일 목록
let releaseExists = true;
const jsonBodies = {};   // 릴리스 .json 첨부의 내용 (이름 → 글)
const blobs = {};        // 올린 첨부 파일의 실제 내용 (이름 → 바이트)
let honorRange = false;  // 받기에서 Range 를 지켜 206 으로 줄지
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method || 'GET' });
  const u = String(url);
  if (u.includes('/releases/tags/')) return releaseExists ? new Response(JSON.stringify({ id: 7, assets }), { status: 200 }) : new Response('{}', { status: 404 });
  if (u.endsWith('/releases') && init.method === 'POST') { releaseExists = true; return new Response(JSON.stringify({ id: 7, assets }), { status: 201 }); }
  if (u.includes('/releases/assets/') && init.method === 'DELETE') { const id = +u.split('/').pop(); assets = assets.filter(a => a.id !== id); return new Response(null, { status: 204 }); }
  if (u.startsWith('https://uploads.github.com/')) { const name = decodeURIComponent(new URL(u).searchParams.get('name')); const buf = init.body; blobs[name] = new Uint8Array(buf instanceof ArrayBuffer ? buf : (typeof buf === 'string' ? new TextEncoder().encode(buf) : buf)); assets.push({ id: Math.floor(Math.random() * 1e9), name, size: buf.byteLength, browser_download_url: 'https://github.com/dl/' + name }); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://github.com/dl/')) { const n = u.slice('https://github.com/dl/'.length); const rg = init.headers && init.headers.Range; if (blobs[n] && !jsonBodies[n]) { if (honorRange && rg) { const [a, b] = rg.slice(6).split('-').map(Number); return new Response(blobs[n].slice(a, b + 1), { status: 206 }); } return new Response(blobs[n], { status: 200 }); } return jsonBodies[n] ? new Response(jsonBodies[n], { status: 200 }) : new Response(new Uint8Array([1, 2, 3]), { status: 200 }); }
  // 가짜 ntfy (합주 신호): 올리면 쌓고, /json?since= 은 그 뒤 것을 한 줄씩 흘려 보냄(없으면 계속 열어 둠)
  if (u.startsWith('https://ntfy.sh/')) {
    const tp = u.slice('https://ntfy.sh/'.length);
    if ((init.method || 'GET') === 'POST') { ntfyMsgs.push({ id: 'm' + (ntfyMsgs.length + 1) + 'abcdefgh', time: 1, event: 'message', message: String(init.body) }); return new Response('{}', { status: 200 }); }
    const since = new URL(u).searchParams.get('since'); const k = ntfyMsgs.findIndex(m => m.id === since);
    const out = (k >= 0 ? ntfyMsgs.slice(k + 1) : /^[0-9]+$/.test(since) ? ntfyMsgs.slice(ntfySinceTimeFrom) : ntfyMsgs);
    const enc = new TextEncoder();
    const stream = new ReadableStream({ start(c) { c.enqueue(enc.encode(JSON.stringify({ event: 'open' }) + '\n')); out.forEach(m => c.enqueue(enc.encode(JSON.stringify(m) + '\n'))); if (init.signal) init.signal.addEventListener('abort', () => { try { c.error(new Error('abort')); } catch (e) { /* 무시 */ } }); } });
    return new Response(stream, { status: 200 });
  }
  return new Response('unexpected ' + u, { status: 500 });
};
const ntfyMsgs = []; let ntfySinceTimeFrom = 0;
const env = { GH_TOKEN: 'gh', UPLOAD_KEY: 'pw', REPO: 'o/r', TAG: 'sounds' };
const req = (method, p, opts = {}) => new Request('https://w.example' + p, { method, ...opts });
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? '통과 ' : '실패 ') + msg); if (!cond) fail++; };

(async () => {
  // 1) 잘못된 이름은 404
  ok((await worker.fetch(req('GET', '/s/../x.json'), env)).status === 404, '잘못된 이름은 404');
  ok((await worker.fetch(req('GET', '/s/' + 'b'.repeat(24) + '.exe'), env)).status === 404, '허용되지 않은 확장자는 404');
  // 2) 올리기는 암호 없이 (2026-12-03 수호: 밴드원 누구나 올리기)
  const body = new Uint8Array([9, 9, 9]);
  let r = await worker.fetch(req('PUT', '/s/' + NAME, { body, headers: { 'Content-Type': 'audio/mpeg' } }), env);
  ok(r.status === 200, '암호 없이 올리기 됨');
  r = await worker.fetch(req('PUT', '/s/' + NAME, { body: new Uint8Array(0), headers: { 'Content-Type': 'audio/mpeg', Authorization: 'Bearer pw' } }), env);
  ok(r.status === 400, '빈 파일은 400');
  // 3) 올리기 → 같은 이름 두 번 올리면 하나만 남음
  r = await worker.fetch(req('PUT', '/s/' + NAME, { body, headers: { 'Content-Type': 'audio/mpeg', Authorization: 'Bearer pw' } }), env);
  ok(r.status === 200, '암호가 맞으면 올리기 성공');
  r = await worker.fetch(req('PUT', '/s/' + NAME, { body: new Uint8Array([7, 7]), headers: { 'Content-Type': 'audio/mpeg', Authorization: 'Bearer pw' } }), env);
  ok(r.status === 200 && assets.filter(a => a.name === NAME).length === 1, '같은 이름은 덮어써서 하나만 남음');
  // 4) 내려받기: 있으면 본문 그대로 + CORS, 없으면 404
  r = await worker.fetch(req('GET', '/s/' + NAME), env);
  const got = new Uint8Array(await r.arrayBuffer());
  ok(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === '*' && got.length === 2 && got[0] === 7, '받기: 본문과 CORS 헤더 확인');
  r = await worker.fetch(req('GET', '/s/' + 'c'.repeat(24) + '.json'), env);
  ok(r.status === 404, '없는 파일은 404');
  // 5) 릴리스가 없으면 올릴 때 만들고, 받을 때는 만들지 않음
  releaseExists = false; assets = [];
  r = await worker.fetch(req('GET', '/s/' + NAME), env);
  ok(r.status === 404 && !calls.some(c => c.method === 'POST' && c.url.endsWith('/releases')), '받기만 할 때는 릴리스를 만들지 않음');
  r = await worker.fetch(req('PUT', '/s/' + NAME, { body, headers: { 'Content-Type': 'audio/mpeg', Authorization: 'Bearer pw' } }), env);
  ok(r.status === 200 && calls.some(c => c.method === 'POST' && c.url.endsWith('/releases')), '릴리스가 없으면 만든 뒤 올림');
  // 6) 크기 제한
  r = await worker.fetch(req('PUT', '/s/' + NAME, { body, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(200 * 1024 * 1024), Authorization: 'Bearer pw' } }), env);
  ok(r.status === 413, '95MB 를 넘으면 413');
  r = await worker.fetch(req('OPTIONS', '/s/' + NAME), env);
  ok(r.status === 204 && r.headers.get('Access-Control-Allow-Headers').includes('Authorization'), 'CORS 사전 요청 응답');
  // 8) 목록: 제목·시각·소리 유무, 최신순, 해시 이름이 아닌 파일은 뺌
  const A = 'd'.repeat(24), B = 'e'.repeat(24);
  jsonBodies[A + '.json'] = JSON.stringify({ title: '걸어서 하늘까지', at: 2000, key: 'k1' });
  jsonBodies[B + '.json'] = JSON.stringify({ at: 1000, key: 'k2' });   // 제목 없는 예전 파일
  assets = [
    { id: 1, name: A + '.json', browser_download_url: 'https://github.com/dl/' + A + '.json', size: 10 },
    { id: 2, name: A + '.audio', browser_download_url: 'https://github.com/dl/' + A + '.audio', size: 10 },
    { id: 3, name: B + '.json', browser_download_url: 'https://github.com/dl/' + B + '.json', size: 10 },
    { id: 4, name: 'x.json', browser_download_url: 'https://github.com/dl/x.json', size: 10 },
  ];
  releaseExists = true;
  r = await worker.fetch(req('GET', '/list'), env);
  const lj = await r.json();
  ok(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === '*', '목록: 200 + CORS');
  ok(lj.items.length === 2 && lj.items[0].id === A && lj.items[0].title === '걸어서 하늘까지' && lj.items[0].sound === true, '목록: 제목·소리 유무, 최신순, 이름 형식 아닌 파일 제외');
  ok(lj.items[1].title === '' && lj.items[1].sound === false, '목록: 제목 없는 예전 파일도 보임');
  assets = []; releaseExists = false;
  r = await worker.fetch(req('GET', '/list'), env);
  ok((await r.json()).items.length === 0, '목록: 릴리스가 없으면 빈 목록');
  // 관리자 암호로 삭제·암호 확인 (2026-12-04). 시험용 암호는 가짜 값
  env.ADMIN_KEY = 'test-admin'; env.VIEW_KEY = 'test-view';
  for (const [k, want] of [['test-admin', 'admin'], ['test-view', 'member'], ['nope', '']]) { const rr = await worker.fetch(req('POST', '/check', { body: JSON.stringify({ key: k }), headers: { 'Content-Type': 'application/json' } }), env); ok((await rr.json()).role === want, '암호 확인: ' + (want || '틀림')); }
  // 관리자 암호로 삭제 (2026-12-04): 틀린 열쇠는 403, 관리자 암호면 그 id 의 파일을 모두 지운다. 목록에는 폴더 표시(kind·folder)도 나온다
  releaseExists = true; assets = [];
  const D = 'd'.repeat(24);
  for (const ext of ['json', 'gp', 'audio']) {
    if (ext === 'json') jsonBodies[D + '.json'] = JSON.stringify({ title: '지울 곡', at: 5, kind: 'score', folder: 'f'.repeat(24), gpName: '지울 곡.gp' });
    await worker.fetch(req('PUT', '/s/' + D + '.' + ext, { body: ext === 'json' ? jsonBodies[D + '.json'] : new Uint8Array([1, 2, 3]), headers: { 'Content-Type': 'application/octet-stream' } }), env);
  }
  r = await worker.fetch(req('GET', '/list'), env); const lk = await r.json();
  ok(lk.items.length === 1 && lk.items[0].kind === 'score' && lk.items[0].folder === 'f'.repeat(24) && lk.items[0].gpName === '지울 곡.gp', '목록: 종류·폴더·파일명 정보');
  r = await worker.fetch(req('DELETE', '/s/' + D, { headers: { Authorization: 'Bearer 1234' } }), env);
  ok(r.status === 403 && assets.filter(a => a.name !== 'list-index.json').length === 3, '삭제: 틀린 열쇠는 403, 파일 그대로');
  r = await worker.fetch(req('DELETE', '/s/' + D, { headers: { Authorization: 'Bearer ' + env.ADMIN_KEY } }), env);
  ok(r.status === 200 && assets.filter(a => a.name !== 'list-index.json').length === 0, '삭제: 관리자 암호면 그 곡의 파일 모두 삭제');
  // 항목 40개(2026-12-08 「그전에 만든 폴더가 사라져버렸어」): 한 번에 바깥 요청 50번 한도 안에서, 몇 번 부르면 모두 나오는지
  { assets = []; const ids = []; for (let i = 0; i < 40; i++) { const id = (i.toString(16).padStart(2, '0')).repeat(12); ids.push(id); jsonBodies[id + '.json'] = JSON.stringify({ title: '곡 ' + i, at: 100 + i, kind: i % 5 ? 'score' : 'folder' }); await worker.fetch(req('PUT', '/s/' + id + '.json', { body: jsonBodies[id + '.json'], headers: { 'Content-Type': 'application/json' } }), env); }
    let n = 0, worst = 0, lj = null; for (let t = 0; t < 6; t++) { const c0 = calls.length; lj = await (await worker.fetch(req('GET', '/list'), env)).json(); n++; worst = Math.max(worst, calls.slice(c0).reduce((q, c) => q + (c.url.startsWith('https://github.com/dl/') ? 2 : 1), 0)); if (!lj.more) break; }
    ok(lj.items.length === 40 && !lj.more, '목록: 항목 40개가 모두 나옴 (' + n + '번 부름)'); ok(worst <= 45, '목록: 한 번에 바깥 요청 ' + worst + '번 (50번 한도 안)');
    const c1 = calls.length; lj = await (await worker.fetch(req('GET', '/list'), env)).json(); ok(lj.items.length === 40 && calls.length - c1 <= 2, '목록: 다 읽은 뒤에는 요청 ' + (calls.length - c1) + '번으로 끝');
    assets = []; }

  // Claude 커넥터(MCP) 입구 (2026-12-04 수호: 「클로드 버전에서도 공유 폴더」)
  const rpc = async (method, params, id = 1) => { const rr = await worker.fetch(req('POST', '/mcp', { body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' } }), env); return rr.status === 202 ? null : rr.json(); };
  const call = async args => JSON.parse((await rpc('tools/call', { name: 'request', arguments: args })).result.content[0].text);
  const b64 = u => Buffer.from(u).toString('base64'), unb64 = s => new Uint8Array(Buffer.from(s || '', 'base64'));
  let j = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
  ok(j.result.protocolVersion === '2025-06-18' && j.result.capabilities.tools, 'MCP: 시작 인사');
  ok((await worker.fetch(req('POST', '/mcp', { body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env)).status === 202, 'MCP: 알림은 202');
  j = await rpc('tools/list', {});
  ok(j.result.tools.length === 1 && j.result.tools[0].name === 'request', 'MCP: 도구 목록');
  ok((await worker.fetch(req('GET', '/mcp'), env)).status === 405, 'MCP: GET 은 405');
  releaseExists = true; assets = [];
  let o = await call({ method: 'POST', path: '/check', body: b64(new TextEncoder().encode(JSON.stringify({ key: 'test-view' }))), contentType: 'application/json' });
  ok(o.status === 200 && JSON.parse(Buffer.from(o.body, 'base64').toString()).role === 'member', 'MCP: 암호 확인');
  // 큰 파일을 조각 3개로 올리고, 조각으로 받아 원래와 같은지
  const E = 'e'.repeat(24), big = new Uint8Array(2500); for (let i = 0; i < big.length; i++) big[i] = (i * 7) & 255;
  const cut = [big.slice(0, 1000), big.slice(1000, 2000), big.slice(2000)];
  for (let k = 0; k < 3; k++) { o = await call({ method: 'PUT', path: '/s/' + E + '.audio', body: b64(cut[k]), part: k, parts: 3, contentType: 'audio/mpeg' }); ok(o.status === 200, 'MCP: 조각 ' + (k + 1) + '/3 올리기'); }
  ok(assets.filter(a => a.name === E + '.audio').length === 1, 'MCP: 마지막 조각에서 합침');
  { const lj = JSON.stringify(await (await worker.fetch(req('GET', '/list'), env)).json()); ok(!/\.p\d/.test(lj) && !/\.m\d/.test(lj), 'MCP: 남은 임시 조각은 목록에 안 나옴'); }
  // 조각 40개(묶음 2개 + 남은 조각): 한 번의 호출이 바깥 요청 50번(무료 요금제 한도, 받기는 넘겨주기까지 2번으로 침)을 넘지 않고, 합친 내용이 원래와 같은지 (2026-12-08 「Too many subrequests」)
  { const H = '9'.repeat(24), big2 = new Uint8Array(40 * 300 + 77); for (let i = 0; i < big2.length; i++) big2[i] = (i * 13 + 5) & 255; let worst = 0, okAll = true;
    for (let k = 0; k < 41; k++) { const c0 = calls.length; const r2 = await call({ method: 'PUT', path: '/s/' + H + '.audio', body: b64(big2.slice(k * 300, (k + 1) * 300)), part: k, parts: 41, contentType: 'audio/mpeg' }); if (r2.status !== 200) okAll = false;
      const used = calls.slice(c0).reduce((n, c) => n + (c.url.startsWith('https://github.com/dl/') ? 2 : 1), 0); worst = Math.max(worst, used); }
    const gotB = blobs[H + '.audio']; ok(okAll && gotB && gotB.length === big2.length && gotB.every((v, i) => v === big2[i]), 'MCP: 조각 41개 올리기 — 합친 내용이 원래와 같음');
    ok(worst <= 45, 'MCP: 한 번의 호출에서 바깥 요청 ' + worst + '번 (50번 한도 안)');
    const left = assets.filter(a => /\.[pm]\d+$/.test(a.name)).length; await call({ method: 'PUT', path: '/s/' + H + '.audio', body: b64(big2.slice(0, 300)), part: 0, parts: 2, contentType: 'audio/mpeg' });
    ok(assets.filter(a => /\.[pm]\d+$/.test(a.name)).length < left, 'MCP: 다음에 올리기 시작할 때 남은 조각을 치움 (' + left + ' → ' + assets.filter(a => /\.[pm]\d+$/.test(a.name)).length + ')'); }
  for (const hr of [false, true]) {
    honorRange = hr; const got = [];
    for (let off = 0, tot = 1; off < tot;) { o = await call({ method: 'GET', path: '/s/' + E + '.audio', offset: off, length: 900 }); tot = o.total; const u = unb64(o.body); got.push(...u); off += u.length; if (!u.length) break; }
    ok(got.length === big.length && got.every((v, i) => v === big[i]), 'MCP: 조각으로 받기 ' + (hr ? '(Range 206)' : '(Range 무시)') + ' 원래와 같음');
  }
  honorRange = false;
  o = await call({ method: 'GET', path: '/s/' + 'c'.repeat(24) + '.gp' });
  ok(o.status === 404, 'MCP: 없는 파일은 404');
  o = await call({ method: 'PUT', path: '/s/' + E + '.gp', body: b64(new Uint8Array([5, 6])), contentType: 'application/octet-stream' });
  ok(o.status === 200 && assets.some(a => a.name === E + '.gp'), 'MCP: 작은 파일은 한 번에 올리기');
  o = await call({ method: 'GET', path: '/list' });
  ok(o.status === 200 && Array.isArray(JSON.parse(Buffer.from(o.body, 'base64').toString()).items), 'MCP: 목록');
  o = await call({ method: 'DELETE', path: '/s/' + E, auth: 'wrong' });
  ok(o.status === 403, 'MCP: 틀린 열쇠로 삭제 403');
  o = await call({ method: 'DELETE', path: '/s/' + E, auth: env.ADMIN_KEY });
  ok(o.status === 200 && !assets.some(a => a.name.startsWith(E)), 'MCP: 관리자 암호로 삭제');
  o = await call({ method: 'GET', path: '/pair' });
  ok(o.status === 404, 'MCP: 정해진 경로 밖은 404');
  // 합주 신호
  r = await worker.fetch(req('GET', '/band/time'), env); ok(r.status === 200 && (await r.json()).now > 0, '합주: 서버 시각');
  r = await worker.fetch(req('POST', '/band/send', { body: 'not json' }), env); ok(r.status === 400, '합주: JSON 이 아니면 400');
  r = await worker.fetch(req('POST', '/band/send', { body: JSON.stringify({ t: 'go', id: 'g1', bar: 20 }) }), env); ok(r.status === 200 && ntfyMsgs.length === 1, '합주: 보내기 → ntfy 에 올림');
  ntfySinceTimeFrom = 0;
  let bj = await (await worker.fetch(req('GET', '/band/wait?since=123'), env)).json();
  ok(bj.msgs.length === 1 && bj.msgs[0].bar === 20 && bj.last === ntfyMsgs[0].id, '합주: 기다리기 → 온 신호와 마지막 id');
  o = await call({ method: 'POST', path: '/band/send', body: b64(new TextEncoder().encode(JSON.stringify({ t: 'go', id: 'g2', bar: 7 }))), contentType: 'application/json' });
  ok(o.status === 200 && ntfyMsgs.length === 2, 'MCP: 합주 보내기');
  o = await call({ method: 'GET', path: '/band/wait?since=' + bj.last });
  bj = JSON.parse(Buffer.from(o.body, 'base64').toString());
  ok(o.status === 200 && bj.msgs.length === 1 && bj.msgs[0].id === 'g2', 'MCP: 합주 기다리기 (since 뒤 것만)');
  // 오류 수정 기록 (2026-12-05): fix-<24>.json 은 암호 없이 덮어쓰고, 목록에는 안 나오고, JSON·크기만 받음
  const FX = 'fix-' + 'd'.repeat(24) + '.json';
  r = await worker.fetch(req('PUT', '/s/' + FX, { body: JSON.stringify({ app: 'sooho-fixlog', items: [{ bar: 3 }] }), headers: { 'Content-Type': 'application/json' } }), env);
  ok(r.status === 200, '오류 수정 기록 올리기');
  r = await worker.fetch(req('PUT', '/s/' + FX, { body: 'not json' }), env); ok(r.status === 400, '오류 수정 기록: JSON 이 아니면 400');
  r = await worker.fetch(req('PUT', '/s/fix-zz.json', { body: '{}' }), env); ok(r.status === 400 || r.status === 404, '오류 수정 기록: 이름이 틀리면 거절');
  r = await worker.fetch(req('PUT', '/s/fix-' + 'e'.repeat(24) + '.pdf', { body: new Uint8Array([37, 80, 68, 70]), headers: { 'Content-Type': 'application/pdf' } }), env); ok(r.status === 200, '오류 수정 원본 PDF 올리기');
  r = await worker.fetch(req('PUT', '/s/fix-' + 'e'.repeat(24) + '.exe', { body: '{}' }), env); ok(r.status !== 200, '오류 수정: 허용 안 된 종류는 거절');
  r = await worker.fetch(req('GET', '/list'), env); const fxl = await r.json(); ok(!JSON.stringify(fxl).includes('fix-'), '오류 수정 기록은 목록에 안 나옴');
  // 나눈 음원 (2026-12-19): stm1-<24>.json·s-악기.mp3 는 받고, 공유 목록에는 안 나옴
  const SN = 'stm1-' + 'f'.repeat(24);
  r = await worker.fetch(req('PUT', '/s/' + SN + '.s-vocal.mp3', { body: new Uint8Array([1, 2, 3]), headers: { 'Content-Type': 'audio/mpeg' } }), env); ok(r.status === 200, '나눈 음원 올리기');
  r = await worker.fetch(req('PUT', '/s/' + SN + '.json', { body: '{"v":1,"stems":["vocals"]}', headers: { 'Content-Type': 'application/json' } }), env); ok(r.status === 200, '나눈 음원 목록 올리기');
  r = await worker.fetch(req('GET', '/s/' + SN + '.s-vocal.mp3'), env); ok(r.status === 200 && (await r.arrayBuffer()).byteLength === 3, '나눈 음원 받기');
  o = await call({ method: 'GET', path: '/s/' + SN + '.s-vocal.mp3', offset: 0, length: 2 }); ok(o.status === 200 && o.total === 3, 'MCP: 나눈 음원 받기');
  for (const bad of ['.s-flute.mp3', '.audio', '.gp']) { r = await worker.fetch(req('PUT', '/s/' + SN + bad, { body: new Uint8Array([1]) }), env); ok(r.status === 400, '나눈 음원: ' + bad + ' 은 거절'); }
  r = await worker.fetch(req('GET', '/list'), env); ok(!JSON.stringify(await r.json()).includes('f'.repeat(24)), '나눈 음원은 공유 목록에 안 나옴');
  console.log(fail ? '실패 ' + fail : '소리 공유 서버 시험 모두 통과');
  process.exit(fail ? 1 : 0);
})();
