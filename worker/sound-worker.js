/* 공유 악보 서버 (Cloudflare Worker) — 2026-12-03 수호 결정
 *
 * 역할: 악보(.gp)·원본(PDF·이미지)·음원·악기별 줄기(mp3)·보기 옵션을 GitHub 릴리스 「sounds」의 첨부 파일로 저장하고,
 *       누구나 같은 주소로 받게 한다. 올리기는 암호 없이 허용된 종류만 받는다. 삭제는 등록된 기기만 할 수 있다.
 *
 * 경로
 *   GET    /list                 → 올린 악보 목록 (제목·시각·파일 구성·보기 옵션 요약). 누구나.
 *   GET    /s/<이름>              → 파일 내려받기. 누구나.
 *   PUT    /s/<이름>              → 올리기. 암호 없음. 허용된 이름·크기만.
 *   DELETE /s/<24자리 id>         → 그 악보(또는 폴더 표시)의 파일 전부 삭제. 헤더 Authorization: Bearer <기기 열쇠> 가 등록된 기기이거나,
 *                                    관리자 암호(ADMIN_KEY)여야 함 (2026-12-04 수호: 관리자 암호를 넣은 사람만 삭제)
 *   POST   /check                 → 공유악보 암호 확인 {key} → {role: 'admin' | 'member' | ''}
 *   POST   /pair                  → 등록된 기기가 호출하면 1회용 QR 코드(토큰)를 돌려줌. 10분 안에만 씀.
 *   POST   /join                  → QR 로 새 기기 등록 {token, key}. 토큰은 한 번만 쓸 수 있음.
 *   POST   /claim                 → 등록된 기기가 하나도 없을 때만, 처음 기기를 등록 {key}.
 *
 * 설정 (Cloudflare 대시보드, 비밀은 「암호화」로)
 *   GH_TOKEN  (비밀)  이 저장소 Contents 읽기·쓰기 권한만 준 fine-grained 토큰
 *   VIEW_KEY  (비밀)  공유악보를 여는 암호 (밴드원)
 *   ADMIN_KEY (비밀)  관리자 암호 — 삭제·이름 바꾸기 단추가 보이고 삭제를 허락함
 *   (두 암호는 공개 저장소에 적지 않는다. Cloudflare 대시보드의 「암호화」 변수로만 둔다)
 *   REPO      (변수)  hotuni-cpu/sooho-program-list
 *   TAG       (변수)  sounds
 * (UPLOAD_KEY 는 더 이상 쓰지 않음)
 *
 * 기기 명부(devices.json)와 QR 토큰(tokens)은 릴리스 첨부 파일 한 개로 보관한다. 열쇠 원문은 저장하지 않고 SHA-256 값만 둔다.
 */
const MAX = 95 * 1024 * 1024;                 // 한 파일 최대 크기 (Worker 요청 한도 안쪽)
const ID = /^[0-9a-f]{24}$/;
const FILE = /^([0-9a-f]{24})\.(json|audio|gp|pdf|jpg|png|s-vocal\.mp3|s-bass\.mp3|s-drums\.mp3|s-other\.mp3|s-guitar\.mp3|s-piano\.mp3)$/;
const REG = 'devices.json';                    // 기기 명부 (목록에는 안 나옴)
const PAIR_MS = 10 * 60 * 1000;               // QR 토큰 유효 시간 10분
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
};
const API = 'https://api.github.com';
const UA = 'sooho-sound-worker';

function text(status, msg) {
  return new Response(msg, { status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' } });
}
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}
function gh(env, path, init = {}) {
  const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + env.GH_TOKEN, 'User-Agent': UA, ...(init.headers || {}) };
  return fetch(API + path, { ...init, headers });
}
async function sha256(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randHex(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

// 릴리스를 찾는다. create 가 true 이고 없으면 만든다.
async function release(env, create) {
  let r = await gh(env, `/repos/${env.REPO}/releases/tags/${env.TAG}`);
  if (r.status === 404 && create) {
    r = await gh(env, `/repos/${env.REPO}/releases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tag_name: env.TAG, name: '공유 악보', body: '공유 악보와 음원이 올라가는 곳입니다. 직접 지우지 마세요.', draft: false, prerelease: false }),
    });
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('릴리스를 열지 못했어요 (' + r.status + ')');
  return r.json();
}

// 같은 이름의 첨부 파일이 있으면 지우고, 새로 올린다.
async function replaceAsset(env, name, body, type) {
  const rel = await release(env, true);
  const old = (rel.assets || []).filter(a => a.name === name);
  for (const a of old) {
    const d = await gh(env, `/repos/${env.REPO}/releases/assets/${a.id}`, { method: 'DELETE' });
    if (!d.ok && d.status !== 404) throw new Error('이전 파일을 지우지 못했어요 (' + d.status + ')');
  }
  const up = await fetch(`https://uploads.github.com/repos/${env.REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + env.GH_TOKEN, 'User-Agent': UA, 'Content-Type': type || 'application/octet-stream' },
    body,
  });
  if (!up.ok) throw new Error('올리지 못했어요 (' + up.status + ')');
}

async function fetchAsset(asset) {
  return fetch(asset.browser_download_url, { headers: { 'User-Agent': UA } });
}

// ---------- 기기 명부 ----------
async function readRegistry(env) {
  const rel = await release(env, false);
  const a = rel && (rel.assets || []).find(x => x.name === REG);
  if (!a) return { devices: [], tokens: [] };
  const r = await fetchAsset(a);
  if (!r.ok) throw new Error('명부를 읽지 못했어요');
  const d = await r.json();
  return { devices: d.devices || [], tokens: d.tokens || [] };
}
async function writeRegistry(env, reg) {
  const now = Date.now();
  reg.tokens = reg.tokens.filter(t => t.exp > now);   // 쓸모없어진 QR 토큰은 지운다
  await replaceAsset(env, REG, JSON.stringify(reg), 'application/json');
}
async function isDevice(env, key) {
  if (!key) return false;
  const reg = await readRegistry(env);
  const h = await sha256(key);
  return reg.devices.includes(h);
}
// 공유악보 암호 확인: 관리자(ADMIN_KEY) · 밴드원(VIEW_KEY). 설정이 없으면 아무도 아님
function roleOf(env, key) {
  if (!key) return '';
  if (env.ADMIN_KEY && key === String(env.ADMIN_KEY)) return 'admin';
  if (env.VIEW_KEY && key === String(env.VIEW_KEY)) return 'member';
  return '';
}
async function check(request, env) {
  const b = await request.json().catch(() => null);
  const role = roleOf(env, b && String(b.key || ''));
  if (!role) await new Promise(r => setTimeout(r, 800));   // 틀리면 조금 기다리게(여러 번 대 보기 늦추기)
  return json({ role });
}
function bearer(request) {
  const h = request.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

// ---------- 목록 ----------
async function list(env) {
  const rel = await release(env, false);
  const assets = (rel && rel.assets) || [];
  const byId = new Map();
  for (const a of assets) {
    const m = FILE.exec(a.name);
    if (!m) continue;
    if (!byId.has(m[1])) byId.set(m[1], []);
    byId.get(m[1]).push({ kind: m[2], asset: a });
  }
  const jobs = [...byId.entries()].slice(0, 300).map(async ([id, parts]) => {
    const meta = parts.find(p => p.kind === 'json');
    if (!meta) return null;                              // 메타 정보가 없는 파일은 목록에 안 나옴
    try {
      const r = await fetchAsset(meta.asset);
      if (!r.ok) return null;
      const d = await r.json();
      const kinds = parts.map(p => p.kind);
      return {
        id,
        title: String(d.title || ''),
        at: Number(d.at) || 0,
        sound: kinds.includes('audio'),
        fromVideo: !!d.fromVideo,
        files: {
          gp: kinds.includes('gp'), pdf: kinds.includes('pdf'), image: kinds.includes('jpg') || kinds.includes('png'),
          stems: ['s-vocal.mp3', 's-bass.mp3', 's-drums.mp3', 's-other.mp3', 's-guitar.mp3', 's-piano.mp3'].filter(k => kinds.includes(k)).map(k => k.replace(/^s-|\.mp3$/g, '')),
        },
        hasOptions: !!d.opts,
        kind: d.kind === 'folder' ? 'folder' : 'score',
        folder: typeof d.folder === 'string' ? d.folder : '',
      };
    } catch (e) { return null; }
  });
  const items = (await Promise.all(jobs)).filter(Boolean);
  items.sort((x, y) => y.at - x.at);
  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  });
}

// ---------- 파일 ----------
async function getFile(env, name) {
  const rel = await release(env, false);
  const asset = rel && (rel.assets || []).find(a => a.name === name);
  if (!asset) return text(404, '없어요');
  const r = await fetchAsset(asset);
  if (!r.ok) return text(502, '받지 못했어요 (' + r.status + ')');
  return new Response(r.body, {
    status: 200,
    headers: {
      ...CORS,
      'Content-Type': name.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream',
      'Cache-Control': 'public, max-age=120',
    },
  });
}
async function putFile(request, env, name) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX) return text(413, '95MB 를 넘어서 올릴 수 없어요');
  const body = await request.arrayBuffer();
  if (body.byteLength === 0) return text(400, '빈 파일이에요');
  if (body.byteLength > MAX) return text(413, '95MB 를 넘어서 올릴 수 없어요');
  await replaceAsset(env, name, body, request.headers.get('Content-Type') || 'application/octet-stream');
  return json({ ok: true, name, size: body.byteLength });
}
async function deleteWork(request, env, id) {
  const key = bearer(request);
  if (roleOf(env, key) !== 'admin' && !(await isDevice(env, key))) return text(403, '삭제할 수 없어요. 관리자 암호로 공유악보를 열어 주세요.');
  const rel = await release(env, false);
  const hits = ((rel && rel.assets) || []).filter(a => a.name.startsWith(id + '.'));
  for (const a of hits) {
    const d = await gh(env, `/repos/${env.REPO}/releases/assets/${a.id}`, { method: 'DELETE' });
    if (!d.ok && d.status !== 404) return text(502, '지우지 못했어요 (' + d.status + ')');
  }
  return json({ ok: true, removed: hits.length });
}

// ---------- 기기 등록 ----------
async function pair(request, env) {
  if (!(await isDevice(env, bearer(request)))) return text(403, '등록된 기기에서만 QR 코드를 만들 수 있어요');
  const reg = await readRegistry(env);
  const token = randHex(16);
  reg.tokens.push({ t: await sha256(token), exp: Date.now() + PAIR_MS });
  await writeRegistry(env, reg);
  return json({ token, expires: PAIR_MS / 60000 });
}
async function join(request, env) {
  const b = await request.json().catch(() => null);
  if (!b || !b.token || !b.key) return text(400, '잘못된 요청이에요');
  const reg = await readRegistry(env);
  const th = await sha256(String(b.token));
  const hit = reg.tokens.find(t => t.t === th && t.exp > Date.now());
  if (!hit) return text(403, 'QR 코드가 만료됐거나 이미 쓰였어요. 다시 만들어 주세요.');
  reg.tokens = reg.tokens.filter(t => t !== hit);       // 한 번만 쓰기
  const dh = await sha256(String(b.key));
  if (!reg.devices.includes(dh)) reg.devices.push(dh);
  await writeRegistry(env, reg);
  return json({ ok: true, devices: reg.devices.length });
}
async function claim(request, env) {
  const b = await request.json().catch(() => null);
  if (!b || !b.key) return text(400, '잘못된 요청이에요');
  const reg = await readRegistry(env);
  if (reg.devices.length) return text(403, '이미 등록된 기기가 있어요. 「기기 추가」의 QR 코드로 등록해 주세요.');
  reg.devices.push(await sha256(String(b.key)));
  await writeRegistry(env, reg);
  return json({ ok: true, devices: 1 });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const path = new URL(request.url).pathname;
    try {
      if (path === '/list' && request.method === 'GET') return await list(env);
      if (path === '/pair' && request.method === 'POST') return await pair(request, env);
      if (path === '/join' && request.method === 'POST') return await join(request, env);
      if (path === '/claim' && request.method === 'POST') return await claim(request, env);
      if (path === '/check' && request.method === 'POST') return await check(request, env);
      const m = /^\/s\/([^/]+)$/.exec(path);
      if (!m) return text(404, '없어요');
      const name = m[1];
      if (request.method === 'GET') {
        if (!FILE.test(name)) return text(404, '없어요');
        return await getFile(env, name);
      }
      if (request.method === 'PUT') {
        if (!FILE.test(name)) return text(400, '올릴 수 없는 파일 종류예요');
        return await putFile(request, env, name);
      }
      if (request.method === 'DELETE') {
        if (!ID.test(name)) return text(400, '잘못된 주소예요');
        return await deleteWork(request, env, name);
      }
      return text(405, '허용되지 않은 요청이에요');
    } catch (e) {
      return text(500, String((e && e.message) || e));
    }
  },
};
