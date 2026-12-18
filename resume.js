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
 * SoohoResume.settings(app, ['gpv.', ...]) → 그 머리글자로 시작하는 설정(localStorage)을 모든 기기에서 같게 맞춘다(열쇠마다 가장 늦게 고친 값),
 *                                           켤 때 다른 기기에서 바뀐 것이 있으면 받아 넣고 한 번 새로 연다.
 * 개인 자료는 클라우드의 그 사람 자리에만 둔다. 저장소(GitHub)에는 올라가지 않는다. */
(function () {
  'use strict';
  var R = window.SoohoResume = { version: 1 };
  var MAX_LOCAL = 60 * 1048576, MAX_CLOUD = 12 * 1048576, META_INLINE = 150000;
  var RAW = ['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp'];

  // 기기 식별자는 계정에 동기화하는 설정과 분리한다.
  R.device = function () {
    try {
      var id = localStorage.getItem('sooho.workDev');
      if (!id) { id = Math.random().toString(36).slice(2, 12); localStorage.setItem('sooho.workDev', id); }
      return id;
    } catch (_) { return ''; }
  };
  R.ask = function (record) {
    var t = new Date(record.at);
    var stamp = t.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
    var question = '다른 기기에서 ' + stamp + '에 하던 작업을 이어서 할까요?';
    return new Promise(function (resolve) {
      var box = document.createElement('dialog');
      box.id = 'resumeChoice';
      box.setAttribute('aria-labelledby','resumeQuestion');
      box.style.cssText='margin:auto;box-sizing:border-box;width:min(370px,92vw);border:1px solid #bccfde;border-radius:16px;padding:22px;color:#13283d;background:white;box-shadow:0 10px 50px #152c4944;font:16px/1.55 system-ui;word-break:keep-all';
      box.innerHTML='<strong id="resumeQuestion"></strong><div style="margin:10px 0 20px;color:#345375;overflow-wrap:anywhere"></div><footer style="display:flex;gap:10px"><button type="button" autofocus>이 기기 그대로</button><button type="button" style="background:#1565c0;color:white">이어서 하기</button></footer>';
      box.querySelector('strong').textContent=question;
      box.querySelector('div').textContent=record.name || '';
      var buttons=box.querySelectorAll('button');
      function finish(value) { box.remove(); resolve(value); }
      buttons.forEach(function (b,i) {
        b.style.cssText+=';border:1px solid #b0c7de;border-radius:9px;min-height:46px;font-size:15px;flex:1;cursor:pointer';
        b.onclick=function(){finish(i===1);};
      });
      box.oncancel=function(e){e.preventDefault();finish(false);};
      box.onkeydown=function(e){e.stopPropagation();};
      document.body.appendChild(box);
      try { box.showModal(); } catch (_) { finish(window.confirm(question+'\n'+(record.name||''))); }
    });
  };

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
      var got;
      if (window.claude && window.claude.use) got = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      else if (window.SoohoR2) got = await Promise.all([window.SoohoR2.db(), window.SoohoR2.user()]);   // 깃허브 버전 수호 기기: R2 (2026-12-16)
      else return null;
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
      var body = { at: st.at, dev: st.dev, name: st.name, meta: '', parts: [] }, fresh = [];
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
    var st = { at: Date.now(), dev:R.device(), name:state.meta?.title || state.meta?.name || state.meta?.file || files[0]?.name || '', metaText: JSON.stringify(state.meta == null ? null : state.meta), files: files };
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
    var fallback = local ? unpack(local) : null;
    var wait = (opt && opt.wait) || (local ? 8000 : 15000);
    try {
      var o = await timeout((async function () {
        var c = await cloud(); if (!c) return null;
        var d = await c.doc(app).get();
        return d.exists ? d.data() : null;
      })(),wait,null);
      if (!o || !(o.at > (local?.at || 0)) || o.skipped) return fallback;
      var key = 'sooho.declined.' + app;
      if (o.dev && o.dev === R.device()) { /* 같은 기기의 기록 */ }
      else {
        if (Number(localStorage.getItem(key)) >= o.at) return fallback;
        // 사용자가 답하는 시간은 통신 제한 시간에서 제외한다.
        if (!await R.ask(o)) { localStorage.setItem(key,String(o.at)); return fallback; }
      }
      var got = await timeout((async function () {
        var metaText = o.meta || '';
        if (o.metaPart) metaText = await (await download({id:o.metaPart,enc:'b64'})).text();
        if (!metaText) return null;
        JSON.parse(metaText);
        var files = [];
        for (var pt of o.parts || []) files.push({name:pt.name,type:pt.type || '',blob:await download(pt)});
        return {at:o.at,dev:o.dev || '',metaText:metaText,files:files,fromCloud:true};
      })(),wait,null);
      var current = await idbGet(app);
      if (current && current.at !== local?.at) return unpack(current);
      if (!got) return fallback;
      await idbPut(app,got);
      var out = unpack(got); out.fromCloud = true;
      return out;
    } catch(e) { console.warn('다른 기기 작업을 열지 못했어요',e); return fallback; }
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
  /* 설정 이어 하기 — 두 쪽 같이 맞추기 (2026-12-12 수호: 「웹버전이랑 클로드 apk 버전이 다른 부분이 있어, 같은 엔진으로 100퍼센트 일치하게」)
     전에는 클라우드 설정을 「처음 여는 기기」에서 한 번만 되살리고, 그 뒤로는 기기마다 따로 놀았다. 두 기기가 20초마다 제 설정을 통째로 올려
     마지막에 올린 쪽이 이겼고, 다른 쪽은 그 값을 다시 받지 않았다(같은 핸드폰의 Claude 앱과 클로드 APK 는 저장소가 따로라 계이름·가사 글꼴·가사 자리가 달랐다).
     이제: 열쇠마다 「바뀐 시각」을 붙여 계정 문서(resume-set2-<이름>)에 합쳐 두고, 어느 기기에서 고치든 가장 늦게 고친 값이 모든 기기에 들어간다.
       · 받는 때: 켤 때(바뀐 것이 있으면 한 번 새로 열기), 쓰는 도중에는 값만 받아 두었다가 다른 앱에 갔다 돌아올 때(재생 중이 아니면) 새로 열기.
       · 처음 맞출 때의 기준 = 핸드폰 Claude 앱(앱 「수호 프로그램 (클로드)」이 아닌 것) — 수호가 고름. 다른 기기의 처음 값은 그보다 오래된 것으로 친다.
       · skip(화면 버전 등)과 기기마다 재는 값(DEV)은 주고받지 않는다.
     값 읽고 쓰기는 localStorage[열쇠] 로 한다 — 1번 뷰어가 getItem/setItem 을 화면 종류별 열쇠로 바꿔 끼우므로, 진짜 열쇠 이름 그대로 다루려고 */
  var DEV = ['gpv.devId', 'gpv.lite', 'gpv.canvas', 'gpv.fsOri', 'gpv.jank', 'gpv.jankUp', 'gpv.keyAt', 'gpv.lsSweep', 'gpv.lastPos', 'gpv.lastAt', 'gpv.recPath', 'gpv.recMic', 'gpv.recFfDev', 'gpv.recAdj',
    'gpv.speedCal', 'gpv.teachSum', 'gpv.teachDone', 'gpv.portraitW', 'gpv.lyMig1', 'gpv.lyMig2', 'gpv.lyMig3'];
  var DEV_PRE = ['gpv.opt@', 'gpv.teach1.', 'gpv.jank'];
  var VAL_MAX = 60000, DOC_MAX = 900000;
  R.settings = function (app, prefixes, skip) {
    skip = skip || [];
    var LS; try { LS = window.localStorage; } catch (e) { return Promise.resolve(false); }
    var TK = 'sooho.sync2t.' + app;
    var mine = function (k) {
      if (typeof k !== 'string' || !prefixes.some(function (p) { return k.indexOf(p) === 0; })) return false;
      // 악보와 함께 가져오는 값은 설정 동기화가 먼저 덮어쓰지 않는다.
      if (app === 'viewer' && /^gpv\.(?:shopt\.|follow:|vsync\.|lyDraft\.|lyWords\.|voxUser|ne\.|partOrder\.)/.test(k)) return false;
      if (skip.indexOf(k) >= 0 || DEV.indexOf(k) >= 0 || DEV_PRE.some(function (p) { return k.indexOf(p) === 0; })) return false;
      return true;
    };
    var rawGet = function (k) { try { var v = LS[k]; return typeof v === 'string' && Object.prototype.hasOwnProperty.call(LS, k) ? v : null; } catch (e) { return null; } };
    var rawSet = function (k, v) { try { if (v == null) delete LS[k]; else LS[k] = v; } catch (e) { /* 꽉 참 */ } };
    function snap() {
      var o = {};
      try { for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (!mine(k)) continue; var v = rawGet(k); if (v != null && v.length <= VAL_MAX) o[k] = v; } } catch (e) { /* 무시 */ }
      return o;
    }
    var isApp = / SoohoApp\//.test(navigator.userAgent || '');
    var ref = !isApp && window.GPV_PHONE && window.GPV_PHONE.type === 'phone';   // 처음 기준 기기
    var T = null; try { T = JSON.parse(LS.getItem(TK) || 'null'); } catch (e) { T = null; }
    var known = snap(), firstHere = !T;
    if (!T) { T = {}; var t0 = ref ? Date.now() : 1; Object.keys(known).forEach(function (k) { T[k] = isApp ? 0 : t0; }); }
    var saveT = function () { try { LS.setItem(TK, JSON.stringify(T)); } catch (e) { /* 무시 */ } };
    saveT();
    /* 이 기기에서 바뀐 열쇠 찾기 — 값을 견줘서(누가 바꿨든) */
    function scan() {
      var cur = snap(), now = Date.now(), ch = 0;
      Object.keys(cur).forEach(function (k) { if (known[k] !== cur[k]) { T[k] = now; ch++; } });
      Object.keys(known).forEach(function (k) { if (!(k in cur)) { T[k] = now; ch++; } });   // 지워진 열쇠도 지운 것으로 퍼뜨린다
      known = cur; if (ch) saveT(); return ch;
    }
    var pendingReload = false, applying = false;
    /* 계정 값 받아 넣기: 계정 쪽이 더 늦게 바뀐 열쇠만 */
    function take(map) {
      var n = 0; scan(); applying = true;
      Object.keys(map || {}).forEach(function (k) {
        if (!mine(k)) return; var e = map[k]; if (!e || !(e[1] > (T[k] || 0))) return;
        var v = e[0]; if (rawGet(k) !== v) { rawSet(k, v); n++; }
        T[k] = e[1];
      });
      applying = false; known = snap(); saveT();
      return n;
    }
    return timeout((async function () {
      var c = await cloud(); if (!c) return false;
      var doc = c.doc('set2-' + app), cloudMap = null, lastSent = '';
      var read = async function () { try { var d = await doc.get(); return d.exists ? JSON.parse((d.data() || {}).kv || '{}') : null; } catch (e) { return undefined; } };
      cloudMap = await read();
      if (cloudMap === undefined) return false;
      if (cloudMap === null) {   // 새 문서가 아직 없으면 예전 문서(resume-set-<이름>) 값을 오래된 것(시각 1)으로 깔고 시작
        cloudMap = {};
        try { var od = await c.doc('set-' + app).get(); if (od.exists) { var o = JSON.parse((od.data() || {}).kv || '{}'); Object.keys(o).forEach(function (k) { if (mine(k)) cloudMap[k] = [o[k], 1]; }); } } catch (e) { /* 무시 */ }
      }
      var got = take(cloudMap);
      var pushBusy = false;
      function serverIdle() {
        if (document.visibilityState === 'hidden') return false;
        try { return !(window.__soohoBusy && window.__soohoBusy()); } catch (e) { return true; }
      }
      var push = async function () {
        if (applying || pushBusy || !serverIdle()) return;
        pushBusy = true;
        try {
        scan();
        var fresh = await read(); if (fresh === undefined) return; fresh = fresh || {};
        var got2 = take(fresh); if (got2) pendingReload = true;
        var out = {}, size = 0, chg = false;
        Object.keys(fresh).forEach(function (k) { out[k] = fresh[k]; });
        Object.keys(T).forEach(function (k) {
          if (!mine(k)) return; var e = out[k];
          if (!e || (T[k] || 0) > e[1]) { var v = rawGet(k); if (v != null && v.length > VAL_MAX) return; out[k] = [v, T[k] || 0]; chg = true; }
        });
        if (!chg) return;
        var s = JSON.stringify(out);
        if (s.length > DOC_MAX) {   // 너무 크면 큰 값(곡마다 쌓이는 기록)부터 뺀다 — 옵션은 작아서 남는다
          Object.keys(out).sort(function (a, b) { return String((out[b] || [])[0] || '').length - String((out[a] || [])[0] || '').length; }).some(function (k) { if (s.length <= DOC_MAX) return true; delete out[k]; s = JSON.stringify(out); return false; });
        }
        if (s === lastSent) return;
        try { await doc.set({ kv: s, at: Date.now() }); lastSent = s; } catch (e) { console.warn('설정 이어 하기: 올리지 못했어요', e); }
        } finally { pushBusy = false; }
      };
      syncNow = function () { push(); };
      setInterval(push, 60000);
      setTimeout(push, 1500);
      /* 숨은 탭·합주·재생 중 자동으로 계속 요청하지 않는다. 다시 열 때 한 번 확인. */
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible' || !serverIdle() || pushBusy) return;
        read().then(function (m) {
          if (m && take(m)) pendingReload = true;
          var busy = false; try { busy = !!(window.__soohoBusy && window.__soohoBusy()); } catch (e) { busy = false; }
          if (pendingReload && !busy) { pendingReload = false; reloadOnce(); }
        });
      });
      if (got) { reloadOnce(); return new Promise(function () {}); }
      return got > 0 || firstHere;
    })().catch(function () { return false; }), 8000, false);
  };
  /* 설정을 받아 넣은 뒤 새로 열기 — 끝없이 되풀이하지 않게 20초 안에는 한 번만 */
  function reloadOnce() {
    var k = 'sooho.reloadAt', now = Date.now(), last = 0;
    try { last = +sessionStorage.getItem(k) || 0; } catch (e) { last = 0; }
    if (now - last < 20000) return;
    try { sessionStorage.setItem(k, String(now)); } catch (e) { /* 무시 */ }
    location.reload();
  }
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
