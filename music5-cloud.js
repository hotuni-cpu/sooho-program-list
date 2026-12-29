/* 수호의 프로그램 리스트 — 5번 수호 뮤직의 기기 사이 이어 쓰기와 음원 정보 읽기
 * PC에서 나눈 노래를 mp3 여섯 개와 정보 하나로 수호의 저장소(R2 music-score, 잠금 폴더)에 두고 휴대폰에서 받는다.
 * 저장소는 둘까지 쓴다: 1 = 원래 저장소, 2 = 개인곡 저장소(수호의 다른 Cloudflare 계정 R2, S3 방식으로 바로 연결). 목록은 하나로 합치고, 번호마다 어디 있는지 where 에 적어 둔다.
 *   m5__<번호>__vocals.mp3 … · m5__<번호>__meta.json     <번호> = 곡 열쇠(이름|크기)의 SHA-256 앞 16자
 * mp3 는 풀 때 앞에 짧은 빈 소리가 붙고 그 길이가 브라우저마다 다르다. 원래 소리 한 토막을 정보에 같이 넣어 두고, 받은 뒤 맞춰 보아 그만큼 잘라 낸다. */
(function (root) {
  'use strict';
  const HOST = 'https://sooho-sound.hotuni.workers.dev', DIR = '/r2/music-score', PRE = 'm5__', OK = 'sooho.m5.owner', E = root.StemEngine, FIT = 4096, REACH = 3000;
  /* 작은 저장 칸(IndexedDB). localStorage 는 이 주소의 모든 프로그램이 5MB 를 나눠 써서 가득 찰 수 있다(2026-12-27 수호의 PC 에서 연결 정보 저장 실패). 수호 뮤직 것은 모두 여기에 둔다 */
  /* 멤버로 들어온 기기면 me = { id, token, uid }. 보관함과 설정을 멤버마다 따로 쓴다 */
  const GUEST = 'sooho.m5.guest'; let me = null; try { me = JSON.parse(localStorage.getItem(GUEST) || 'null'); if (me) me.uid = me.token.split('.')[0]; } catch (e) { me = null; }
  if (me) E.useDb('sooho-stems-' + me.uid);
  const kv = (() => { let db = null; const open = () => db || (db = new Promise((ok, no) => { const q = indexedDB.open('sooho-m5' + (me ? '-' + me.uid : ''), 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }).catch(e => { db = null; throw e; }));
    const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
    return { get: k => run('readonly', s => s.get(k)).catch(() => undefined), set: (k, v) => run('readwrite', s => s.put(v, k)).then(() => true, e => { console.warn('저장', k, e); return false; }),
      all: async () => { const o = {}; try { const d = await open(); await new Promise((ok, no) => { const r = d.transaction('kv').objectStore('kv').openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return ok(); o[c.key] = c.value; c.continue(); }; r.onerror = () => no(r.error); }); } catch (e) { console.warn('저장 칸', e); } return o; } }; })();
  let pass = ''; const key = () => { if (pass) return pass; try { return (localStorage.getItem('sooho.shKey') || localStorage.getItem('gpv.soundKey') || '').trim(); } catch (e) { return ''; } };
  const hash = async t => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map(b => b.toString(16).padStart(2, '0')).join('');
  async function req(method, name, body, type, dir) {
    const h = { Authorization: 'Bearer ' + key() }; if (type) h['Content-Type'] = type;
    const r = await fetch(HOST + (dir || DIR) + name, { method, headers: h, body, cache: 'no-store', credentials: 'omit' });
    if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error(r.status === 403 ? '저장소를 쓸 권한이 없어요' : '저장소 오류 ' + r.status);
    return r;
  }
  /* 수호만 쓰기: 관리자 암호를 서버가 확인한다. 한 번 확인한 기기는 인터넷이 없어도 열린다 → 'ok' · 'no' · 'offline' */
  async function owner(k) {
    if (!key()) pass = (await kv.get('pass')) || ''; k = (k || key()).trim(); if (!k) return 'no'; const n = await kv.get('to'); if (n) to = n;
    const mark = await hash('m5:' + k);
    try {
      const r = await fetch(HOST + '/admin-room', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ key: k, action: 'access' }) });
      if (r.ok && (await r.json()).admin) { pass = k; try { localStorage.setItem('sooho.shKey', k); } catch (e) { await kv.set('pass', k); } await kv.set('owner', mark); return 'ok'; }
      if (r.status === 401 || r.status === 403) { await kv.set('owner', ''); pass = ''; return 'no'; }
    } catch (e) { /* 인터넷 없음 */ }
    return (await kv.get('owner')) === mark || localStorage.getItem(OK) === mark ? 'ok' : 'offline';
  }

  /* ---------- 개인곡 저장소 (둘째 계정) ----------
     열쇠는 이 기기와, 관리자 암호로 잠근 채 원래 저장소의 secret 폴더에만 둔다(다른 기기가 거기서 받아 쓴다). 코드·기록·대화에는 절대 적지 않는다 */
  const enc = t => new TextEncoder().encode(t), hex = b => Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''), b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))), un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  const BOX = '/m5-store2.json', where = new Map();
  let two = null;
  const strict = t => encodeURIComponent(t).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  async function hmac(k, t) { return crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', typeof k === 'string' ? enc(k) : k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc(t)); }
  // AWS 서명 4판. 이름은 m5__ 로 시작하는 영문·숫자뿐이다
  async function sign(c, method, path, query, now) {
    const t = now.toISOString().replace(/[-:]|\.\d+/g, ''), day = t.slice(0, 8), scope = day + '/auto/s3/aws4_request', h = 'host;x-amz-content-sha256;x-amz-date', un = 'UNSIGNED-PAYLOAD';
    const want = [method, path, query, 'host:' + new URL(c.url).host, 'x-amz-content-sha256:' + un, 'x-amz-date:' + t, '', h, un].join('\n');
    let k = 'AWS4' + c.secret; for (const x of [day, 'auto', 's3', 'aws4_request']) k = await hmac(k, x);
    return { Authorization: `AWS4-HMAC-SHA256 Credential=${c.id}/${scope}, SignedHeaders=${h}, Signature=${hex(await hmac(k, ['AWS4-HMAC-SHA256', t, scope, await hash(want)].join('\n')))}`, 'x-amz-content-sha256': un, 'x-amz-date': t };
  }
  async function req2(c, method, name, body, type, q) {
    const path = '/' + c.bucket + name, query = Object.keys(q || {}).sort().map(k => strict(k) + '=' + strict(q[k])).join('&'), h = await sign(c, method, path, query, new Date()); if (type) h['Content-Type'] = type;
    let r; try { r = await fetch(c.url + path + (query ? '?' + query : ''), { method, headers: h, body, cache: 'no-store', credentials: 'omit' }); } catch (e) { throw new Error('개인곡 저장소에 닿지 못했어요. 인터넷과 CORS 규칙을 확인하세요.'); }
    if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error(r.status === 403 ? '개인곡 저장소가 열쇠를 받아 주지 않아요' : r.status === 404 ? '개인곡 저장소에 그 버킷이나 파일이 없어요' : '개인곡 저장소 오류 ' + r.status);
    return r;
  }
  const at = i => where.get(i) || 1, on = (n, method, name, body, type) => { if (n === 2 && !two) throw new Error('개인곡 저장소가 연결되어 있지 않아요'); return n === 2 ? req2(two, method, name, body, type) : req(method, name, body, type); };
  // 폴더 하나를 끝까지 읽는다 → [{ name, size, at }]
  async function items(n, pre, dir) {
    const out = []; let c = '';
    do {
      if (n === 1) { const r = await (await req('GET', '?p=' + pre + (c ? '&c=' + encodeURIComponent(c) : ''), undefined, undefined, dir)).json(); out.push(...r.items); c = r.cursor; }
      else { const q = { 'list-type': '2' }; if (pre) q.prefix = pre; if (c) q['continuation-token'] = c; const x = new DOMParser().parseFromString(await (await req2(two, 'GET', '', undefined, undefined, q)).text(), 'text/xml'), g = (e, t) => { const v = e.getElementsByTagName(t)[0]; return v ? v.textContent : ''; };
        for (const e of x.getElementsByTagName('Contents')) out.push({ name: g(e, 'Key'), size: +g(e, 'Size'), at: g(e, 'LastModified') }); c = g(x, 'IsTruncated') === 'true' ? g(x, 'NextContinuationToken') : ''; }
    } while (c);
    return out;
  }
  async function boxKey(salt) { return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 250000 }, await crypto.subtle.importKey('raw', enc(key()), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
  /* 연결: 써 보고, 읽어 보고, 목록을 보고, 지워 본 뒤에만 저장한다 */
  async function connect(o) {
    const u = /^(?:https:\/\/)?([0-9a-f]{32}(?:\.(?:eu|fedramp))?)(?:\.r2\.cloudflarestorage\.com)?(?:\/([a-z0-9-]+))?\/?$/i.exec(o.url.trim()); if (!u) throw new Error('주소가 맞지 않아요. r2.cloudflarestorage.com 으로 끝나는 주소를 넣으세요.');
    const c = { url: 'https://' + u[1].toLowerCase() + '.r2.cloudflarestorage.com', bucket: (o.bucket.trim() || u[2] || '').toLowerCase(), id: o.id.trim(), secret: o.secret.trim() }; if (!/^[a-z0-9-]{3,63}$/.test(c.bucket)) throw new Error('버킷 이름을 확인하세요'); if (!c.id || !c.secret) throw new Error('열쇠 두 개를 모두 넣으세요');
    const f = '/' + PRE + 'check.txt'; await req2(c, 'PUT', f, 'ok', 'text/plain'); if (await (await req2(c, 'GET', f)).text() !== 'ok') throw new Error('저장한 것을 다시 읽지 못했어요'); await req2(c, 'GET', '', undefined, undefined, { 'list-type': '2', prefix: PRE + 'check' }); await req2(c, 'DELETE', f);
    two = c; used[2] = null; target(2);
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await boxKey(salt), enc(JSON.stringify(c))), x = { salt: b64(salt), iv: b64(iv), d: b64(d) };
    const here = await kv.set('box', x), there = await share(x); if (!here && !there) throw new Error('연결은 됐지만 저장하지 못했어요. 이 창을 닫지 말고 다시 눌러 주세요.'); return there;
  }
  const share = x => req('PUT', BOX, JSON.stringify(x), 'application/json', '/r2/secret').then(() => true, e => { console.warn('연결 알리기', e); return false; });
  const open = async x => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(x.iv) }, await boxKey(un64(x.salt)), un64(x.d))));
  // 이 기기에 잠가 둔 것을 열고, 다른 기기에서 새로 연결한 것이 있으면 그것을 쓴다
  async function join() {
    const mine = await kv.get('box'); let x = null, none = false; try { x = await (await req('GET', BOX, undefined, undefined, '/r2/secret')).json(); } catch (e) { none = / 404$/.test(e.message); }
    if (x) try { const c = await open(x); if (JSON.stringify(c) !== JSON.stringify(two)) { two = c; used[2] = null; } if (!mine || mine.d !== x.d) await kv.set('box', x); return; } catch (e) { console.warn('개인곡 저장소 열쇠', e); }
    if (mine && !two) try { two = await open(mine); } catch (e) { console.warn('개인곡 저장소 열쇠', e); } if (none && mine && two) await share(mine);
  }
  /* ---------- 멤버 문 (worker/guest.js) ----------
     남의 자리에 있는 노래의 번호는 「곳.번호」: me 내 노래(멤버) · s1 s2 수호의 노래 · u-<멤버> 게스트 곡(수호만) · band 그 외의 밴드 · sc 공유악보. 점이 없는 번호는 수호 자신의 노래다 */
  const DOOR = 'https://sooho-guest.hotuni.workers.dev/g/', tail = i => /^(me|s1|s2|band|sc|u-[0-9a-f]{16})\.([0-9a-f]{16,24})$/.exec(i || '');
  const lib = i => { const t = tail(i); return t && t[1] !== 'me' ? t[1] : ''; }, named = (i, k) => lib(i) ? lib(i) + ':' + k : k;
  async function door(method, path, body, type, open) {
    const h = open ? {} : { Authorization: 'Bearer ' + (me ? me.token : key()) }; if (body != null) h['Content-Type'] = type || 'application/json';
    let r; try { r = await fetch(DOOR + path, { method, headers: h, body: body != null && !type ? JSON.stringify(body) : body, cache: 'no-store', credentials: 'omit' }); } catch (e) { throw new Error('인터넷 연결을 확인하세요.'); }
    if (r.status === 428 && me) { localStorage.setItem(LOCK, me.uid); root.dispatchEvent(new Event('m5lock')); }
    if (!r.ok) { let t = ''; try { t = (await r.json()).error; } catch (e) { /* 글이 아님 */ } throw Object.assign(new Error(t || '저장소 오류 ' + r.status), { status: r.status, full: r.status === 507 }); } return r;
  }
  // 비밀번호는 이 기기에서 바꾼 값만 보낸다
  async function secret(id, pw) { return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc('sooho-music|' + id.normalize('NFC').trim().toLowerCase()), iterations: 200000 }, await crypto.subtle.importKey('raw', enc(pw), 'PBKDF2', false, ['deriveBits']), 256)); }
  async function enter(id, pw, fresh, code) { const r = await (await door('POST', fresh ? 'join' : 'login', { id, pw: await secret(id, pw), code }, '', true)).json(); if (r.token) localStorage.setItem(GUEST, JSON.stringify({ id: r.id, token: r.token })); return r; }
  const knock = code => door('POST', 'door', { code }, '', true);   // 아이디를 만들기 전에 입장 번호부터 확인
  // 입장 번호가 바뀐 기기는 인터넷이 없어도 새 번호를 넣을 때까지 잠가 둔다
  const LOCK = 'sooho.m5.lock', locked = () => !!me && localStorage.getItem(LOCK) === me.uid, renew = async code => { await door('POST', 'code', { code }); localStorage.removeItem(LOCK); };
  const leave = () => { localStorage.removeItem(GUEST); localStorage.removeItem(LOCK); }, admin = async o => (guests = await (await door('POST', 'admin', o)).json());
  let guests = null;   // 수호: 멤버와 게스트 저장소 형편
  /* 공유악보의 노래: 1번에서 올린 악보 폴더마다 하나. 나눈 소리는 stm1-<음원 해시> 또는 <음원 번호> 로 이미 올라가 있다(받기는 누구나) */
  const OURS = '183e7aebe913404165213cb4', SHORT = { vocals: 'vocal' }, shared = new Map();
  async function scores(out) {
    const get = async p => { const r = await fetch(HOST + p, { credentials: 'omit' }); if (!r.ok) throw new Error('공유악보 ' + r.status); return r.json(); }, full = await (async () => { for (let k = 0; ; k++) { const d = await get('/list'); if (!d.more || k > 5) return d; } })(), all = full.items, F = new Map(all.filter(x => x.kind === 'folder').map(x => [x.id, x])), memo = (await kv.get('scores')) || {}, now = {}, G = new Map();
    const topOf = id => { let f = F.get(id), n = 0; while (f && F.get(f.folder) && n++ < 9) f = F.get(f.folder); return f; };
    all.filter(x => x.kind !== 'folder' && topOf(x.folder)).forEach(x => { const top = topOf(x.folder), k = x.folder === top.id ? x.id : x.folder; (G.get(k) || G.set(k, { title: x.folder === top.id ? x.title : F.get(x.folder).title, band: top, L: [] }).get(k)).L.push(x); });
    // 목록을 끝까지 읽었고 우리 밴드 폴더가 보일 때만 「없는 것은 지운 것」이라고 믿는다(서버가 잠깐 비어 보일 수 있다)
    if (!full.more && F.has(OURS)) { out.ok.add('sc'); out.ids = new Set(all.map(x => x.id)); } else out.miss++;
    await Promise.all([...G].map(async ([k, g]) => {
      const at = g.title + '|' + g.L.map(x => x.id + x.at).join(); let v = memo[k] && memo[k].at === at && !(memo[k].song && !memo[k].song.names) ? memo[k] : null;
      if (!v) { v = { at, song: null }; for (const x of g.L) { const d = await get('/s/' + x.id + '.json'); if (!d.audioHash) continue; const h = root.SoohoBand.name(d.audioHash.slice(0, 24), root.SoohoBand.is(x.id)), man = await get('/s/stm1-' + h + '.json').catch(e => { if (/ 404$/.test(e.message)) return null; throw e; }), old = !man && (d.stems || []).length;
        if (man || old) { v.song = { h, base: man ? 'stm1-' + h : d.audioId, stems: man ? man.stems : d.stems, name: (man && man.name) || d.name, names: [d.name, man && man.name].filter(Boolean), audio: d.audioId, added: d.created || d.at }; break; } } }
      now[k] = v; if (!v.song) return; const i = 'sc.' + v.song.h, m = Object.assign({ key: i, title: g.title, artist: g.band.title, ours: g.band.id === OURS, ids: g.L.map(x => x.id), folder: k === g.L[0].id ? '' : k }, v.song); shared.set(i, m); out.set(i, { parts: v.song.stems, at, n: 1, ours: m.ours });
    })).catch(e => { out.ok.delete('sc'); throw e; }); await kv.set('scores', now);
  }
  // 보관함의 노래가 공유악보의 노래와 같은 파일인가: 이름과 원래 파일 크기가 모두 같을 때만 그렇다고 한다 → 번호 또는 ''
  async function twin(m) {
    for (const [i, s] of shared) { if (!s.ours || !s.audio || !m.size || !(s.names || []).includes(m.name)) continue;
      if (s.bytes == null) { const c = new AbortController(), r = await fetch(HOST + '/s/' + s.audio + '.audio', { credentials: 'omit', signal: c.signal }); if (!r.ok) continue; s.bytes = +r.headers.get('content-length') || 0; c.abort(); } if (s.bytes === m.size) return i; }
    return '';
  }
  // 파일 하나를 읽고 쓰는 단 하나의 길
  function io(i, method, part, body, type) {
    const t = tail(i); if (!t) return on(at(i), method, file(i, part), body, type); if (t[1] !== 'sc') return door(method, 'f/' + t[1] + '/' + PRE + t[2] + '__' + part, body, type || undefined);
    const n = part.replace(/\.mp3$/, ''); return fetch(HOST + '/s/' + shared.get(i).base + '.s-' + (SHORT[n] || n) + '.mp3', { credentials: 'omit' }).then(r => { if (!r.ok) throw new Error('공유악보 ' + r.status); return r; });
  }
  function sort(out, L, at) { L.forEach(o => { let a = at, n = o.name; const u = /^(u-[0-9a-f]{16})\/(.*)$/.exec(n); if (u) { a = u[1]; n = u[2]; } const m = /^m5__([0-9a-f]{16})__(\w+)\./.exec(n); if (!m) return; const i = a + '.' + m[1], v = out.get(i) || { parts: [], at: '', n: 1, size: 0 }; v.size += o.size || 0; if (m[2] === 'meta') v.at = o.at; else v.parts.push(m[2]); out.set(i, v); }); }
  async function others(out, L) {
    let dead = null; await Promise.all(L.map(async a => { try { sort(out, (await (await door('GET', 'list/' + a)).json()).items, a === 'all' ? '' : a); out.ok.add(a === 'all' ? 'u' : a); } catch (e) { if (e.status === 401 || e.status === 403) dead = e; else if (e.status !== 503) out.miss++; } }).concat(scores(out).catch(e => { console.warn('공유악보', e); out.miss++; })));
    if (dead && me) throw Object.assign(dead, { out: true });
  }
  async function publish(seen) {   // 수호의 노래 차례표 올리기: 바뀐 때만
    if (me || !guests) return; const o = {}; Object.entries(seen).forEach(([i, q]) => { if (!tail(i) && !q.m.trash) o['s' + at(i) + '.' + i] = q; }); const t = JSON.stringify(o), h = await hash(t); if (await kv.get('index') === h) return; await door('PUT', 'index', t, 'application/json'); await kv.set('index', h);
  }
  /* 직접 만든 세트리스트를 내 기기끼리 맞추기. 지난번에 맞춘 것과 견주어 바뀐 것과 지운 것을 찾으므로, 3번 프로그램에서 고쳐도 알아챈다.
     → { lists, done }: 부른 쪽이 lists 를 저장한 뒤에 done() 을 불러야 한다(먼저 적으면 저장하지 못한 것을 지운 것으로 잘못 안다) */
  async function sets(L, names) {
    const sig = l => JSON.stringify([l.name, l.keys]), now = Date.now(); const slot = names ? 'sets.names' : 'sets'; let seen = (await kv.get(slot)) || {}; if (!names && !L.length && !(await E.list()).length) seen = {};   // 보관함이 통째로 비었으면 지운 것이 아니다
    const out = L.map(l => ({ id: l.id, name: l.name, keys: l.keys, at: seen[l.id] && seen[l.id].h === sig(l) ? seen[l.id].at : now })), have = new Set(L.map(l => l.id)); Object.entries(seen).forEach(([i, s]) => { if (!have.has(i)) out.push({ id: i, gone: true, at: s.h ? now : s.at }); });
    const R = (await (await door('POST', names ? 'lists/names' : 'lists', { lists: out })).json()).lists; return { lists: R.filter(l => !l.gone).map(l => ({ id: l.id, name: l.name, keys: l.keys })), done: () => kv.set(slot, Object.fromEntries(R.map(l => [l.id, { at: l.at, h: l.gone ? '' : sig(l) }]))) };
  }
  const index = () => door('GET', 'index').then(r => r.json());
  let to = 2; const target = n => { if (n) { to = n; kv.set('to', n); } return two ? to : 1; };

  const id = async k => (await hash(k)).slice(0, 16), file = (i, part) => '/' + encodeURIComponent(PRE + i + '__' + part);
  async function list() {   // → Map(번호 → { parts, at, n }). 한 저장소를 못 읽으면 miss 에 적고 나머지는 보여 준다
    const out = new Map(); out.miss = 0; out.ok = new Set(); if (me) { await others(out, ['me', 's1', 's2']); return out; } await join();
    for (const n of two ? [1, 2] : [1]) {
      let L; try { L = await items(n, PRE); } catch (e) { if (!two) throw e; console.warn('저장소 ' + n, e); out.miss++; if (out.miss === 2) throw e; continue; }
      L.forEach(o => { const m = /^m5__([0-9a-f]{16})__(\w+)\./.exec(o.name); if (!m) return; const v = out.get(m[1]) || { parts: [], at: '', n: 0, size: 0 }; v.size += o.size || 0; if (m[2] === 'meta') { v.at = o.at; v.n = n; } else v.parts.push(m[2]); out.set(m[1], v); });
    }
    out.forEach((v, i) => { if (v.n) where.set(i, v.n); });
    try { await admin(two && !(guests && guests.two) ? { action: 'keys', two } : { action: 'status' }); } catch (e) { console.warn('멤버 문', e); if (e.status !== 503) out.miss++; }
    await others(out, guests && guests.stores.length ? ['all'] : []); return out;
  }
  const getMeta = async i => { if (lib(i) === 'sc') { const s = shared.get(i); return { key: i, name: s.name, title: s.title, artist: s.artist, added: s.added, size: 1, peaks: Object.fromEntries(s.stems.map(n => [n, [255]])), m5at: 1 }; } return (await io(i, 'GET', 'meta.json')).json(); };

  /* ---------- 무료 공간 ----------
     저장소마다 전체(1번은 공유악보·학습 기록·엔진 파일까지)가 무료 10GB 를 넘기 전에 올리기를 멈춘다(수호와 약속, 2026-12-27). 1번에서 목록을 볼 수 없는 엔진 폴더는 잰 값(1.03GB)에 여유를 두어 더한다 */
  const FREE = 10e9, KEEP = 0.3e9, HIDDEN = 1.1e9, used = [null, null, null];
  async function space(n, fresh) {   // → { used, left, songs }
    if (!used[n] || fresh || Date.now() - used[n].at > 6e5) { let z = n === 1 ? HIDDEN : 0; for (const d of n === 1 ? ['music-score', 'music-learn', 'music-notice', 'music-work'] : ['']) (await items(n, '', d && '/r2/' + d)).forEach(o => { z += o.size || 0; });
      if (n === 1) try { const r = await fetch(DOOR + 'v', { cache: 'no-store' }); if (r.ok) ((await r.json()).items || []).forEach(o => { if (o.s === 1) z += o.size || 0; }); } catch (e) { console.warn('영상 저장소 크기', e); }   // 둘째 영상 저장소(sooho-videos)가 같은 계정의 무료 공간을 나눠 쓴다(2026-12-29)
      used[n] = { n: z, at: Date.now() }; }
    const left = Math.max(0, FREE - KEEP - used[n].n); return { used: used[n].n, left, songs: Math.floor(left / 20e6) };
  }
  async function room(n, size) { if (size > (await space(n)).left) throw Object.assign(new Error((two ? (n === 2 ? '개인곡 저장소' : '원래 저장소') + '의 무료 공간' : '무료 저장 공간') + ' 10GB가 거의 차서 올리지 않았어요. 이 기기에서는 그대로 쓸 수 있어요.'), { full: true }); }
  /* 다른 저장소로 옮기기: 모두 옮긴 것을 확인한 뒤에만 원래 것을 지운다 */
  async function move(i, to, tell) {
    const from = at(i); if (from === to) return; const L = await items(from, PRE + i + '__'); await room(to, L.reduce((a, o) => a + o.size, 0));
    L.sort((a, b) => /meta/.test(a.name) - /meta/.test(b.name)); let k = 0;
    for (const o of L) { const b = await (await on(from, 'GET', '/' + o.name)).blob(); await on(to, 'PUT', '/' + o.name, b, /json$/.test(o.name) ? 'application/json' : 'audio/mpeg'); if (tell) tell(++k / L.length); }
    const N = await items(to, PRE + i + '__'); if (L.some(o => !N.some(x => x.name === o.name && x.size === o.size))) throw new Error('다 옮기지 못했어요. 원래 노래는 그대로 있어요.');
    where.set(i, to); used[1] = used[2] = null; for (const o of L) await on(from, 'DELETE', '/' + o.name);
  }

  /* ---------- 올리기 ---------- */
  // 악기마다 소리에 알맞은 용량. 보컬·기타는 그대로, 나머지는 조금 줄여 326곡이 무료 공간(10GB)에 들어가게 한다
  const RATE = { vocals: 128, guitar: 128, drums: 112, piano: 96, other: 96, bass: 80 };
  function toMp3(pcm, kbps) {
    return new Promise((ok, no) => { const w = new Worker(E.base + 'mp3-worker.js'); w.onerror = e => { w.terminate(); no(new Error(e.message || 'mp3 오류')); };
      w.onmessage = e => { w.terminate(); if (e.data.err) no(new Error(e.data.err)); else ok(new Blob(e.data.parts, { type: 'audio/mpeg' })); }; w.postMessage({ id: 1, pcm, sr: E.SR, kbps }, [pcm.buffer]); });
  }
  const mono = (a, at, n) => { const o = new Int16Array(n); for (let i = 0; i < n; i++) { const j = (at + i) * 2; o[i] = j >= 0 && j + 1 < a.length ? (a[j] + a[j + 1]) >> 1 : 0; } return o; };
  // 맞춰 볼 토막: 앞 1분 안에서 소리가 가장 큰 곳
  function loudest(a) { let top = 0, at = REACH; for (let i = REACH; i + FIT < Math.min(a.length / 2 - REACH, E.SR * 60); i += FIT) { let s = 0; for (let k = 0; k < FIT; k += 7) s += Math.abs(a[(i + k) * 2]); if (s > top) { top = s; at = i; } } return { at, top }; }
  const slim = m => { const o = Object.assign({}, m); ['lists', 'state', 'stems'].forEach(k => delete o[k]); return o; };
  const putMeta = async (i, m) => io(i, 'PUT', 'meta.json', JSON.stringify(slim(m)), 'application/json');
  const silent = (m, n) => !!(m.peaks && m.peaks[n] && Math.max(...m.peaks[n]) < 1);   // 그 악기가 없는 곡: 올리지 않고 받을 때 빈 소리로 채운다
  /* 1번 악보에서 나눈 곡인가: 1번은 보관함에 먼저 넣지 않고 나눈 것을 바로 저장해서 넣은 때와 저장한 때가 같다(3번·5번은 먼저 넣는다). 이런 곡은 늘 원래 저장소로(수호 2026-12-27) */
  const fromOne = m => !!m && !m.m5add && (m.backend === 'shared' || m.originalKey != null || (!!m.added && m.added === m.at));
  async function push(k, tell) {
    const i = (me ? 'me.' : '') + await id(k), names = E.SOURCES, m0 = await E.get(k), out = []; let fit = null, done = 0, size = 0;
    for (const n of names) {
      const a = await E.stemInt16(k, n);
      if (a && !silent(m0, n)) { const q = loudest(a); if (!fit || q.top > fit.top) fit = { stem: n, at: q.at, top: q.top, pcm: Array.from(mono(a, q.at, FIT)) }; const b = await toMp3(a, RATE[n]); size += b.size; out.push([n, b]); }
      if (tell) tell(++done / names.length * 0.6);
    }
    if (me) {
      await door('POST', 'start', { song: tail(i)[2], files: Object.fromEntries(out.map(([n, b]) => [n, b.size])) }); for (let j = 0; j < out.length; j++) { await io(i, 'PUT', out[j][0] + '.mp3', out[j][1], 'audio/mpeg'); if (tell) tell(0.6 + 0.4 * (j + 1) / out.length); }
      const m = await E.updateMeta(k, { cloud: i, m5at: Date.now(), fit }); await putMeta(i, m); return m;
    }
    const to = where.get(i) || (fromOne(m0) ? 1 : target()); await room(to, size); where.set(i, to);
    for (let j = 0; j < out.length; j++) { await on(to, 'PUT', file(i, out[j][0] + '.mp3'), out[j][1], 'audio/mpeg'); used[to].n += out[j][1].size; if (tell) tell(0.6 + 0.4 * (j + 1) / out.length); }
    const m = await E.updateMeta(k, { cloud: i, m5at: Date.now(), fit }); await putMeta(i, m); return m;
  }

  /* ---------- 받기 ---------- */
  // 받은 소리가 몇 표본 밀렸나: 원래 토막과 가장 닮은 자리
  function shiftOf(L, R, fit) {
    const T = fit.pcm; let best = 0, bs = -Infinity;
    const at = (d, step) => { let c = 0, e = 0; for (let i = 0; i < T.length; i += step) { const j = fit.at + d + i, v = j >= 0 && j < L.length ? L[j] + R[j] : 0; c += v * T[i]; e += v * v; } return c / Math.sqrt(e + 1e-9); };
    for (let d = -REACH; d <= REACH; d++) { const s = at(d, 4); if (s > bs) { bs = s; best = d; } }
    const b = best; bs = -Infinity; for (let d = b - 3; d <= b + 3; d++) { const s = at(d, 1); if (s > bs) { bs = s; best = d; } }
    return best;
  }
  async function pull(i, tell) {
    const m = await getMeta(i), get = async s => E.decode(await (await io(i, 'GET', s + '.mp3')).arrayBuffer()); m.key = named(i, m.key);
    const order = E.SOURCES.filter(s => m.peaks && m.peaks[s]); let shift = 0, done = 0, first = null;
    if (m.fit) { const a = await get(m.fit.stem); shift = shiftOf(a.left, a.right, m.fit); first = [m.fit.stem, a]; if (tell) tell(1 / (order.length + 1)); }
    if (!m.dur) { const s = order[0], a = await get(s); first = [s, a]; m.dur = a.left.length / E.SR; } const n = Math.round(m.dur * E.SR);
    const cut = x => { const o = new Float32Array(n); if (shift >= 0) o.set(x.subarray(shift, shift + n)); else o.set(x.subarray(0, n + shift), -shift); return o; };
    const stems = {}; order.forEach(s => { stems[s] = async () => { if (silent(m, s)) { done++; return [new Float32Array(n), new Float32Array(n)]; } const a = first && first[0] === s ? first[1] : await get(s); if (first && first[0] === s) first = null; if (tell) tell((++done + 1) / (order.length + 1)); return [cut(a.left), cut(a.right)]; }; });
    const saved = await E.save({ key: m.key, name: m.name, size: m.size, dur: m.dur, ms: m.ms, backend: m.backend, overlap: m.overlap }, stems);
    if (order.some(s => !saved.peaks[s])) { await E.remove(m.key); throw new Error('노래를 다 받지 못했어요'); }
    const keep = slim(m); ['key', 'peaks', 'bytes', 'at'].forEach(k => delete keep[k]); if (lib(i)) Object.assign(keep, { cloud: i, lib: lib(i) }); if (lib(i) === 'sc') delete keep.m5at; return E.updateMeta(m.key, keep);
  }
  /* 다른 밴드의 노래 지우기(수호만): 1번 공유악보의 그 악보와 음원까지 지운다. 남는 악보가 같은 음원을 쓰면 음원은 둔다. 하나라도 확인하지 못하면 아무것도 지우지 않는다 */
  async function unshare(i) {
    const s = shared.get(i), B = root.SoohoBand; if (me || !s || s.ours || !s.ids.length || !s.ids.every(B.is)) throw new Error('여기서 지울 수 없는 노래예요');
    const get = async p => { const r = await fetch(HOST + p, { cache: 'no-store', credentials: 'omit' }); if (!r.ok) throw new Error('확인하지 못했어요 (' + r.status + ')'); return r.json(); }, L = (await get('/list')).items.filter(x => B.is(x.id)), gone = new Set(s.ids), sound = new Set(), used = new Set();
    for (const x of L) if (x.kind !== 'folder') { const a = (await get('/s/' + x.id + '.json')).audioId; if (a) (gone.has(x.id) ? sound : used).add(a); }
    const dir = s.folder && B.is(s.folder) && !L.some(x => x.folder === s.folder && !gone.has(x.id)) ? [s.folder] : [];
    for (const n of [...gone, ...[...sound].filter(a => B.is(a) && !used.has(a) && !L.some(x => x.id === a && !gone.has(a))), ...dir]) for (let k = 0; ; k++) try { await door('DELETE', 'b/' + n); break; } catch (e) { if (e.status !== 503 || k > 8) throw e; }
    shared.delete(i);
  }
  async function remove(i) {
    const t = tail(i); if (t && t[1] === 'sc') return unshare(i); if (t) { while ((await (await door('DELETE', 'song/' + t[1] + '/' + t[2])).json()).more); return; }
    for (const s of E.SOURCES) await on(at(i), 'DELETE', file(i, s + '.mp3')); await on(at(i), 'DELETE', file(i, 'meta.json')); used[at(i)] = null; }

  /* ---------- 노래 파일 안의 제목·가수·장르·그림 (mp3 ID3v2, m4a) ---------- */
  async function tags(f) {
    const out = {}; try {
      const head = new Uint8Array(await f.slice(0, 10).arrayBuffer());
      if (head[0] === 73 && head[1] === 68 && head[2] === 51) {
        const v = head[3], syn = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3], b = new Uint8Array(await f.slice(10, 10 + syn(head, 6)).arrayBuffer());
        const text = (a, enc) => new TextDecoder(['euc-kr', 'utf-16', 'utf-16be', 'utf-8'][enc] || 'utf-8').decode(a).replace(/\0+/g, ' ').trim();
        if (v >= 3) for (let o = 0; o + 10 < b.length && b[o];) {
          const nm = String.fromCharCode(...b.subarray(o, o + 4)), n = v === 4 ? syn(b, o + 4) : new DataView(b.buffer, o + 4).getUint32(0), d = b.subarray(o + 10, o + 10 + n); o += 10 + n; if (!n) break;
          const to = { TIT2: 'title', TPE1: 'artist', TCON: 'genre' }[nm]; if (to) out[to] = text(d.subarray(1), d[0]);
          if (nm === 'APIC') { let p = 1; while (p < d.length && d[p]) p++; const mime = text(d.subarray(1, p), 3); p += 2; const wide = d[0] === 1 || d[0] === 2; while (p < d.length && (d[p] || (wide && d[p + 1]))) p += wide ? 2 : 1; out.pic = new Blob([d.subarray(p + (wide ? 2 : 1))], { type: mime || 'image/jpeg' }); }
        }
      } else if (String.fromCharCode(...head.subarray(4, 8)) === 'ftyp') {
        const walk = async (a, z, path) => { for (let o = a; o + 8 <= z;) {
          const h = new DataView(await f.slice(o, o + 16).arrayBuffer()); let n = h.getUint32(0), skip = 8; const nm = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
          if (n === 1 && h.byteLength >= 16) { n = Number(h.getBigUint64(8)); skip = 16; } if (n === 0) n = z - o; if (n < 8) return;
          if (nm === path[0]) { if (path.length > 1) return walk(o + skip + (nm === 'meta' ? 4 : 0), o + n, path.slice(1));
            const b = new Uint8Array(await f.slice(o + skip, o + n).arrayBuffer()), dv = new DataView(b.buffer);
            for (let q = 0; q + 24 < b.length;) { const len = dv.getUint32(q); if (len < 24) break; const k = String.fromCharCode(b[q + 4], b[q + 5], b[q + 6], b[q + 7]), val = b.subarray(q + 24, Math.min(q + len, q + 8 + dv.getUint32(q + 8))), to = { '©nam': 'title', '©ART': 'artist', '©gen': 'genre' }[k]; if (to) out[to] = new TextDecoder().decode(val); if (k === 'covr') out.pic = new Blob([val]); q += len; }
            return; }
          o += n; } };
        await walk(0, f.size, ['moov', 'udta', 'meta', 'ilst']);
      }
      if (out.pic) { const im = await createImageBitmap(out.pic), s = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 160; c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 160, 160); out.cover = c.toDataURL('image/jpeg', 0.8); }
    } catch (e) { console.warn('음원 정보', e); }
    delete out.pic; ['title', 'artist', 'genre'].forEach(k => { if (!out[k]) delete out[k]; else out[k] = out[k].slice(0, 200); }); return out;
  }

  root.Music5Cloud = { owner, me, knock, enter, leave, admin, secret, lib, named, index, publish, sets, locked, renew, guests: () => guests, door, shared, id, list, getMeta, putMeta, space, where, fromOne, twin, two: () => !!two, at, target, connect, kv, move, push, pull, remove, tags, _shiftOf: shiftOf, _sign: sign };
})(window);
