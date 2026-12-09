/* 수호의 프로그램 — 알림을 채팅 말풍선으로 (2026-12-07)
   수호: 「모든 안내표시는 이제 카카오톡 풍선채팅창처럼 옆에서 튀어나와 계속 머물러줘. 채팅창 밖을 클릭하거나 닫기를 누르면 없어지게.
          이제 모든 알림창은 채팅창 모양으로 해줘」
   쓰는 법: SoohoChat.say('글') — 오른쪽에서 말풍선이 튀어나와 머문다. 같은 글이 잇달아 오면 새로 만들지 않고 살짝 흔든다. 말풍선은 6개까지(넘으면 가장 오래된 것부터 지움).
   없어지는 때: 「닫기」를 누르거나 채팅창 밖을 누를 때(알림이 뜬 바로 그 클릭은 빼려고 0.4초는 기다림). 저절로는 안 없어진다.
   프로그램마다 있던 toast(글) 이 이것을 부른다 — 1번 뷰어·6번 음원 분리. */
(function (root) {
  'use strict';
  if (root.SoohoChat) return;
  var MAX = 6, box = null, list = null, lastAt = 0, lastText = '';
  function css() {
    if (document.getElementById('soohoChatCss')) return;
    var st = document.createElement('style'); st.id = 'soohoChatCss';
    st.textContent = [
      '#soohoChat{position:fixed;right:10px;bottom:96px;z-index:2147483000;width:min(380px,calc(100vw - 20px));max-height:min(62vh,560px);display:flex;flex-direction:column;',
      'background:#b2c7d9;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.28);overflow:hidden;font:14px/1.45 system-ui,-apple-system,"Malgun Gothic","Apple SD Gothic Neo",sans-serif;',
      'transform:translateX(calc(100% + 24px));transition:transform .28s cubic-bezier(.2,.9,.3,1.2)}',
      '#soohoChat.on{transform:none}',
      '#soohoChat[hidden]{display:none}',
      '#soohoChat .sc-head{display:flex;align-items:center;justify-content:space-between;padding:8px 10px 6px 14px;color:#23303b;font-weight:700;font-size:13px}',
      '#soohoChat .sc-close{border:0;background:rgba(255,255,255,.55);color:#23303b;border-radius:999px;padding:4px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
      '#soohoChat .sc-close:hover{background:#fff}',
      '#soohoChat .sc-list{overflow-y:auto;padding:2px 12px 12px;display:flex;flex-direction:column;gap:10px}',
      '#soohoChat .sc-row{display:flex;align-items:flex-start;gap:8px;animation:scIn .3s cubic-bezier(.2,.9,.3,1.3)}',
      '#soohoChat .sc-av{flex:none;width:36px;height:36px;border-radius:14px;background:#fee500;display:grid;place-items:center;font-size:19px}',
      '#soohoChat .sc-body{min-width:0;flex:1}',
      '#soohoChat .sc-name{font-size:12px;color:#3b4a56;margin:0 0 3px 2px}',
      '#soohoChat .sc-line{display:flex;align-items:flex-end;gap:6px}',
      '#soohoChat .sc-bub{position:relative;background:#fff;color:#191919;border-radius:4px 14px 14px 14px;padding:8px 11px;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;max-width:100%;box-shadow:0 1px 1px rgba(0,0,0,.08)}',
      '#soohoChat .sc-time{flex:none;font-size:11px;color:#4f6272;padding-bottom:2px}',
      '#soohoChat .sc-row.again .sc-bub{animation:scShake .35s}',
      '@keyframes scIn{from{opacity:0;transform:translateX(40px) scale(.96)}to{opacity:1;transform:none}}',
      '@keyframes scShake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}',
      '@media (prefers-reduced-motion:reduce){#soohoChat,#soohoChat .sc-row{transition:none;animation:none}}'
    ].join('');
    document.head.appendChild(st);
  }
  function build() {
    if (box) return; css();
    box = document.createElement('div'); box.id = 'soohoChat'; box.hidden = true; box.setAttribute('role', 'log'); box.setAttribute('aria-live', 'polite'); box.setAttribute('aria-label', '알림');
    var head = document.createElement('div'); head.className = 'sc-head';
    var ttl = document.createElement('span'); ttl.textContent = '알림';
    var cl = document.createElement('button'); cl.type = 'button'; cl.className = 'sc-close'; cl.textContent = '닫기 ✕'; cl.addEventListener('click', function (e) { e.stopPropagation(); hideAdd(); close(); });
    head.appendChild(ttl); head.appendChild(cl);
    list = document.createElement('div'); list.className = 'sc-list';
    box.appendChild(head); box.appendChild(list); (document.body || document.documentElement).appendChild(box);
    // 채팅창 밖을 누르면 닫는다 — 알림을 띄운 바로 그 클릭은 빼려고 조금 기다림
    /* 밖을 눌러 닫을 때 그 누름은 다른 일을 하지 않는다 — 재생·단추 동작 없이 닫기만 (2026-12-07 수호: 「밖을 클릭해서 나갈 때는 재생 등 아무 동작을 하지 않는다」) */
    document.addEventListener('pointerdown', function (e) { if (!box || box.hidden) return; if (box.contains(e.target)) return; if (Date.now() - lastAt < 400) return; close(); eat(e); }, true);
    /* 오른쪽으로 밀어 닫기 (2026-12-08 수호: 「옆 채팅창과 메뉴창은 오른쪽으로 슬라이드해서 닫을 수 있어야 해」) — 손가락·마우스, 미는 동안 창이 따라 움직임 */
    var sw = null;
    box.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('button')) { sw = null; return; } sw = { x: e.clientX, y: e.clientY, id: e.pointerId, t: Date.now(), m: e.pointerType === 'mouse' }; });
    function mv(x, y) { if (!sw) return; var dx = x - sw.x; if (dx > 8 && Math.abs(dx) > Math.abs(y - sw.y)) { box.style.transition = 'none'; box.style.transform = 'translateX(' + dx + 'px)'; box.style.opacity = String(Math.max(0.3, 1 - dx / 300)); } }
    function up(x, y) { if (!sw) return; var o = sw; sw = null; var dx = x - o.x, dy = y - o.y; box.style.transition = ''; box.style.transform = ''; box.style.opacity = '';
      if (dx > (o.m ? 90 : 60) && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - o.t < 1200) close(); }
    box.addEventListener('pointermove', function (e) { if (sw && e.pointerId === sw.id) mv(e.clientX, e.clientY); });
    box.addEventListener('pointerup', function (e) { if (sw && e.pointerId === sw.id) up(e.clientX, e.clientY); });
    box.addEventListener('pointercancel', function () { sw = null; box.style.transition = ''; box.style.transform = ''; box.style.opacity = ''; });
    box.addEventListener('touchmove', function (e) { var t = e.touches && e.touches[0]; if (t) mv(t.clientX, t.clientY); }, { passive: true });
    box.addEventListener('touchend', function (e) { var t = e.changedTouches && e.changedTouches[0]; if (t) up(t.clientX, t.clientY); }, { passive: true });
  }
  function eat(e) {
    // 단추를 누른 것이면 알림만 닫고 그 단추는 그대로 작동 (2026-12-10 07:26 수호: 「메뉴창이 열려 있어도 메인 화면의 버튼을 클릭하면 그 버튼이 작동해야 한다」)
    try { var t = e && e.target; if (t && t.closest && t.closest('button, a[href], input, select, textarea, label, [role="button"], [role="slider"], [role="tab"], .btn, .icon-btn')) return; } catch (x) { /* 무시 */ }
    try { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } catch (x) { /* 무시 */ }
    var evs = ['pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'], tm = 0;
    function done() { evs.forEach(function (n) { document.removeEventListener(n, stop, true); }); clearTimeout(tm); }
    function stop(ev) { ev.stopPropagation(); if (ev.cancelable && /^(mouse|click)/.test(ev.type)) ev.preventDefault(); if (ev.type === 'click') done(); }
    evs.forEach(function (n) { document.addEventListener(n, stop, true); }); tm = setTimeout(done, 700);
  }
  function timeText() { var d = new Date(), h = d.getHours(), m = d.getMinutes(); return (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m; }
  function close() { if (!box) return; box.classList.remove('on'); lastText = ''; var b = box; setTimeout(function () { if (!b.classList.contains('on')) { b.hidden = true; list.textContent = ''; } }, 260); }
  /* 닫기를 눌러 닫은 알림은 같은 글이면 다시 보여 주지 않는다 — 이 기기에 기억(최근 300개) (2026-12-10 08:02 수호: 「알림은 닫기를 누르면 같은 알림은 다시 보여 주지 않는다」).
     밖을 눌러 닫거나 밀어서 닫은 것은 그대로(다시 보임) */
  var HK = 'soohoChat.hidden';
  function hideList() { try { var a = JSON.parse(localStorage.getItem(HK) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function hideAdd() { try { if (!list) return; var a = hideList(); Array.prototype.forEach.call(list.querySelectorAll('.sc-bub'), function (b) { var t = String(b.textContent || '').trim(); if (t && a.indexOf(t) < 0) a.push(t); }); localStorage.setItem(HK, JSON.stringify(a.slice(-300))); } catch (e) { /* 무시 */ } }
  function say(text, opt) {
    text = String(text == null ? '' : text).trim(); if (!text) return;
    if (hideList().indexOf(text) >= 0) return;
    opt = opt || {}; build(); lastAt = Date.now();
    if (box.hidden) { list.textContent = ''; box.hidden = false; void box.offsetWidth; }
    box.classList.add('on');
    if (text === lastText && list.lastChild) { var r0 = list.lastChild; r0.classList.remove('again'); void r0.offsetWidth; r0.classList.add('again'); var tm = r0.querySelector('.sc-time'); if (tm) tm.textContent = timeText(); return; }
    lastText = text;
    var row = document.createElement('div'); row.className = 'sc-row';
    var av = document.createElement('div'); av.className = 'sc-av'; av.textContent = opt.icon || root.SoohoChat.icon || '🎸'; av.setAttribute('aria-hidden', 'true');
    var body = document.createElement('div'); body.className = 'sc-body';
    var nm = document.createElement('div'); nm.className = 'sc-name'; nm.textContent = opt.name || root.SoohoChat.name || '프로그램';
    var line = document.createElement('div'); line.className = 'sc-line';
    var bub = document.createElement('div'); bub.className = 'sc-bub'; bub.textContent = text;
    var t = document.createElement('span'); t.className = 'sc-time'; t.textContent = timeText();
    line.appendChild(bub); line.appendChild(t); body.appendChild(nm); body.appendChild(line); row.appendChild(av); row.appendChild(body); list.appendChild(row);
    while (list.children.length > MAX) list.removeChild(list.firstChild);
    list.scrollTop = list.scrollHeight;
  }
  root.SoohoChat = { say: say, close: close, icon: '🎸', name: '프로그램', count: function () { return list ? list.children.length : 0; }, open: function () { return !!(box && !box.hidden && box.classList.contains('on')); } };
})(typeof window !== 'undefined' ? window : globalThis);
