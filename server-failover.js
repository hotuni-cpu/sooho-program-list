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
    if (band) bandBackup = true;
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
        signal: ac.signal, cache: 'no-store', credentials: 'omit', redirect: full ? 'error' : 'follow'
      });
    } finally {
      clearTimeout(timer);
      // signal remains linked while response body is streaming; the once listener is released on abort.
    }
  }
  // 예비 서버는 평소에 한 번도 부르지 않는다 (2026-12-19 수호: 「평소엔 아껴 둬, 주 서버가 다 됐을 때 급하게 합주」).
  // 전에는 합주 중 두 통로를 같이 들었다(예비 쪽도 기기당 하루 수천 번). 지금은 주 서버가 막혀 넘어가는 순간에만
  // 주 서버 쪽 기기들에게 「예비로 옮겼어」를 한 번 알리고(notifyPrimary), 받은 기기는 스스로 예비로 넘어온다(noteFailure).
  function notifyPrimary(msg) {
    if (!backup || !msg || typeof msg.id !== 'string') return;
    try { nativeFetch(PRIMARY + '/band/send', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(msg), cache: 'no-store', credentials: 'omit' }).catch(() => {}); } catch (_) { /* 무시 */ }
  }
  root.SoohoFailover = {
    configured: () => !!backup,
    active: () => usingBackup('/list') || bandBackup,
    bandActive: () => usingBackup('/band/time'),
    beginBand() { band = true; bandBackup = usingBackup('/list'); },
    endBand() { band = false; bandBackup = false; },
    notifyPrimary,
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
  // 파일 하나가 늦거나 실패했다고 서버 전체를 옮기지 않는다 (2026-12-26 20:18: 악보 정보 하나가 20초 걸려
  // 멀쩡한 주 서버를 두고 예비로 넘어갔고, 예비가 암호 없는 요청을 틀린 암호로 세어 수호의 암호까지 막았다).
  async function primaryAlive(signal) {
    const ac = new AbortController(), abort = () => ac.abort();
    if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 4000);
    try { return (await nativeFetch(PRIMARY + '/band/time', { signal: ac.signal, credentials: 'omit', cache: 'no-store' })).ok; }
    catch (_) { return false; }
    finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
  }
  // 잘못 넘어갔어도 되게 (2026-12-26 20:20 수호: 「예비서버가 잘못넘어가도 되야지」): 예비가 거절하거나 고장이면 주 서버로 되돌린다.
  const refused = r => r.status === 401 || r.status === 403 || unhealthy(r);
  async function viaBackup(req, url, method, path) {
    let reply, err;
    try {
      reply = await fetchOne(req, url, method, path, true);
      if (!refused(reply) && (path !== '/check' || (await reply.clone().json()).role)) return reply;
    } catch (e) { if (req.signal.aborted) throw e; err = e; }
    try {
      const main = await fetchOne(req, url, method, path, false);
      if (!refused(main)) { until = 0; bandBackup = false; return main; }
    } catch (e) { if (req.signal.aborted) throw e; }
    if (reply) return reply;
    throw err;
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
    // 암호가 없는 기기의 악보 요청은 예비 서버가 받지 않고 틀린 암호로 세므로 보내지 않는다.
    const canBackup = path === '/check' || isBand(path) || !!key() || req.headers.has('Authorization');
    if (usingBackup(path) && canBackup) {
      if (isBand(path) && band) bandBackup = true;
      return viaBackup(req, url, method, path);
    }
    let first;
    try {
      first = await fetchOne(req, url, method, path, false);
      if (!unhealthy(first)) return first; // 401/403/404 및 정상 암호 실패는 예비 서버로 보내지 않음
    } catch (e) { if (req.signal.aborted) throw e; }
    if (!isBand(path) && first?.status !== 429 && await primaryAlive(req.signal)) return fetchOne(req, url, method, path, false);
    if (req.signal.aborted) throw req.signal.reason;
    if (!canBackup) { if (first) return first; throw new TypeError('공유 서버에 접속하지 못했어요'); }
    fail(path);
    try {
      const second = await fetchOne(req, url, method, path, true);
      return first && refused(second) ? first : second;
    }
    catch (e) { if (first && !req.signal.aborted) return first; throw e; }
  };
})(typeof window === 'undefined' ? globalThis : window);
