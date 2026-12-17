/* 수호의 R2 저장소 — 클로드 db 와 같은 모양으로 쓰는 깃허브 버전용 저장소 (2026-12-16 수호: 「gpt가 작업을 이어 할수 있게 클로드 모드에 있는 모든 정보를 r2에」「지금시작해」)
 *
 * 클로드 버전은 클로드 db(window.claude.use('db'))에 기록을 둔다. 깃허브 버전(클로드 밖)에서는 그 db 가 없어서,
 * 수호 기기(공유 서버 관리자 암호가 있는 기기)는 이 파일이 같은 모양의 저장소를 R2 에 흉내 낸다:
 *   db.collection('a').doc('b').get()/set()/update()/delete(), collection('a').get()/where()/orderBy()/limit()/add()/onSnapshot()
 * 문서 하나 = R2 파일 하나: 공유 서버 /r2/<폴더>/<경로를 __ 로 이은 이름>.json
 *   폴더: music-learn(학습 기록) · music-notice(알림 기록) · music-work(설정·작업 이어 하기·그 밖) — 「SoohoR2.dirOf」
 * 사용자 번호(user.id)는 클로드 버전의 번호를 그대로 쓴다(옮길 때 music-work/owner.json 에 적어 둠) — 그래야 data/users/<번호>/… 경로가 같다.
 * 암호가 없는 기기(다른 회원)는 null — 지금처럼 각자 기기에 둔다.
 */
(function (root) {
  'use strict';
  var HOST = 'https://sooho-sound.hotuni.workers.dev';
  var LEARN = ['confirmed', 'comparison', 'syncOk', 'sttLog', 'sttPut', 'sttFix', 'vox', 'aiRead', 'engineRules', 'engineLearn', 'teach', 'teachAI', 'teachRaw', 'fitCal', 'fitLog', 'fitFix', 'fitApply', 'fitRedo',
    'dbeat', 'stemLog', 'auxLog', 'lyReview', 'sugLog', 'homrLog', 'recLog', 'fixes', 'shapes', 'styles', 'state',
    'log', 'jank', 'dbg'];   // 진단 기록도 music-learn (12-16 10:40 수호: 「뮤직-런 에 옮기자」)
  var NOTICE = ['notes'];
  function dirOf(path) { var c = String(path || '').split('/')[0]; return c === 'secret' ? 'secret' : LEARN.indexOf(c) >= 0 ? 'music-learn' : NOTICE.indexOf(c) >= 0 ? 'music-notice' : 'music-work'; }   // secret = 비밀번호 폴더 (12-16 수호)
  // 이름에 쓸 수 없는 글자는 (16진수) 로 — 서버 이름 규칙 [A-Za-z0-9가-힣_.()-]
  function esc(seg) { return String(seg).replace(/[^A-Za-z0-9가-힣_.-]/g, function (ch) { return '(' + ch.charCodeAt(0).toString(16) + ')'; }); }
  function unesc(s) { return String(s).replace(/\(([0-9a-f]{1,5})\)/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  function nameOf(path) { return String(path).split('/').filter(Boolean).map(esc).join('__') + '.json'; }
  function key() { try { return String(localStorage.getItem('sooho.shKey') || localStorage.getItem('gpv.soundKey') || '').trim(); } catch (e) { return ''; } }
  function req(method, dir, name, body, q) {
    var h = {}; var k = key(); if (k) h.Authorization = 'Bearer ' + k; if (body != null) h['Content-Type'] = 'application/json';
    return fetch(HOST + '/r2/' + dir + (name ? '/' + encodeURIComponent(name) : '') + (q || ''), { method: method, headers: h, body: body == null ? undefined : JSON.stringify(body), cache: 'no-store' });
  }
  // 이 화면에서 쓰거나 지우면 보고 있는 목록(onSnapshot)을 바로 다시 읽음 — 30초를 기다리지 않게
  var watchers = [], bumpT = 0;
  function bump() { clearTimeout(bumpT); bumpT = setTimeout(function () { watchers.slice().forEach(function (f) { try { f(); } catch (e) { /* 무시 */ } }); }, 300); }
  function getDoc(path) {
    return req('GET', dirOf(path), nameOf(path)).then(function (r) { if (r.status === 404) return null; if (!r.ok) throw new Error('R2 읽기 ' + r.status); return r.json(); });
  }
  function snapDoc(path, data) {
    var id = String(path).split('/').filter(Boolean).pop();
    return { id: id, exists: data != null, ref: docRef(path), data: function () { return data == null ? undefined : JSON.parse(JSON.stringify(data)); } };
  }
  function docRef(path) {
    return {
      id: String(path).split('/').filter(Boolean).pop(), path: path,
      get: function () { return getDoc(path).then(function (d) { return snapDoc(path, d); }); },
      set: function (data, opt) {
        var go = function (d) { return req('PUT', dirOf(path), nameOf(path), d).then(function (r) { if (!r.ok) throw new Error('R2 쓰기 ' + r.status); bump(); }); };
        if (opt && opt.merge) return getDoc(path).catch(function () { return null; }).then(function (old) { return go(Object.assign({}, old || {}, data)); });
        return go(data);
      },
      update: function (data) { return getDoc(path).then(function (old) { if (old == null) throw new Error('없는 기록'); return req('PUT', dirOf(path), nameOf(path), Object.assign({}, old, data)); }).then(function (r) { if (!r.ok) throw new Error('R2 쓰기 ' + r.status); }); },
      delete: function () { return req('DELETE', dirOf(path), nameOf(path)).then(function () { bump(); }); },
      collection: function (sub) { return colRef(path + '/' + sub); }
    };
  }
  function listAll(dir, prefix) {
    var out = [];
    var page = function (c) { return req('GET', dir, '', null, '?p=' + encodeURIComponent(prefix) + (c ? '&c=' + encodeURIComponent(c) : '')).then(function (r) { if (!r.ok) throw new Error('R2 목록 ' + r.status); return r.json(); })
      .then(function (j) { out = out.concat(j.items || []); return j.cursor ? page(j.cursor) : out; }); };
    return page('');
  }
  function colRef(path, q) {
    q = q || { where: [], order: null, limit: 0 };
    var more = function (k) { var n = { where: q.where.slice(), order: q.order, limit: q.limit }; k(n); return colRef(path, n); };
    var getAll = function () {
      var dir = dirOf(path), pre = String(path).split('/').filter(Boolean).map(esc).join('__') + '__';
      return listAll(dir, pre).then(function (items) {
        var mine = items.filter(function (it) { var rest = it.name.slice(pre.length).replace(/\.json$/, ''); return rest && rest.indexOf('__') < 0; });
        var docs = [], i = 0;
        var next = function () { if (i >= mine.length) return Promise.resolve(); var it = mine[i++], id = unesc(it.name.slice(pre.length).replace(/\.json$/, ''));
          return req('GET', dir, it.name).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) { if (d != null) docs.push(snapDoc(path + '/' + id, d)); return next(); }); };
        return Promise.all([next(), next(), next(), next()]).then(function () {   // 한 번에 4개씩 (저사양)
          var ok = function (d) { var v = d.data(); return q.where.every(function (w) { var x = v ? v[w[0]] : undefined; return w[1] === '==' ? x === w[2] : w[1] === '!=' ? x !== w[2] : w[1] === '>' ? x > w[2] : w[1] === '>=' ? x >= w[2] : w[1] === '<' ? x < w[2] : w[1] === '<=' ? x <= w[2] : w[1] === 'in' ? (w[2] || []).indexOf(x) >= 0 : true; }); };
          var list = docs.filter(ok);
          if (q.order) list.sort(function (a, b) { var x = a.data()[q.order[0]], y = b.data()[q.order[0]]; var c = x < y ? -1 : x > y ? 1 : 0; return q.order[1] === 'desc' ? -c : c; });
          if (q.limit) list = list.slice(0, q.limit);
          return { docs: list, size: list.length, empty: !list.length, forEach: function (f) { list.forEach(f); }, docChanges: function () { return list.map(function (d) { return { type: 'added', doc: d }; }); } };
        });
      });
    };
    return {
      path: path,
      doc: function (id) { return docRef(path + '/' + (id || Date.now().toString(36) + Math.random().toString(36).slice(2, 8))); },
      add: function (data) { var d = docRef(path + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)); return d.set(data).then(function () { return d; }); },
      where: function (f, op, v) { return more(function (n) { n.where.push([f, op, v]); }); },
      orderBy: function (f, dir) { return more(function (n) { n.order = [f, dir || 'asc']; }); },
      limit: function (k) { return more(function (n) { n.limit = k; }); },
      get: getAll,
      // 바뀐 것 알림: 30초마다 다시 읽음(저사양 — 클로드 db 처럼 바로 오지는 않음)
      onSnapshot: function (cb, err) {
        var on = true, last = '', t = 0, issued = 0, applied = 0;
        // 연달아 저장하면 먼저 요청한 목록이 새 목록 뒤에 올 수 있다. 구독별로 응답 순서를 확인한다.
        var tick = function () {
          if (!on) return;
          clearTimeout(t);
          var request = ++issued;
          getAll().then(function (s) {
            if (!on || request < applied) return;
            applied = request;
            var k = JSON.stringify(s.docs.map(function (d) { return [d.id, d.data()]; }));
            if (k !== last) { last = k; cb(s); }
          }).catch(function (e) {
            if (on && request === issued && err) err(e);
          }).then(function () {
            if (on && request === issued) t = setTimeout(tick, 30000);
          });
        };
        watchers.push(tick); tick(); return function () { on = false; clearTimeout(t); var i = watchers.indexOf(tick); if (i >= 0) watchers.splice(i, 1); }; }
    };
  }
  var DB = { collection: function (p) { return colRef(p); }, doc: function (p) { return docRef(p); } };
  var roleP = null, roleK = '', uidP = null;
  function role() {
    var k = key(); if (roleP && roleK === k) return roleP; if (!k) return Promise.resolve(''); roleK = k;   // 암호가 바뀌면(처음 넣었을 때 등) 다시 확인
    roleP = fetch(HOST + '/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: k }) }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { return j.role || ''; }).catch(function () { roleP = null; return ''; });
    return roleP;
  }
  var USER = {
    isOwner: function () { return role().then(function (r) { return r === 'admin'; }); },
    id: function () { return uidP || (uidP = getDoc('owner').then(function (d) { return (d && d.uid) || 'sooho'; }).catch(function () { uidP = null; return 'sooho'; })); }
  };
  // 최종 저장 문서(syncOk 등)를 덮어써도 서로 다른 확정 결과의 통계는 남긴다.
  // music-learn은 공개 폴더다. 여기서 새로 모으는 것은 숫자 요약뿐이다.
  // 파일명·가사·악보·음원·화면과 기기 지문은 넣지 않고, 공개 자료를 정답으로 읽지 않는다.
  const music = (() => {
    const prefix = 'sooho.confirm.v1.';
    const fields = {
      sync: ['bars','scoreBpm','bpm','points','nudgeMs','offsetMs','tries','barMatch','stem','fit','manual','video','dtw'],
      lyrics: ['before','after','lines','changedLines'],
      tab: ['beatsBefore','beatsAfter','fretChanges','durationChanges','restChanges','tieChanges'],
      compare: ['compared','same','review','bars','kept','missing','lineMiss']
    };
    const hash = async input => {
      const bytes = new TextEncoder().encode(JSON.stringify(input));
      const id = await root.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(id), b => b.toString(16).padStart(2, '0')).join('');
    };
    async function enabled() {
      const k = key();
      if (!k) return false;
      try {
        const H = root.AIHelp;
        if (!H || !H.state) return false;
        if (!H.state().cloud && H.init) await H.init();
        return await role() === 'admin' && k === key() && !!H.state().owner && !!H.state().cloud;
      } catch (_) { return false; }
    }
    // 보류 중인 수치는 같은 관리자 계정에서만 전송한다. 암호·계정 번호는 남기지 않는다.
    async function scope() {
      if (!await enabled()) return '';
      const uid = root.AIHelp.state().id;
      return uid ? prefix + (await hash(['owner', uid])).slice(0, 24) + '.' : '';
    }
    function numbers(kind, value) {
      if (!Object.prototype.hasOwnProperty.call(fields, kind)) return null;
      const stats = {};
      for (const field of fields[kind]) {
        const n = value[field];
        if (Number.isFinite(n) && Math.abs(n) < 1e9) stats[field] = Math.round(n * 1000) / 1000;
      }
      return Object.keys(stats).length ? stats : null;
    }
    function summarize(path, data) {
      if (!data || typeof path !== 'string') return;
      if (path.startsWith('syncOk/')) {
        const y = data.sync;
        if (!y?.ok || !data.bars) return; // 초기화와 자동 추정은 성공 표본이 아니다.
        return ['sync', y.okSig || [y.pts, y.bpm, y.off, y.nudge, y.skipHead], {
          bars: data.bars, scoreBpm: data.scoreBpm, bpm: y.bpm, points: y.pts?.length || 0,
          nudgeMs: (y.nudge || 0) * 1000, offsetMs: (y.off || 0) * 1000, tries: data.tried,
          barMatch: +!!y.barMatch, stem: +!!y.by, fit: y.dbFit,
          manual: +(y.method === 'pin'), video: +/video|vline/.test(y.method), dtw: +/dtw/.test(y.method)
        }];
      }
      if (path.startsWith('sttFix/') && typeof data.fixed === 'string' && data.fixed.trim()) {
        const lines = x => String(x || '').trim().split(/\r?\n/).map(t => t.trim()).filter(Boolean);
        const a = lines(data.raw), b = lines(data.fixed);
        let changed = 0;
        for (let i = 0; i < Math.max(a.length, b.length); ++i) if (a[i] !== b[i]) changed++;
        return ['lyrics', [a,b], {before:a.join('').length, after:b.join('').length, lines:b.length, changedLines:changed}];
      }
      if (path.startsWith('tabFix/') && data.from && data.to && data.from !== data.to) {
        return ['tab', [data.from, data.to], data];
      }
      // 두 엔진의 일치는 사람이 확인한 정답과 분리한다.
      if (path.startsWith('compare/') && data.compared > 0) return ['compare', numbers('compare',data), data];
    }
    let busy = false, timer = 0, rerun = false;
    function schedule(ms) {
      if (busy) { rerun = true; return; }
      clearTimeout(timer);
      timer = setTimeout(flush, ms);
    }
    // 한 저장에 여러 마디가 들어와도 순서대로 전송한다. 실패한 항목만 재시도한다.
    async function flush() {
      if (busy || !key() || root.navigator?.onLine === false) return;
      busy = true;
      try {
        const k = key(), pre = await scope();
        if (!pre || k !== key()) return;
        const pending = [];
        for (let i = 0; i < localStorage.length; i++) {
          const name = localStorage.key(i);
          if (name?.startsWith(pre) && /^[a-f0-9]{64}$/.test(name.slice(pre.length))) pending.push(name);
        }
        for (const name of pending) {
          if (k !== key() || await scope() !== pre || k !== key()) break;
          const raw = localStorage.getItem(name);
          if (!raw) continue;
          let item;
          try { item = JSON.parse(raw); } catch (_) { continue; }
          if (!item || typeof item.kind !== 'string') continue;
          const stats = numbers(item.kind, item);
          if (!stats) continue;
          const dest = item.kind === 'compare' ? 'comparison/' : 'confirmed/';
          const id = name.slice(pre.length);
          const r = await req('PUT', dirOf(dest), nameOf(dest + item.kind + '-' + id), {v:1,kind:item.kind,...stats});
          if (!r.ok) break;
          // 다음에 같은 결과를 다시 저장해도 전송하지 않는다. 다른 기기에서도 목적지 이름이 같다.
          let sent = localStorage.getItem(pre + 'sent') || '';
          if (!sent.includes(id)) localStorage.setItem(pre + 'sent', (sent + id + ',').slice(-65 * 500));
          if (raw === localStorage.getItem(name)) localStorage.removeItem(name);
          if (pending.length > 1) await new Promise(resolve => setTimeout(resolve, 350));
        }
      } catch (_) { /* 오프라인이면 다음 저장·연결·앱 열기 때 다시 */ }
      finally { busy = false; if (rerun) { rerun = false; schedule(2500); } }
    }
    async function capture(path, data) {
      try {
        const k = key();
        if (!k || !root.crypto?.subtle) return;
        const summary = summarize(path, data);
        if (!summary) return;
        const [kind, answer, values] = summary, stats = numbers(kind, values);
        if (!stats) return;
        // 시각과 재시도 횟수는 지문에서 제외해 같은 저장을 한 표로 센다.
        const [pre,id] = await Promise.all([scope(), hash([kind, path, answer])]);
        if (!pre || k !== key() || (localStorage.getItem(pre + 'sent') || '').includes(id)) return;
        if (!localStorage.getItem(pre + id)) localStorage.setItem(pre + id, JSON.stringify({kind,...stats}));
        schedule(1800);
      } catch (_) { /* 학습 기록 실패가 편집·저장을 막지 않는다. */ }
    }
    // 시작할 때는 기존 대기열이 있는 경우만 연결한다.
    function resume() {
      try {
        if (!key()) return;
        for (let i = 0; i < localStorage.length; ++i) {
          const name = localStorage.key(i);
          if (name?.startsWith(prefix) && !name.endsWith('.sent')) { schedule(4000); break; }
        }
      } catch (_) {}
    }
    if (root.addEventListener) {
      root.addEventListener('online', resume);
      if (key()) setTimeout(resume, 30000);
      // 장시간 열어 둔 앱에서도 남은 항목이 있을 때만 하루에 한 번 다시 보낸다.
      root.setInterval?.(resume, 86400000);
    }
    return { capture, enabled, resume };
  })();
  root.SoohoR2 = {
    music: music,
    dirOf: dirOf, nameOf: nameOf, unesc: unesc, host: HOST,
    // 클로드 밖이고 이 기기에 관리자 암호가 있으면 저장소를 돌려준다(아니면 null)
    db: function () { return (root.claude && root.claude.use) ? Promise.resolve(null) : role().then(function (r) { return r === 'admin' ? DB : null; }); },
    user: function () { return (root.claude && root.claude.use) ? Promise.resolve(null) : role().then(function (r) { return r === 'admin' ? USER : null; }); },
    raw: DB, put: function (path, data) { return docRef(path).set(data); },
    reset: function () { roleP = null; roleK = ''; uidP = null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
