/* 수호 뮤직(5번) 멤버 문 — /g/…
 * 멤버는 자기 아이디와 비밀번호로 들어온다. 자기 노래는 게스트 저장소(Backblaze B2, S3 방식)에 두고 자기와 수호만 본다.
 * 수호의 노래(원래 저장소 s1 · 개인곡 저장소 s2)와 다른 밴드 합주곡(band)은 들어온 사람 모두 읽기만 한다. 막는 일은 모두 여기서 한다: 화면에서 숨기는 것만 믿지 않는다.
 *   POST /g/join · /g/login {id, pw}      pw = 브라우저에서 PBKDF2 로 바꾼 64자. 원래 비밀번호는 서버에 오지 않는다
 *   GET  /g/me · /g/list/<곳>             <곳> = me · s1 · s2 · band · u-<멤버>(수호만)
 *   GET  /g/f/<곳>/<파일>
 *   POST /g/start {song, files:{이름:크기}}  자리를 먼저 잡는다(한 사람 몫과 전체 한도를 여기서 막는다) → PUT /g/f/me/<파일> · DELETE /g/song/<곳>/<노래>
 *   GET  /g/b · GET·PUT /g/b/<파일> · DELETE /g/b/<번호>   다른 밴드의 공유악보(band-store.js). 공유악보 서버와 같은 약속: 받기와 올리기는 누구나, 지우기는 수호만
 *   GET /g/v · GET /g/v/<번호>.mp4   9번 기타·12번 베이스 레슨 영상(누구나 본다). 레슨마다 정한 Backblaze 저장소에 둔다. POST /g/v/move 는 R2 에서 옮길 때만. PUT 은 Cloudflare 에 적어 둔 한 번 쓰는 표가 있어야 한다
 *   POST /g/lists[/names] {lists}                            내가 만든 세트리스트를 내 기기끼리 맞춘다(사람마다 따로)
 *   POST /g/code {code}                                    입장 번호가 바뀐 뒤 새 번호 넣기(그 전에는 모든 요청이 428)
 *   POST /g/admin {action}                수호만: status · keys · mode · cap · off · on · pw
 * 기록은 R2 guest/v1/ 에 둔다(기존 /r2/ 주소로는 닿지 않는 자리). 저장소 열쇠는 이 Worker 의 비밀값으로 잠가서만 저장한다.
 * 공유악보 서버(sooho-sound)와 따로 도는 Worker 「sooho-guest」 다. 설정은 worker/wrangler-guest.toml */
const PRE = 'guest/v1/', PARTS = ['vocals', 'bass', 'drums', 'other', 'guitar', 'piano'];
const NAME = /^m5__([0-9a-f]{16})__(?:(?:vocals|bass|drums|other|guitar|piano)\.mp3|meta\.json)$/, SONG = /^[0-9a-f]{16}$/, UID = /^[0-9a-f]{16}$/;
export const LIMIT = { total: 9.5e9, films: 7e9, cap: 500e6, file: 60e6, meta: 2e6, band: 4.7e9, score: 95 * 1024 * 1024, sent: 3e9, day: 50, ip: 20, members: 300, tries: 5, wrong: 100, wait: 10 * 60e3, stay: 90 * 864e5 };
const enc = t => new TextEncoder().encode(t), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))), un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc(t))), rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
async function hmac(k, t) { return crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', typeof k === 'string' ? enc(k) : k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc(t)); }
function same(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
class No extends Error { constructor(status, text) { super(text); this.status = status; } }

/* ---------- 기록 (R2). 둘이 한꺼번에 고쳐도 하나가 사라지지 않게, 읽은 뒤 바뀌지 않았을 때만 쓴다 ---------- */
async function edit(env, key, blank, change) {
  for (let i = 0; i < 8; i++) {
    const old = await env.MODELS.get(PRE + key), v = old ? await old.json() : blank; if (!v) throw new No(404, '없어요');
    const out = await change(v);
    try { if (await env.MODELS.put(PRE + key, JSON.stringify(v), { onlyIf: old ? { etagMatches: old.etag } : { etagDoesNotMatch: '*' } })) return out; } catch (e) { if (i === 7) throw e; }
    await new Promise(ok => setTimeout(ok, 150 + Math.random() * 500 * (i + 1)));
  }
  throw new No(503, '지금은 붐벼요. 잠시 뒤 다시 하세요.');
}
const read = async (env, key) => { const o = await env.MODELS.get(PRE + key); return o ? o.json() : null; };
const blank = () => ({ mode: 'open', cap: LIMIT.cap, day: '', joins: 0, ips: {}, members: 0, songs: {}, band: {}, items: {} });   // songs: { 멤버: { 노래: { s: 게스트 저장소 번호, f: { 이름: 크기 } } } }
// band: { 파일: { s, n: 크기 } } · items: { 번호: 공유악보 목록에 보일 것 }
/* 게스트 저장소는 여러 개일 수 있다(수호 2026-12-27: 「다 차면 나한테 알려주면 내가 또 만들든지」). 새 노래는 자리가 있는 가장 나중 저장소에 두고, 찬 저장소의 노래도 계속 들린다 */
const size = x => Object.values(x.f).reduce((a, n) => a + n, 0), sum = o => Object.values(o || {}).reduce((a, x) => a + size(x), 0), bands = (st, s) => Object.values(st.band || {}).reduce((a, x) => a + (x.s === s ? x.n : 0), 0), total = (st, s) => bands(st, s) + Object.values(st.songs).reduce((a, u) => a + Object.values(u).reduce((b, x) => b + (x.s === s ? size(x) : 0), 0), 0);
const room = (st, n) => { let best = 0; for (let s = 0; s < n; s++) best = Math.max(best, LIMIT.total - total(st, s)); return Math.max(0, best); };

/* ---------- 저장소 열쇠 ---------- */
async function lock(env) { return crypto.subtle.importKey('raw', await hmac(env.GUEST_SECRET, 'guest-keys'), 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function stores(env) {
  const x = await read(env, 'keys'); if (!x) return {};
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(x.iv) }, await lock(env), un64(x.d)))); } catch (e) { return {}; }
}
async function keepStores(env, c) { const iv = crypto.getRandomValues(new Uint8Array(12)); await env.MODELS.put(PRE + 'keys', JSON.stringify({ iv: b64(iv), d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(env), enc(JSON.stringify(c)))) })); }
const strict = t => encodeURIComponent(t).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
/* S3 요청 (AWS 서명 4판) */
export async function s3(c, method, name, query, body, type, size, more) {
  const t = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), region = c.region || 'auto', scope = `${t.slice(0, 8)}/${region}/s3/aws4_request`, h = 'host;x-amz-content-sha256;x-amz-date', un = 'UNSIGNED-PAYLOAD';
  const path = '/' + c.bucket + (name ? '/' + name.split('/').map(strict).join('/') : ''), q = Object.keys(query || {}).sort().map(k => strict(k) + '=' + strict(query[k])).join('&');
  let k = 'AWS4' + c.secret; for (const x of [t.slice(0, 8), region, 's3', 'aws4_request']) k = await hmac(k, x);
  const want = [method, path, q, 'host:' + new URL(c.url).host, 'x-amz-content-sha256:' + un, 'x-amz-date:' + t, '', h, un].join('\n');
  const headers = { Authorization: `AWS4-HMAC-SHA256 Credential=${c.id}/${scope}, SignedHeaders=${h}, Signature=${hex(await hmac(k, ['AWS4-HMAC-SHA256', t, scope, await sha(want)].join('\n')))}`, 'x-amz-content-sha256': un, 'x-amz-date': t };
  if (type) headers['Content-Type'] = type; if (more) Object.assign(headers, more);
  if (size != null && typeof FixedLengthStream === 'function' && body && body.pipeThrough) body = body.pipeThrough(new FixedLengthStream(size));
  return fetch(c.url + path + (q ? '?' + q : ''), { method, headers, body, ...(body && body.getReader ? { duplex: 'half' } : {}) });
}
// Backblaze가 돌려준 이유를 고칠 곳으로 바꿔 말한다. 열쇠 값은 어디에도 적지 않는다
const WHY = { InvalidAccessKeyId: 'keyID가 맞지 않아요. 새로 만든 열쇠의 keyID를 넣으세요. 지운 열쇠도 안 돼요.', SignatureDoesNotMatch: 'applicationKey가 keyID와 짝이 맞지 않아요. 같은 열쇠의 것을 처음부터 끝까지 다시 복사하세요.', AccessDenied: '열쇠는 맞지만 이 버킷에 쓸 권한이 없어요. 이 버킷의 Read and Write 열쇠인지 확인하세요.', NoSuchBucket: '버킷 이름이 맞지 않아요.' };
const xml = (t, tag) => { const m = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(t); return m ? m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : ''; };
async function s3List(c, prefix) {
  const out = []; let next = '';
  do { const r = await s3(c, 'GET', '', Object.assign({ 'list-type': '2', prefix }, next ? { 'continuation-token': next } : {})); if (!r.ok) throw new No(502, '저장소 목록을 읽지 못했어요 (' + r.status + ')');
    const t = await r.text(); for (const m of t.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ name: xml(m[1], 'Key'), size: +xml(m[1], 'Size'), at: xml(m[1], 'LastModified') }); next = xml(t, 'IsTruncated') === 'true' ? xml(t, 'NextContinuationToken') : ''; } while (next);
  return out;
}
/* B2 는 지워도 예전 판이 남아 공간을 차지한다. 판마다 지운다 */
// 무료 Worker 는 한 번에 바깥 요청이 50번까지라 35개씩만 지운다 → 다 지웠으면 true
async function s3Wipe(c, prefix, old) {
  const r = await s3(c, 'GET', '', { versions: '', prefix, 'max-keys': '100' }); if (!r.ok) throw new No(502, '저장소를 읽지 못했어요 (' + r.status + ')');
  const t = await r.text(), all = [...t.matchAll(/<(Version|DeleteMarker)>([\s\S]*?)<\/\1>/g)].filter(m => !old || xml(m[2], 'IsLatest') === 'false').map(m => [xml(m[2], 'Key'), xml(m[2], 'VersionId')]);
  for (const [n, v] of all.slice(0, 35)) { const d = await s3(c, 'DELETE', n, v ? { versionId: v } : {}); if (!d.ok && d.status !== 404) throw new No(502, '지우지 못했어요 (' + d.status + ')'); }
  return all.length <= 35 && xml(t, 'IsTruncated') !== 'true';
}

/* ---------- 누구인가 ---------- */
const tidy = id => String(id || '').normalize('NFC').trim().toLowerCase(), uidOf = id => sha('sooho-guest|' + id).then(h => h.slice(0, 16));
const proof = (u, pw) => sha(u.salt + '|' + pw);
async function token(env, uid, ver) { const b = [uid, Date.now() + LIMIT.stay, ver].join('.'); return b + '.' + hex(await hmac(env.GUEST_SECRET, 'guest|' + b)); }
/* 관리자 암호는 이 Worker 에 없다. 공유악보 서버에 물어보고, 맞으면 10분만 기억한다 */
const seen = new Map();
async function owner(env, key) {
  const h = await sha(key); if (seen.get(h) > Date.now()) return true; let ok = false;
  try { const r = await env.SOUND.fetch('https://sooho-sound/admin-room', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://hotuni-cpu.github.io' }, body: JSON.stringify({ key, action: 'access' }) }); if (r.status >= 500) throw 0; ok = r.ok && (await r.json()).admin === true; } catch (e) { throw new No(503, '관리자 확인을 잠시 할 수 없어요'); }
  if (ok) { seen.clear(); seen.set(h, Date.now() + 6e5); } return ok;
}
async function who(env, key, late) {   // late: 새 입장 번호를 넣으러 온 때
  const p = key.split('.'); if (key && !(p.length === 4 && UID.test(p[0])) && await owner(env, key)) return { admin: true };
  if (p.length !== 4 || !UID.test(p[0]) || !(+p[1] > Date.now()) || !same(p[3], hex(await hmac(env.GUEST_SECRET, 'guest|' + p.slice(0, 3).join('.'))))) throw new No(401, '다시 로그인하세요');
  const u = await read(env, 'u/' + p[0]); if (!u || String(u.ver) !== p[2]) throw new No(401, '다시 로그인하세요'); if (u.off) throw new No(403, '수호가 막아 둔 아이디예요'); if (u.wait) throw new No(403, '수호의 허락을 기다리고 있어요');
  // 수호가 입장 번호를 바꾸면 이미 로그인한 기기도 새 번호를 넣을 때까지 아무것도 받지 못한다
  if (!late && (u.cv || 0) !== (((await read(env, 'state')) || {}).cv || 0)) throw new No(428, '입장 번호가 바뀌었어요. 새 번호를 넣으세요.');
  return { uid: p[0], id: u.id };
}
const today = (st, day) => { if (st.day !== day) { st.day = day; st.joins = 0; st.ips = {}; st.sent = {}; st.bad = {}; st.wrong = 0; } };
/* 입장 번호(수호 2026-12-27: 공유악보처럼 번호를 아는 사람만). 아이디를 만들 때 묻고, 수호가 번호를 바꾸면 모든 멤버에게 다시 한 번 묻는다. 처음에는 공유악보를 여는 번호와 같고(그 서버에 물어본다), 수호가 정하면 그것만 받는다.
   번호는 코드에도 기록에도 적지 않고 잠근 값만 둔다. 짧은 번호라 대 보기 전에 횟수부터 센다: 한 곳에서 5번 틀리면 10분, 모두 합쳐 하루 100번이면 그날 가입을 멈춘다 */
const codeOf = async (env, code) => hex(await hmac(env.GUEST_SECRET, 'code|' + code));
async function pass(env, code, mark, day) {
  code = String(code || '').normalize('NFC').trim(); if (!code || code.length > 40) throw new No(403, '입장 번호를 넣으세요. 수호에게 물어보세요.');
  const own = await edit(env, 'state', blank(), st => {
    today(st, day); st.bad = st.bad || {}; const b = st.bad[mark] || (st.bad[mark] = { n: 0, until: 0 }); if (b.until > Date.now()) throw new No(429, '입장 번호를 여러 번 틀려서 잠시 잠갔어요. 10분 뒤 다시 하세요.');
    if ((st.wrong || 0) >= LIMIT.wrong) throw new No(429, '틀린 입장 번호가 너무 많이 들어와서 오늘은 가입을 멈췄어요. 수호에게 말해 주세요.'); st.wrong = (st.wrong || 0) + 1; if (++b.n >= LIMIT.tries) { b.n = 0; b.until = Date.now() + LIMIT.wait; } return st.code || '';
  });
  let ok; if (own) ok = same(own, await codeOf(env, code)); else try { const r = await env.SOUND.fetch('https://sooho-sound/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: code }) }); if (!r.ok) throw 0; ok = (await r.json()).role === 'member'; } catch (e) { throw new No(503, '입장 번호를 잠시 확인할 수 없어요. 조금 뒤 다시 하세요.'); }
  if (!ok) throw new No(403, '입장 번호가 맞지 않아요. 수호에게 물어보세요.');
}
// 번호가 바뀐 뒤 이미 가입한 멤버가 새 번호를 넣기
async function renew(env, me, code, ip) {
  const day = new Date().toISOString().slice(0, 10), mark = hex(await hmac(env.GUEST_SECRET, 'ip|' + day + '|' + ip)).slice(0, 12); if (me.admin) return { ok: true }; const was = ((await read(env, 'state')) || {}).cv || 0;
  await pass(env, code, mark, day); await edit(env, 'state', blank(), st => clear(st, mark)); await edit(env, 'u/' + me.uid, null, u => { u.cv = was; }); return { ok: true };
}
const clear = (st, mark) => { if (st.bad && st.bad[mark]) { delete st.bad[mark]; st.wrong = Math.max(0, (st.wrong || 0) - 1); } };   // 맞게 넣은 것은 틀린 횟수에서 뺀다
// 아이디를 만들기 전에 번호부터 묻는다(수호 2026-12-27). 오늘 가입할 수 없는 때도 여기서 먼저 알린다. 번호는 join 에서 한 번 더 본다
const seat = (st, mark) => { if (st.members >= LIMIT.members) throw new No(429, '더는 가입할 수 없어요. 수호에게 말해 주세요.'); if (st.joins >= LIMIT.day || (st.ips[mark] || 0) >= LIMIT.ip) throw new No(429, '오늘은 가입이 너무 많아요. 내일 다시 하세요.'); };
async function knock(env, code, ip) { const day = new Date().toISOString().slice(0, 10), mark = hex(await hmac(env.GUEST_SECRET, 'ip|' + day + '|' + ip)).slice(0, 12); await pass(env, code, mark, day); const st = await edit(env, 'state', blank(), x => { today(x, day); clear(x, mark); return x; }); seat(st, mark); return { ok: true }; }
async function join(env, o, ip) {
  const id = tidy(o.id); if (!/^[\p{L}\p{N}._-]{2,20}$/u.test(id)) throw new No(400, '아이디는 글자와 숫자로 2~20자예요'); if (!/^[0-9a-f]{64}$/.test(o.pw || '')) throw new No(400, '비밀번호를 확인하세요');
  const uid = await uidOf(id), day = new Date().toISOString().slice(0, 10), from = (await hmac(env.GUEST_SECRET, 'ip|' + day + '|' + ip)); const mark = hex(from).slice(0, 12);
  await pass(env, o.code, mark, day); if (await env.MODELS.head(PRE + 'u/' + uid)) { await edit(env, 'state', blank(), st => clear(st, mark)); throw new No(409, '이미 있는 아이디예요'); }
  const { mode, cv } = await edit(env, 'state', blank(), st => {
    today(st, day); clear(st, mark); seat(st, mark);
    st.joins++; st.members++; st.ips[mark] = (st.ips[mark] || 0) + 1; return { mode: st.mode, cv: st.cv || 0 };
  });
  const u = { id, salt: rnd(16), ver: 1, at: Date.now(), fail: 0, cv }; u.hash = await proof(u, o.pw); if (mode === 'ask') u.wait = true;
  if (!await env.MODELS.put(PRE + 'u/' + uid, JSON.stringify(u), { onlyIf: { etagDoesNotMatch: '*' } })) throw new No(409, '이미 있는 아이디예요');
  return u.wait ? { id, wait: true } : { id, token: await token(env, uid, 1) };
}
async function login(env, o) {
  const id = tidy(o.id), uid = await uidOf(id), u = await read(env, 'u/' + uid), bad = '아이디나 비밀번호가 맞지 않아요'; if (!u) throw new No(401, bad);
  if (u.until > Date.now()) throw new No(429, '여러 번 틀려서 잠시 잠갔어요. 10분 뒤 다시 하세요.');
  if (!same(await proof(u, String(o.pw || '')), u.hash)) { await edit(env, 'u/' + uid, null, v => { v.fail = (v.fail || 0) + 1; if (v.fail >= LIMIT.tries) { v.fail = 0; v.until = Date.now() + LIMIT.wait; } }); throw new No(401, bad); }
  if (u.off) throw new No(403, '수호가 막아 둔 아이디예요'); if (u.wait) throw new No(403, '수호의 허락을 기다리고 있어요');
  if (u.fail) await edit(env, 'u/' + uid, null, v => { v.fail = 0; }); return { id, token: await token(env, uid, u.ver) };
}

/* ---------- 어디를 볼 수 있나 → { pre, c } ---------- */
async function place(env, me, at, song) {
  if (at === 's1') return { r2: 'music-score/' };
  const all = await stores(env), need = c => { if (!c) throw new No(503, '저장소가 아직 연결되지 않았어요'); return c; };
  if (at === 's2') return { c: need(all.two), pre: '' };
  const m = /^u-([0-9a-f]{16})$/.exec(at), uid = at === 'band' ? 'band' : at === 'me' ? me.uid : m && me.admin ? m[1] : ''; if (!uid) throw new No(m ? 403 : 404, m ? '볼 수 없는 노래예요' : '없어요');
  const g = need(all.guests && all.guests.length ? all.guests : null), p = { all: g, pre: uid === 'band' ? 'band/' : 'u/' + uid + '/', owner: uid }; if (!song) return p;
  const st = await read(env, 'state'), x = st && st.songs[uid] && st.songs[uid][song]; if (!x || !g[x.s]) throw new No(404, '없어요'); return Object.assign(p, { c: g[x.s], slot: x.f });
}
async function list(env, p) {
  let L; if (p.r2) { L = []; let cursor; do { const r = await env.MODELS.list({ prefix: p.r2 + 'm5__', cursor }); r.objects.forEach(o => L.push({ name: o.key.slice(p.r2.length), size: o.size, at: o.uploaded })); cursor = r.truncated ? r.cursor : null; } while (cursor); }
  else L = (await Promise.all((p.all || [p.c]).map(c => s3List(c, p.pre + 'm5__')))).flat().map(o => Object.assign(o, { name: o.name.slice(p.pre.length) }));
  return L.filter(o => NAME.test(o.name));
}

async function admin(env, o) {
  const user = async f => { if (!UID.test(o.uid || '')) throw new No(400, '멤버를 고르세요'); await edit(env, 'u/' + o.uid, null, f); };
  if (o.action === 'keys') {
    const c = o.guest, all = await stores(env); if (o.film && (!FILMS.includes(o.film) || !c)) throw new No(400, '레슨을 고르세요');
    if (c) { const m = /^(?:https:\/\/)?(s3\.([a-z0-9-]+)\.backblazeb2\.com)\/?$/i.exec(String(c.url || '').replace(/[\s\u200b-\u200f\u2060\ufeff]/g, '')); if (!m) throw new No(400, '주소가 맞지 않아요. s3 로 시작해 backblazeb2.com 으로 끝나요.');
      const clean = v => String(v || '').replace(/[\s\u200b-\u200f\u2060\ufeff]/g, ''), g = { url: 'https://' + m[1].toLowerCase(), region: m[2].toLowerCase(), bucket: clean(c.bucket).toLowerCase(), id: clean(c.id), secret: clean(c.secret) }; if (!/^[a-z0-9-]{6,63}$/.test(g.bucket) || !g.id || !g.secret) throw new No(400, '칸을 모두 채우세요');
      const spot = x => x.url === g.url && x.bucket === g.bucket; if (o.film ? (all.guests || []).some(spot) || FILMS.some(k => k !== o.film && all.films && all.films[k] && spot(all.films[k])) : Object.values(all.films || {}).some(spot)) throw new No(400, '다른 곳에서 쓰는 버킷이에요. 따로 만든 버킷을 넣으세요.');
      // 써 보고, 읽어 보고, 지워 본 뒤에만 저장한다
      if (/^[0-9a-f]{12}$/i.test(g.id)) throw new No(400, '마스터 열쇠예요. 마스터 열쇠는 쓸 수 없어요. 새로 만든 열쇠의 keyID를 넣으세요.'); if (/^K\d{3}/.test(g.id)) throw new No(400, 'keyID 칸에 applicationKey가 들어갔어요. 두 칸을 확인하세요.');
      const f = 'check/' + rnd(6) + '.txt', w = await s3(g, 'PUT', f, {}, 'ok', 'text/plain'); if (!w.ok) { const why = xml(await w.text().catch(() => ''), 'Code').replace(/[^A-Za-z]/g, '').slice(0, 40); throw new No(400, (WHY[why] || 'Backblaze에 저장하지 못했어요.') + ' (' + w.status + (why ? ' ' + why : '') + ')'); }
      const r = await s3(g, 'GET', f); if (!r.ok || await r.text() !== 'ok') throw new No(400, '저장한 것을 다시 읽지 못했어요'); await s3Wipe(g, f);
      if (o.film) (all.films || (all.films = {}))[o.film] = g; else { const G = all.guests || (all.guests = []), i = G.findIndex(x => x.url === g.url && x.bucket === g.bucket); if (i < 0) G.push(g); else G[i] = g; } }   // 같은 버킷이면 열쇠만 바꾼다
    if (o.two) { const t = o.two; if (!/^https:\/\/[0-9a-f]{32}(\.(eu|fedramp))?\.r2\.cloudflarestorage\.com$/.test(t.url || '')) throw new No(400, '개인곡 저장소 주소가 맞지 않아요'); all.two = { url: t.url, bucket: String(t.bucket), id: String(t.id), secret: String(t.secret) }; }
    await keepStores(env, all);
  } else if (o.action === 'code') { const c = String(o.code || '').normalize('NFC').trim(); if (c.length < 4 || c.length > 40) throw new No(400, '입장 번호는 4자 이상이어야 해요'); const v = await codeOf(env, c); await edit(env, 'state', blank(), st => { if (st.code !== v) st.cv = (st.cv || 0) + 1; st.code = v; st.bad = {}; st.wrong = 0; });
  } else if (o.action === 'mode') await edit(env, 'state', blank(), st => { st.mode = o.mode === 'ask' ? 'ask' : 'open'; });
  else if (o.action === 'cap') await edit(env, 'state', blank(), st => { const n = +o.cap; if (!(n >= 50e6 && n <= LIMIT.total)) throw new No(400, '50MB부터 정할 수 있어요'); st.cap = n; });
  else if (o.action === 'off') await user(u => { u.off = true; u.ver++; });
  else if (o.action === 'on') await user(u => { delete u.off; delete u.wait; });
  else if (o.action === 'pw') { if (!/^[0-9a-f]{64}$/.test(o.pw || '')) throw new No(400, '비밀번호를 확인하세요'); await user(async u => { u.salt = rnd(16); u.hash = await proof(u, o.pw); u.ver++; u.fail = 0; delete u.until; }); }
  else if (o.action !== 'status') throw new No(400, '모르는 요청이에요');
  const st = Object.assign(blank(), await read(env, 'state')), all = await stores(env), members = []; let cursor;
  do { const r = await env.MODELS.list({ prefix: PRE + 'u/', cursor }); for (const x of r.objects) { const uid = x.key.slice((PRE + 'u/').length), u = await read(env, 'u/' + uid); if (u) members.push({ uid, id: u.id, at: u.at, off: !!u.off, wait: !!u.wait, used: sum(st.songs[uid]), songs: Object.keys(st.songs[uid] || {}).length }); } cursor = r.truncated ? r.cursor : null; } while (cursor);
  return { mode: st.mode, code: !!st.code, cap: st.cap, limit: LIMIT.total, two: !!all.two, films: Object.fromEntries(FILMS.map(k => [k, all.films && all.films[k] ? all.films[k].bucket : ''])), stores: (all.guests || []).map((g, i) => ({ bucket: g.bucket, used: total(st, i), band: bands(st, i) })), members };
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, PUT, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range', 'Access-Control-Max-Age': '86400' };
/* ---------- 다른 밴드의 공유악보 ----------
   번호가 b2b2b2 로 시작하는 것만. 게스트 노래가 설 자리를 남기려고 저장소마다 절반까지만 쓰고, 한 곳에서 하루에 보내는 양도 막는다 */
const BAND = /^((?:stm1-|fix-)?b2b2b2[0-9a-f]{18})\.(json|audio|gp|pdf|jpg|png|s-(?:vocal|bass|drums|other|guitar|piano)\.mp3)$/;
const KIND = { json: 'application/json; charset=utf-8', pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
async function bandRoute(env, request, name, CORS, json) {
  const m = request.method, b = 'band/s/', G = (await stores(env)).guests || [], st = Object.assign(blank(), await read(env, 'state'));
  if (!name && m === 'GET') return json({ items: Object.entries(st.items).map(([id, d]) => { const k = Object.keys(st.band).filter(n => n.startsWith(id + '.')).map(n => n.slice(25)); return Object.assign({ id }, d, { sound: k.includes('audio'), files: { gp: k.includes('gp'), pdf: k.includes('pdf'), image: k.includes('jpg') || k.includes('png'), stems: k.filter(x => x.startsWith('s-')).map(x => x.slice(2, -4)) } }); }).sort((x, y) => y.at - x.at) });
  if (m === 'DELETE') {
    if (!/^b2b2b2[0-9a-f]{18}$/.test(name || '')) throw new No(400, '잘못된 주소예요'); if (!(await who(env, (request.headers.get('Authorization') || '').replace(/^Bearer /, ''))).admin) throw new No(403, '삭제할 수 없어요. 관리자 암호로 공유악보를 열어 주세요.');
    // 음원을 지우면 그 음원을 나눈 소리(stm1-)도 함께 지운다. 번호 뒷부분이 같다
    const both = [name + '.', 'stm1-' + name + '.'], L = Object.entries(st.band).filter(([n]) => both.some(p => n.startsWith(p))); for (const s of new Set(L.map(x => x[1].s))) for (const p of both) if (!await s3Wipe(G[s], b + p)) throw new No(503, '아직 지울 것이 남았어요. 다시 눌러 주세요.');
    await edit(env, 'state', blank(), v => { L.forEach(([n]) => { delete v.band[n]; }); if (v.items) delete v.items[name]; }); return json({ ok: true, removed: L.length });
  }
  const f = BAND.exec(name || ''); if (!f) throw new No(404, '없어요');
  if (m === 'GET' || m === 'HEAD') {
    const x = st.band[name]; if (!x || !G[x.s]) throw new No(404, '없어요'); const r = await s3(G[x.s], 'GET', b + name); if (!r.ok) throw new No(r.status === 404 ? 404 : 502, r.status === 403 ? '저장소가 오늘은 더 내주지 않아요. 내일 다시 하세요.' : '받지 못했어요 (' + r.status + ')');
    const n = r.headers.get('content-length'); return new Response(r.body, { headers: Object.assign({ 'Content-Type': KIND[f[2]] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }, n ? { 'Content-Length': n } : {}, CORS) });
  }
  if (m !== 'PUT') throw new No(405, '허용되지 않은 요청이에요'); if (!G.length) throw new No(503, '다른 밴드의 곡을 둘 저장소가 아직 연결되지 않았어요');
  let n = +(request.headers.get('content-length') || NaN), data = request.body, d = null; if (!(n > 0)) throw new No(411, '크기를 알 수 없어요'); if (n > LIMIT.score) throw new No(413, '95MB 를 넘어서 올릴 수 없어요');
  if (f[2] === 'json') { if (n > LIMIT.meta) throw new No(413, '너무 커요'); data = await request.text(); n = enc(data).length; try { d = JSON.parse(data); } catch (e) { throw new No(400, 'JSON 이 아니에요'); } }
  const day = new Date().toISOString().slice(0, 10), mark = hex(await hmac(env.GUEST_SECRET, 'ip|' + day + '|' + (request.headers.get('cf-connecting-ip') || ''))).slice(0, 12), s = v => String(v || '').slice(0, 200);
  const old = await edit(env, 'state', blank(), v => {
    v.band = v.band || {}; v.items = v.items || {}; today(v, day); v.sent = v.sent || {}; if ((v.sent[mark] || 0) + n > LIMIT.sent) throw new No(429, '오늘은 너무 많이 올렸어요. 내일 다시 하세요.'); v.sent[mark] = (v.sent[mark] || 0) + n;
    const was = v.band[name] || null, x = v.band[name] = { s: was ? was.s : G.length - 1, n }; while (total(v, x.s) > LIMIT.total || bands(v, x.s) > LIMIT.band) { if (was || !x.s) throw new No(507, '다른 밴드의 곡을 둘 공간이 꽉 찼어요. 이미 올린 곡은 계속 쓸 수 있어요.'); x.s--; } return { was, s: x.s };
  });
  const r = await s3(G[old.s], 'PUT', b + name, {}, data, KIND[f[2]] || 'application/octet-stream', n).catch(() => ({ ok: false, status: 0 }));
  if (!r.ok) { await edit(env, 'state', blank(), v => { if (old.was) v.band[name] = old.was; else delete v.band[name]; }).catch(() => {}); throw new No(502, '올리지 못했어요 (' + r.status + ')'); }
  if (d && /^b2/.test(name)) await edit(env, 'state', blank(), v => { v.items = v.items || {}; v.items[f[1]] = { title: s(d.title), at: +d.at || 0, fromVideo: !!d.fromVideo, hasOptions: !!d.opts, kind: d.kind === 'folder' ? 'folder' : 'score', folder: s(d.folder), gpName: s(d.gpName) }; });
  if (old.was) await s3Wipe(G[old.s], b + name, true).catch(() => {}); return json({ ok: true, name, size: n });
}
/* ---------- 직접 만든 세트리스트 ----------
   기기가 가진 것을 보내면 세트리스트마다 나중에 고친 쪽을 남기고, 합친 것을 돌려준다. 지운 것은 gone 으로 석 달 남겨 다른 기기에서도 사라지게 한다 */
async function lists(env, me, sent, names) {   // names: 수호가 알아보기 쉽게 고친 제목(번호 → 제목). 같은 방법으로 맞춘다
  const now = Date.now(), most = names ? 4000 : 500, bad = () => { throw new No(400, '잘못된 요청이에요'); }; if (!Array.isArray(sent) || sent.length > most) bad();
  const mine = sent.map(l => { if (!l || !/^[\w.-]{1,60}$/.test(l.id || '') || !(l.at >= 0) || (!l.gone && (!Array.isArray(l.keys) || l.keys.length > 2000))) bad(); const at = Math.min(+l.at, now); return l.gone ? { id: l.id, at, gone: true } : { id: l.id, at, name: String(l.name || '').slice(0, 100), keys: l.keys.map(k => String(k).slice(0, 300)) }; });
  const merge = old => { const M = new Map((old || []).map(l => [l.id, l])); mine.forEach(l => { const o = M.get(l.id); if (!o || l.at > o.at) M.set(l.id, l); }); const L = [...M.values()].filter(l => !l.gone || now - l.at < 90 * 864e5); if (L.length > most) throw new No(413, '세트리스트가 너무 많아요'); return L; };
  const key = (names ? 't/' : 'l/') + (me.admin ? 'owner' : me.uid), old = await read(env, key); if (old && JSON.stringify(merge(old.lists)) === JSON.stringify(old.lists)) return old;
  return edit(env, key, { lists: [] }, v => { v.lists = merge(v.lists); return { lists: v.lists }; });
}
/* ---------- 레슨 영상 (2026-12-28 수호: 「처음부터 자리를 잘 잡아야 돼」) ----------
   2026-12-30 수호: R2 무료 공간이 영상으로 찼다 → 기타(solo-)와 베이스(bass-)를 서로 다른 Backblaze 계정(films.solo · films.bass)의 video/ 에 둔다. 새 영상도 거기부터 넣고, 자리가 없거나 아직 연결하지 않았으면 아래의 R2 순서를 쓴다.
   읽는 순서는 films → two → VIDEOS. 옮기는 동안에도 끊기지 않는다. 옮기기(filmMove)는 video/ 의 solo-·bass- 번호만 다루고, 두 곳의 크기와 MD5 가 같을 때만 R2 것을 지운다: MP3·악보·JSON 은 이름부터 걸러져 지울 수 없다.
   차례표는 guest/v1/videos 에 둔다. 저장소마다 LIMIT.total 을 넘기 전에 올리기를 막는다.
   two 가 차면 둘째 영상 저장소(VIDEOS, R2 sooho-videos)에 이어서 둔다(2026-12-29 수호: 「저장소 더 만들자」). 이 버킷은 공유 자료(MODELS)와 같은 계정이라 무료 10GB 를 나눠 쓴다
   → 둘을 더해 LIMIT.total 전에 멈춘다. 이것을 빼면 요금이 생긴다. 차례표의 s:1 이 둘째 저장소에 있다는 표시이고, 5번이 남은 공간을 셀 때도 쓴다.
   올리는 표 guest/v1/video-pass {hash, until, id, title, desc, dur, size} 는 Cloudflare 계정에 들어갈 수 있는 사람만 적을 수 있고, 한 번 쓰면 지운다 */
const FILMS = ['solo', 'bass'], FILM = /^(solo|bass)-\d{1,3}$/, filmStore = (all, id) => { const f = FILM.exec(id); return (f && all.films && all.films[f[1]]) || null; }, md5 = r => (r.headers.get('etag') || '').replace(/^W\/|"/g, '');
async function filmMove(env, request, all, json) {   // 하나씩만 한다: 목록 · 복사 · 지우기. 열쇠는 Cloudflare 에 적어 둔 guest/v1/film-move {hash, until}
  const p = await read(env, 'film-move'), key = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''); if (!p || !(p.until > Date.now()) || key.length < 32 || !same(p.hash, await sha(key))) throw new No(403, '옮길 수 없어요');
  const o = await request.json().catch(() => ({})), two = all.two;
  if (o.do === 'list') { const L = await s3List(two, ''), B = {}; for (const k of FILMS) B[k] = all.films && all.films[k] ? await s3List(all.films[k], '') : null; return json({ all: L.length, size: L.reduce((a, x) => a + x.size, 0), other: L.filter(x => !x.name.startsWith('video/')).reduce((a, x) => ({ n: a.n + 1, size: a.size + x.size }), { n: 0, size: 0 }), video: L.filter(x => x.name.startsWith('video/')), second: env.VIDEOS ? (await env.VIDEOS.list({ prefix: 'video/' })).objects.map(x => ({ name: x.key, size: x.size })) : [], films: B }); }
  const c = filmStore(all, String(o.id || '')), name = 'video/' + o.id + '.mp4'; if (!c) throw new No(400, '옮길 영상이 아니에요');
  // 원본은 개인곡 저장소(two) 아니면 둘째 영상 저장소(VIDEOS, 2026-12-30 수호: 「sooho-videos 21편도 옮겨」)
  const [h1, b] = await Promise.all([s3(two, 'HEAD', name), s3(c, 'HEAD', name)]), v = h1.status === 404 && env.VIDEOS ? await env.VIDEOS.head(name) : null; if (!h1.ok && !v) throw new No(h1.status === 404 ? 404 : 502, 'R2에 없어요');
  const len = v ? v.size : +h1.headers.get('content-length'), mark = v ? v.httpEtag.replace(/"/g, '') : md5(h1), twin = b.ok && +b.headers.get('content-length') === len && mark && mark === md5(b);
  if (o.do === 'copy') {
    if (twin) return json({ ok: true, had: true, size: len, md5: mark }); const used = (await s3List(c, '')).reduce((z, x) => z + (x.name === name ? 0 : x.size), 0); if (used + len > LIMIT.total) throw new No(507, '무료 공간이 모자라요');
    const g = v ? await env.VIDEOS.get(name) : await s3(two, 'GET', name); if (!g || (!v && !g.ok)) throw new No(502, '읽지 못했어요'); const w = await s3(c, 'PUT', name, {}, g.body, 'video/mp4', len); if (!w.ok) throw new No(502, '저장하지 못했어요 (' + w.status + ' ' + xml(await w.text().catch(() => ''), 'Code').slice(0, 40) + ')');
    const h = await s3(c, 'HEAD', name); if (!h.ok || +h.headers.get('content-length') !== len || md5(h) !== mark) throw new No(502, '옮긴 것이 원본과 달라요'); await s3Wipe(c, name, true); return json({ ok: true, size: len, md5: mark });
  }
  if (o.do === 'delete') { if (!twin) throw new No(409, '백블레이즈의 것이 원본과 같지 않아 지우지 않았어요'); if (v) { await env.VIDEOS.delete(name); await edit(env, 'videos', { items: [] }, t => { for (const x of t.items) if (x.id === o.id) delete x.s; }); } else { const d = await s3(two, 'DELETE', name); if (!d.ok) throw new No(502, '지우지 못했어요 (' + d.status + ')'); } return json({ ok: true, size: len }); }
  throw new No(400, '모르는 요청이에요');
}
const VIDEO = /^([a-z0-9][a-z0-9-]{0,40})\.mp4$/;
async function r2Size(b) { let n = 0, cursor; do { const r = await b.list({ cursor }); for (const o of r.objects) n += o.size; cursor = r.truncated ? r.cursor : null; } while (cursor); return n; }
async function filmRoom(env, name) {   // 둘째 영상 저장소에 더 넣을 수 있는 크기(같은 이름은 바꿔 넣는 것이므로 빼고 센다)
  if (!env.VIDEOS) return 0; const [films, rest, old] = await Promise.all([r2Size(env.VIDEOS), r2Size(env.MODELS), env.VIDEOS.head(name)]), mine = films - (old ? old.size : 0);
  return Math.max(0, Math.min(LIMIT.films - mine, LIMIT.total - mine - rest));
}
async function film2(env, m, name, range) {   // 둘째 영상 저장소에서 읽기. 없으면 null
  if (!env.VIDEOS) return null; const o = await env.VIDEOS.head(name); if (!o) return null;
  const h = { 'content-length': String(o.size), etag: o.httpEtag }, x = range && /^bytes=(\d*)-(\d*)$/.exec(range); if (!x || !(x[1] || x[2])) return new Response(m === 'HEAD' ? null : (await env.VIDEOS.get(name)).body, { headers: h });
  const a = x[1] ? +x[1] : Math.max(0, o.size - +x[2]), z = x[1] && x[2] ? Math.min(+x[2], o.size - 1) : o.size - 1; if (a > z) return new Response(null, { status: 416 });
  return new Response(m === 'HEAD' ? null : (await env.VIDEOS.get(name, { range: { offset: a, length: z - a + 1 } })).body, { status: 206, headers: Object.assign(h, { 'content-length': String(z - a + 1), 'content-range': `bytes ${a}-${z}/${o.size}` }) });
}
async function videoRoute(env, request, name, CORS, json) {
  const m = request.method, all = await stores(env), two = all.two;
  if (!name && m === 'GET') { const v = (await read(env, 'videos')) || { items: [] }; return json({ ready: !!two, items: v.items }); }
  if (name === 'move' && m === 'POST' && two) return filmMove(env, request, all, json);
  const f = VIDEO.exec(name || ''), film = f && filmStore(all, f[1]); if (!f) throw new No(404, '없어요'); if (!two) throw new No(503, '영상 저장소가 아직 연결되지 않았어요');
  if (m === 'GET' || m === 'HEAD') {
    const range = request.headers.get('range'), from = c => s3(c, m, 'video/' + name, {}, undefined, '', null, range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : null); const first = film ? await from(film) : null; let r = first && (first.ok || first.status === 416) ? first : await from(two); if (r.status === 404 && first && first.status !== 404) r = first; if (r.status === 404) r = (await film2(env, m, 'video/' + name, range)) || r;
    if (r.status === 416) return new Response(null, { status: 416, headers: Object.assign({}, CORS) }); if (!r.ok) throw new No(r.status === 404 ? 404 : 502, r.status === 404 ? '없어요' : '영상을 받지 못했어요 (' + r.status + ')');
    const h = Object.assign({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' }, CORS); for (const k of ['content-length', 'content-range', 'etag']) { const v = r.headers.get(k); if (v) h[k] = v; }
    return new Response(m === 'HEAD' ? null : r.body, { status: r.status, headers: h });
  }
  if (m !== 'PUT') throw new No(405, '할 수 없는 일이에요');
  const p = await read(env, 'video-pass'), key = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''); if (!p || !(p.until > Date.now()) || p.id !== f[1] || key.length < 32 || !same(p.hash, await sha(key))) throw new No(403, '올릴 수 없어요');
  const len = +(request.headers.get('content-length') || NaN); if (!(len > 0) || len !== p.size) throw new No(400, '크기가 달라요');
  const row = s => edit(env, 'videos', { items: [] }, v => { const x = { id: p.id, title: String(p.title).slice(0, 80), desc: String(p.desc || '').slice(0, 200), dur: +p.dur || 0, size: len, at: Date.now(), ...(s ? { s } : {}) }, i = v.items.findIndex(o => o.id === p.id); if (i < 0) v.items.push(x); else v.items[i] = x; });
  if (film) {   // 레슨의 Backblaze 저장소부터. 여기서 읽으므로 R2 의 옛 판은 지운다
    const n = 'video/' + name, u = (await s3List(film, '')).reduce((a, o) => a + (o.name === n ? 0 : o.size), 0);
    if (u + len <= LIMIT.total) { const w = await s3(film, 'PUT', n, {}, request.body, 'video/mp4', len); if (!w.ok) throw new No(502, '저장하지 못했어요 (' + w.status + ')'); const c = await s3(film, 'HEAD', n); if (!c.ok || +c.headers.get('content-length') !== len) throw new No(502, '저장한 크기가 달라요');
      await s3Wipe(film, n, true); await s3(two, 'DELETE', n); if (env.VIDEOS) await env.VIDEOS.delete(n); await row(0); await env.MODELS.delete(PRE + 'video-pass'); return json({ ok: true, film: true, used: u + len, left: LIMIT.total - u - len }); }
  }
  const used = (await s3List(two, '')).reduce((a, o) => a + (o.name === 'video/' + name ? 0 : o.size), 0), full = 'video/' + name, extra = await filmRoom(env, full), s = used + len > LIMIT.total ? 1 : 0; if (s && len > extra) throw new No(507, '저장소가 거의 차서 올리지 않았어요');
  if (s) { const o = await env.VIDEOS.put(full, request.body, { httpMetadata: { contentType: 'video/mp4' } }); if (!o || o.size !== len) throw new No(502, '저장한 크기가 달라요'); await s3(two, 'DELETE', full); }   // 읽을 때 two 를 먼저 보므로 옛 판을 남기지 않는다
  else {
    const r = await s3(two, 'PUT', full, {}, request.body, 'video/mp4', len); if (!r.ok) throw new No(502, '저장하지 못했어요 (' + r.status + ')');
    const c = await s3(two, 'HEAD', full); if (!c.ok || +c.headers.get('content-length') !== len) throw new No(502, '저장한 크기가 달라요'); if (env.VIDEOS) await env.VIDEOS.delete(full);
  }
  if (film) await s3Wipe(film, full);   // 자리가 없어 R2 로 갔다. 먼저 읽는 곳에 옛 판을 남기지 않는다
  await row(s);
  await env.MODELS.delete(PRE + 'video-pass'); return json({ ok: true, s, used: used + (s ? 0 : len), left: Math.max(0, LIMIT.total - used - (s ? 0 : len)) + Math.max(0, extra - (s ? len : 0)) });
}
export async function guestRoute(request, env) {
  const json = (o, status) => new Response(JSON.stringify(o), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS) });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    if (!env.MODELS || !env.GUEST_SECRET) throw new No(503, '저장소가 연결되지 않았어요');
    const m = request.method, [, , act, at, name] = new URL(request.url).pathname.split('/').map(decodeURIComponent), body = async () => { if (+(request.headers.get('content-length') || 0) > 20000) throw new No(413, '너무 커요'); const t = await request.text(); if (t.length > 20000) throw new No(413, '너무 커요'); try { return JSON.parse(t) || {}; } catch (e) { throw new No(400, '잘못된 요청이에요'); } };
    if (m === 'POST' && act === 'join') return json(await join(env, await body(), request.headers.get('cf-connecting-ip') || ''));
    if (m === 'POST' && act === 'door') return json(await knock(env, (await body()).code, request.headers.get('cf-connecting-ip') || ''));
    if (m === 'POST' && act === 'login') return json(await login(env, await body()));
    if (act === 'b') return await bandRoute(env, request, at, CORS, json);
    if (act === 'v') return await videoRoute(env, request, at, CORS, json);
    if (act === 'code' && m === 'POST') { const o = await body(); return json(await renew(env, await who(env, (request.headers.get('Authorization') || '').replace(/^Bearer /, ''), true), o.code, request.headers.get('cf-connecting-ip') || '')); }
    const me = await who(env, (request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
    if (act === 'lists' && m === 'POST') { const t = await request.text(); if (t.length > 1e6) throw new No(413, '너무 커요'); let o; try { o = JSON.parse(t); } catch (e) { throw new No(400, '잘못된 요청이에요'); } return json(await lists(env, me, o && o.lists, at === 'names')); }
    if (act === 'admin' && m === 'POST') { if (!me.admin) throw new No(403, '수호만 할 수 있어요'); return json(await admin(env, await body())); }
    if (act === 'me' && m === 'GET') { if (me.admin) return json({ admin: true }); const st = (await read(env, 'state')) || blank(), used = sum(st.songs[me.uid]); return json({ id: me.id, used, cap: st.cap, left: Math.max(0, Math.min(st.cap - used, room(st, ((await stores(env)).guests || []).length))) }); }
    /* 수호의 노래 차례표(제목·그림만). 수호의 화면이 올려 두고 멤버는 이것부터 읽는다: 처음 열 때 노래마다 정보를 받지 않게 */
    if (act === 'index' && m === 'GET') { const o = await env.MODELS.get(PRE + 'index'); return new Response(o ? o.body : '{}', { headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' }, CORS) }); }
    if (act === 'index' && m === 'PUT') { if (!me.admin) throw new No(403, '수호만 할 수 있어요'); const t = await request.text(); if (t.length > 12e6) throw new No(413, '너무 커요'); try { JSON.parse(t); } catch (e) { throw new No(400, '잘못된 요청이에요'); } await env.MODELS.put(PRE + 'index', t); return json({ ok: true }); }
    if (act === 'list' && at === 'all' && m === 'GET') {   // 게스트 모두의 노래(수호만): 이름은 u-<멤버>/<파일>
      if (!me.admin) throw new No(403, '수호만 볼 수 있어요'); const p = await place(env, me, 'band'), L = (await Promise.all(p.all.map(c => s3List(c, 'u/')))).flat();
      return json({ items: L.map(o => { const q = o.name.split('/'); return { name: 'u-' + q[1] + '/' + q[2], size: o.size, at: o.at }; }).filter(o => NAME.test(o.name.slice(19))) });
    }
    if (act === 'list' && m === 'GET') return json({ items: await list(env, await place(env, me, at)) });
    if (act === 'start' && m === 'POST') {
      if (!me.uid) throw new No(403, '멤버만 넣을 수 있어요'); const o = await body(), files = {}; if (!SONG.test(o.song || '')) throw new No(400, '노래 번호가 이상해요'); const G = (await place(env, me, 'me')).all.length;
      for (const p of PARTS) { const n = o.files && o.files[p]; if (n == null) continue; if (!Number.isInteger(n) || n <= 0 || n > LIMIT.file) throw new No(413, '노래가 너무 길어요'); files[p] = n; } if (!Object.keys(files).length) throw new No(400, '올릴 소리가 없어요'); files.meta = LIMIT.meta;
      await edit(env, 'state', blank(), st => { const mine = st.songs[me.uid] || (st.songs[me.uid] = {}), old = mine[o.song], x = mine[o.song] = { s: old ? old.s : G - 1, f: files };
        if (sum(mine) > st.cap) throw new No(507, '내 공간이 꽉 찼어요. 안 쓰는 노래를 지우세요.'); while (total(st, x.s) > LIMIT.total) { if (old || !x.s) throw new No(507, '모두가 쓰는 공간이 꽉 찼어요. 이미 넣은 노래는 계속 들을 수 있어요.'); x.s--; } });
      return json({ ok: true });
    }
    if (act === 'song' && m === 'DELETE') {
      if (!SONG.test(name || '') || at === 's1' || at === 's2' || (at === 'band' && !me.admin)) throw new No(403, '지울 수 없는 노래예요'); const p = await place(env, me, at, name);
      if (!await s3Wipe(p.c, p.pre + 'm5__' + name + '__')) return json({ ok: true, more: true }); await edit(env, 'state', blank(), st => { if (st.songs[p.owner]) delete st.songs[p.owner][name]; }); return json({ ok: true });
    }
    if (act === 'f' && (m === 'GET' || m === 'PUT')) {
      const n = NAME.exec(name || ''); if (!n) throw new No(404, '없어요'); const mp3 = /mp3$/.test(name), type = mp3 ? 'audio/mpeg' : 'application/json; charset=utf-8';
      if (m === 'PUT') {
        if (at !== 'me' || !me.uid) throw new No(403, '듣고 연습만 할 수 있는 노래예요'); const p = await place(env, me, 'me', n[1]).catch(e => { throw e.status === 404 ? new No(409, '먼저 자리를 잡아야 해요') : e; }), slot = p.slot[mp3 ? name.slice(22, -4) : 'meta'], len = +(request.headers.get('content-length') || NaN);
        if (!slot) throw new No(409, '먼저 자리를 잡아야 해요'); if (!(len > 0)) throw new No(411, '크기를 알 수 없어요'); if (len > slot) throw new No(413, '잡아 둔 자리보다 커요');
        const r = await s3(p.c, 'PUT', p.pre + name, {}, request.body, type, len); if (!r.ok) throw new No(502, '저장하지 못했어요 (' + r.status + ')'); if (!mp3) await s3Wipe(p.c, p.pre + name, true).catch(() => {}); return json({ ok: true });   // 고칠 때마다 쌓이는 예전 정보는 바로 치운다
      }
      const p = await place(env, me, at, n[1]); let data, len;
      if (p.r2) { const o = await env.MODELS.get(p.r2 + name); if (!o) throw new No(404, '없어요'); data = o.body; len = o.size; } else { const r = await s3(p.c, 'GET', p.pre + name); if (!r.ok) throw new No(r.status === 404 ? 404 : 502, r.status === 404 ? '없어요' : '노래를 받지 못했어요 (' + r.status + ')'); data = r.body; len = r.headers.get('content-length'); }
      return new Response(data, { headers: Object.assign({ 'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }, len ? { 'Content-Length': String(len) } : {}, CORS) });
    }
    throw new No(404, '없어요');
  } catch (e) { return json({ error: e instanceof No ? e.message : '서버 오류예요. 잠시 뒤 다시 하세요.' }, e instanceof No ? e.status : 500); }
}
export default { fetch: guestRoute };
