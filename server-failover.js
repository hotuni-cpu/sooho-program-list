/* 공유 읽기 및 합주는 기존 방식 유지. 전체 전환은 서버와 동일한 generation 설정 시 활성화. */
(function (root) {
  'use strict';
  const PRIMARY = 'https://sooho-sound.hotuni.workers.dev';
  const raw = String(root.SOOHO_SUPABASE_BACKUP?.projectUrl || '').trim().replace(/\/$/, '');
  const backup = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(raw) ? raw + '/functions/v1/sooho-backup' : '';
  const nativeFetch = root.fetch.bind(root);
  const generation=String(root.SOOHO_SUPABASE_BACKUP?.generation||'');
  const full=!!backup && /^[a-zA-Z0-9_-]{12,80}$/.test(generation);
  let until = 0, band = false, bandBackup = false;
  let bridge = null, blockedKey = '', blockedUntil = 0;
  const study = (p,m) => (m==='POST'&&p==='/study/import') ||
    (m==='GET'&&/^\/study\/(?:owner|candidate|review|verdict|study)(?:\/[a-f0-9]{64})?$/.test(p)) ||
    (m==='PUT'&&/^\/study\/(?:owner|candidate|review|verdict)\/[a-f0-9]{64}$/.test(p));
  const extended = (p,m) => full && (
    (root.SOOHO_SUPABASE_BACKUP?.storage==='r2'&&study(p,m)) ||
    (['GET','PUT','DELETE'].includes(m) && /^\/(?:learn|r2\/(?:music-(?:score|work|notice|learn)|secret))(?:\/[^/]+)?$/.test(p)) ||
    (['PUT','DELETE','HEAD'].includes(m) && /^\/s\/[a-z0-9.-]+$/.test(p)) ||
    (['HEAD','GET'].includes(m) && /^\/m\/[a-z0-9.-]+$/.test(p)) ||
    (m==='GET' && (/^\/homr\/0\.6\.3\/[a-z0-9.-]+$/.test(p)||p==='/gpt/status')) ||
    (m==='POST' && ['/pair','/claim','/join','/gpt/review','/mcp'].includes(p)));
  const eligible = (path, method) => (method === 'GET' && (/^\/s\/[a-z0-9.-]+$/.test(path) || path === '/list' || path === '/band/time' || path === '/band/wait')) ||
    (method === 'POST' && (path === '/check' || path === '/band/send'));
  const unhealthy = r => r.status === 408 || r.status === 429 || r.status >= 500;
  const isBand = path => path.startsWith('/band/');
  function usingBackup(path) { return !!backup && ((isBand(path) && bandBackup) || Date.now() < until); }
  function fail(path) {
    const changed = !usingBackup(path) || (band && !bandBackup);
    until = Date.now() + 60000;
    if (band) { bandBackup = true; stopBridge(); }
    if (changed) root.dispatchEvent(new CustomEvent('sooho:server', { detail: { server: 'supabase' } }));
  }
  function key() { try { return root.localStorage.getItem('sooho.shKey') || ''; } catch (_) { return ''; } }
  function requestURL(path, url, useBackup) {
    const query = new URLSearchParams(url.search);
    if (path === '/band/wait') {
      const since = query.get('since') || '';
      if (useBackup ? !since.startsWith('sb:') : since.startsWith('sb:')) query.delete('since');
    }
    const q = query.toString();
    return (useBackup ? backup : PRIMARY) + path + (q ? '?' + q : '');
  }
  async function fetchOne(req, url, method, path, useBackup) {
    const headers = new Headers(req.headers);
    if (full && !isBand(path)) headers.set('X-Sooho-Store',generation);
    if ((useBackup||full) && !path.startsWith('/study/') && path !== '/check' && path !== '/band/time' &&
        !path.startsWith('/gpt/') && !path.startsWith('/homr/') && !path.startsWith('/m/')) {
      const k=key(); if(k) headers.set('X-Sooho-Key',k);
    }
    if (useBackup && full && headers.has('Authorization')) {
      const value=headers.get('Authorization');
      if(/^Bearer .+/.test(value))headers.set('X-Sooho-Auth',value.slice(7));
      headers.delete('Authorization');
    }
    const target = requestURL(path, url, useBackup);
    const ac = new AbortController();
    const cancel = () => ac.abort(req.signal.reason);
    if (req.signal.aborted) cancel(); else req.signal.addEventListener('abort', cancel, { once: true });
    // 긴 합주 대기와 음원 다운로드는 응답 헤더가 올 때까지 시간을 넉넉히 준다.
    const timer = setTimeout(() => ac.abort(), full && (method==='PUT'||path.startsWith('/homr/')||path.startsWith('/m/')||path.startsWith('/r2/')||path==='/mcp') ? 240000 : path==='/gpt/review'?55000 : path === '/band/wait' ? 22000 : path.startsWith('/s/') || path === '/list' ? 20000 : 6500);
    try {
      return await nativeFetch(target, {
        method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : await req.clone().arrayBuffer(),
        signal: ac.signal, cache: 'no-store', credentials: 'omit', redirect: 'error'
      });
    } finally {
      clearTimeout(timer);
      // signal remains linked while response body is streaming; the once listener is released on abort.
    }
  }
  // 합주 모드에서만 예비 통로도 듣는다. 서로 다른 서버에 닿는 기기끼리 같은 신호 ID로 통신.
  // 평소 공유악보 읽기 및 쓰기 경로는 그대로. 테스트용 WebSocket 지정 시 뷰어가 호출하지 않는다.
  const bridgeKinds = new Set(['go', 'sync', 'open', 'pos', 'have', 'bye']);
  function stopBridge() {
    const run = bridge; bridge = null;
    if (run) run.ac.abort();
  }
  function blocked(k) { return !!k && k === blockedKey && Date.now() < blockedUntil; }
  function bridgeBad(k, status) {
    if (status === 401 || status === 403 || status === 429) {
      blockedKey = k;
      blockedUntil = Date.now() + 60000;
    }
  }
  function bridgeFetch(path, method, body, signal, k) {
    // 이 경로는 명시적으로 예비 서버 주소로 요청하며 원래 fetch 가로채기를 타지 않는다.
    const headers = { 'X-Sooho-Key': k };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const req = new Request(PRIMARY + path, { method, headers, body, signal });
    return fetchOne(req, new URL(req.url), method, new URL(req.url).pathname, true);
  }
  function delay(ms, signal) {
    return new Promise(resolve => {
      if (signal.aborted) return resolve();
      const done = () => { clearTimeout(t); signal.removeEventListener('abort', done); resolve(); };
      const t = setTimeout(done, ms); signal.addEventListener('abort', done, { once: true });
    });
  }
  function startBridge(onMessage) {
    if (!backup || !band || usingBackup('/band/time') || bridge || typeof onMessage !== 'function') return;
    const run = bridge = { ac: new AbortController(), since: '', fails: 0 };
    const signal = run.ac.signal;
    (async () => {
      while (bridge === run && band && !usingBackup('/band/time')) {
        const k = key();
        if (!k || blocked(k)) { await delay(5000, signal); continue; }
        try {
          const r = await bridgeFetch('/band/wait?since=' + encodeURIComponent(run.since), 'GET', undefined, signal, k);
          if (!r.ok) { bridgeBad(k, r.status); throw new Error('backup relay ' + r.status); }
          const j = await r.json();
          if (bridge !== run || signal.aborted || usingBackup('/band/time')) break;
          if (typeof j.last === 'string') run.since = j.last;
          run.fails = 0;
          for (const msg of Array.isArray(j.msgs) ? j.msgs : []) {
            if (msg && bridgeKinds.has(msg.t) && typeof msg.id === 'string') onMessage(msg);
          }
          if (!j.msgs?.length) await delay(250, signal);
        } catch (_) {
          if (signal.aborted) break;
          await delay(Math.min(15000, 1000 * ++run.fails), signal);
        }
      }
      if (bridge === run) bridge = null;
    })();
  }
  function sendBridge(msg) {
    const run = bridge, k = key();
    if (!run || !band || usingBackup('/band/time') || !k || blocked(k) || !msg || !bridgeKinds.has(msg.t) || typeof msg.id !== 'string') return;
    // 기존 시작 신호의 재전송은 기본 통로에도 계속 보낸다. 예비 통로도 실패시 재시도할 수 있도록 ID 중복 전송은 수신측에서 걸러 낸다.
    bridgeFetch('/band/send', 'POST', JSON.stringify(msg), run.ac.signal, k).then(r => { if (!r.ok) bridgeBad(k, r.status); }).catch(() => {});
  }
  root.SoohoFailover = {
    configured: () => !!backup,
    active: () => usingBackup('/list') || bandBackup,
    bandActive: () => usingBackup('/band/time'),
    beginBand() { stopBridge(); band = true; bandBackup = usingBackup('/list'); },
    endBand() { stopBridge(); band = false; bandBackup = false; },
    startBridge, sendBridge,
    // Only after the primary server's own health check has failed.
    noteFailure() { if (backup) fail('/band/time'); }
  };
  if (!backup) return;
  // Probe before mutations. A missing reply may mean an upload, QR consumption or billable review already ran.
  // Never replay that mutation blindly. Only retry reads or the existing ID-based band transport.
  async function probe(useBackup,signal) {
    const ac=new AbortController(),abort=()=>ac.abort();
    if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,5500);
    try{
      const res=await nativeFetch((useBackup?backup:PRIMARY)+'/capabilities',{signal:ac.signal,credentials:'omit',cache:'no-store',redirect:'error'});
      if(res.status===423)return 'locked';
      if(unhealthy(res))return 'offline';
      if(!res.ok)return 'mismatch';
      const info=await res.json();
      return info.full===true && info.generation===generation?'ready':'mismatch';
    }catch(e){if(signal.aborted)throw e;return 'offline';}
    finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
  }
  root.fetch = async function (input, init) {
    let url; try { url = new URL(input instanceof Request ? input.url : String(input), root.location.href); } catch (_) { return nativeFetch(input, init); }
    const method = String(init?.method || (input instanceof Request && input.method) || 'GET').toUpperCase();
    if (url.origin !== PRIMARY || (!eligible(url.pathname, method)&&!extended(url.pathname,method))) return nativeFetch(input, init);
    const req = new Request(input, init), path = url.pathname;
    if(full && !['GET','HEAD'].includes(method) && path!=='/check' && !isBand(path)){
      let useBackup=usingBackup(path);
      let state=await probe(useBackup,req.signal);
      if(state==='offline'&&!useBackup){fail(path);useBackup=true;state=await probe(true,req.signal);}
      if(state==='locked')return new Response('서버 점검 중입니다. 저장을 잠시 멈춰 주세요.',{status:423});
      if(state!=='ready')return new Response('저장소 연결 및 버전을 확인하세요',{status:state==='offline'?503:409});
      try{
        const response=await fetchOne(req,url,method,path,useBackup);
        if(!useBackup&&unhealthy(response))fail(path);
        return response;
      }catch(e){if(!useBackup&&!req.signal.aborted)fail(path);throw e;}
    }
    if (usingBackup(path)) {
      if (isBand(path) && band) bandBackup = true;
      return fetchOne(req, url, method, path, true);
    }
    let first;
    try {
      first = await fetchOne(req, url, method, path, false);
      if (!unhealthy(first)) return first; // 401/403/404 및 정상 암호 실패는 예비 서버로 보내지 않음
    } catch (e) { if (req.signal.aborted) throw e; }
    fail(path);
    try { return await fetchOne(req, url, method, path, true); }
    catch (e) { if (first && !req.signal.aborted) return first; throw e; }
  };
})(typeof window === 'undefined' ? globalThis : window);
