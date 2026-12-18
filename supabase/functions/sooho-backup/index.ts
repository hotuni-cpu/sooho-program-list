import { privateStore } from '../../../worker/private-store.js';
import { fullServer, maintenance } from '../../../worker/full-server.js';
import { fullApi } from '../../../worker/sound-worker.js';
import { s3Bucket } from './bucket.js';
/* Supabase Edge Function: 기본 읽기·합주, 이전 완료 후 전체 경로 지원. */
const REPO = 'hotuni-cpu/sooho-program-list', TAG = 'sounds';
const FILE = /^([0-9a-f]{24})\.(json|audio|gp|pdf|jpg|png|s-(?:vocal|bass|drums|other|guitar|piano)\.mp3)$/;
const FIX = /^fix-[0-9a-f]{24}\.(json|pdf|png|jpg|gp)$/;
const CORS = {
  'Access-Control-Allow-Origin': 'https://hotuni-cpu.github.io',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sooho-Key, X-Sooho-Auth, X-Sooho-Store, Range, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, ETag, Accept-Ranges',
  'Access-Control-Max-Age': '600', 'Cache-Control': 'no-store'
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const env = (k: string) => Deno.env.get(k) || '';
const fail = (status: number, message: string) => json({ error: message }, status);
const safeEq = (a: string, b: string) => {
  if (!b) return false;
  const aa = new TextEncoder().encode(a), bb = new TextEncoder().encode(b);
  let d = aa.length ^ bb.length;
  for (let i = 0; i < Math.max(aa.length, bb.length); i++) d |= (aa[i] || 0) ^ (bb[i] || 0);
  return d === 0;
};
function roleOf(key: string) {
  return safeEq(key, env('ADMIN_KEY')) ? 'admin' : safeEq(key, env('VIEW_KEY')) ? 'member' : '';
}
async function hash(s: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Some projects expose only the named server keys. Never forward one as a user JWT.
function serviceKey(){
  const legacy=env('SUPABASE_SERVICE_ROLE_KEY');
  if(legacy)return legacy;
  const key=JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}')?.default;
  if(typeof key!=='string'||!key.startsWith('sb_secret_'))throw Error('server key missing');
  return key;
}
async function db(path: string, options: RequestInit = {}) {
  const base = env('SUPABASE_URL'), token = serviceKey();
  if (!base || !token) throw new Error('예비 서버 DB 설정 필요');
  const headers = new Headers(options.headers);
  headers.set('apikey', token);
  if(!token.startsWith('sb_secret_'))headers.set('Authorization', 'Bearer ' + token);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const r = await fetch(base + '/rest/v1/' + path, { ...options, headers });
  if (!r.ok) throw new Error('예비 서버 DB 응답 오류 ' + r.status);
  return r;
}
async function gate(req: Request, role: string) {
  // IP 주소 원문을 DB에 저장하지 않는다. 전달 헤더가 없으면 공동 제한으로 처리.
  const ip = (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 100);
  const r = await db('rpc/sooho_backup_gate', { method: 'POST', body: JSON.stringify({ p_ip: await hash(ip), p_bad: !role }) });
  return (await r.json()) === true;
}
type Asset = { id: number; name: string; browser_download_url: string; content_type: string };
type Meta = { u: number; title: string; at: number; fromVideo: boolean; hasOptions: boolean; kind: string; folder: string; gpName: string };
let relCache: { at: number; assets: Asset[] } | null = null;
let relPromise: Promise<Asset[]> | null = null;
let idx: Record<string, Meta> = {};
let idxAssetId = 0;
const ghHeaders = (accept = 'application/vnd.github+json') => ({ 'Accept': accept, 'Authorization': 'Bearer ' + env('GH_TOKEN'), 'User-Agent': 'sooho-backup' });
async function assets(): Promise<Asset[]> {
  if (relCache && Date.now() - relCache.at < 30000) return relCache.assets;
  if (!relPromise) relPromise = (async () => {
    if (!env('GH_TOKEN')) throw new Error('GitHub 읽기 토큰 설정 필요');
    const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/tags/' + TAG, { headers: ghHeaders() });
    if (!r.ok) throw new Error('GitHub 릴리스 응답 오류 ' + r.status);
    const d = await r.json();
    const all: Asset[] = Array.isArray(d.assets) ? d.assets : [];
    relCache = { at: Date.now(), assets: all };
    return all;
  })().finally(() => { relPromise = null; });
  return relPromise;
}
async function assetFetch(a: Asset) {
  // 토큰은 GitHub API에만 보내고 리디렉션 주소로는 보내지 않는다.
  const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/assets/' + a.id, {
    headers: ghHeaders('application/octet-stream'), redirect: 'manual'
  });
  if (r.status >= 300 && r.status < 400) {
    const loc = r.headers.get('location');
    if (!loc || new URL(loc).protocol !== 'https:') throw new Error('첨부 파일 주소 오류');
    return fetch(loc, { redirect: 'follow' });
  }
  if (r.ok && !r.headers.get('content-type')?.includes('application/json')) return r;
  // 공개 GitHub 릴리스의 원래 파일 다운로드 주소. Authorization은 붙이지 않는다.
  const link = new URL(a.browser_download_url);
  if (link.origin !== 'https://github.com' || !link.pathname.startsWith('/' + REPO + '/releases/download/')) throw new Error('첨부 파일 주소 오류');
  return fetch(link, { redirect: 'follow' });
}
async function getFile(name: string) {
  if (!FILE.test(name) && !FIX.test(name)) return fail(404, '없는 파일');
  let a = (await assets()).find(x => x.name === name);
  if (!a) { relCache = null; a = (await assets()).find(x => x.name === name); }
  if (!a) return fail(404, '없는 파일');
  const r = await assetFetch(a);
  if (!r.ok) return fail(502, 'GitHub 파일을 받지 못했어요');
  return new Response(r.body, { status: 200, headers: { ...CORS, 'Content-Type': name.endsWith('.json') ? 'application/json; charset=utf-8' : 'application/octet-stream' } });
}
async function list() {
  const all = await assets();
  const by = new Map<string, { kind: string; asset: Asset }[]>();
  for (const a of all) {
    const m = FILE.exec(a.name); if (!m) continue;
    if (!by.has(m[1])) by.set(m[1], []);
    by.get(m[1])!.push({ kind: m[2], asset: a });
  }
  const ia = all.find(a => a.name === 'list-index.json');
  if (ia && ia.id !== idxAssetId) {
    try { const r = await assetFetch(ia); if (r.ok) { const saved = await r.json(); idx = { ...idx, ...saved }; idxAssetId = ia.id; } } catch (_) { /* 직접 읽기 */ }
  }
  const rows = [...by.entries()].slice(0, 600).map(([id, parts]) => ({ id, parts, meta: parts.find(p => p.kind === 'json') })).filter(x => x.meta);
  const need = rows.filter(x => idx[x.id]?.u !== x.meta!.asset.id);
  // 기존 Workers의 목록 인덱스를 우선 사용. 빠진 정보만 제한된 병렬 요청으로 읽음.
  for (let i = 0; i < Math.min(need.length, 40); i += 8) {
    await Promise.all(need.slice(i, i + 8).map(async x => {
      try {
        const r = await assetFetch(x.meta!.asset); if (!r.ok) return;
        const d = await r.json();
        idx[x.id] = { u: x.meta!.asset.id, title: String(d.title || ''), at: Number(d.at) || 0, fromVideo: !!d.fromVideo, hasOptions: !!d.opts, kind: d.kind === 'folder' ? 'folder' : 'score', folder: typeof d.folder === 'string' ? d.folder : '', gpName: typeof d.gpName === 'string' ? d.gpName : '' };
      } catch (_) { /* 다음 요청에서 다시 */ }
    }));
  }
  const items = rows.filter(x => idx[x.id]?.u === x.meta!.asset.id).map(x => {
    const d = idx[x.id], kinds = x.parts.map(p => p.kind);
    return { id: x.id, title: d.title, at: d.at, sound: kinds.includes('audio'), fromVideo: d.fromVideo, files: {
      gp: kinds.includes('gp'), pdf: kinds.includes('pdf'), image: kinds.includes('jpg') || kinds.includes('png'),
      stems: ['vocal', 'bass', 'drums', 'other', 'guitar', 'piano'].filter(k => kinds.includes('s-' + k + '.mp3'))
    }, hasOptions: d.hasOptions, kind: d.kind, folder: d.folder, gpName: d.gpName };
  });
  items.sort((a, b) => b.at - a.at);
  return json({ items, ...(items.length < rows.length ? { more: true } : {}) });
}
async function send(req: Request) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 4096) return fail(413, '합주 신호가 너무 큽니다');
  const t = await req.text();
  if (new TextEncoder().encode(t).length > 4096) return fail(413, '합주 신호가 너무 큽니다');
  let msg; try { msg = JSON.parse(t); } catch (_) { return fail(400, '잘못된 합주 신호'); }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.t !== 'string') return fail(400, '잘못된 합주 신호');
  await db('rpc/sooho_backup_send', { method: 'POST', body: JSON.stringify({ p_payload: msg }) });
  return json({ ok: true });
}
async function receive(req: Request, url: URL) {
  const cursor = url.searchParams.get('since') || '';
  let seq = /^sb:\d{1,15}$/.test(cursor) ? Number(cursor.slice(3)) : 0;
  const cut = new Date(Date.now() - (seq ? 60000 : 1500)).toISOString();
  const end = Date.now() + 11000;
  do {
    const q = new URLSearchParams({ select: 'id,payload', id: 'gt.' + seq, created_at: 'gte.' + cut, order: 'id.asc', limit: '100' });
    const r = await db('sooho_backup_band?' + q.toString());
    const data = await r.json();
    if (Array.isArray(data) && data.length) {
      seq = Number(data[data.length - 1].id);
      return json({ msgs: data.map(x => x.payload), last: 'sb:' + seq, now: Date.now() });
    }
    if (req.signal.aborted) break;
    await wait(550);
  } while (Date.now() < end);
  return json({ msgs: [], last: 'sb:' + seq, now: Date.now() });
}
let bucket: ReturnType<typeof s3Bucket> | ReturnType<typeof privateStore> | undefined;
async function full(req: Request, path: string, url: URL) {
  if (!bucket) bucket = env('SOOHO_STORAGE')==='supabase' ?
    privateStore({SUPABASE_URL:env('SUPABASE_URL'),SUPABASE_SERVICE_ROLE_KEY:serviceKey()}) : s3Bucket(await import('npm:@aws-sdk/client-s3@^3.922.0'), env);
  const store: Record<string, unknown> = { MODELS:bucket };
  for (const key of ['SOOHO_MAINTENANCE','SOOHO_FROZEN','GH_TOKEN','ADMIN_KEY','VIEW_KEY','SOOHO_STORAGE','STORE_GENERATION','GPT_REVIEW_ENABLED','GPT_MAX_DAILY_CALLS','GPT_REVIEW_KEY','GPT_MODEL','OPENAI_API_KEY']) store[key]=env(key);
  const dest=new URL(url); dest.pathname=path;
  const h=new Headers(req.headers);
  // The Supabase gateway can supply its own Authorization header. Only trust our application header.
  h.delete('authorization');
  if (h.get('x-sooho-auth')) h.set('Authorization','Bearer '+h.get('x-sooho-auth'));
  const init={method:req.method,headers:h,body:req.body,signal:req.signal,duplex:"half"};
  const request=new Request(dest,init);
  const band=async (r: Request,p: string)=>{
    if(p==='/band/time' && r.method==='GET')return json({now:Date.now()});
    const k=r.headers.get('x-sooho-key')||r.headers.get('authorization')?.replace(/^Bearer /,'')||'';
    if(!roleOf(k))return fail(401,'공유 암호가 필요합니다');
    if(p==='/band/wait' && r.method==='GET')return receive(r,new URL(r.url));
    if(p==='/band/send' && r.method==='POST')return send(r);
    return fail(405,'HTTP 합주 대기를 사용하세요');
  };
  const result=await fullServer(request,store,{...fullApi,band});
  if(result.status===401||result.status===403||(path==='/check' && result.ok && !(await result.clone().json()).role))await gate(req,'');
  if(path.startsWith('/study/')&&result.headers.has('vary'))return result;
  const headers=new Headers(result.headers);
  for(const [k,v] of Object.entries(CORS))headers.set(k,v);
  return new Response(result.body,{status:result.status,headers});
}
Deno.serve(async (req: Request) => {
  const url = new URL(req.url), path = url.pathname.replace(/^\/functions\/v1\/sooho-backup(?=\/|$)|^\/sooho-backup(?=\/|$)/, '') || '/';
  try {
    if(req.method==='OPTIONS'){
      if(path.startsWith('/study/'))return fullApi.study(new Request(new URL(path,url.origin),{method:'OPTIONS',headers:req.headers}),{});
      return new Response(null,{status:204,headers:CORS});
    }
    if (env('SOOHO_MAINTENANCE')==='1') {
      const locked=maintenance(req,path,{SOOHO_MAINTENANCE:'1',SOOHO_FULL:env('SOOHO_FULL'),
        STORE_GENERATION:env('STORE_GENERATION'),SOOHO_STORAGE:env('SOOHO_STORAGE')},CORS);
      if(locked)return locked;
    }
    if (env('SOOHO_FULL')==='1') {
      if (path!=='/capabilities' && !await gate(req,'request'))return fail(429,'잠시 뒤 다시 시도하세요');
      return await full(req,path,url);
    }
    if (path==='/capabilities')return json({full:false});
    if (req.headers.has('x-sooho-store'))return fail(409,'저장소 전환 전입니다');
    if (path === '/band/time' && req.method === 'GET') return json({ now: Date.now() });
    if (!env('VIEW_KEY') || !env('ADMIN_KEY')) return fail(503, '예비 서버 암호 설정 필요');
    if (path === '/check' && req.method === 'POST') {
      const body = await req.json().catch(() => null);
      const role = roleOf(typeof body?.key === 'string' ? body.key.slice(0, 256) : '');
      if (!await gate(req, role)) return fail(429, '암호 시도가 너무 많아요');
      if (!role) await wait(800);
      return json({ role });
    }
    const role = roleOf((req.headers.get('x-sooho-key') || '').slice(0, 256));
    if (!await gate(req, role)) return fail(429, '암호 시도가 너무 많아요');
    if (!role) return fail(401, '공유악보 암호를 확인해 주세요');
    if (req.method === 'GET' && path === '/list') return await list();
    if (req.method === 'GET' && path === '/band/wait') return await receive(req, url);
    if (req.method === 'POST' && path === '/band/send') return await send(req);
    const m = /^\/s\/([^/]+)$/.exec(path);
    if (req.method === 'GET' && m) return await getFile(m[1]);
    return fail(405, '예비 서버는 공유악보 읽기와 합주만 지원합니다');
  } catch (err) {
    // 서비스 키나 GitHub 오류 응답 본문을 사용자에게 내보내지 않음.
    console.error('sooho-backup: request failed');
    return fail(503, '예비 서버에 연결하지 못했어요');
  }
});
