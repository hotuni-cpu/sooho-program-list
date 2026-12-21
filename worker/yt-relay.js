// 12번 유튜브 다운로더(폰·아이폰 겸용) 중계 — 2026-12-22 05:56 수호 「12번은 겸용으로 만들어줘 아이폰 안드로이드」
// 폰이 주소를 맡기면(관리자 암호) 집 PC 도우미(sooho-dl.py)가 가져가 yt-dlp 로 받고, 파일을 여기(R2)에 잠깐 올린다. 폰은 그 파일을 내려받는다.
// 이 서버는 유튜브에 직접 가지 않는다(서버 주소는 유튜브가 받아 주지 않음 — 12-22 Render 시험 3번 실패).
//   폰(관리자 암호, 깃허브 화면에서만):  POST /yt/job · /yt/status · /yt/cancel · /yt/pair
//   PC 도우미(짝지은 열쇠, X-Yt-Worker): POST /yt/claim · /yt/progress · /yt/finish,  PUT /yt/part/<id>/<n>
//   파일 받기(작업마다 한 번 만든 긴 주소): GET /yt/file/<id>/<받기 열쇠>
// 암호·열쇠는 저장하지 않는다. PC 열쇠는 SHA-256 값만 R2 에 둔다. 파일은 6시간 뒤 다음 요청 때 지운다.
const ROOT = 'yt-relay/v1/', QUEUE = ROOT + 'queue.json', PAIR = ROOT + 'worker.json', FILES = ROOT + 'files/';
const ORIGIN = 'https://hotuni-cpu.github.io';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HEX64 = /^[a-f0-9]{64}$/;
const KEEP_MS = 6 * 3600e3, WAIT_MS = 30 * 60e3, WORK_MS = 60 * 60e3;
const PART_MAX = 48 * 1024 * 1024, PARTS_MAX = 60;          // 한 조각 48MB · 최대 60조각(약 2.8GB)
const active = j => ['waiting', 'claimed'].includes(j.state) && j.expires > Date.now();
const stateOf = j => active(j) || !['waiting', 'claimed'].includes(j.state) ? j.state : 'expired';
const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

// 유튜브 주소만 받는다. 영상 번호만 남겨 다시 만든다.
export function videoId(input) {
  let u; try { u = new URL(String(input).trim()); } catch { return ''; }
  const host = u.hostname.toLowerCase(), parts = u.pathname.split('/').filter(Boolean);
  let id = '';
  if (host === 'youtu.be' && parts.length === 1) id = parts[0];
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else if (parts.length === 2 && ['shorts', 'live', 'embed'].includes(parts[0])) id = parts[1];
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
}
const forPhone = j => ({ id: j.id, state: stateOf(j), kind: j.kind, pct: j.pct || 0, step: j.step || '', name: j.name || '',
  size: j.size || 0, problem: j.problem || '', file: j.state === 'done' ? '/yt/file/' + j.id + '/' + j.dl : '' });

async function change(store, fn) {
  for (let n = 0; n < 5; n++) {
    const old = await store.get(QUEUE), jobs = old ? await old.json() : [];
    const out = await fn(jobs);
    if (out.keep) return out.reply;
    const saved = await store.put(QUEUE, JSON.stringify(jobs.slice(0, 24)), { onlyIf: old ? { etagMatches: old.etag } : { etagDoesNotMatch: '*' } });
    if (saved) return out.reply;
  }
  return null;
}
async function wipe(store, id) {
  for (;;) {
    const list = await store.list({ prefix: FILES + id + '/' });
    if (!list.objects.length) return;
    await store.delete(list.objects.map(o => o.key));
    if (!list.truncated) return;
  }
}
// 끝난 지 6시간 지난 파일과, 끝내지 못한 작업의 조각을 지운다.
async function sweep(store, jobs) {
  const now = Date.now();
  for (const j of jobs) {
    if (j.swept) continue;
    const dead = (j.state === 'done' && now - (j.at || 0) > KEEP_MS) || ['failed', 'cancelled'].includes(j.state) ||
      (['waiting', 'claimed'].includes(j.state) && j.expires <= now);
    if (!dead) continue;
    await wipe(store, j.id); j.swept = true;
    if (j.state === 'done') { j.state = 'gone'; delete j.dl; }
  }
}

export async function ytRelay(request, env, cors, ctx) {
  const url = new URL(request.url), path = url.pathname, store = env.MODELS;
  const reply = (data, status = 200) => Response.json(data, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': cors['Access-Control-Allow-Headers'] + ', X-Yt-Worker' } });
  if (!store || env.SOOHO_FROZEN === '1' || env.SOOHO_MAINTENANCE === '1' || env.SOOHO_STORAGE === 'supabase') return reply({}, 503);

  // ── 파일 받기: 작업마다 만든 긴 주소가 곧 허락이다(폰 브라우저의 내려받기는 머리말을 못 붙임)
  const fm = /^\/yt\/file\/([a-f0-9-]{36})\/([a-f0-9]{48})$/.exec(path);
  if (fm) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return reply({}, 405);
    const old = await store.get(QUEUE), jobs = old ? await old.json() : [];
    const j = jobs.find(x => x.id === fm[1]);
    if (!j || j.state !== 'done' || j.dl !== fm[2] || Date.now() - j.at > KEEP_MS) return reply({}, 404);
    const head = { ...cors, 'Cache-Control': 'no-store', 'Content-Type': j.kind === 'mp3' ? 'audio/mpeg' : 'video/mp4',
      'Content-Length': String(j.size), 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': "attachment; filename=\"" + (j.kind === 'mp3' ? 'audio.mp3' : 'video.mp4') + "\"; filename*=UTF-8''" + encodeURIComponent(j.name) };
    if (request.method === 'HEAD') return new Response(null, { headers: head });
    if (j.parts === 1) {
      const one = await store.get(FILES + j.id + '/0');
      return one ? new Response(one.body, { headers: head }) : reply({}, 404);
    }
    const pipe = new FixedLengthStream(j.size);
    const feed = (async () => {
      try {
        for (let n = 0; n < j.parts; n++) {
          const part = await store.get(FILES + j.id + '/' + n);
          if (!part) throw new Error('missing part');
          await part.body.pipeTo(pipe.writable, { preventClose: true });
        }
        await pipe.writable.close();
      } catch (e) { try { await pipe.writable.abort(e); } catch { /* 이미 닫힘 */ } }
    })();
    if (ctx && ctx.waitUntil) ctx.waitUntil(feed);
    return new Response(pipe.readable, { headers: head });
  }

  // ── PC 도우미: 짝지은 열쇠로만
  const worker = async () => {
    const token = request.headers.get('x-yt-worker') || '';
    if (!/^[A-Za-z0-9_-]{40,80}$/.test(token)) return false;
    const pair = await store.get(PAIR); if (!pair) return false;
    return (await pair.json()).hash === await sha(token);
  };
  const pm = /^\/yt\/part\/([a-f0-9-]{36})\/(\d{1,2})$/.exec(path);
  if (pm) {
    if (request.method !== 'PUT') return reply({}, 405);
    if (!await worker()) return reply({}, 401);
    const n = Number(pm[2]), size = Number(request.headers.get('content-length'));
    if (!UUID.test(pm[1]) || n >= PARTS_MAX || !(size > 0) || size > PART_MAX) return reply({}, 413);
    const claim = request.headers.get('x-yt-claim') || '';
    const old = await store.get(QUEUE), jobs = old ? await old.json() : [];
    const j = jobs.find(x => x.id === pm[1]);
    if (!j || j.state !== 'claimed' || j.claim !== claim || j.expires <= Date.now()) return reply({}, 409);
    await store.put(FILES + j.id + '/' + n, request.body);
    return reply({ ok: true });
  }
  if (request.method !== 'POST') return reply({}, 405);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({}, 415);
  if (Number(request.headers.get('content-length')) > 8000) return reply({}, 413);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return reply({}, 400);

  if (['/yt/claim', '/yt/progress', '/yt/finish'].includes(path)) {
    if (!await worker()) return reply({}, 401);
    const claim = body.claim;
    if (!UUID.test(claim || '')) return reply({}, 400);
    const out = await change(store, async jobs => {
      if (path === '/yt/claim') {
        await sweep(store, jobs);
        const mine = jobs.find(j => j.claim === claim && j.state === 'claimed' && j.expires > Date.now());
        const next = mine || jobs.slice().reverse().find(j => j.state === 'waiting' && j.expires > Date.now());
        if (!next) return { reply: { job: null } };
        if (!mine) { next.state = 'claimed'; next.claim = claim; next.expires = Date.now() + WORK_MS; next.step = 'pc'; }
        return { reply: { job: { id: next.id, video: next.video, kind: next.kind, height: next.height } } };
      }
      const j = jobs.find(x => x.id === body.id);
      if (!j || j.claim !== claim) return { keep: true, reply: { job: null } };
      if (j.state !== 'claimed') return { keep: true, reply: { job: { id: j.id, state: stateOf(j) } } };   // 폰에서 취소했으면 PC 가 멈춘다
      if (path === '/yt/progress') {
        j.pct = Math.max(0, Math.min(100, Math.round(Number(body.pct) || 0)));
        j.step = ['pc', 'up'].includes(body.step) ? body.step : 'pc';
        j.expires = Date.now() + WORK_MS;
        return { reply: { job: { id: j.id, state: 'claimed' } } };
      }
      if (body.state === 'done') {
        const parts = Number(body.parts), size = Number(body.size), name = String(body.name || '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, ' ').trim().slice(0, 180);
        if (!Number.isInteger(parts) || parts < 1 || parts > PARTS_MAX || !(size > 0) || !name) return { keep: true, reply: null };
        let total = 0;
        for (let n = 0; n < parts; n++) { const h = await store.head(FILES + j.id + '/' + n); if (!h) return { keep: true, reply: null }; total += h.size; }
        if (total !== size) return { keep: true, reply: null };
        const key = new Uint8Array(24); crypto.getRandomValues(key);
        Object.assign(j, { state: 'done', parts, size, name, dl: hex(key), at: Date.now(), pct: 100, step: '' });
      } else {
        j.state = 'failed'; j.at = Date.now();
        j.problem = ['engine', 'login', 'too-big', 'upload', 'no-tool'].includes(body.problem) ? body.problem : 'engine';
      }
      delete j.claim;
      return { reply: { job: { id: j.id, state: j.state } } };
    });
    return out ? reply(out) : reply({}, 409);
  }

  // ── 폰: 깃허브 화면 + 관리자 암호
  if (request.headers.get('origin') !== ORIGIN) return reply({}, 403);
  if (!env.ADMIN_KEY || env.ADMIN_KEY === env.VIEW_KEY || body.key !== env.ADMIN_KEY) {
    await new Promise(r => setTimeout(r, 800));
    return reply({}, 403);
  }
  if (path === '/yt/pair') {            // PC 화면(10번)이 도우미 열쇠의 SHA-256 을 알려 준다
    if (!HEX64.test(body.hash || '')) return reply({}, 400);
    await store.put(PAIR, JSON.stringify({ hash: body.hash, at: Date.now() }));
    return reply({ paired: true });
  }
  if (path === '/yt/access') {
    const pair = await store.get(PAIR);
    return reply({ admin: true, paired: !!pair });
  }
  if (!UUID.test(body.id || '')) return reply({}, 400);
  const out = await change(store, async jobs => {
    const j = jobs.find(x => x.id === body.id);
    if (path === '/yt/status') return { keep: true, reply: { job: j ? forPhone(j) : null } };
    if (path === '/yt/cancel') {
      if (!j || !active(j)) return { keep: true, reply: { job: j ? forPhone(j) : null } };
      j.state = 'cancelled'; j.at = Date.now();   // claim 은 남긴다 — PC 가 다음 진행 보고 때 취소를 알아채게
      return { reply: { job: forPhone(j) } };
    }
    if (path !== '/yt/job') return { keep: true, reply: null };
    if (j) return { keep: true, reply: { job: forPhone(j) } };
    const video = videoId(body.url), kind = body.kind === 'mp3' ? 'mp3' : body.kind === 'mp4' ? 'mp4' : '';
    const height = [360, 480, 720, 1080].includes(body.height) ? body.height : 720;
    if (!video || !kind) return { keep: true, reply: null };
    await sweep(store, jobs);
    if (jobs.filter(active).length >= 5) return { keep: true, reply: { job: null, busy: true } };
    const fresh = { id: body.id, video, kind, height, state: 'waiting', expires: Date.now() + WAIT_MS, made: Date.now() };
    jobs.unshift(fresh);
    return { reply: { job: forPhone(fresh) } };
  });
  return out ? reply(out) : reply({}, out === null ? 400 : 409);
}
