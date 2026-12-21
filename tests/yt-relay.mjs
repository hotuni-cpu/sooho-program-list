// 12번 유튜브 중계 시험: 폰(관리자) → 대기열 → PC 도우미(짝지은 열쇠) → 조각 올리기 → 폰이 파일 받기. 가짜 저장소만 쓴다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ytRelay, videoId } from '../worker/yt-relay.js';
import { makeStore, CORS } from './yt-relay-mock.mjs';
const realNow = Date.now; let now = realNow(); Date.now = () => now;
const MODELS = makeStore(), env = { ADMIN_KEY: 'test-admin', VIEW_KEY: 'member', MODELS };
const G = 'https://hotuni-cpu.github.io', H = 'https://x.invalid';
const phone = (path, body, origin = G, key = 'test-admin') => ytRelay(new Request(H + path, { method: 'POST',
  headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ key, ...body }) }), env, CORS, null);
const token = 'w'.repeat(43), hash = createHash('sha256').update(token).digest('hex');
const pc = (path, body, t = token) => ytRelay(new Request(H + path, { method: 'POST',
  headers: { 'content-type': 'application/json', 'x-yt-worker': t }, body: JSON.stringify(body) }), env, CORS, null);
const part = (id, n, bytes, claim, t = token) => ytRelay(new Request(H + '/yt/part/' + id + '/' + n, { method: 'PUT',
  headers: { 'x-yt-worker': t, 'x-yt-claim': claim, 'content-length': String(bytes.length) }, body: bytes, duplex: 'half' }), env, CORS, null);
const ok = async r => { assert.equal((await r).status, 200); return (await r).json(); };

// 주소 거르기
assert.equal(videoId('https://youtu.be/jNQXAC9IVRw?si=abc'), 'jNQXAC9IVRw');
assert.equal(videoId('https://www.youtube.com/watch?v=jNQXAC9IVRw&list=x'), 'jNQXAC9IVRw');
assert.equal(videoId('https://m.youtube.com/shorts/jNQXAC9IVRw'), 'jNQXAC9IVRw');
assert.equal(videoId('https://evil.example/watch?v=jNQXAC9IVRw'), '');
assert.equal(videoId('https://youtube.com.evil.example/watch?v=jNQXAC9IVRw'), '');
assert.equal(videoId('file:///etc/passwd'), '');

const id = crypto.randomUUID(), job = { id, url: 'https://youtu.be/jNQXAC9IVRw', kind: 'mp3' };
// 관리자 암호와 깃허브 화면이 아니면 못 맡긴다
assert.equal((await phone('/yt/job', job, G, 'member')).status, 403);
assert.equal((await phone('/yt/job', job, 'https://other.example')).status, 403);
assert.equal((await phone('/yt/job', { ...job, url: 'https://example.com/a.mp4' })).status, 400);
assert.equal((await phone('/yt/job', { ...job, kind: 'exe' })).status, 400);
assert.equal((await ok(phone('/yt/access', {}))).paired, false);
// 짝짓기 전에는 PC 가 못 가져간다
const claim = crypto.randomUUID();
assert.equal((await pc('/yt/claim', { claim })).status, 401);
assert.equal((await phone('/yt/pair', { hash: 'zz' })).status, 400);
assert.equal((await ok(phone('/yt/pair', { hash }))).paired, true);
assert.equal((await pc('/yt/claim', { claim }, 'x'.repeat(43))).status, 401);
assert.equal((await ok(pc('/yt/claim', { claim }))).job, null);

assert.equal((await ok(phone('/yt/job', job))).job.state, 'waiting');
assert.equal((await ok(phone('/yt/job', job))).job.state, 'waiting');          // 같은 요청 두 번 = 한 작업
const got = (await ok(pc('/yt/claim', { claim }))).job;
assert.deepEqual(got, { id, video: 'jNQXAC9IVRw', kind: 'mp3', height: 720 });
assert.equal((await ok(pc('/yt/claim', { claim }))).job.id, id);                // 같은 PC 가 다시 물으면 같은 작업
assert.equal((await ok(pc('/yt/claim', { claim: crypto.randomUUID() }))).job, null);
assert.equal((await ok(pc('/yt/progress', { claim, id, pct: 42, step: 'pc' }))).job.state, 'claimed');
let st = (await ok(phone('/yt/status', { id }))).job;
assert.equal(st.state, 'claimed'); assert.equal(st.pct, 42); assert.equal(st.file, '');

// 조각 둘 올리고 끝내기
const a = Buffer.alloc(70000, 1), b = Buffer.alloc(1234, 2);
assert.equal((await part(id, 0, a, crypto.randomUUID())).status, 409);          // 다른 PC 의 조각은 안 받음
assert.equal((await part(id, 0, a, claim, 'x'.repeat(43))).status, 401);
assert.equal((await part(id, 0, a, claim)).status, 200);
assert.equal((await part(id, 1, b, claim)).status, 200);
assert.equal((await pc('/yt/finish', { claim, id, state: 'done', parts: 2, size: 5, name: 'a.mp3' })).status, 409);   // 크기가 다르면 끝낼 수 없음
assert.equal((await ok(pc('/yt/finish', { claim, id, state: 'done', parts: 2, size: a.length + b.length, name: '노래 제목 [jNQXAC9IVRw].mp3' }))).job.state, 'done');
st = (await ok(phone('/yt/status', { id }))).job;
assert.equal(st.state, 'done'); assert.equal(st.size, 71234); assert.match(st.file, /^\/yt\/file\/[a-f0-9-]{36}\/[a-f0-9]{48}$/);
const file = await ytRelay(new Request(H + st.file), env, CORS, null);
assert.equal(file.status, 200);
assert.match(file.headers.get('content-disposition'), /^attachment; filename="audio\.mp3"; filename\*=UTF-8''%EB%85%B8/);
assert.equal(file.headers.get('content-length'), '71234');
const bytes = Buffer.from(await file.arrayBuffer());
assert.equal(bytes.length, 71234); assert.equal(bytes[0], 1); assert.equal(bytes[70000], 2);
assert.equal((await ytRelay(new Request(H + st.file.slice(0, -1) + (st.file.endsWith('0') ? '1' : '0')), env, CORS, null)).status, 404);   // 받기 열쇠가 다르면 없음

// 폰에서 취소하면 PC 가 알아챈다
const id2 = crypto.randomUUID();
await ok(phone('/yt/job', { id: id2, url: 'https://www.youtube.com/watch?v=yBtUn_RAEt0', kind: 'mp4', height: 1080 }));
const g2 = (await ok(pc('/yt/claim', { claim }))).job; assert.equal(g2.height, 1080);
assert.equal((await ok(phone('/yt/cancel', { id: id2 }))).job.state, 'cancelled');
assert.equal((await ok(pc('/yt/progress', { claim, id: id2, pct: 5 }))).job.state, 'cancelled');
// 실패 알리기
const id3 = crypto.randomUUID();
await ok(phone('/yt/job', { id: id3, url: 'https://youtu.be/yBtUn_RAEt0', kind: 'mp3' }));
await ok(pc('/yt/claim', { claim }));
await ok(pc('/yt/finish', { claim, id: id3, state: 'failed', problem: 'login' }));
st = (await ok(phone('/yt/status', { id: id3 }))).job; assert.equal(st.state, 'failed'); assert.equal(st.problem, 'login');

// 6시간 뒤: 다음 요청 때 파일을 지우고 주소도 죽는다
now += 6 * 3600e3 + 1000;
assert.equal((await ytRelay(new Request(H + (await ok(phone('/yt/status', { id }))).job.file), env, CORS, null)).status, 404);
await ok(pc('/yt/claim', { claim }));
assert.equal([...MODELS.objects.keys()].filter(k => k.includes('/files/')).length, 0);
assert.equal((await ok(phone('/yt/status', { id }))).job.state, 'gone');
// 기다리다 30분 지나면 만료
const id4 = crypto.randomUUID();
await ok(phone('/yt/job', { id: id4, url: 'https://youtu.be/yBtUn_RAEt0', kind: 'mp3' }));
now += 31 * 60e3;
assert.equal((await ok(phone('/yt/status', { id: id4 }))).job.state, 'expired');
assert.equal((await ok(pc('/yt/claim', { claim }))).job, null);
// 점검 중에는 멈춤
assert.equal((await ytRelay(new Request(H + '/yt/access', { method: 'POST', headers: { origin: G, 'content-type': 'application/json' }, body: '{}' }), { ...env, SOOHO_MAINTENANCE: '1' }, CORS, null)).status, 503);
Date.now = realNow;
console.log('yt-relay 시험 통과');
