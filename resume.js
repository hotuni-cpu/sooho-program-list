/* resume.js — 「그전 작업 그대로 다시 시작」 공용 장치 (-1·1·2·3번이 같이 씀)
 *
 * 왜 필요한가: 브라우저 안 저장(localStorage·IndexedDB)은 태블릿 앱·사생활 보호 창·저장 공간 정리 때 비워질 수 있다.
 * 그래서 작업을 두 곳에 남긴다.
 *   ① 이 기기 브라우저 안 (IndexedDB 'sooho-resume') — 빠름, GitHub 웹사이트에서도 됨
 *   ② claude.ai 안에서 주인이 열었을 때는 클라우드(db 'data/users/<id>/resume-<이름>' + assets) — 기기 저장이 비워져도, 다른 기기에서도 이어짐
 * 다시 열 때는 ①을 먼저 보고, 없으면 ②에서 가져온다.
 *
 * SoohoResume.save(app, { meta, files })   meta: 작은 JSON, files: [{name,type,blob}] (없어도 됨)
 * SoohoResume.load(app) → { at, meta, files:[File] } 또는 null
 * SoohoResume.clear(app)
 * SoohoResume.settings(app, ['gpv.', ...]) → 그 머리글자로 시작하는 설정(localStorage)을 클라우드에 따라 적어 두고,
 *                                           이 기기 설정이 통째로 비어 있으면 되살린 뒤 한 번만 새로 연다.
 * 개인 자료는 클라우드의 그 사람 자리에만 둔다. 저장소(GitHub)에는 올라가지 않는다. */
(function () {
  'use strict';
  var R = window.SoohoResume = { version: 1 };
  var MAX_LOCAL = 60 * 1048576, MAX_CLOUD = 12 * 1048576, META_INLINE = 150000;
  var RAW = ['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp'];

  function timeout(p, ms, fallback) {
    return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(fallback); }, ms); })]);
  }

  /* ---------- ① 이 기기 ---------- */
  var idbP = null;
  function idb() {
    if (idbP) return idbP;
    idbP = new Promise(function (res, rej) {
      try {
        var rq = indexedDB.open('sooho-resume', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onsuccess = function () { res(rq.result); };
        rq.onerror = function () { rej(rq.error); };
      } catch (e) { rej(e); }
    });
    idbP.catch(function () { idbP = null; });
    return idbP;
  }
  function idbPut(k, v) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('kv', 'readwrite');
        if (v == null) tx.objectStore('kv').delete(k); else tx.objectStore('kv').put(v, k);
        tx.oncomplete = function () { res(true); }; tx.onerror = tx.onabort = function () { rej(tx.error); };
      });
    }).catch(function (e) { console.warn('이어서 시작: 이 기기에 저장하지 못했어요', e); return false; });
  }
  function idbGet(k) {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var rq = db.transaction('kv', 'readonly').objectStore('kv').get(k);
        rq.onsuccess = function () { res(rq.result || null); }; rq.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }

  /* ---------- ② 클라우드 (claude.ai 안, 주인만 쓸 수 있음) ---------- */
  var cloudP = null;
  function cloud() {
    if (cloudP) return cloudP;
    cloudP = (async function () {
      if (!(window.claude && window.claude.use)) return null;
      var got = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!got[0] || !got[1]) return null;
      var id = await got[1].id();
      if (!id) return null;
      return { db: got[0], uid: id, doc: function (name) { return got[0].doc('data/users/' + id + '/resume-' + name); } };
    })().catch(function () { return null; });
    return cloudP;
  }
  var assetsP;
  function assets() {
    if (assetsP === undefined) assetsP = Promise.resolve().then(function () { return window.claude.use('assets'); }).catch(function () { return null; });
    return assetsP;
  }
  R.inClaude = function () { return !!(window.claude && window.claude.use); };

  function toB64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { var s = String(fr.result); res(s.slice(s.indexOf(',') + 1)); };
      fr.onerror = function () { rej(fr.error); };
      fr.readAsDataURL(blob);
    });
  }
  function fromB64(txt) {
    var bin = atob(String(txt).replace(/\s+/g, '')), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  async function upload(A, blob, type) {
    var raw = RAW.indexOf(type) >= 0;
    var body = raw ? blob : new Blob([await toB64(blob)], { type: 'text/plain' });
    var r = await A.upload(body, { type: raw ? type : 'text/plain' });
    return { id: r.id, enc: raw ? 'raw' : 'b64' };
  }
  async function download(pt) {
    var res = await fetch('/_blob/' + pt.id);
    if (!res.ok) throw new Error('blob ' + res.status);
    if (pt.enc === 'b64') return new Blob([fromB64(await res.text())], { type: pt.type || '' });
    return await res.blob();
  }

  var queues = {}, timers = {}, pending = {};
  function cloudSave(app) {
    var st = pending[app]; pending[app] = null;
    if (!st) return;
    queues[app] = (queues[app] || Promise.resolve()).then(async function () {
      var c = await cloud(); if (!c) return;
      var doc = c.doc(app), old = null;
      try { var d = await doc.get(); old = d.exists ? d.data() : null; } catch (e) { /* 처음 */ }
      var body = { at: st.at, meta: '', parts: [] }, fresh = [];
      var total = st.files.reduce(function (n, f) { return n + f.blob.size; }, 0);
      var A = (st.files.length || st.metaText.length > META_INLINE) ? await assets() : null;
      try {
        if (st.metaText.length > META_INLINE) {
          if (!A) return;
          var m = await upload(A, new Blob([st.metaText], { type: 'application/json' }), 'application/json');
          body.metaPart = m.id; fresh.push(m.id);
        } else body.meta = st.metaText;
        if (st.files.length && A && total <= MAX_CLOUD) {
          for (var i = 0; i < st.files.length; i++) {
            var f = st.files[i], sig = f.name + '|' + f.blob.size;
            // 같은 파일이 이미 올라가 있으면 다시 올리지 않는다
            var same = old && (old.parts || []).find(function (p) { return p.sig === sig; });
            if (same) { body.parts.push(same); continue; }
            var u = await upload(A, f.blob, f.type || '');
            fresh.push(u.id);
            body.parts.push({ id: u.id, enc: u.enc, type: f.type || '', name: f.name, sig: sig });
          }
        } else if (st.files.length) body.skipped = total;   // 너무 큰 파일은 이 기기에만
        await doc.set(body);
      } catch (e) {
        console.warn('이어서 시작: 클라우드에 저장하지 못했어요', e);
        if (A) for (var k = 0; k < fresh.length; k++) { try { await A.delete(fresh[k]); } catch (x) { /* 무시 */ } }
        return;
      }
      // 더 이상 안 쓰는 예전 조각 지우기
      if (old) {
        var keep = body.parts.map(function (p) { return p.id; }), gone = (old.parts || []).map(function (p) { return p.id; });
        if (old.metaPart) gone.push(old.metaPart);
        gone = gone.filter(function (id) { return keep.indexOf(id) < 0; });
        if (gone.length) { var A2 = await assets(); if (A2) for (var g = 0; g < gone.length; g++) { try { await A2.delete(gone[g]); } catch (x) { /* 무시 */ } } }
      }
    }).catch(function (e) { console.warn(e); });
    return queues[app];
  }

  R.save = async function (app, state) {
    state = state || {};
    var files = [];
    try {
      var list = state.files || [], total = 0;
      for (var i = 0; i < list.length; i++) {
        var f = list[i];
        // 고른 파일을 가리키기만 하면 나중에 못 읽는 기기가 있어 내용을 통째로 복사해 둔다
        var copy = new Blob([await f.blob.arrayBuffer()], { type: f.type || f.blob.type || '' });
        total += copy.size;
        files.push({ name: f.name || 'file', type: f.type || f.blob.type || '', blob: copy });
      }
      if (total > MAX_LOCAL) files = [];
    } catch (e) { console.warn(e); files = []; }
    var st = { at: Date.now(), metaText: JSON.stringify(state.meta == null ? null : state.meta), files: files };
    await idbPut(app, st);
    pending[app] = st;
    clearTimeout(timers[app]);
    timers[app] = setTimeout(function () { cloudSave(app); }, state.now ? 0 : 2500);
    return true;
  };
  // 화면을 닫거나 숨길 때 밀린 저장을 바로 보낸다
  function flush() { Object.keys(pending).forEach(function (app) { if (pending[app]) { clearTimeout(timers[app]); cloudSave(app); } }); }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { flush(); if (syncNow) syncNow(); } });
  window.addEventListener('pagehide', function () { flush(); if (syncNow) syncNow(); });

  function unpack(st) {
    var meta = null;
    try { meta = JSON.parse(st.metaText); } catch (e) { /* 무시 */ }
    return { at: st.at, meta: meta, files: (st.files || []).map(function (f) { return new File([f.blob], f.name, { type: f.type || '' }); }) };
  }
  R.load = async function (app, opt) {
    var st = await idbGet(app);
    var local = st && st.metaText ? st : null;
    if (!R.inClaude()) return local ? unpack(local) : null;
    /* 2026-12-06 수호: 「여기서 완성했는데 다른 곳에서 열어 보니 작업이 안 돼 있어」 — 전에는 이 기기에 예전 작업이 남아 있으면 클라우드를 보지도 않고 그것을 열었다.
       이제 클라우드의 저장 시각(at)이 이 기기 것보다 새로우면 클라우드 것을 받아 온다(다른 기기에서 한 작업이 이어짐). 클라우드가 느리거나 안 되면 이 기기 것. */
    var fromCloud = await timeout((async function () {
      var c = await cloud(); if (!c) return null;
      var d = await c.doc(app).get();
      if (!d.exists) return null;
      var o = d.data() || {};
      if (local && !((o.at || 0) > (local.at || 0) + 1500)) return null;   // 이 기기 것이 같거나 더 새것
      if (o.skipped && !(o.parts || []).length && local) return null;       // 클라우드에는 설정만 있고 그림이 없으면(너무 커서 못 올림) 이 기기 것을 씀
      var metaText = o.meta || '';
      if (o.metaPart) metaText = await (await download({ id: o.metaPart, enc: 'b64' })).text();
      if (!metaText) return null;
      var files = [];
      for (var i = 0; i < (o.parts || []).length; i++) {
        var pt = o.parts[i];
        files.push({ name: pt.name, type: pt.type || '', blob: await download(pt) });
      }
      var got = { at: o.at || 0, metaText: metaText, files: files, fromCloud: true };
      idbPut(app, got);
      var out = unpack(got); out.fromCloud = true;
      return out;
    })().catch(function (e) { console.warn('이어서 시작: 클라우드에서 가져오지 못했어요', e); return null; }), (opt && opt.wait) || (local ? 8000 : 15000), null);
    return fromCloud || (local ? unpack(local) : null);
  };
  R.clear = async function (app) {
    pending[app] = null; clearTimeout(timers[app]);
    await idbPut(app, null);
    queues[app] = (queues[app] || Promise.resolve()).then(async function () {
      var c = await cloud(); if (!c) return;
      var doc = c.doc(app), d = await doc.get();
      if (!d.exists) return;
      var o = d.data() || {}, ids = (o.parts || []).map(function (p) { return p.id; });
      if (o.metaPart) ids.push(o.metaPart);
      await doc.set({ at: Date.now(), meta: '', parts: [] });
      var A = ids.length ? await assets() : null;
      if (A) for (var i = 0; i < ids.length; i++) { try { await A.delete(ids[i]); } catch (x) { /* 무시 */ } }
    }).catch(function (e) { console.warn(e); });
  };

  /* ---------- 설정 따라 적기 ---------- */
  var syncNow = null;
  /* skip: 기기마다 다른 값(화면 버전·기기 번호 등)은 다른 기기로 옮기지도, 클라우드에 적지도 않는다 (2026-12-12 수호: 「기본이 자동으로 되게」 — PC 의 화면 버전 「PC」가 새 핸드폰에 옮겨졌다) */
  R.settings = function (app, prefixes, skip) {
    skip = skip || [];
    function snap() {
      var o = {};
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!prefixes.some(function (p) { return k.indexOf(p) === 0; })) continue;
          if (skip.indexOf(k) >= 0) continue;
          var v = localStorage.getItem(k);
          if (v != null && v.length <= 4000) o[k] = v;
        }
      } catch (e) { /* 무시 */ }
      return o;
    }
    return timeout((async function () {
      var c = await cloud(); if (!c) return false;
      var doc = c.doc('set-' + app), saved = {}, last = '';
      try { var d = await doc.get(); if (d.exists) { last = (d.data() || {}).kv || ''; saved = JSON.parse(last || '{}'); } } catch (e) { saved = {}; }
      var filled = 0, MARK = 'sooho.resume.' + app, seen = null;
      try { seen = localStorage.getItem(MARK); } catch (e) { /* 무시 */ }
      if (!seen) {
        // 이 기기에 표시가 없다 = 처음 여는 기기이거나 저장이 지워졌다 → 클라우드에 적어 둔 설정을 되살린다
        // 화면 종류별 열쇠(「…@pc」 등)는 맨 나중에 — 1번 뷰어는 종류 없는 열쇠를 지금 종류 칸에 적으므로, 그 종류의 제 값이 이기게
        Object.keys(saved).filter(function (k) { return skip.indexOf(k) < 0; }).sort(function (a, b) { return (a.indexOf('@') > 0) - (b.indexOf('@') > 0); }).forEach(function (k) { try { localStorage.setItem(k, saved[k]); filled++; } catch (e) { /* 무시 */ } });
        try { localStorage.setItem(MARK, '1'); } catch (e) { /* 무시 */ }
        try { if (localStorage.getItem(MARK) !== '1') filled = 0; } catch (e) { filled = 0; }   // 저장이 아예 안 되는 곳이면 새로 열지 않음
      }
      var push = function () {
        /* 화면 종류별 옵션(「열쇠@pc」·「@tablet」·「@phone」, 1번 뷰어)은 다른 기기가 적어 둔 것을 지우지 않게 클라우드 값과 합친다
           (2026-12-02 수호: 「옵션은 종류별로 따로 모두 기억」) — PC 가 마지막에 적어도 핸드폰 옵션이 클라우드에 남아 새 핸드폰이 핸드폰 옵션을 받는다 */
        var cur = snap();
        Object.keys(saved).forEach(function (k) { if (k.indexOf('@') > 0 && !(k in cur)) cur[k] = saved[k]; });
        var s = JSON.stringify(cur);
        if (s === last || s === '{}') return;
        last = s;
        doc.set({ kv: s, at: Date.now() }).catch(function (e) { console.warn(e); });
      };
      syncNow = push;
      setInterval(push, 20000);
      if (filled && String(window.name).indexOf('[sooho-resumed]') < 0) {
        // 설정은 시작할 때 읽으므로 되살린 뒤 한 번만 새로 연다 (창 이름으로 되풀이를 막음)
        window.name = String(window.name || '') + '[sooho-resumed]';
        location.reload();
        return new Promise(function () {});
      }
      return filled > 0;
    })().catch(function () { return false; }), 8000, false);
  };
})();
/* 홈 단추 색으로 어느 버전인지 (2026-12-09 수호: 「깃허브인지 클로드인지 알 수 있도록 홈 버튼을 노란색 갈색으로」)
   깃허브 버전(github.io · 노란 앱) = 노랑, Claude 버전(아티팩트 · 주황 앱) = 갈색. 모든 프로그램의 [🏠 홈](id btnHome) */
(function () {
  function paint() {
    var b = document.getElementById('btnHome'); if (!b) return;
    var gh = /github\.io$/i.test(location.hostname || '') || /^(127\.0\.0\.1|localhost)$/.test(location.hostname || '');
    b.style.background = gh ? '#ffd21f' : '#8b5a3c'; b.style.color = gh ? '#3a2a00' : '#fff'; b.style.borderColor = gh ? '#d4a900' : '#6b3f26';
    b.title = (gh ? '깃허브 버전' : 'Claude 버전') + ' — 수호의 프로그램 리스트(홈)로 돌아가기';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint); else paint();
})();
