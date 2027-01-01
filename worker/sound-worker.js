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
 *   PUT    /s/fix-<24자리>.json    → 오류 수정 기록(기기마다 한 파일, 덮어씀, 2MB까지). 목록에는 안 나옴. GET 도 됨.
 *   PUT    /s/fix-<24자리>.pdf|png|jpg|gp → 고친 곡의 원본 그림·PDF 와 고친 뒤 악보(40MB까지). 「올리지 않아도 기록에 남기는 게 중요해」(2026-12-05 수호)
 *                                    (2026-12-05 수호: 「내가 고친 것도 하루 4번 수정에 들어가 주면 좋겠네」 — 깃허브 판 뷰어의 🛠 오류 수정을 자습 예약 작업이 읽게)
 *   POST   /check                 → 공유악보 암호 확인 {key} → {role: 'admin' | 'member' | ''}
 *   POST   /pair                  → 등록된 기기가 호출하면 1회용 QR 코드(토큰)를 돌려줌. 10분 안에만 씀.
 *   POST   /join                  → QR 로 새 기기 등록 {token, key}. 토큰은 한 번만 쓸 수 있음.
 *   POST   /claim                 → 등록된 기기가 하나도 없을 때만, 처음 기기를 등록 {key}.
 *   GET    /homr/0.6.3/<이름>    → 웹 악보 인식용 공개 배포 파일 5종. 첫 요청 때 R2에 저장.
 *   GET    /m/<이름>              → AI 모델 조각 내려받기(Cloudflare R2 창고 「sooho-models」, 2026-12-08 수호: 「r2를 당장 시작하자」). 누구나. Range 지원.
 *                                    지금은 보컬 받아적기 모델(whisper/ 아래 wt-enc·wt-dec 조각, tokenizer.json, generation_config.json)만.
 *                                    깃허브 판 뷰어는 이 주소로 바로 받고, Claude 안의 뷰어는 커넥터로 조각조각(offset·length) 받는다.
 *   수호의 R2 폴더 4개 (R2 「sooho-models」 버킷 안, 2026-12-16 수호: 「music-000 시리즈」)
 *     music-learn  — 음악 학습 데이터 (싱크 완료·가사 받아쓰기·homr 답 비교 등). 읽기·올리기 누구나(JSON, 2MB), 지우기는 등록 기기·관리자.
 *     music-score  — 수호의 내 악보함. 읽기·올리기·지우기 모두 등록 기기·관리자만 (파일 종류 상관없이 95MB 까지).
 *     music-notice — 수호의 알림 기록. 등록 기기·관리자만 (JSON, 2MB).
 *     music-work   — 작업 이어 하기·화면 설정·도움말 기록. 등록 기기·관리자만 (JSON, 2MB).
 *   GET    /r2/<폴더>?p=앞글자&c=이어받기 → 목록
 *   GET|PUT|DELETE /r2/<폴더>/<이름>    → 한 개
 *   /learn , /learn/<이름>.json         → /r2/music-learn 과 같음 (12-16 00:41 판에서 쓰던 길)
 *   POST   /mcp                   → Claude 커넥터(MCP) 입구 (2026-12-04 수호: 「클로드 버전에서도 공유 폴더를 쓸 수 있게」).
 *                                    Claude 안의 아티팩트는 보안 규칙 때문에 이 서버에 직접 접속하지 못하므로,
 *                                    claude.ai 「설정 → 커넥터 → 맞춤 커넥터 추가」에 https://<이 서버>/mcp 를 넣으면
 *                                    도구 하나(request)로 위 경로를 그대로 부른다. 큰 파일은 조각(offset·length, part·parts)으로 주고받는다.
 *
 * 설정 (Cloudflare 대시보드, 비밀은 「암호화」로)
 *   GH_TOKEN  (비밀)  이 저장소 Contents 읽기·쓰기 권한만 준 fine-grained 토큰
 *   VIEW_KEY  (비밀)  공유악보를 여는 암호 (밴드원)
 *   ADMIN_KEY (비밀)  관리자 암호 — 삭제·이름 바꾸기 단추가 보이고 삭제를 허락함
 *   (두 암호는 공개 저장소에 적지 않는다. Cloudflare 대시보드의 「암호화」 변수로만 둔다)
 *   REPO      (변수)  hotuni-cpu/sooho-program-list
 *   TAG       (변수)  sounds
 *   MODELS    (R2 버킷 바인딩)  sooho-models — 없으면 /m/ 은 503
 * (UPLOAD_KEY 는 더 이상 쓰지 않음)
 *
 * 기기 명부(devices.json)와 QR 토큰(tokens)은 릴리스 첨부 파일 한 개로 보관한다. 열쇠 원문은 저장하지 않고 SHA-256 값만 둔다.
 */
import { privateStore } from './private-store.js';
import { adminRoom } from './admin-room.js';
import { fullServer, maintenance, update, pedalBoard } from './full-server.js';
import { homrArchive } from './homr-models.js';
import {studyRoute,syncStudies} from './music-study.js';
import { gptRoute, GptQuota } from './gpt-review.js';
import { relay, AstraQueue } from './astra-relay.js';
import { homePc, HomePc } from './home-pc.js';
export { GptQuota, AstraQueue, HomePc };

const MAX = 95 * 1024 * 1024;                 // 한 파일 최대 크기 (Worker 요청 한도 안쪽)
const ID = /^[0-9a-f]{24}$/;
const FILE = /^([0-9a-f]{24})\.(json|audio|gp|pdf|jpg|png|s-vocal\.mp3|s-bass\.mp3|s-drums\.mp3|s-other\.mp3|s-guitar\.mp3|s-piano\.mp3)$/;
/* 나눈 음원 「stm1-<음원 SHA-256 앞 24자>」 (2026-12-19 수호: 「분리된 각자의 음원을 다 올리는 거야. 공유 악보 목록에서 보일 필요는 없어」) — FILE 과 이름이 달라 목록에는 안 나온다 */
const STEMFILE = /^stm1-[0-9a-f]{24}\.(json|s-(?:vocal|bass|drums|other|guitar|piano)\.mp3)$/;
const okName = n => FILE.test(n) || STEMFILE.test(n);
const FIXFILE = /^fix-[0-9a-f]{24}\.(json|pdf|png|jpg|gp)$/;      // 오류 수정 기록 + 그 곡의 원본·악보 (목록에 안 나옴)
const FIX_MAX = 2 * 1024 * 1024, FIX_FILE_MAX = 40 * 1024 * 1024;
const REG = 'devices.json';                    // 기기 명부 (목록에는 안 나옴)
const PAIR_MS = 10 * 60 * 1000;               // QR 토큰 유효 시간 10분
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, X-Sooho-Key, X-Sooho-Auth, X-Sooho-Store, Range',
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
async function replaceAsset(env, name, body, type, rel0) {
  const rel = rel0 || await release(env, true);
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

// 올리다 남은 조각(이름.p번호 · 이름.m번호) 치우기: 지금 올리는 파일의 예전 조각은 모두, 다른 파일 것은 한 시간 넘은 것만. 한 번에 20개까지(바깥 요청 한도)
async function sweepParts(env, name) {
  const rel = await release(env, false); if (!rel) return 0;
  const old = Date.now() - 3600 * 1000;
  const hits = (rel.assets || []).filter(x => { const m = /^(.+)\.[pm]\d+$/.exec(x.name); return m && (m[1] === name || !(Date.parse(x.updated_at || x.created_at || '') > old)); }).slice(0, 20);
  for (const x of hits) await gh(env, `/repos/${env.REPO}/releases/assets/${x.id}`, { method: 'DELETE' });
  return hits.length;
}
/* 첨부 파일 받기. 공개 주소가 거절하면(GitHub 가 한꺼번에 많이 받는 곳을 잠깐 막을 때가 있다 — 2026-12-08 목록에서 폴더가 빠져 보인 까닭으로 보임)
   토큰을 쓰는 API 주소로 한 번 더: 넘겨주는 주소(Location)를 받아 토큰 없이 따라간다 */
let ENV0 = null;
async function fetchAsset(asset) {
  let r = null;
  try { r = await fetch(asset.browser_download_url, { headers: { 'User-Agent': UA } }); } catch (e) { r = null; }
  if (r && r.ok) return r;
  if (!ENV0 || !asset.id) return r || new Response('', { status: 502 });
  try {
    const a = await fetch(`${API}/repos/${ENV0.REPO}/releases/assets/${asset.id}`, { redirect: 'manual', headers: { Accept: 'application/octet-stream', Authorization: 'Bearer ' + ENV0.GH_TOKEN, 'User-Agent': UA } });
    if (a.ok) return a;
    const loc = a.headers.get('Location'); if (loc) return fetch(loc, { headers: { 'User-Agent': UA } });
  } catch (e) { /* 아래로 */ }
  return r || new Response('', { status: 502 });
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
// A random browser token changes each Korean day. Only the administrator gets totals.
async function activity(env,role,a) {
  if (!env.MODELS || !/^[0-9a-f]{24}$/.test(a.token || '') || typeof a.token!=='string') return null;
  const day = Math.floor((Date.now()+32400000)/86400000);
  if (day!==a.day || !['open','play','upload','seen'].includes(a.event)) return null;
  const admin=role==='admin', song=a.event==='play'||a.event==='upload';
  if(song && (typeof a.id!=='string'||!/^[a-f0-9]{24}$/.test(a.id)||typeof a.title!=='string'))return null;
  if(a.event==='seen'&&!admin)return null;
  if(admin&&song)return {ok:true};
  const token=(await sha256(day+'|'+a.token)).slice(0,24);
  function totals(d){
    if(!d)return null;
    return {devices:d.devices.length, songs:Object.values(d.songs).map(s=>({
      title:s.title,plays:s.listeners.length,upload:s.upload||0
    }))};
  }
  const out=await update(env.MODELS,'sooho-v2/daily-activity.json',{},days=>{
    if(Object.keys(days).some(k=>Number(k)>day))return json({error:'day'},409);
    for(const k of Object.keys(days))if(Number(k)<day-1)delete days[k];
    const d=days[day] ||= {devices:[],songs:{}};
    if(admin){
      if(a.event==='seen')d.seen=true;
      return d.seen?{ok:true}:{ok:true,today:totals(d),yesterday:totals(days[day-1])};
    }
    if(!d.devices.includes(token)){
      if(d.devices.length>=2000)return json({error:'limit'},429);
      d.devices.push(token);
    }
    if(song){
      if(!d.songs[a.id]&&Object.keys(d.songs).length>=1000)return json({error:'limit'},429);
      const s=d.songs[a.id] ||= {title:a.title.slice(0,100),listeners:[]};
      if(a.event==='play'&&!s.listeners.includes(token))s.listeners.push(token);
      if(a.event==='upload'&&!s.upload)s.upload=d.devices.indexOf(token)+1;
    }
    return {ok:true};
  });
  return out instanceof Response?null:out;
}
async function check(request, env) {
  const b = await request.json().catch(() => null);
  const role = roleOf(env, b && String(b.key || ''));
  if (!role) await new Promise(r => setTimeout(r, 800));   // 틀리면 조금 기다리게(여러 번 대 보기 늦추기)
  if(role && b.activity){
    const result=await activity(env,role,b.activity).catch(()=>null);
    return json({role,activity:result});
  }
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
  /* 2026-12-08: 곡·폴더가 24개쯤 넘으면 목록에서 사라졌다 — 항목마다 정보 파일(.json)을 따로 받았는데(한 개에 바깥 요청 2번) 무료 요금제는 한 번에 50번까지라
     넘친 항목은 못 읽어 빠졌다(파일은 그대로 있음). → 읽은 정보를 「list-index.json」 한 파일에 모아 두고(정보 파일의 번호가 같으면 다시 안 받음),
     새로 생겼거나 바뀐 것만 한 번에 16개까지 받아 채운다. 아직 못 읽은 것이 남으면 more: true — 프로그램이 한 번 더 부른다. */
  const INDEX = 'list-index.json';
  let idx = {}, idxDirty = false;
  const ia = assets.find(x => x.name === INDEX);
  if (ia) { try { const r = await fetchAsset(ia); if (r.ok) idx = (await r.json()) || {}; } catch (e) { idx = {}; } }
  const rows = [...byId.entries()].slice(0, 600).map(([id, parts]) => ({ id, parts, meta: parts.find(p => p.kind === 'json') })).filter(x => x.meta);   // 메타 정보가 없는 파일은 목록에 안 나옴
  const live = new Set(rows.map(x => x.id));
  for (const k of Object.keys(idx)) if (!live.has(k)) { delete idx[k]; idxDirty = true; }
  const need = rows.filter(x => !(idx[x.id] && idx[x.id].u === x.meta.asset.id));
  await Promise.all(need.slice(0, 16).map(async x => {
    try {
      const r = await fetchAsset(x.meta.asset); if (!r.ok) return;
      const d = await r.json();
      idx[x.id] = { u: x.meta.asset.id, title: String(d.title || ''), at: Number(d.at) || 0, fromVideo: !!d.fromVideo, hasOptions: !!d.opts, kind: d.kind === 'folder' ? 'folder' : 'score', folder: typeof d.folder === 'string' ? d.folder : '', gpName: typeof d.gpName === 'string' ? d.gpName : '' };
      idxDirty = true;
    } catch (e) { /* 다음에 다시 */ }
  }));
  if (idxDirty) { try { await replaceAsset(env, INDEX, JSON.stringify(idx), 'application/json', rel); } catch (e) { /* 못 적어도 목록은 보여 줌 */ } }
  const items = rows.filter(x => idx[x.id] && idx[x.id].u === x.meta.asset.id).map(x => {
    const d = idx[x.id], kinds = x.parts.map(p => p.kind);
    return {
      id: x.id, title: d.title, at: d.at, sound: kinds.includes('audio'), fromVideo: d.fromVideo,
      files: {
        gp: kinds.includes('gp'), pdf: kinds.includes('pdf'), image: kinds.includes('jpg') || kinds.includes('png'),
        stems: ['s-vocal.mp3', 's-bass.mp3', 's-drums.mp3', 's-other.mp3', 's-guitar.mp3', 's-piano.mp3'].filter(k => kinds.includes(k)).map(k => k.replace(/^s-|\.mp3$/g, '')),
      },
      hasOptions: d.hasOptions, kind: d.kind, folder: d.folder, gpName: d.gpName,   // gpName: 같은 파일명이면 「수정」으로 바꾸기 (2026-12-04)
    };
  });
  const more = items.length < rows.length;
  items.sort((x, y) => y.at - x.at);
  return new Response(JSON.stringify(more ? { items, more: true } : { items }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': more ? 'no-store' : 'public, max-age=60' },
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

// ---------- 합주 모드 신호 (2026-12-05 수호: 「깃허브 버전에서도 클로드 버전에서도 둘 다 돼야 해」) ----------
// GitHub 버전은 공개 알림 서버 ntfy.sh 의 주제 하나로 바로 주고받고, Claude 버전(바깥 주소에 직접 못 닿음)은 커넥터로 이 경로를 거친다.
//   POST /band/send  : 받은 글(JSON, 4KB 까지)을 그 주제에 올림
//   GET  /band/wait  : since(ntfy 메시지 id 나 유닉스 초) 뒤의 신호가 오면 바로, 없으면 최대 BAND_WAIT 뒤에 빈 목록으로 돌려줌
//   GET  /band/time  : 서버 시각 (커넥터 왕복 시간 재기용)
const BAND_TOPIC = 'sooho-gpv-hapju-k7m2x9';
const NTFY = 'https://ntfy.sh/';
const BAND_WAIT = 15000;
async function band(request, path, env) {
  const waitMs = Math.max(500, Math.min(BAND_WAIT, Number(env && env.BAND_WAIT_MS) || BAND_WAIT));   // BAND_WAIT_MS: 시험에서 짧게
  if (path === '/band/time') return json({ now: Date.now() });
  /* 합주 신호를 우리 서버(Durable Object 「BandRoom」)로 (12-16 12:26 수호 「1」) — ntfy.sh 가 수호 집 인터넷 주소를 429 로 막아(12-16 12:25 수호 PC 콘솔)
     핸드폰이 같이 시작하지 못했다. 이제 /band/ws(웹소켓, 깃허브 버전)·/band/send·/band/wait(클로드 버전) 모두 BandRoom 하나로 주고받는다. BAND 가 없을 때만 예전 ntfy */
  if (env && env.BAND) {
    const room = env.BAND.get(env.BAND.idFromName('band'));
    if (path === '/band/ws') {
      if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return text(426, '웹소켓으로');
      return room.fetch(new Request('https://band/ws', request));
    }
    if (path === '/band/send' && request.method === 'POST') {
      const t = await request.text();
      if (!t || t.length > 4000) return text(413, '너무 커요');
      try { JSON.parse(t); } catch (e) { return text(400, 'JSON 이 아니에요'); }
      const r = await room.fetch(new Request('https://band/send', { method: 'POST', body: t }));
      return json(await r.json());
    }
    if (path === '/band/wait' && request.method === 'GET') {
      const since = new URL(request.url).searchParams.get('since') || '';
      const r = await room.fetch(new Request('https://band/wait?since=' + encodeURIComponent(since) + '&ms=' + waitMs));
      return json(await r.json());
    }
    return text(404, '없어요');
  }
  if (path === '/band/send' && request.method === 'POST') {
    const t = await request.text();
    if (!t || t.length > 4000) return text(413, '너무 커요');
    try { JSON.parse(t); } catch (e) { return text(400, 'JSON 이 아니에요'); }
    const r = await fetch(NTFY + BAND_TOPIC, { method: 'POST', body: t });
    return json({ ok: r.ok, status: r.status }, r.ok ? 200 : 502);
  }
  if (path === '/band/wait' && request.method === 'GET') {
    let since = new URL(request.url).searchParams.get('since') || '';
    if (!/^[A-Za-z0-9]{1,24}$/.test(since)) since = String(Math.floor(Date.now() / 1000));
    const msgs = []; let last = since;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), waitMs);
    try {
      const r = await fetch(NTFY + BAND_TOPIC + '/json?since=' + since, { signal: ctl.signal });
      if (r.ok && r.body) {
        const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
        while (!msgs.length) {
          const { value, done } = await rd.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            let o; try { o = JSON.parse(line); } catch (e) { continue; }
            if (!o || o.event !== 'message') continue;
            if (typeof o.id === 'string') last = o.id;
            try { const d = JSON.parse(o.message); if (d && typeof d === 'object') msgs.push(d); } catch (e) { /* 다른 글은 건너뜀 */ }
          }
        }
        try { await rd.cancel(); } catch (e) { /* 무시 */ }
      }
    } catch (e) { /* 기다리다 시간이 다 됨 */ } finally { clearTimeout(timer); ctl.abort(); }
    if (!msgs.length && !/[A-Za-z]/.test(last)) last = String(Math.floor(Date.now() / 1000) - 2);   // 아무것도 없으면 지금 조금 전부터 다시
    return json({ msgs, last, now: Date.now() });
  }
  return text(404, '없어요');
}

// ---------- AI 모델 창고 (Cloudflare R2) ----------
// 아티팩트의 프로그램 파일은 256MB, 보관함은 1GB 까지라 큰 모델(받아적기 536MB)을 둘 곳이 없어서 R2 에 둔다.
const MODEL = /^(wt-(enc|dec)\.(json|\d\d\.bin)|mms-fa\.(json|\d\d\.bin)|tokenizer\.json|generation_config\.json)$/;   // mms-fa: 가사 강제 정렬 모델 (2026-12-09)
const modelType = name => name.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream';
async function modelObj(env, name, opt) {
  return (await env.MODELS.get('whisper/' + name, opt)) || (await env.MODELS.get(name, opt));   // 폴더째 올렸든 파일만 올렸든
}
async function getModel(request, env, name) {
  if (!MODEL.test(name)) return text(404, '없어요');
  if (!env.MODELS) return text(503, '모델 창고(R2)가 연결되지 않았어요');
  const mr = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range') || '');
  const range = mr ? (mr[2] ? { offset: +mr[1], length: +mr[2] - +mr[1] + 1 } : { offset: +mr[1] }) : null;
  let obj;
  try { obj = await modelObj(env, name, range ? { range } : undefined); } catch (e) { return text(416, '범위가 맞지 않아요'); }
  if (!obj) return text(404, '없어요');
  const headers = { ...CORS, 'Content-Type': modelType(name), 'Cache-Control': 'public, max-age=86400', 'Accept-Ranges': 'bytes', ETag: obj.httpEtag };
  if (range) {
    const o = (obj.range && obj.range.offset) || 0, l = (obj.range && obj.range.length) || (obj.size - o);
    headers['Content-Range'] = 'bytes ' + o + '-' + (o + l - 1) + '/' + obj.size; headers['Content-Length'] = String(l);
    return new Response(request.method === 'HEAD' ? null : obj.body, { status: 206, headers });
  }
  headers['Content-Length'] = String(obj.size);
  return new Response(request.method === 'HEAD' ? null : obj.body, { status: 200, headers });
}

// ---------- 수호의 R2 폴더 (music-learn · music-score · music-notice · music-work) ----------
const R2DIR = {
  'music-learn':  { open: true,  json: true,  max: 2 * 1024 * 1024 },
  'music-score':  { open: false, json: false, max: MAX },
  'music-notice': { open: false, json: true,  max: 2 * 1024 * 1024 },
  'music-work':   { open: false, json: true,  max: 2 * 1024 * 1024 },
  'secret':       { open: false, json: true,  max: 64 * 1024 },          // 비밀번호 같은 것 (12-16 수호: 「시크릿 폴더를 하나 만들자, 뮤직 시크릿이 아닌 그냥 시크릿」)
};

// Part-upload evidence is restricted to the owner, including the old /learn alias.
// The server accepts only a fixed schema: never raw notes, names, images, text or credentials.
const PROOF_PREFIX='proof-learn-v1-';
const proofTopics=new Set(['same','general','fret','rhythm','rest','effect','detail']);
const proofModes=new Set(['engine','direct','smart','fast','device']);
const proofNum=n=>Number.isInteger(n)&&n>=0&&n<=1000000;
const proofExact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const proofFeatures=v=>v===null||(Array.isArray(v)&&v.length===8&&v.every(proofNum));
function proofValid(r){
  if(r?.v!==1)return false;
  if(r.kind==='history'){
    return proofExact(r,['v','kind','shapes','methods','totals','counts'])&&r.shapes&&typeof r.shapes==='object'&&!Array.isArray(r.shapes)&&
      Object.entries(r.shapes).length<=448&&Object.entries(r.shapes).every(([k,v])=>/^[01]{6}:(same|general|fret|rhythm|rest|effect|detail)$/.test(k)&&proofNum(v))&&
      Array.isArray(r.methods)&&r.methods.length<=70&&r.methods.every(m=>Array.isArray(m)&&m.length===4&&proofTopics.has(m[0])&&Number.isInteger(m[1])&&m[1]>=0&&m[1]<10&&m.slice(2).every(proofNum))&&
      Array.isArray(r.totals)&&r.totals.length===7&&r.totals.every(proofNum)&&Array.isArray(r.counts)&&r.counts.length===3&&r.counts.every(proofNum);
  }
  return r.kind==='bars'&&proofExact(r,['v','kind','mode','source','total','bars'])&&proofModes.has(r.mode)&&typeof r.source==='string'&&/^[a-f0-9]{64}$/.test(r.source)&&
    Number.isInteger(r.total)&&r.total>0&&r.total<=1000000&&Array.isArray(r.bars)&&r.bars.length>0&&r.bars.length<=96&&new Set(r.bars.map(b=>b?.i)).size===r.bars.length&&
    r.bars.every(b=>(proofExact(b,['i','before','after','firstAI','quality','focus','error','methods'])||(proofExact(b,['i','before','after','firstAI','quality','focus','error','methods','aiFocus'])&&proofTopics.has(b.aiFocus)))&&Number.isInteger(b.i)&&b.i>=0&&b.i<r.total&&
      b.before!==null&&b.after!==null&&proofFeatures(b.before)&&proofFeatures(b.after)&&proofFeatures(b.firstAI)&&
      ['candidate','local-agreement','ai-verified'].includes(b.quality)&&(r.mode!=='device'||b.quality==='candidate')&&
      proofTopics.has(b.focus)&&proofTopics.has(b.error)&&Array.isArray(b.methods)&&b.methods.length<=30&&
      b.methods.every(m=>Array.isArray(m)&&m.length===4&&Number.isInteger(m[0])&&m[0]>=0&&m[0]<30&&m.slice(1).every(proofNum))&&new Set(b.methods.map(m=>m[0])).size===b.methods.length);
}
async function proofRoute(request,env,path){
  if(roleOf(env,bearer(request))!=='admin'||env.ADMIN_KEY===env.VIEW_KEY)return text(403,'관리자 전용 학습');
  if(!env.MODELS)return text(503,'R2 저장소 연결 필요');
  if(path==='/proof-learning/capability'&&request.method==='GET')return json({schema:'sooho-proof-learning-v1'});
  if(path==='/proof-learning/records'&&request.method==='GET'){
    const u=new URL(request.url);u.searchParams.set('p',PROOF_PREFIX);return r2dir(request,env,'music-learn','',u,true);
  }
  if(path==='/proof-learning/record'&&request.method==='GET'){
    const id=new URL(request.url).searchParams.get('id')||'';
    if(!/^[a-f0-9]{64}$/.test(id))return text(400,'학습 식별값 오류');
    return r2dir(request,env,'music-learn',PROOF_PREFIX+id+'.json',new URL(request.url),true);
  }
  if(path!=='/proof-learning/record'||request.method!=='POST')return text(405,'허용되지 않은 요청이에요');
  if(Number(request.headers.get('Content-Length'))>128*1024)return text(413,'용량 초과');
  const body=await request.arrayBuffer();
  if(!body.byteLength||body.byteLength>128*1024)return text(400,'학습 기록 크기 오류');
  let r;try{r=JSON.parse(new TextDecoder().decode(body));}catch(_){return text(400,'JSON 형식 오류');}
  if(!proofValid(r))return text(400,'학습 기록 형식 오류');
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),n=>n.toString(16).padStart(2,'0')).join('');
  const name='music-learn/'+PROOF_PREFIX+id+'.json';
  if(!(await env.MODELS.head(name)))await env.MODELS.put(name,body,{httpMetadata:{contentType:'application/json; charset=utf-8'}});
  const stored=await env.MODELS.get(name);
  if(!stored)return text(503,'R2 저장 확인 실패');
  const check=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await stored.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
  if(check!==id)return text(503,'R2 저장 내용 불일치');
  return json({ok:true,id});
}

const R2NAME = /^[A-Za-z0-9가-힣_.()-]{1,160}$/;
async function r2dir(request, env, dir, name, url, authorized) {
  const D = R2DIR[dir];
  if (!D) return text(404, '없어요');
  if (!env.MODELS) return text(503, '저장소(R2)가 연결되지 않았어요');
  const method = request.method, key = bearer(request);
  const mine = authorized ?? (roleOf(env, key) === 'admin' || (await isDevice(env, key)));
  // The former R2 alias /learn and the normal endpoint must enforce the same privacy rules.
  const privileged = roleOf(env,key)==='admin' && env.ADMIN_KEY!==env.VIEW_KEY;
  const hidden = n => (dir==='music-work' && !privileged && /^journal__/i.test(n)) || dir==='music-learn' && (n.includes('/') ||
    (!privileged && /^(?:proof-learn-v1-|syncOk__|stt(?:Fix|Put|Log)__|vox__|sync-|lyrics(?:Put)?-)/i.test(n)));
  if(name && hidden(name))return text(403,'관리자 전용 기록');
  if(dir==='music-learn'&&name.toLowerCase().startsWith(PROOF_PREFIX)&&method==='PUT')return text(405,'학습 기록 전용 경로를 이용하세요');
  const P = dir + '/';
  if (!name) {
    if (method !== 'GET') return text(405, '허용되지 않은 요청이에요');
    if (!D.open && !mine) return text(403, '등록된 기기나 관리자 암호가 필요해요');
    const p = String(url.searchParams.get('p') || '').slice(0, 120), c = url.searchParams.get('c') || undefined;
    const r = await env.MODELS.list({ prefix: P + p, cursor: c, limit: 1000 });
    return json({ items: r.objects.filter(o=>!hidden(o.key.slice(P.length))).map(o => ({ name: o.key.slice(P.length), size: o.size, at: o.uploaded })), cursor: r.truncated ? r.cursor : null });
  }
  if (!R2NAME.test(name) || (D.json && !/\.json$/.test(name))) return text(400, '이름이 맞지 않아요');
  if (method === 'GET') {
    if (!D.open && !mine) return text(403, '등록된 기기나 관리자 암호가 필요해요');
    const o = await env.MODELS.get(P + name);
    if (!o) return text(404, '없어요');
    const type = D.json ? 'application/json; charset=utf-8' : ((o.httpMetadata && o.httpMetadata.contentType) || 'application/octet-stream');
    return new Response(o.body, { status: 200, headers: { ...CORS, 'Content-Type': type, 'Cache-Control': 'no-store' } });
  }
  if (method === 'PUT') {
    if (Number(request.headers.get('Content-Length')) > D.max) return text(413,'용량 초과');
    if (!D.open && !mine) return text(403, '등록된 기기나 관리자 암호가 필요해요');
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > D.max) return text(400, '크기가 맞지 않아요');
    if (D.json) { try { JSON.parse(new TextDecoder().decode(body)); } catch (e) { return text(400, 'JSON 이 아니에요'); } }
    const ct = D.json ? 'application/json; charset=utf-8' : (request.headers.get('Content-Type') || 'application/octet-stream');
    await env.MODELS.put(P + name, body, { httpMetadata: { contentType: ct } });
    return json({ ok: true, name, size: body.byteLength });
  }
  if (method === 'DELETE') {
    if (!mine) return text(403, '지울 수 없어요. 등록된 기기나 관리자 암호가 필요해요.');
    await env.MODELS.delete(P + name);
    return json({ ok: true, name });
  }
  return text(405, '허용되지 않은 요청이에요');
}

// ---------- 경로 나누기 (HTTP 와 커넥터가 함께 씀) ----------
async function route(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if(path.startsWith('/proof-learning/'))return await proofRoute(request,env,path);
  const ml = /^\/learn(?:\/([^/]+))?$/.exec(path) || /^\/r2\/(music-[a-z]+|secret)(?:\/([^/]+))?$/.exec(path);
  if (ml) { const dir = ml.length > 2 && ml[0].indexOf('/r2/') === 0 ? ml[1] : 'music-learn', raw = ml[0].indexOf('/r2/') === 0 ? ml[2] : ml[1];
    let nm = ''; try { nm = raw ? decodeURIComponent(raw) : ''; } catch (e) { return text(400, '이름이 맞지 않아요'); } return await r2dir(request, env, dir, nm, url); }
  const mo = /^\/m\/([^/]+)$/.exec(path);
  if (mo && (request.method === 'GET' || request.method === 'HEAD')) return await getModel(request, env, mo[1]);
  if (path.startsWith('/band/')) return await band(request, path, env);
  if (path === '/list' && request.method === 'GET') return await list(env);
  if (path === '/pair' && request.method === 'POST') return await pair(request, env);
  if (path === '/join' && request.method === 'POST') return await join(request, env);
  if (path === '/claim' && request.method === 'POST') return await claim(request, env);
  if (path === '/check' && request.method === 'POST') return await check(request, env);
  const m = /^\/s\/([^/]+)$/.exec(path);
  if (!m) return text(404, '없어요');
  const name = m[1];
  if (FIXFILE.test(name)) {
    if (request.method === 'GET') return await getFile(env, name);
    if (request.method === 'PUT') {
      const body = await request.arrayBuffer(), isJson = name.endsWith('.json');
      if (!body.byteLength || body.byteLength > (isJson ? FIX_MAX : FIX_FILE_MAX)) return text(400, '오류 수정 기록 크기가 맞지 않아요');
      if (isJson) { try { JSON.parse(new TextDecoder().decode(body)); } catch (e) { return text(400, 'JSON 이 아니에요'); } }
      const type = isJson ? 'application/json' : name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.png') ? 'image/png' : name.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream';
      await replaceAsset(env, name, body, type);
      return json({ ok: true, name, size: body.byteLength });
    }
    return text(405, '허용되지 않은 요청이에요');
  }
  if (request.method === 'GET') {
    if (!okName(name)) return text(404, '없어요');
    return await getFile(env, name);
  }
  if (request.method === 'PUT') {
    if (!okName(name)) return text(400, '올릴 수 없는 파일 종류예요');
    return await putFile(request, env, name);
  }
  if (request.method === 'DELETE') {
    if (!ID.test(name)) return text(400, '잘못된 주소예요');
    return await deleteWork(request, env, name);
  }
  return text(405, '허용되지 않은 요청이에요');
}

// ---------- Claude 커넥터 (MCP, 스트리밍 없는 JSON 응답) ----------
const MCP_GET_MAX = 4 * 1024 * 1024;           // 한 번에 돌려주는 조각 최대 (부르는 쪽이 더 작게 정함)
const MCP_PARTS_MAX = 400;
function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b) {
  const s = atob(String(b || ''));
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
const MCP_TOOL = {
  name: 'request',
  title: '수호 공유악보 서버',
  description: 'Calls the shared-score server of the sooho viewer (same paths as its HTTP API: GET /list, POST /check, GET|PUT /s/<name>, DELETE /s/<id>, GET /m/<model piece>, GET /r2/<music-learn|music-score|music-notice|music-work>?p=, GET|PUT|DELETE /r2/<folder>/<name> (the owner R2 folders; /learn = /r2/music-learn), and the band-mode signal paths POST /band/send, GET /band/wait?since=, GET /band/time). Bodies are base64. Large files are read in pieces with offset/length and written in pieces with part/parts.',
  inputSchema: {
    type: 'object',
    properties: {
      method: { type: 'string', enum: ['GET', 'PUT', 'POST', 'DELETE'] },
      path: { type: 'string', description: '/list, /check, /s/<name>, /s/<id>, /band/send, /band/wait?since=… or /band/time' },
      auth: { type: 'string', description: 'Bearer key, if any' },
      contentType: { type: 'string' },
      body: { type: 'string', description: 'request body, base64' },
      offset: { type: 'integer', minimum: 0, description: 'GET /s/<name> or /m/<name>: first byte' },
      length: { type: 'integer', minimum: 1, description: 'GET /s/<name> or /m/<name>: bytes to read' },
      part: { type: 'integer', minimum: 0, description: 'PUT in pieces: this piece (from 0)' },
      parts: { type: 'integer', minimum: 1, description: 'PUT in pieces: number of pieces' },
    },
    required: ['method', 'path'],
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
};
async function mcpRequest(env, a) {
  const method = String(a.method || 'GET').toUpperCase();
  const path = String(a.path || '');
  const m = /^\/s\/([^/]+)$/.exec(path);
  const enc = t => toB64(new TextEncoder().encode(t));
  // 모델 조각 받기(R2): 그 부분만 읽어서
  const mo = /^\/m\/([^/]+)$/.exec(path);
  if (method === 'GET' && mo) {
    if (!MODEL.test(mo[1])) return { status: 404, body: enc('없어요') };
    if (!env.MODELS) return { status: 503, body: enc('모델 창고(R2)가 연결되지 않았어요') };
    const off = Math.max(0, Math.floor(Number(a.offset) || 0));
    const len = Math.max(1, Math.min(MCP_GET_MAX, Math.floor(Number(a.length) || MCP_GET_MAX)));
    let obj = null;
    try { obj = await modelObj(env, mo[1], { range: { offset: off, length: len } }); } catch (e) { obj = null; }
    if (!obj) {   // 없거나, 끝을 넘겨 달라고 했거나
      const h = (await env.MODELS.head('whisper/' + mo[1])) || (await env.MODELS.head(mo[1]));
      if (!h) return { status: 404, body: enc('없어요') };
      return { status: 200, type: modelType(mo[1]), total: h.size, offset: off, body: '' };
    }
    return { status: 200, type: modelType(mo[1]), total: obj.size, offset: off, body: toB64(new Uint8Array(await obj.arrayBuffer())) };
  }
  // 파일 받기: 조각으로 (GitHub 에 Range 로 그 부분만 달라고 하고, 안 주면 잘라서)
  if (method === 'GET' && m && okName(m[1])) {
    const rel = await release(env, false);
    const asset = rel && (rel.assets || []).find(x => x.name === m[1]);
    if (!asset) return { status: 404, body: enc('없어요') };
    const total = Number(asset.size) || 0;
    const off = Math.max(0, Math.floor(Number(a.offset) || 0));
    const len = Math.max(1, Math.min(MCP_GET_MAX, Math.floor(Number(a.length) || MCP_GET_MAX)));
    const type = m[1].endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream';
    if (off >= total) return { status: 200, type, total, offset: off, body: '' };
    const end = Math.min(total, off + len) - 1;
    const r = await fetch(asset.browser_download_url, { headers: { 'User-Agent': UA, Range: 'bytes=' + off + '-' + end } });
    if (!r.ok) return { status: 502, body: enc('받지 못했어요 (' + r.status + ')') };
    let buf = new Uint8Array(await r.arrayBuffer());
    if (r.status !== 206) buf = buf.subarray(off, end + 1);
    return { status: 200, type, total, offset: off, body: toB64(buf) };
  }
  // 파일 올리기: 조각으로. 앞 조각들은 「이름.p번호」로 잠시 올려 두고, 마지막 조각에서 합쳐 올린 뒤 지운다
  const parts = Math.floor(Number(a.parts) || 1);
  if (method === 'PUT' && m && parts > 1) {
    const name = m[1];
    if (!okName(name)) return { status: 400, body: enc('올릴 수 없는 파일 종류예요') };
    const part = Math.floor(Number(a.part) || 0);
    if (parts > MCP_PARTS_MAX || part < 0 || part >= parts) return { status: 400, body: enc('조각 번호가 잘못됐어요') };
    const chunk = fromB64(a.body);
    if (!chunk.length) return { status: 400, body: enc('빈 조각이에요') };
    /* 2026-12-08: 조각이 17개(8MB)쯤 넘으면 마지막에 「Too many subrequests」(무료 요금제는 한 번에 바깥 요청 50번)로 실패했다
       — 마지막 조각에서 앞 조각을 모두 받고(조각마다 2번: GitHub 가 다른 주소로 넘겨줌) 모두 지웠기 때문.
       → ① 조각 16개마다 그 자리에서 미리 합쳐 「이름.m번호」로 올려 둔다 ② 마지막에는 묶음들과 남은 조각만 받는다 ③ 쓰고 남은 조각은 그때 지우지 않고, 다음에 올리기를 시작할 때 조금씩 치운다(sweepParts). */
    const GROUP = 16, cat = list => { const all = new Uint8Array(list.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of list) { all.set(p, o); o += p.length; } return all; };
    const grab = async (rel, nm, what) => { const pa = (rel.assets || []).find(x => x.name === nm); if (!pa) return { err: { status: 409, body: enc('앞 조각(' + what + ')이 없어요. 처음부터 다시 올려 주세요') } };
      const r = await fetchAsset(pa); if (!r.ok) return { err: { status: 502, body: enc('앞 조각을 읽지 못했어요 (' + r.status + ')') } }; return { u8: new Uint8Array(await r.arrayBuffer()) }; };
    if (part < parts - 1) {
      if ((part + 1) % GROUP === 0) {   // 묶음의 마지막 조각: 앞 15개를 받아 이 조각과 합쳐 묶음 하나로
        const g = (part + 1) / GROUP - 1, rel = await release(env, true), pieces = [];
        for (let k = g * GROUP; k < part; k++) { const x = await grab(rel, name + '.p' + k, (k + 1) + '번째'); if (x.err) return x.err; pieces.push(x.u8); }
        pieces.push(chunk);
        await replaceAsset(env, name + '.m' + g, cat(pieces), 'application/octet-stream', rel);
        return { status: 200, part, body: '' };
      }
      if (part === 0) { try { await sweepParts(env, name); } catch (e) { /* 치우기는 못 해도 올리기는 계속 */ } }
      await replaceAsset(env, name + '.p' + part, chunk, 'application/octet-stream');
      return { status: 200, part, body: '' };
    }
    const rel = await release(env, true);
    const pieces = [], G = Math.floor((parts - 1) / GROUP);
    let total = chunk.length;
    for (let g = 0; g < G; g++) { const x = await grab(rel, name + '.m' + g, '묶음 ' + (g + 1)); if (x.err) return x.err; total += x.u8.length; if (total > MAX) return { status: 413, body: enc('95MB 를 넘어서 올릴 수 없어요') }; pieces.push(x.u8); }
    for (let k = G * GROUP; k < parts - 1; k++) { const x = await grab(rel, name + '.p' + k, (k + 1) + '번째'); if (x.err) return x.err; total += x.u8.length; if (total > MAX) return { status: 413, body: enc('95MB 를 넘어서 올릴 수 없어요') }; pieces.push(x.u8); }
    pieces.push(chunk);
    const all = cat(pieces);
    await replaceAsset(env, name, all, a.contentType || 'application/octet-stream', rel);
    return { status: 200, size: all.length, body: enc(JSON.stringify({ ok: true, name, size: all.length })) };
  }
  /* R2 폴더에 큰 파일을 조각으로 (12-16 수호: 음원·악보함 파일을 R2 로 「옮겨」) — 커넥터는 한 번에 1MB 쯤만 받으므로
     조각마다 임시 파일(.tmp/<폴더>/<이름>/<번호>)로 두고, 마지막 조각에서 R2 여러 조각 올리기(multipart, 한 조각 5MB 넘게 묶음)로 하나로 합친 뒤 임시 파일을 지운다 */
  const mr = /^\/r2\/(music-[a-z]+|secret)\/([^/?]+)$/.exec(path);
  if (method === 'PUT' && mr && parts > 1) {
    const dir = mr[1]; let name = ''; try { name = decodeURIComponent(mr[2]); } catch (e) { return { status: 400, body: enc('이름이 맞지 않아요') }; }
    const D = R2DIR[dir]; if (!D || D.json) return { status: 400, body: enc('이 폴더는 조각 올리기를 받지 않아요') };
    if (!R2NAME.test(name)) return { status: 400, body: enc('이름이 맞지 않아요') };
    const key = String(a.auth || ''); if (roleOf(env, key) !== 'admin' && !(await isDevice(env, key))) return { status: 403, body: enc('등록된 기기나 관리자 암호가 필요해요') };
    if (!env.MODELS) return { status: 503, body: enc('저장소(R2)가 연결되지 않았어요') };
    const part = Math.floor(Number(a.part) || 0); if (parts > 400 || part < 0 || part >= parts) return { status: 400, body: enc('조각 번호가 잘못됐어요') };
    const chunk = fromB64(a.body); if (!chunk.length) return { status: 400, body: enc('빈 조각이에요') };
    const T = '.tmp/' + dir + '/' + name + '/';
    await env.MODELS.put(T + String(part).padStart(4, '0'), chunk);
    if (part < parts - 1) return { status: 200, part, body: '' };
    const up = await env.MODELS.createMultipartUpload(dir + '/' + name, { httpMetadata: { contentType: a.contentType || 'application/octet-stream' } });
    // R2 는 마지막을 뺀 모든 조각의 크기가 같아야 함 → 딱 6MB 씩 잘라 올림
    const PS = 6 * 1024 * 1024, done = []; let buf = [], blen = 0, total = 0, pn = 1;
    const take = n => { const out = new Uint8Array(n); let o = 0; while (o < n) { const b = buf[0], m = Math.min(b.length, n - o); out.set(b.subarray(0, m), o); o += m; if (m === b.length) buf.shift(); else buf[0] = b.subarray(m); } blen -= n; return out; };
    const flush = async (last) => { while (blen >= PS && !(last && blen === 0)) done.push(await up.uploadPart(pn++, take(PS))); if (last && blen) done.push(await up.uploadPart(pn++, take(blen))); };
    try {
      for (let k = 0; k < parts; k++) { const o = await env.MODELS.get(T + String(k).padStart(4, '0')); if (!o) { await up.abort(); return { status: 409, body: enc((k + 1) + '번째 조각이 없어요. 처음부터 다시 올려 주세요') }; }
        const u8 = new Uint8Array(await o.arrayBuffer()); total += u8.length; if (total > MAX) { await up.abort(); return { status: 413, body: enc('95MB 를 넘어서 올릴 수 없어요') }; }
        buf.push(u8); blen += u8.length; if (blen >= PS) await flush(false); }
      await flush(true); await up.complete(done);
    } catch (e) { try { await up.abort(); } catch (x) { /* 무시 */ } return { status: 500, body: enc('합치지 못했어요: ' + String(e && e.message || e).slice(0, 100)) }; }
    for (let k = 0; k < parts; k++) { try { await env.MODELS.delete(T + String(k).padStart(4, '0')); } catch (e) { /* 무시 */ } }
    return { status: 200, size: total, body: enc(JSON.stringify({ ok: true, name, size: total })) };
  }
  // 그 밖(목록·암호 확인·작은 파일 올리기·삭제): HTTP 경로를 그대로 부른다
  if (!/^\/(list|check|s\/[^/]+|band\/(send|wait|time)(\?[A-Za-z0-9=&_.-]*)?|(learn|r2\/(music-[a-z]+|secret))(\/[^/?]+)?(\?[A-Za-z0-9=&_.%-]*)?)$/.test(path)) return { status: 404, body: enc('없어요') };
  const headers = {};
  if (a.auth) headers.Authorization = 'Bearer ' + String(a.auth);
  if (a.contentType) headers['Content-Type'] = String(a.contentType);
  const init = { method, headers };
  if (method !== 'GET' && a.body) init.body = fromB64(a.body);
  const res = await route(new Request('https://mcp.local' + path, init), env);
  const out = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get('Content-Type') || '', total: out.length, offset: 0, body: toB64(out) };
}
const MCP_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
async function mcpOne(msg, env) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  if (msg.id === undefined || msg.id === null) return null;          // 알림(notifications/…)은 답하지 않음
  const ok = result => ({ jsonrpc: '2.0', id: msg.id, result });
  const p = msg.params || {};
  switch (msg.method) {
    case 'initialize':
      return ok({
        protocolVersion: MCP_VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : MCP_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'sooho-sound', title: '수호 공유악보', version: '1.0.0' },
        instructions: 'Shared scores of the sooho Guitar Pro viewer. The viewer page calls the request tool itself.',
      });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: [MCP_TOOL] });
    case 'tools/call': {
      if (p.name !== 'request') return { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Unknown tool: ' + p.name } };
      try {
        const out = env.connector ? await env.connector(p.arguments || {}) : await mcpRequest(env, p.arguments || {});
        return ok({ content: [{ type: 'text', text: JSON.stringify(out) }] });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: env.connector ? '요청 처리 실패' : String((e && e.message) || e) }], isError: true });
      }
    }
    default:
      return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found: ' + msg.method } };
  }
}
async function mcp(request, env) {
  if (request.method === 'GET') return new Response('Method Not Allowed', { status: 405, headers: { ...CORS, Allow: 'POST' } });
  if (request.method === 'DELETE') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return text(405, '허용되지 않은 요청이에요');
  const body = await request.json().catch(() => undefined);
  if (body === undefined) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
  const batch = Array.isArray(body);
  const outs = [];
  for (const m of (batch ? body : [body])) { const r = await mcpOne(m, env); if (r) outs.push(r); }
  if (!outs.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? outs : outs[0]);
}

// ---------- 합주 방 (Durable Object) ----------
// 한 곳에서 신호를 받아 이어진 모든 기기(보낸 기기 포함 — 보낸 기기는 자기 신호로 전달 시간을 잰다)에 바로 보낸다.
// 최근 60초·200개는 기억해 두어 /band/wait(클로드 버전)도 받는다. 번호는 시각 기반이라 방이 잠들었다 깨도 거꾸로 가지 않는다.
export class BandRoom {
  constructor(state,env) { this.env=env; this.state = state; this.buf = []; this.n = 0; this.waiters = new Set(); }
  nextId() { this.n = (this.n + 1) % 1000; return String(Date.now() * 1000 + this.n); }
  pub(t) {
    const m = { id: this.nextId(), at: Date.now(), t };
    this.buf.push(m); const cut = Date.now() - 60000; while (this.buf.length > 200 || (this.buf.length && this.buf[0].at < cut)) this.buf.shift();
    let sent = 0;
    for (const ws of this.state.getWebSockets()) { try { ws.send(t); sent++; } catch (e) { /* 끊긴 기기 */ } }
    for (const w of this.waiters) { try { w(); } catch (e) { /* 무시 */ } } this.waiters.clear();
    return { id: m.id, sent };
  }
  since(id) { const k = Number(id) || 0; return this.buf.filter(m => Number(m.id) > k); }
  async fetch(request) {
    const u = new URL(request.url);
    if(u.pathname==='/release/ws'){
      const pair=new WebSocketPair();
      this.state.acceptWebSocket(pair[1],['release']);
      pair[1].serializeAttachment({release:true,admin:false});
      return new Response(null,{status:101,webSocket:pair[0]});
    }
    if(u.pathname==='/release/notify'){
      // Never relay client input. Announce only a verified change on the published site.
      if(this.checking)return this.checking.then(result=>json(result));
      this.checking=this.checkRelease().finally(()=>{this.checking=null;});
      return json(await this.checking);
    }
    if (u.pathname === '/ws') {
      const pair = new WebSocketPair(); this.state.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (u.pathname === '/send') return json(Object.assign({ ok: true }, this.pub(await request.text())));
    if (u.pathname === '/wait') {
      let since = u.searchParams.get('since') || ''; const ms = Math.max(200, Math.min(15000, Number(u.searchParams.get('ms')) || 15000));
      if (!/^\d{10,}$/.test(since)) since = String((Date.now() - 2000) * 1000);
      let got = this.since(since);
      if (!got.length) { await new Promise(res => { const t = setTimeout(() => { this.waiters.delete(f); res(); }, ms); const f = () => { clearTimeout(t); res(); }; this.waiters.add(f); }); got = this.since(since); }
      const msgs = []; got.forEach(m => { try { const d = JSON.parse(m.t); if (d && typeof d === 'object') msgs.push(d); } catch (e) { /* 무시 */ } });
      return json({ msgs, last: got.length ? got[got.length - 1].id : since, now: Date.now() });
    }
    return text(404, '없어요');
  }
  async checkRelease(){
    const store=this.state.storage;
    const last=await store.get('published');
    if(last&&Date.now()-last.at<30000)return {version:last.version};
    const page=await fetch('https://hotuni-cpu.github.io/sooho-program-list/index.html?release='+Date.now(),{redirect:'error'});
    if(!page.ok)throw Error('Pages unavailable');
    const version=/<meta name="sooho-list" content="(\d{4}-\d\d-\d\d \d\d:\d\d)"/.exec(await page.text())?.[1];
    if(!version)throw Error('Missing release version');
    await store.put('published',{version,at:Date.now()});
    if(!last||version>last.version){
      for(const ws of this.state.getWebSockets('release')){
        try{if(ws.deserializeAttachment()?.admin)ws.send('released');}catch{}
      }
    }
    return {version};
  }
  webSocketMessage(ws, msg) {
    if(ws.deserializeAttachment?.()?.release){
      if(typeof msg!=='string'||roleOf(this.env,msg)!=='admin'||this.env.ADMIN_KEY===this.env.VIEW_KEY){
        ws.close(1008,'admin only');return;
      }
      ws.serializeAttachment({release:true,admin:true});
      ws.send('ready');return;
    }
    if (typeof msg !== 'string' || !msg || msg.length > 4000) return;
    try { JSON.parse(msg); } catch (e) { return; }
    this.pub(msg);
  }
  webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch (e) { /* 무시 */ } }
  webSocketError() { /* 무시 */ }
}

export const fullApi = { mcp, check, getModel, r2dir,
  study(req,env) {
    if(env.SOOHO_MAINTENANCE==='1'||env.SOOHO_FROZEN==='1')return text(423,'점검 중');
    return studyRoute(req,env,roleOf(env,bearer(req))==='admin',gh);
  },
  band(req,path,env) {
    if (!env.BAND && path !== '/band/time') return text(503,'합주방 설정 필요');
    return band(req,path,env);
  }
};
export default {
  async scheduled(_event, env) {
    if(env.SOOHO_MAINTENANCE==='1'||env.SOOHO_FROZEN==='1')return;
    await syncStudies(env,gh);
  },
  async fetch(request, env) {
    const locked = maintenance(request, new URL(request.url).pathname, env, {});
    if (locked) return locked;
    const pathRelease=new URL(request.url).pathname;
    if(pathRelease==='/release/ws'||pathRelease==='/release/notify'){
      if(!env.BAND)return text(503,'unavailable');
      if(pathRelease==='/release/ws'?(request.headers.get('Upgrade')||'').toLowerCase()!=='websocket':request.method!=='POST')return text(405,'method');
      const room=env.BAND.get(env.BAND.idFromName('release-v1'));
      return room.fetch(request);
    }
    if(new URL(request.url).pathname.startsWith('/proof-learning/')){
      if(request.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
      try{return await proofRoute(request,env,new URL(request.url).pathname);}catch(_){return text(503,'R2 학습 저장소 연결 실패');}
    }
    if(new URL(request.url).pathname.startsWith('/astra/'))return relay(request,env,roleOf,bearer);
    if(new URL(request.url).pathname.startsWith('/home-pc/'))return homePc(request,env,roleOf,bearer);
    if (new URL(request.url).pathname === '/admin-room') {
      if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:CORS});
      return adminRoom(request,env,CORS);
    }
    if(new URL(request.url).pathname.startsWith('/study/')&&
       (env.SOOHO_FULL!=='1'||request.method==='OPTIONS'||env.SOOHO_STORAGE!=='r2')){
      if(request.headers.has('x-sooho-store'))return json({error:'학습 저장소 전환 전입니다'},409);
      return fullApi.study(request,env);
    }
    if (env.SOOHO_FULL === '1') {
      try {
        const runtime = env.SOOHO_STORAGE === 'supabase' ? { ...env, MODELS: privateStore(env) } : env;
        return await fullServer(request, runtime, fullApi);
      }
      catch { return json({error:'저장소 연결 실패'},503); }
    }
    if (new URL(request.url).pathname === '/capabilities') return json({full:false});
    if (request.headers.has('x-sooho-store')) return json({error:'저장소 전환 전입니다'},409);
    ENV0 = env;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      const path = new URL(request.url).pathname;
      if(path==='/pedalboard'){
        const key=bearer(request);
        const mine=!!key&&key.length<=512&&key!==env.VIEW_KEY&&(roleOf(env,key)==='admin'||await isDevice(env,key));
        return await pedalBoard(request,env.MODELS,mine)
      }
      if (path.startsWith('/gpt/')) return await gptRoute(request, env);
      if (path === '/mcp') return await mcp(request, env);
      if (request.method === 'GET' && path.startsWith('/homr/0.6.3/'))
        return await homrArchive(env.MODELS, path.slice('/homr/0.6.3/'.length));
      return await route(request, env);
    } catch (e) {
      return text(500, String((e && e.message) || e));
    }
  },
};
