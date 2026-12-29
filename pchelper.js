/* 수호 PC 도우미 연결 (2026-12-16 수호: ⑤ 「도우미 프로그램 만들자」 — 클로드 데스크톱 앱 없이 homr·녹음 저장·ffmpeg)
 *
 * 깃허브 버전(클로드 밖)에서, 수호 PC 에 켜 둔 도우미(pc-helper/sooho-helper.py, 127.0.0.1:47321)를
 * 클로드 데스크톱 앱의 desktop 기능과 같은 모양으로 쓰게 해 준다:
 *   SoohoPC.desktop() → { fs, os, childProcess, shell, permissions } 또는 null(도우미가 없거나 열쇠가 없음)
 * 열쇠: 도우미가 켤 때 뷰어를 #pchelper=<열쇠> 로 열어 넘겨준다 → 이 기기 localStorage 'sooho.pcToken' 에 두고 주소에서 지운다.
 */
(function (root) {
  'use strict';
  var HOST = 'http://127.0.0.1:47321';
  try {
    var m = /(?:^#|&)pchelper=([A-Za-z0-9_-]{32,})/.exec(root.location.hash || '');
    if (m) { localStorage.setItem('sooho.pcToken', m[1]); var h = root.location.hash.replace(/(^#|&)pchelper=[^&]*/, '$1').replace(/^#&?$/, ''); history.replaceState(null, '', root.location.pathname + root.location.search + h); }
  } catch (e) { /* 무시 */ }
  function tok() { try { return localStorage.getItem('sooho.pcToken') || ''; } catch (e) { return ''; } }
  // 도우미가 시작 중이거나 닫혀 있어도 악보 열기가 대기 상태로 남지 않게 한다.
  // 설치나 실제 판독은 별도의 긴 제한 시간이 있으므로 연결 확인에만 적용한다.
  function hello(options) {
    var ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, 2500);
    return fetch(HOST + '/hello', Object.assign({}, options, { signal: ctrl.signal, redirect: 'error' }))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && j.app === 'sooho-helper' ? j : null; })
      .catch(function () { return null; }).finally(function () { clearTimeout(timer); });
  }
  function call(path, body, raw) {
    var o = { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Sooho-Token': tok() }, cache: 'no-store' };
    if (body !== undefined) { if (raw) { o.body = body; o.headers['Content-Type'] = 'application/octet-stream'; } else { o.body = JSON.stringify(body); o.headers['Content-Type'] = 'application/json'; } }
    return fetch(HOST + path, o).then(function (r) { if (raw === 'bin') { if (!r.ok) throw new Error('도우미 ' + r.status); return r.arrayBuffer(); } return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || ('도우미 ' + r.status)); e.status = r.status; throw e; } return j; }); });
  }
  function fsOp(op, path, extra) { var b = Object.assign({ op: op, path: path }, extra || {}); return call('/fs', b).then(function (j) { return j.v; }); }
  function u8(x) { return x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(x.buffer || x); }
  function b64(u) { var s = '', i, C = 0x8000; for (i = 0; i < u.length; i += C) s += String.fromCharCode.apply(null, u.subarray(i, i + C)); return btoa(s); }
  function ub64(t) { var b = atob(t || ''), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  // 작은 사건 묶음 (spawn 의 cp.on / cp.stdout.on 모양)
  function Ev() { var L = {}; return { on: function (k, f) { (L[k] = L[k] || []).push(f); return this; }, emit: function (k, v) { (L[k] || []).slice().forEach(function (f) { try { f(v); } catch (e) { /* 무시 */ } }); } }; }
  function spawn(exe, args) {
    var cp = Ev(), so = Ev(), se = Ev(), id = null, dead = false, q = [];
    cp.stdout = so; cp.stderr = se;
    var ready = hello({cache:'no-store'}).then(function(info){
      if(!info?.outputEvents)throw Error('PC 도우미 업데이트가 필요합니다.');
      return call('/spawn',{exe:exe,args:args||[]});
    }).then(function(j){
      id=j.id;
      readOutput(); return id; }, function (e) { dead = true; cp.emit('error', e); throw e; });
    cp.started = ready;
    ready.catch(function (err) { if(!dead){dead=true;cp.emit('error',err);cp.emit('exit',-1);} });
    function readOutput() {
      if (dead) return;
      call('/proc?id=' + encodeURIComponent(id)).then(function (j) {
        var o = ub64(j.out), e = ub64(j.err), td = new TextDecoder();
        if (o.length) so.emit('data', td.decode(o)); if (e.length) se.emit('data', td.decode(e));
        if (j.code != null) { dead = true; cp.emit('exit', j.code); return; }
        readOutput();
      }, function (e) { dead = true; cp.emit('error', e); cp.emit('exit', -1); });
    }
    cp.stdin = { write: function (d) { return ready.then(function () { return call('/stdin', { id: id, data: String(d) }); }); } };
    cp.kill = function () { return ready.then(function () { return call('/kill', { id: id }); }); };
    return cp;
  }
  var homeP = null;
  var DESK = {
    viaHelper: true,
    os: { homedir: function () { return homeP || (homeP = call('/home').then(function (j) { return j.home; }).catch(function (e) { homeP = null; throw e; })); } },
    fs: {
      exists: function (p) { return fsOp('exists', p); },
      mkdir: function (p, o) { return fsOp('mkdir', p, { recursive: !o || o.recursive !== false }); },
      readFile: function (p, enc) { if (enc) return fsOp('readText', p, { enc: /utf-?8/i.test(enc) ? 'utf-8' : enc }); return call('/read?path=' + encodeURIComponent(p), undefined, 'bin').then(function (b) { return new Uint8Array(b); }); },
      writeFile: function (p, data, enc) {
        if (typeof data === 'string') return fsOp('writeText', p, enc === 'base64' ? { b64: data } : { text: data });
        return call('/write?path=' + encodeURIComponent(p), u8(data), true);
      },
      readdir: function (p) { return fsOp('readdir', p); },
      stat: function (p) { return fsOp('stat', p); },
      rm: function (p, o) { return fsOp('rm', p, { recursive: !!(o && o.recursive), force: !!(o && o.force) }); }
    },
    childProcess: {
      exec: function (cmd, o) { return call('/exec', { cmd: cmd, timeout: (o && o.timeout) || 60000 }); },
      spawn: spawn
    },
    shell: { trashItem: function (p) { return fsOp('trash', p); } },
    permissions: { state: function () { return Promise.resolve('granted'); }, request: function (l) { var o = {}; (l || []).forEach(function (k) { o[k] = 'granted'; }); return Promise.resolve(o); } }
  };
  var helloP = null, helloAt = 0, helloToken = '';
  /* 저절로 켜기 (12-16 11:20 수호: 「수호 프로그램이 켜지면 자동으로 켜지게」 → 2번 「주소 연결」):
     이 브라우저가 도우미와 한 번 이어진 적이 있고(열쇠가 있음) 윈도 PC 면, 페이지를 열 때 도우미가 꺼져 있으면 sooho-helper: 주소로 부른다.
     브라우저가 「Python 을 열까요?」 하고 물을 수 있다. 바로 못 부르면(누름이 필요한 브라우저) 화면을 처음 누를 때 한 번 더. 다른 사람(열쇠 없음)에게는 아무 일도 없다 */
  function alive() { return hello({ cache: 'no-store' }).then(Boolean); }
  // 12-16 11:34 수호 PC 에서 확인: 숨긴 링크 누르기(a.click)로는 크롬이 아무것도 안 띄웠고, location.href 로 부르니 「Python 을 열까요」가 떴다
  function launch() { try { root.location.href = 'sooho-helper://start'; } catch (e) { /* 무시 */ } helloAt = 0; }
  function autoStart() {
    if (root.claude && root.claude.use) return; if (!tok()) return;
    if (!/Windows/i.test(navigator.userAgent || '') || /SoohoApp\//.test(navigator.userAgent || '')) return;
    alive().then(function (on) {
      if (on) return; launch();
      setTimeout(function () { alive().then(function (on2) { if (on2) { helloAt = 0; return; }
        var once = function (e) { if (e.target && e.target.closest && e.target.closest('[data-astra-start]')) return;   // 두 도우미를 한 누름에 부르면 앞의 것이 취소된다
          document.removeEventListener('pointerdown', once, true); alive().then(function (on3) { if (!on3) launch(); }); };
        document.addEventListener('pointerdown', once, true); }); }, 4000);
    });
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(autoStart, 300); }); else setTimeout(autoStart, 300); }
  root.SoohoPC = {
    host: HOST,
    // 도우미가 켜져 있고 열쇠가 맞으면 desktop 모양을 돌려줌(아니면 null). 클로드 안에서는 쓰지 않는다(클로드 데스크톱 앱이 있음)
    desktop: function () {
      if (root.claude && root.claude.use) return Promise.resolve(null);
      var token = tok();
      if (!token) return Promise.resolve(null);
      if (helloP && token === helloToken && Date.now() - helloAt < 3000) return helloP;
      if (token !== helloToken) homeP = null;
      helloToken = token; helloAt = Date.now();
      var request = hello({ cache: 'no-store', headers: { 'X-Sooho-Token': token } }).then(function (j) {
        if (j && j.paired && token === tok()) return DESK;
        if (helloP === request) { helloP = null; homeP = null; }
        return null;
      });
      return (helloP = request);
    },
    _b64: b64
  };
})(typeof window !== 'undefined' ? window : globalThis);
