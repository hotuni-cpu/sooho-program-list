/* 레슨 영상을 R2 에서 Backblaze 로 옮기는 길(2026-12-30 수호). 가짜 저장소만 쓴다. node tests/film-move.mjs */
import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { guestRoute } from '../worker/guest.js';
const r2 = new Map(), S = {}, box = b => S[b] || (S[b] = new Map()), sum = b => crypto.createHash('md5').update(b).digest('hex'), log = []; let tag = 0, spoil = false, pad = {};
const MODELS = { async get(k) { const o = r2.get(k); return o ? { etag: o.e, body: o.b, json: async () => JSON.parse(o.b) } : null; }, async put(k, b, o) { const old = r2.get(k), c = o && o.onlyIf; if (c && (c.etagMatches ? !old || old.e !== c.etagMatches : !!old)) return null; r2.set(k, { b, e: 'e' + ++tag }); return {}; }, async delete(k) { r2.delete(k); }, async list() { return { objects: [], truncated: false }; } };
const env = { MODELS, GUEST_SECRET: 'x'.repeat(64), SOUND: { fetch: async () => new Response('{"admin":true}') } };
globalThis.fetch = async (url, o) => { const u = new URL(url), [, b, ...rest] = u.pathname.split('/').map(decodeURIComponent), k = rest.join('/'), B = box(b);
  if (u.searchParams.has('list-type')) return new Response([...B].map(([n, v]) => `<Contents><Key>${n}</Key><Size>${v.length}</Size></Contents>`).join('') + (pad[b] ? `<Contents><Key>x</Key><Size>${pad[b]}</Size></Contents>` : ''));
  if (u.searchParams.has('versions')) { const p = u.searchParams.get('prefix'); return new Response([...B].filter(([n]) => n.startsWith(p)).map(([n]) => `<Version><Key>${n}</Key><VersionId>1</VersionId><IsLatest>true</IsLatest></Version>`).join('')); }
  if (o.method === 'PUT') { let v = Buffer.from(await new Response(o.body).arrayBuffer()); if (spoil) v = Buffer.concat([v.subarray(1), Buffer.from('?')]); B.set(k, v); return new Response(''); }
  if (o.method === 'DELETE') { log.push(b + '/' + k); B.delete(k); return new Response(null, { status: 204 }); }
  const v = B.get(k); if (!v) return new Response('', { status: 404 }); const h = { 'content-length': String(v.length), etag: '"' + sum(v) + '"' }; if (o.method === 'HEAD') return new Response(null, { headers: h });
  const m = /bytes=(\d*)-(\d*)/.exec(o.headers.Range || ''); return m ? new Response(v.subarray(+m[1], +m[2] + 1), { status: 206, headers: { 'content-length': '3' } }) : new Response(v, { headers: h }); };
const go = (m, p, h, b) => guestRoute(new Request('https://x/g/' + p, { method: m, headers: h || {}, body: b }), env), boss = o => go('POST', 'admin', { Authorization: 'Bearer adminadmin' }, JSON.stringify({ action: 'keys', ...o }));
const key = 'k'.repeat(40), hash = crypto.createHash('sha256').update(key).digest('hex'), move = (o, k = key) => go('POST', 'v/move', { Authorization: 'Bearer ' + k }, JSON.stringify(o)), film = (f, bucket) => boss({ film: f, guest: { url: 's3.us-west-004.backblazeb2.com', bucket, id: '004abcdef', secret: 's' } });
await boss({ two: { url: 'https://' + 'c'.repeat(32) + '.r2.cloudflarestorage.com', bucket: 'two', id: 'i', secret: 's' } });
const T = box('two'); T.set('video/solo-1.mp4', Buffer.from('guitar one')); T.set('video/bass-1.mp4', Buffer.from('bass one!!')); T.set('m5__a__bass.mp3', Buffer.from('mp3')); T.set('m5__a__meta.json', Buffer.from('{}')); T.set('video/other.mp4', Buffer.from('other'));
assert.equal((await go('GET', 'v/solo-1.mp4')).status, 200);   // 연결하기 전에는 예전 그대로
assert.equal((await film('drums', 'sooho-drums-1')).status, 400); assert.equal((await film('solo', 'sooho-solo-1')).status, 200); assert.equal((await film('bass', 'sooho-solo-1')).status, 400); let r = await film('bass', 'sooho-bass-1'); assert.deepEqual((await r.json()).films, { solo: 'sooho-solo-1', bass: 'sooho-bass-1' });
assert.equal((await boss({ guest: { url: 's3.us-west-004.backblazeb2.com', bucket: 'sooho-bass-1', id: '004abcdef', secret: 's' } })).status, 400); log.length = 0;
assert.equal((await move({ do: 'list' })).status, 403); r2.set('guest/v1/film-move', { b: JSON.stringify({ hash, until: Date.now() + 6e4 }), e: 'm' }); assert.equal((await move({ do: 'list' }, 'z'.repeat(40))).status, 403);
let j = await (await move({ do: 'list' })).json(); assert.equal(j.video.length, 3); assert.equal(j.other.n, 2);
assert.equal((await move({ do: 'delete', id: 'solo-1' })).status, 409);   // 옮기기 전에는 지우지 않는다
spoil = true; assert.equal((await move({ do: 'copy', id: 'solo-1' })).status, 502); spoil = false; assert.equal((await move({ do: 'delete', id: 'solo-1' })).status, 409);   // 크기가 같아도 내용이 다르면 지우지 않는다
pad = { 'sooho-solo-1': 9.5e9 }; assert.equal((await move({ do: 'copy', id: 'solo-1' })).status, 507); pad = {};
for (const id of ['solo-1', 'bass-1']) assert.equal((await move({ do: 'copy', id })).status, 200); assert.ok(box('sooho-solo-1').has('video/solo-1.mp4') && !box('sooho-bass-1').has('video/solo-1.mp4') && box('sooho-bass-1').has('video/bass-1.mp4')); assert.equal((await (await move({ do: 'copy', id: 'solo-1' })).json()).had, true);
for (const id of ['../m5__a__bass', 'm5__a__meta', 'other', 'solo-1/../../m5__a__bass.mp3', '', null]) for (const d of ['copy', 'delete']) assert.equal((await move({ do: d, id })).status, 400);   // MP3·JSON·다른 자료는 이름부터 거른다
assert.deepEqual(log, []); assert.equal(T.size, 5); for (const id of ['solo-1', 'bass-1']) assert.equal((await move({ do: 'delete', id })).status, 200); assert.deepEqual([...T.keys()], ['m5__a__bass.mp3', 'm5__a__meta.json', 'video/other.mp4']); assert.deepEqual(log, ['two/video/solo-1.mp4', 'two/video/bass-1.mp4']);
r = await go('GET', 'v/solo-1.mp4', { Range: 'bytes=2-4' }); assert.equal(r.status, 206); assert.equal(await r.text(), 'ita'); assert.equal(await (await go('GET', 'v/bass-1.mp4')).text(), 'bass one!!'); assert.equal((await go('GET', 'v/other.mp4')).status, 200); assert.equal((await go('GET', 'v/solo-9.mp4')).status, 404);
/* 새 영상은 Backblaze 로, 자리가 없으면 R2 로 */
const up = async (id, b) => { r2.set('guest/v1/video-pass', { b: JSON.stringify({ hash, until: Date.now() + 6e4, id, title: 't', dur: 5, size: b.length }), e: 'p' }); return go('PUT', 'v/' + id + '.mp4', { Authorization: 'Bearer ' + key, 'content-length': String(b.length) }, b); };
T.set('video/bass-2.mp4', Buffer.from('old')); r = await up('bass-2', Buffer.from('new')); assert.equal((await r.json()).film, true); assert.ok(!T.has('video/bass-2.mp4')); assert.equal(await (await go('GET', 'v/bass-2.mp4')).text(), 'new');
pad = { 'sooho-bass-1': 9.5e9 }; r = await up('bass-2', Buffer.from('newer')); assert.equal(r.status, 200); assert.ok(T.has('video/bass-2.mp4') && !box('sooho-bass-1').has('video/bass-2.mp4')); assert.equal(await (await go('GET', 'v/bass-2.mp4')).text(), 'newer');
console.log('film-move 통과');
