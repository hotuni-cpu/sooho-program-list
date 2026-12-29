/* 9번 영상 길(/g/v) 시험. 가짜 저장소만 쓴다. node tests/solo9-video.mjs */
import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { guestRoute } from '../worker/guest.js';
const r2 = new Map(), b2 = new Map(); let tag = 0, big = 0;
const MODELS = { async get(k) { const o = r2.get(k); return o ? { etag: o.e, body: o.b, json: async () => JSON.parse(o.b) } : null; }, async put(k, b, o) { const old = r2.get(k), c = o && o.onlyIf; if (c && (c.etagMatches ? !old || old.e !== c.etagMatches : !!old)) return null; r2.set(k, { b, e: 'e' + ++tag }); return {}; }, async delete(k) { r2.delete(k); } };
const env = { MODELS, GUEST_SECRET: 'x'.repeat(64), SOUND: { fetch: async () => new Response('{"admin":true}') } };
globalThis.fetch = async (url, o) => { const u = new URL(url), k = decodeURIComponent(u.pathname.split('/').slice(2).join('/'));
  if (u.searchParams.has('list-type')) return new Response([...b2].map(([n, v]) => `<Contents><Key>${n}</Key><Size>${v.length}</Size><LastModified>x</LastModified></Contents>`).join('') + (big ? `<Contents><Key>m5__x</Key><Size>${big}</Size></Contents>` : ''));
  if (o.method === 'PUT') { b2.set(k, Buffer.from(await new Response(o.body).arrayBuffer())); return new Response(''); }
  if (o.method === 'DELETE') { b2.delete(k); return new Response(null, { status: 204 }); }
  const v = b2.get(k); if (!v) return new Response('', { status: 404 }); if (o.method === 'HEAD') return new Response(null, { headers: { 'content-length': String(v.length) } });
  const m = /bytes=(\d*)-(\d*)/.exec(o.headers.Range || ''); if (m) { const a = +m[1], z = m[2] ? +m[2] : v.length - 1; return new Response(v.subarray(a, z + 1), { status: 206, headers: { 'content-range': `bytes ${a}-${z}/${v.length}`, 'content-length': String(z + 1 - a) } }); }
  return new Response(v, { headers: { 'content-length': String(v.length) } }); };
const go = (m, p, h, b) => guestRoute(new Request('https://x/g/' + p, { method: m, headers: h || {}, body: b }), env);
let j = await (await go('GET', 'v')).json(); assert.deepEqual(j, { ready: false, items: [] }); assert.equal((await go('GET', 'v/one.mp4')).status, 503);
await go('POST', 'admin', { Authorization: 'Bearer adminadmin' }, JSON.stringify({ action: 'keys', two: { url: 'https://' + 'c'.repeat(32) + '.r2.cloudflarestorage.com', bucket: 'two', id: 'i', secret: 's' } }));
const key = 'k'.repeat(40), film = Buffer.from('0123456789'), up = (k, b = film, n = b.length, f = 'one') => go('PUT', 'v/' + f + '.mp4', { Authorization: 'Bearer ' + k, 'content-length': String(n) }, b), pass = x => r2.set('guest/v1/video-pass', { b: JSON.stringify(Object.assign({ hash: crypto.createHash('sha256').update(key).digest('hex'), until: Date.now() + 6e4, id: 'one', title: '첫 편', dur: 5, size: 10 }, x)), e: 'p' });
assert.equal((await up(key)).status, 403); pass(); assert.equal((await up('z'.repeat(40))).status, 403); assert.equal((await up(key, film, 10, 'two')).status, 403); assert.equal((await up(key, Buffer.from('abc'))).status, 400); pass({ until: 1 }); assert.equal((await up(key)).status, 403);
pass(); big = 9.5e9; assert.equal((await up(key)).status, 507); big = 0; assert.equal(b2.size, 0);
let r = await up(key); assert.equal(r.status, 200); assert.equal((await r.json()).used, 10); assert.ok(b2.has('video/one.mp4')); assert.equal((await up(key)).status, 403);   // 표는 한 번만
j = await (await go('GET', 'v')).json(); assert.equal(j.items[0].title, '첫 편'); r = await go('GET', 'v/one.mp4', { Range: 'bytes=2-4' }); assert.equal(r.status, 206); assert.equal(await r.text(), '234'); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10');
r = await go('GET', 'v/one.mp4'); assert.equal(r.headers.get('accept-ranges'), 'bytes'); assert.equal((await go('GET', 'v/none.mp4')).status, 404); assert.equal((await go('GET', 'v/..%2Fm5__x.mp4')).status, 404); assert.equal((await go('DELETE', 'v/one.mp4')).status, 405);
/* 둘째 영상 저장소: 첫째가 차면 이어서 두고, 무료 공간을 나눠 쓰는 MODELS 와 더해 멈춘다 */
const box = (extra = () => []) => { const m = new Map(); return { m, async list() { return { objects: [...m].map(([key, v]) => ({ key, size: v.length })).concat(extra()), truncated: false }; }, async head(k) { const v = m.get(k); return v ? { size: v.length, httpEtag: '"e"' } : null; }, async get(k, o) { const v = m.get(k), g = o && o.range; return v ? { body: g ? v.subarray(g.offset, g.offset + g.length) : v } : null; }, async put(k, b) { m.set(k, Buffer.from(await new Response(b).arrayBuffer())); return { size: m.get(k).length }; }, async delete(k) { m.delete(k); } }; };
let rest = 2e9; env.VIDEOS = box(); MODELS.list = async () => ({ objects: [{ key: 'x', size: rest }], truncated: false });
pass({ id: 'two' }); big = 9.5e9; r = await up(key, film, 10, 'two'); assert.equal(r.status, 200); assert.equal((await r.json()).left, 7e9 - 10); assert.ok(env.VIDEOS.m.has('video/two.mp4')); assert.ok(!b2.has('video/two.mp4'));
j = await (await go('GET', 'v')).json(); assert.equal(j.items.find(x => x.id === 'two').s, 1); assert.equal(j.items.find(x => x.id === 'one').s, undefined);
r = await go('GET', 'v/two.mp4'); assert.equal(await r.text(), '0123456789'); assert.equal(r.headers.get('content-length'), '10'); r = await go('GET', 'v/two.mp4', { Range: 'bytes=2-4' }); assert.equal(r.status, 206); assert.equal(await r.text(), '234'); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10');
r = await go('GET', 'v/two.mp4', { Range: 'bytes=7-' }); assert.equal(await r.text(), '789'); r = await go('GET', 'v/two.mp4', { Range: 'bytes=-2' }); assert.equal(await r.text(), '89'); assert.equal((await go('GET', 'v/two.mp4', { Range: 'bytes=99-' })).status, 416); r = await go('HEAD', 'v/two.mp4'); assert.equal(r.headers.get('content-length'), '10');
pass({ id: 'three' }); rest = 9.5e9; assert.equal((await up(key, film, 10, 'three')).status, 507); assert.ok(!env.VIDEOS.m.has('video/three.mp4')); rest = 2e9;   // 요금이 생기기 전에 멈춘다
pass(); r = await up(key, Buffer.from('abcdefghij')); assert.equal(r.status, 200); assert.ok(!b2.has('video/one.mp4')); assert.equal(await (await go('GET', 'v/one.mp4')).text(), 'abcdefghij');   // 바꿔 올리면 옛 판이 남지 않는다
big = 0; pass(); r = await up(key); assert.equal(r.status, 200); assert.ok(!env.VIDEOS.m.has('video/one.mp4')); assert.equal(await (await go('GET', 'v/one.mp4')).text(), '0123456789');
console.log('solo9-video 통과');
