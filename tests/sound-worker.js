/* 소리 공유 서버(worker/sound-worker.js) 시험 — GitHub 을 흉내 낸 가짜 fetch 로 경로·암호·크기·덮어쓰기를 확인한다.
 *   node tests/sound-worker.js  */
const path = require('path');
const worker = require(path.join(__dirname, '..', 'worker', 'sound-worker.js')).default;
const NAME = 'a'.repeat(24) + '.audio';
const calls = [];
let assets = [];          // 릴리스 첨부 파일 목록
let releaseExists = true;
const jsonBodies = {};   // 릴리스 .json 첨부의 내용 (이름 → 글)
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method || 'GET' });
  const u = String(url);
  if (u.includes('/releases/tags/')) return releaseExists ? new Response(JSON.stringify({ id: 7, assets }), { status: 200 }) : new Response('{}', { status: 404 });
  if (u.endsWith('/releases') && init.method === 'POST') { releaseExists = true; return new Response(JSON.stringify({ id: 7, assets }), { status: 201 }); }
  if (u.includes('/releases/assets/') && init.method === 'DELETE') { const id = +u.split('/').pop(); assets = assets.filter(a => a.id !== id); return new Response(null, { status: 204 }); }
  if (u.startsWith('https://uploads.github.com/')) { const name = decodeURIComponent(new URL(u).searchParams.get('name')); const buf = init.body; assets.push({ id: Math.floor(Math.random() * 1e9), name, size: buf.byteLength, browser_download_url: 'https://github.com/dl/' + name }); return new Response('{}', { status: 201 }); }
  if (u.startsWith('https://github.com/dl/')) { const n = u.slice('https://github.com/dl/'.length); return jsonBodies[n] ? new Response(jsonBodies[n], { status: 200 }) : new Response(new Uint8Array([1, 2, 3]), { status: 200 }); }
  return new Response('unexpected ' + u, { status: 500 });
};
const env = { GH_TOKEN: 'gh', UPLOAD_KEY: 'pw', REPO: 'o/r', TAG: 'sounds' };
const req = (method, p, opts = {}) => new Request('https://w.example' + p, { method, ...opts });
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? '통과 ' : '실패 ') + msg); if (!cond) fail++; };

(async () => {
  // 1) 잘못된 이름은 404
  ok((await worker.fetch(req('GET', '/s/../x.json'), env)).status === 404, '잘못된 이름은 404');
  ok((await worker.fetch(req('GET', '/s/' + 'b'.repeat(24) + '.exe'), env)).status === 404, '허용되지 않은 확장자는 404');
  // 2) 암호 없이 올리면 401
  const body = new Uint8Array([9, 9, 9]);
  let r = await worker.fetch(req('PUT', '/s/' + NAME, { body, headers: { 'Content-Type': 'audio/mpeg', Authorization: 'Bearer wrong' } }), env);
  ok(r.status === 401, '암호가 틀리면 401');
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
  ok(r.status === 200 && r.headers.get('Access-Control-Allow-Origin') === '*' && got.length === 3, '받기: 본문과 CORS 헤더 확인');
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
  // 7) 암호를 설정하지 않은 서버는 올리기를 모두 막음
  r = await worker.fetch(req('PUT', '/s/' + NAME, { body, headers: { 'Content-Type': 'audio/mpeg', Authorization: 'Bearer ' } }), { ...env, UPLOAD_KEY: '' });
  ok(r.status === 401, '서버에 암호가 없으면 올리기 불가');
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
  console.log(fail ? '실패 ' + fail : '소리 공유 서버 시험 모두 통과');
  process.exit(fail ? 1 : 0);
})();
