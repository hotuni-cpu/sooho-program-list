/* 소리 공유 서버 (Cloudflare Worker) — 2026-12-03 수호: 「PC에서 소리를 연결하면 폰에서도 듣고, GitHub 버전 사용자도 듣게 서버에 자동으로 올려」
 *
 * 역할: 1번 뷰어에서 연결한 소리 파일과 싱크 정보를 GitHub 릴리스 「sounds」의 첨부 파일로 올리고,
 *       누구든 같은 주소로 내려받게 한다. GitHub Pages 는 정적 호스팅이라 토큰을 웹페이지에 둘 수 없어 이 중간 서버가 토큰을 맡는다.
 *
 * 경로
 *   GET  /s/<24자리 16진수>.audio | .json   → 릴리스 첨부 파일을 그대로 돌려줌 (없으면 404). 누구나 가능.
 *   PUT  /s/<이름>                           → 올리기. 요청 헤더 Authorization: Bearer <UPLOAD_KEY> 가 맞아야 함. 같은 이름이 있으면 덮어씀.
 *
 * 설정 (Cloudflare 대시보드 또는 wrangler, 자세한 절차는 worker/README.md)
 *   GH_TOKEN    (비밀)  이 저장소의 내용(Contents) 읽기·쓰기 권한만 준 fine-grained 토큰. 릴리스 쓰기에 필요.
 *   UPLOAD_KEY  (비밀)  올리기 암호. 수호만 알고 있고, 1번 뷰어에서 처음 한 번 입력하면 그 기기에만 저장된다.
 *   REPO        (변수)  hotuni-cpu/sooho-program-list
 *   TAG         (변수)  sounds
 */
const MAX = 95 * 1024 * 1024;               // GitHub 첨부 파일 한도(100MB) 안쪽
const NAME = /^[0-9a-f]{24}\.(audio|json)$/;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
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
// 릴리스를 찾는다. create 가 true 이고 없으면 만든다.
async function release(env, create) {
  let r = await gh(env, `/repos/${env.REPO}/releases/tags/${env.TAG}`);
  if (r.status === 404 && create) {
    r = await gh(env, `/repos/${env.REPO}/releases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: env.TAG,
        name: '공유 소리',
        body: '수호의 프로그램에서 연결한 소리 파일이 자동으로 올라오는 곳입니다. 직접 지우지 마세요.',
        draft: false,
        prerelease: false,
      }),
    });
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('릴리스를 열지 못했어요 (' + r.status + ')');
  return r.json();
}

async function get(env, name) {
  const rel = await release(env, false);
  const asset = rel && (rel.assets || []).find(a => a.name === name);
  if (!asset) return text(404, '없어요');
  // 공개 저장소의 첨부 파일이라 토큰 없이 받는다
  const r = await fetch(asset.browser_download_url, { headers: { 'User-Agent': UA } });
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

async function put(request, env, name) {
  if (!env.UPLOAD_KEY || request.headers.get('Authorization') !== 'Bearer ' + env.UPLOAD_KEY) {
    return text(401, '올리기 암호가 맞지 않아요');
  }
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX) return text(413, '95MB 를 넘어서 올릴 수 없어요');
  const body = await request.arrayBuffer();
  if (body.byteLength === 0) return text(400, '빈 파일이에요');
  if (body.byteLength > MAX) return text(413, '95MB 를 넘어서 올릴 수 없어요');

  const rel = await release(env, true);
  const old = (rel.assets || []).find(a => a.name === name);
  if (old) {
    const d = await gh(env, `/repos/${env.REPO}/releases/assets/${old.id}`, { method: 'DELETE' });
    if (!d.ok && d.status !== 404) return text(502, '이전 파일을 지우지 못했어요 (' + d.status + ')');
  }
  const up = await fetch(`https://uploads.github.com/repos/${env.REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + env.GH_TOKEN,
      'User-Agent': UA,
      'Content-Type': request.headers.get('Content-Type') || 'application/octet-stream',
    },
    body,
  });
  if (!up.ok) return text(502, '올리지 못했어요 (' + up.status + ')');
  return json({ ok: true, name, size: body.byteLength });
}

// 올려 둔 소리 목록: 릴리스의 .json 을 읽어 제목·시각·소리 파일 유무를 모아 준다. 누구나 가능, 토큰 없음.
async function list(env) {
  const rel = await release(env, false);
  const assets = (rel && rel.assets) || [];
  const audio = new Set(assets.filter(a => a.name.endsWith('.audio')).map(a => a.name.slice(0, -6)));
  const metas = assets.filter(a => a.name.endsWith('.json') && NAME.test(a.name)).slice(0, 300);
  const items = (await Promise.all(metas.map(async a => {
    try {
      const r = await fetch(a.browser_download_url, { headers: { 'User-Agent': UA } });
      if (!r.ok) return null;
      const d = await r.json();
      const id = a.name.slice(0, -5);
      return { id, title: String(d.title || ''), at: Number(d.at) || 0, sound: audio.has(id), fromVideo: !!d.fromVideo };
    } catch (e) { return null; }
  }))).filter(Boolean);
  items.sort((x, y) => y.at - x.at);
  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (new URL(request.url).pathname === '/list' && request.method === 'GET') {
      try { return await list(env); } catch (e) { return text(500, String((e && e.message) || e)); }
    }
    const m = /^\/s\/([^/]+)$/.exec(new URL(request.url).pathname);
    if (!m || !NAME.test(m[1])) return text(404, '없어요');
    try {
      if (request.method === 'GET') return await get(env, m[1]);
      if (request.method === 'PUT') return await put(request, env, m[1]);
      return text(405, '허용되지 않은 요청이에요');
    } catch (e) {
      return text(500, String((e && e.message) || e));
    }
  },
};
