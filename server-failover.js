/* Workers 장애 시 공유악보 읽기와 합주 신호만 Supabase로 자동 전환.
   R2, 모델, 업로드/삭제는 원래 서버에 남겨 두어 데이터가 갈라지지 않게 한다. */
(function (root) {
  'use strict';
  const PRIMARY = 'https://sooho-sound.hotuni.workers.dev';
  const raw = String(root.SOOHO_SUPABASE_BACKUP?.projectUrl || '').trim().replace(/\/$/, '');
  const backup = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(raw) ? raw + '/functions/v1/sooho-backup' : '';
  const nativeFetch = root.fetch.bind(root);
  let until = 0, band = false, bandBackup = false;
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
    if (useBackup && path !== '/check' && path !== '/band/time') headers.set('X-Sooho-Key', key());
    const target = requestURL(path, url, useBackup);
    const ac = new AbortController();
    const cancel = () => ac.abort(req.signal.reason);
    if (req.signal.aborted) cancel(); else req.signal.addEventListener('abort', cancel, { once: true });
    // 긴 합주 대기와 음원 다운로드는 응답 헤더가 올 때까지 시간을 넉넉히 준다.
    const timer = setTimeout(() => ac.abort(), path === '/band/wait' ? 22000 : path.startsWith('/s/') || path === '/list' ? 20000 : 6500);
    try {
      return await nativeFetch(target, {
        method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : await req.clone().arrayBuffer(),
        signal: ac.signal, cache: 'no-store', credentials: 'omit', redirect: 'follow'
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
  root.fetch = async function (input, init) {
    let url; try { url = new URL(input instanceof Request ? input.url : String(input), root.location.href); } catch (_) { return nativeFetch(input, init); }
    const method = String(init?.method || (input instanceof Request && input.method) || 'GET').toUpperCase();
    if (url.origin !== PRIMARY || !eligible(url.pathname, method)) return nativeFetch(input, init);
    const req = new Request(input, init), path = url.pathname;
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
})(window);
