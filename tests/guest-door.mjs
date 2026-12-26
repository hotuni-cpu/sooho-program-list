/* 멤버 문(worker/guest.js) 시험 — 가짜 저장소만 쓴다. node tests/guest-door.mjs */
import assert from 'node:assert/strict';
import { guestRoute, LIMIT } from '../worker/guest.js';
const r2 = new Map(); let tag = 0;
const MODELS = {
  async get(k) { const o = r2.get(k); return o ? { etag: o.etag, size: o.b.length, body: o.b, json: async () => JSON.parse(o.b), text: async () => o.b } : null; }, async head(k) { return r2.get(k) || null; },
  async put(k, b, o) { const old = r2.get(k), c = o && o.onlyIf; if (c && (c.etagMatches ? !old || old.etag !== c.etagMatches : !!old)) return null; r2.set(k, { b, etag: 'e' + ++tag }); return {}; },
  async list({ prefix }) { return { objects: [...r2].filter(x => x[0].startsWith(prefix)).map(([key, v]) => ({ key, size: v.b.length, uploaded: '2026' })), truncated: false }; },
};
const ADMIN = 'admin-test', env = { MODELS, GUEST_SECRET: 'x'.repeat(64), SOUND: { fetch: async (u, o) => { const ok = JSON.parse(o.body).key === ADMIN && o.headers.Origin === 'https://hotuni-cpu.github.io'; return new Response(JSON.stringify({ admin: ok }), { status: ok ? 200 : 403 }); } } }, b2 = new Map(), writes = [];
globalThis.fetch = async (url, o) => {
  const u = new URL(url), [, bucket, ...rest] = u.pathname.split('/'), k = bucket + '/' + rest.join('/'), q = u.searchParams; assert.match(o.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=/); if (o.method !== 'GET') writes.push(o.method + ' ' + u.host + '/' + k);
  if (o.method === 'PUT') { const b = typeof o.body === 'string' ? o.body : await new Response(o.body).text(); b2.set(k, (b2.get(k) || []).concat(b)); return new Response(''); }
  if (q.has('versions')) return new Response([...b2].filter(x => x[0].startsWith(bucket + '/' + q.get('prefix'))).flatMap(([n, v]) => v.map((_, i) => `<Version><Key>${n.slice(bucket.length + 1)}</Key><VersionId>${i}</VersionId><IsLatest>${i === v.length - 1}</IsLatest></Version>`)).join(''));
  if (q.has('list-type')) return new Response([...b2].filter(x => x[0].startsWith(bucket + '/' + q.get('prefix'))).map(([n, v]) => `<Contents><Key>${n.slice(bucket.length + 1)}</Key><Size>${v.at(-1).length}</Size><LastModified>2026</LastModified></Contents>`).join(''));
  if (o.method === 'DELETE') { assert.ok(q.has('versionId')); const v = b2.get(k); if (v) { v.splice(+q.get('versionId'), 1); if (!v.length) b2.delete(k); } return new Response(null, { status: 204 }); }
  return b2.has(k) ? new Response(b2.get(k).at(-1)) : new Response('', { status: 404 });
};
const go = async (m, path, key, body, ip) => { const raw = typeof body === 'string', b = body == null ? undefined : raw ? body : JSON.stringify(body), r = await guestRoute(new Request('https://x/g/' + path, { method: m, body: b, headers: Object.assign({ 'cf-connecting-ip': ip || '1' }, key ? { Authorization: 'Bearer ' + key } : {}, b ? { 'content-length': String(b.length) } : {}) }), env), t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, t }; };
const pw = c => c.repeat(64), song = 'a'.repeat(16), f = p => `m5__${song}__${p}`, A = ADMIN;

let r = await go('POST', 'join', '', { id: '민수', pw: pw('1') }); assert.equal(r.s, 200); const a = r.j.token; const b = (await go('POST', 'join', '', { id: 'Jin', pw: pw('2') })).j.token;
assert.equal((await go('POST', 'join', '', { id: 'jin', pw: pw('3') })).s, 409); assert.equal((await go('POST', 'join', '', { id: '../x', pw: pw('3') })).s, 400);
assert.equal((await go('POST', 'start', a, { song, files: { vocals: 5 } })).s, 503);   // 저장소 연결 전
assert.equal((await go('POST', 'admin', a, { action: 'status' })).s, 403); assert.equal((await go('POST', 'admin', 'view-test', { action: 'status' })).s, 401);
const two = { url: 'https://' + 'c'.repeat(32) + '.r2.cloudflarestorage.com', bucket: 'two', id: 'i', secret: 's2-secret' };
r = await go('POST', 'admin', A, { action: 'keys', guest: { url: 's3.us-west-004.backblazeb2.com', bucket: 'sooho-guest-1', id: 'k', secret: 'b2-secret' }, two }); assert.equal(r.s, 200); assert.ok(r.j.stores.length === 1 && r.j.two); assert.ok(!r.t.includes('secret')); assert.ok(![...r2.values()].some(o => /-secret/.test(o.b))); assert.equal(b2.size, 0);
// 자기 노래만
assert.equal((await go('PUT', 'f/me/' + f('vocals.mp3'), a, 'hello')).s, 409); assert.equal((await go('POST', 'start', a, { song, files: { vocals: 5 } })).s, 200);
assert.equal((await go('PUT', 'f/me/' + f('vocals.mp3'), a, 'too long')).s, 413); assert.equal((await go('PUT', 'f/me/' + f('vocals.mp3'), a, 'hello')).s, 200); assert.equal((await go('PUT', 'f/me/' + f('meta.json'), a, '{"t":1}')).s, 200); assert.equal((await go('PUT', 'f/me/' + f('meta.json'), a, '{"t":2}')).s, 200);
assert.equal((await go('PUT', 'f/me/' + f('bass.mp3'), a, 'x')).s, 409);
assert.equal((await go('GET', 'list/me', a)).j.items.length, 2); assert.equal((await go('GET', 'list/me', b)).j.items.length, 0); assert.equal((await go('GET', 'f/me/' + f('vocals.mp3'), b)).s, 404);
const uid = a.split('.')[0]; for (const [m, p] of [['GET', 'list/u-' + uid], ['GET', `f/u-${uid}/` + f('vocals.mp3')], ['DELETE', `song/u-${uid}/${song}`]]) assert.equal((await go(m, p, b)).s, 403, p);
assert.equal((await go('GET', `f/u-${uid}/` + f('vocals.mp3'), A)).t, 'hello');   // 수호는 본다
for (const bad of ['..%2f' + f('vocals.mp3'), 'u%2f' + uid + '%2f' + f('vocals.mp3'), 'keys']) assert.equal((await go('GET', 'f/me/' + bad, b)).s, 404);
assert.equal((await go('GET', 'list/me', a.replace(/^./, c => c === '0' ? '1' : '0'))).s, 401); assert.equal((await go('GET', 'list/me', '')).s, 401);
assert.deepEqual((await go('GET', 'list/all', A)).j.items.map(x => x.name).sort(), ['meta.json', 'vocals.mp3'].map(x => `u-${uid}/` + f(x)).sort()); assert.equal((await go('GET', 'list/all', a)).s, 403); assert.equal([...b2].find(x => /meta/.test(x[0]))[1].length, 1);
assert.equal((await go('PUT', 'index', a, '{}')).s, 403); assert.equal((await go('PUT', 'index', A, '{"x":1}')).s, 200); assert.equal((await go('GET', 'index', a)).j.x, 1);
// 수호의 노래: 읽기만
r2.set('music-score/' + f('vocals.mp3'), { b: 'one', etag: 'z' }); r2.set('music-score/private.json', { b: 'p', etag: 'z' }); b2.set('two/' + f('vocals.mp3'), ['two']); assert.equal((await go('GET', 'f/s1/' + f('vocals.mp3'), a)).t, 'one'); assert.equal((await go('GET', 'f/s2/' + f('vocals.mp3'), a)).t, 'two'); assert.equal((await go('GET', 'list/s1', a)).j.items.length, 1); assert.equal((await go('GET', 'f/s1/private.json', a)).s, 404);
for (const at of ['s1', 's2', 'band']) { assert.equal((await go('PUT', `f/${at}/` + f('vocals.mp3'), a, 'x')).s, 403); assert.equal((await go('DELETE', `song/${at}/${song}`, a)).s, 403); } assert.ok(!writes.some(w => w.includes('cloudflarestorage')));
// 양
await go('POST', 'admin', A, { action: 'cap', cap: 60e6 }); assert.equal((await go('POST', 'start', a, { song: 'b'.repeat(16), files: { vocals: 59e6 } })).s, 507); assert.equal((await go('GET', 'me', a)).j.used, LIMIT.meta + 5);
await go('POST', 'admin', A, { action: 'cap', cap: LIMIT.total }); { const k = 'guest/v1/state', o = r2.get(k), st = JSON.parse(o.b); st.songs.x = { y: { s: 0, f: { z: LIMIT.total - 10e6 } } }; o.b = JSON.stringify(st); } assert.match((await go('POST', 'start', b, { song, files: { vocals: 20e6 } })).j.error, /모두/);
// 저장소를 하나 더 붙이면 새 노래는 거기로, 앞 저장소의 노래는 그대로 들린다
r = await go('POST', 'admin', A, { action: 'keys', guest: { url: 's3.us-west-004.backblazeb2.com', bucket: 'sooho-guest-2', id: 'k', secret: 'b2-secret' } }); assert.equal(r.j.stores.length, 2); const s9 = '9'.repeat(16), f9 = `m5__${s9}__vocals.mp3`; assert.equal((await go('POST', 'start', a, { song: s9, files: { vocals: 3 } })).s, 200); await go('PUT', 'f/me/' + f9, a, 'new'); assert.ok([...b2.keys()].some(k => k.startsWith('sooho-guest-2/u/'))); assert.equal((await go('GET', 'f/me/' + f9, a)).t, 'new'); assert.equal((await go('GET', 'f/me/' + f('vocals.mp3'), a)).t, 'hello'); assert.equal((await go('GET', 'list/me', a)).j.items.length, 3); assert.equal((await go('DELETE', 'song/me/' + s9, a)).s, 200);
 assert.equal((await go('GET', 'me', b)).j.used, 0);
{ const o = r2.get('guest/v1/state'), st = JSON.parse(o.b); delete st.songs.x; o.b = JSON.stringify(st); }
// 한꺼번에 올려도 셈이 맞는다
await Promise.all([1, 2, 3].map(n => go('POST', 'start', b, { song: String(n).repeat(16), files: { bass: 10 } }))); assert.equal((await go('GET', 'me', b)).j.used, 3 * (LIMIT.meta + 10));
// 지우면 예전 판까지 사라진다
assert.equal((await go('DELETE', 'song/me/' + song, a)).s, 200); assert.ok(![...b2.keys()].some(k => k.includes('u/' + uid))); assert.equal((await go('GET', 'me', a)).j.used, 0);
// 로그인, 잠금, 막기, 새 비밀번호, 허락제
assert.equal((await go('POST', 'login', '', { id: ' JIN ', pw: pw('2') })).s, 200); for (let i = 0; i < 5; i++) assert.equal((await go('POST', 'login', '', { id: 'jin', pw: pw('9') })).s, 401); assert.equal((await go('POST', 'login', '', { id: 'jin', pw: pw('2') })).s, 429);
await go('POST', 'admin', A, { action: 'off', uid }); assert.equal((await go('GET', 'list/s1', a)).s, 401); assert.equal((await go('POST', 'login', '', { id: '민수', pw: pw('1') })).s, 403); await go('POST', 'admin', A, { action: 'on', uid }); await go('POST', 'admin', A, { action: 'pw', uid, pw: pw('7') }); assert.equal((await go('POST', 'login', '', { id: '민수', pw: pw('1') })).s, 401); assert.equal((await go('POST', 'login', '', { id: '민수', pw: pw('7') })).s, 200);
await go('POST', 'admin', A, { action: 'mode', mode: 'ask' }); r = await go('POST', 'join', '', { id: '새친구', pw: pw('4') }); assert.ok(r.j.wait && !r.j.token); assert.equal((await go('POST', 'login', '', { id: '새친구', pw: pw('4') })).s, 403); r = await go('POST', 'admin', A, { action: 'status' }); await go('POST', 'admin', A, { action: 'on', uid: r.j.members.find(m => m.wait).uid }); assert.equal((await go('POST', 'login', '', { id: '새친구', pw: pw('4') })).s, 200);
await go('POST', 'admin', A, { action: 'mode', mode: 'open' }); let n = 0; for (let i = 0; i < 25; i++) if ((await go('POST', 'join', '', { id: 'many' + i, pw: pw('5') }, '2')).s === 200) n++; assert.equal(n, LIMIT.ip);
// Backblaze 열쇠: 빈칸은 지우고, 이유를 나눠 말하고, 열쇠 값은 돌려주지 않는다
{ const key = (id, secret, bucket) => go('POST', 'admin', A, { action: 'keys', guest: { url: ' s3.us-west-004.backblazeb2.com\n', bucket: bucket || ' sooho-guest-2 ', id, secret } }); assert.equal((await key(' \u200bk ', ' b2-secret\n')).j.stores.length, 2); assert.match((await key('0123456789ab', 'x')).j.error, /마스터/); assert.match((await key('K004abc', 'x')).j.error, /applicationKey가 들어/);
  const real = globalThis.fetch; for (const [code, say] of [['SignatureDoesNotMatch', /짝이/], ['InvalidAccessKeyId', /keyID가/], ['AccessDenied', /권한/], ['Odd', /403 Odd/]]) { globalThis.fetch = async () => new Response(`<Error><Code>${code}</Code><Message>zz-key</Message></Error>`, { status: 403 }); const r = await key('zz-key', 'zz-secret'); assert.match(r.j.error, say); assert.ok(!/zz-/.test(r.t)); } globalThis.fetch = real; }
// 다른 밴드의 공유악보
const bf = 'b2b2b2' + '1'.repeat(18), bs = 'b2b2b2' + '2'.repeat(18), put = (n, b, k) => go('PUT', 'b/' + n, k || '', b, '9');
assert.equal((await put(bf + '.json', JSON.stringify({ kind: 'folder', title: '새 밴드', folder: '', at: 5 }))).s, 200); assert.equal((await put(bs + '.gp', 'gpgp')).s, 200); await put(bs + '.audio', 'sound'); await put(bs + '.s-vocal.mp3', 'v'); await put(bs + '.json', JSON.stringify({ title: '곡', folder: bf, at: 6, gpName: '곡.gp', opts: {} })); await put(bs + '.gp', 'gp2'); await put('stm1-' + bs + '.s-bass.mp3', 'b');
r = await go('GET', 'b'); assert.deepEqual(r.j.items.map(x => x.title), ['곡', '새 밴드']); assert.deepEqual(r.j.items[0].files, { gp: true, pdf: false, image: false, stems: ['vocal'] }); assert.ok(r.j.items[0].sound); assert.equal((await go('GET', 'b/' + bs + '.gp')).t, 'gp2'); assert.equal([...b2].find(x => x[0].endsWith(bs + '.gp'))[1].length, 1);
for (const bad of ['a'.repeat(24) + '.gp', bs + '.exe', '..%2f' + bs + '.gp']) assert.equal((await put(bad, 'x')).s, 404); assert.equal((await put(bs + '.json', 'x')).s, 400); assert.equal((await go('DELETE', 'b/' + bs, '')).s, 401); assert.equal((await go('DELETE', 'b/' + bs, a)).s, 401);
{ const k = 'guest/v1/state', st = JSON.parse(r2.get(k).b); st.band.big = { s: 1, n: LIMIT.band }; st.band.big0 = { s: 0, n: LIMIT.band }; r2.get(k).b = JSON.stringify(st); assert.equal((await put('b2b2b2' + '3'.repeat(18) + '.gp', 'x')).s, 507); assert.equal((await go('GET', 'b/' + bs + '.gp')).t, 'gp2'); const s2 = JSON.parse(r2.get(k).b); delete s2.band.big; delete s2.band.big0; r2.get(k).b = JSON.stringify(s2); }
assert.equal((await go('DELETE', 'b/' + bs, A)).j.removed, 4); assert.equal((await go('GET', 'b/' + bs + '.gp')).s, 404); assert.equal((await go('GET', 'b')).j.items.length, 1);
console.log('멤버 문 시험 통과');
