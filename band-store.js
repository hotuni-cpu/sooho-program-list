/* 다른 밴드의 공유악보는 Backblaze 로 (2026-12-27 수호: 「다른 밴드가 올렸다면 백블레이즈로 모든 곡을 저장」, GitHub 에는 하나도 남기지 않기)
 * 「더노리 밴드」 옆에 새로 만든 맨 위 폴더가 다른 밴드다. 그 폴더와 안의 것은 번호가 b2b2b2 로 시작하고, 이 번호로 시작하는 파일은 공유악보 서버(GitHub) 대신
 * 멤버 문(worker/guest.js 의 /g/b)으로 간다. 읽기·올리기·지우기·목록이 모두 fetch 한 곳을 지나므로 화면 쪽은 번호만 맞게 지으면 된다. */
(function (root) {
  'use strict';
  const SOUND = 'https://sooho-sound.hotuni.workers.dev', DOOR = 'https://sooho-guest.hotuni.workers.dev/g/b', PRE = 'b2b2b2', KEEP = ['더노리 밴드', '🔒 관리자 전용'];
  const is = id => new RegExp('^(?:stm1-|fix-)?' + PRE).test(String(id || ''));
  // 24자리 번호나 해시를 그 곡이 있는 쪽의 번호로
  const name = (id, band) => band && !is(id) ? PRE + String(id).slice(0, 18) : id;
  const top = title => !KEEP.includes(String(title || '').trim());   // 맨 위에 새로 만드는 폴더가 다른 밴드인가
  const net = root.fetch.bind(root);
  root.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input || ''); if (url.indexOf(SOUND + '/') !== 0) return net(input, init);
    const path = url.slice(SOUND.length).split('?')[0], method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase(), m = /^\/s\/([^/]+)$/.exec(path);
    if (m && is(m[1])) return net(DOOR + '/' + m[1], typeof input === 'string' ? init : Object.assign({ method, headers: input.headers, signal: input.signal }, init));
    if (path !== '/list' || method !== 'GET') return net(input, init);
    // 목록은 둘을 합친다. 다른 밴드 쪽이 안 되면 우리 것만 보여 준다
    const more = net(DOOR, { cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined }).then(r => r.ok ? r.json() : null).catch(() => null), r = await net(input, init); if (!r.ok) return r;
    const copy = r.clone(), b = await more; if (!b || !b.items || !b.items.length) return r;
    try { const d = await copy.json(); d.items = d.items.concat(b.items).sort((x, y) => y.at - x.at); return new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); } catch (e) { return r; }
  };
  root.SoohoBand = { PRE, is, name, top };
})(window);
