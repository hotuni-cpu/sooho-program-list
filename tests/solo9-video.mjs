/* 9번 영상 길(/g/v) 시험. 가짜 저장소만 쓴다. node tests/solo9-video.mjs */
import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { guestRoute } from '../worker/guest.js';
const r2 = new Map(), b2 = new Map(); let tag = 0, big = 0;
const MODELS = { async get(k) { const o = r2.get(k); return o ? { etag: o.e, body: o.b, json: async () => JSON.parse(o.b) } : null; }, async put(k, b, o) { const old = r2.get(k), c = o && o.onlyIf; if (c && (c.etagMatches ? !old || old.e !== c.etagMatches : !!old)) return null; r2.set(k, { b, e: 'e' + ++tag }); return {}; }, async delete(k) { r2.delete(k); } };
const env = { MODELS, GUEST_SECRET: 'x'.repeat(64), SOUND: { fetch: async () => new Response('{"admin":true}') } };
globalThis.fetch = async (url, o) => { const u = new URL(url), k = decodeURIComponent(u.pathname.split('/').slice(2).join('/'));
  if (u.searchParams.has('versions')) return new Response('');
  if (u.searchParams.has('list-type')) return new Response([...b2].map(([n, v]) => `<Contents><Key>${n}</Key><Size>${v.length}</Size><LastModified>x</LastModified></Contents>`).join('') + (big ? `<Contents><Key>m5__x</Key><Size>${big}</Size></Contents>` : ''));
  if (o.method === 'PUT') { b2.set(k, Buffer.from(await new Response(o.body).arrayBuffer())); return new Response(''); }
  if (o.method === 'DELETE') { if (u.pathname.startsWith('/films-1/')) b2.delete(k); return new Response(null, { status: 204 }); }
  const v = b2.get(k); if (!v) return new Response('', { status: 404 }); if (o.method === 'HEAD') return new Response(null, { headers: { 'content-length': String(v.length) } });
  const m = /bytes=(\d*)-(\d*)/.exec(o.headers.Range || ''); if (m) { const a = +m[1], z = m[2] ? +m[2] : v.length - 1; return new Response(v.subarray(a, z + 1), { status: 206, headers: { 'content-range': `bytes ${a}-${z}/${v.length}`, 'content-length': String(z + 1 - a) } }); }
  return new Response(v, { headers: { 'content-length': String(v.length) } }); };
const go = (m, p, h, b) => guestRoute(new Request('https://x/g/' + p, { method: m, headers: h || {}, body: b }), env);
let j = await (await go('GET', 'v')).json(); assert.deepEqual(j, { ready: false, films: { solo: false, bass: false }, items: [] }); assert.equal((await go('GET', 'v/solo-1.mp4')).status, 503);
await go('POST', 'admin', { Authorization: 'Bearer adminadmin' }, JSON.stringify({ action: 'keys', two: { url: 'https://' + 'c'.repeat(32) + '.r2.cloudflarestorage.com', bucket: 'two', id: 'i', secret: 's' } }));
await go('POST', 'admin', { Authorization: 'Bearer adminadmin' }, JSON.stringify({ action: 'keys', film: 'solo', guest: { url: 's3.us-west-004.backblazeb2.com', bucket: 'films-1', id: '004abcdef', secret: 's' } })); b2.clear();
const key = 'k'.repeat(40), film = Buffer.from('0123456789'), up = (k, b = film, n = b.length, f = 'solo-1') => go('PUT', 'v/' + f + '.mp4', { Authorization: 'Bearer ' + k, 'content-length': String(n) }, b), pass = x => r2.set('guest/v1/video-pass', { b: JSON.stringify(Object.assign({ hash: crypto.createHash('sha256').update(key).digest('hex'), until: Date.now() + 6e4, id: 'solo-1', title: '첫 편', dur: 5, size: 10 }, x)), e: 'p' });
assert.equal((await up(key)).status, 403); pass(); assert.equal((await up('z'.repeat(40))).status, 403); assert.equal((await up(key, film, 10, 'solo-2')).status, 403); assert.equal((await up(key, Buffer.from('abc'))).status, 400); pass({ until: 1 }); assert.equal((await up(key)).status, 403);
pass(); big = 9.5e9; assert.equal((await up(key)).status, 507); big = 0; assert.equal(b2.size, 0);
let r = await up(key); assert.equal(r.status, 200); assert.equal((await r.json()).used, 10); assert.ok(b2.has('video/solo-1.mp4')); assert.equal((await up(key)).status, 403);   // 표는 한 번만
j = await (await go('GET', 'v')).json(); assert.equal(j.items[0].title, '첫 편'); r = await go('GET', 'v/solo-1.mp4', { Range: 'bytes=2-4' }); assert.equal(r.status, 206); assert.equal(await r.text(), '234'); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10');
r = await go('GET', 'v/solo-1.mp4'); assert.equal(r.headers.get('accept-ranges'), 'bytes'); assert.equal((await go('GET', 'v/none.mp4')).status, 404); assert.equal((await go('GET', 'v/..%2Fm5__x.mp4')).status, 404); assert.equal((await go('DELETE', 'v/solo-1.mp4')).status, 405);
console.log('solo9-video 통과');
