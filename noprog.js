/* noprog.js — 「…하는 중」 진행 안내를 화면에 띄우지 않는다. 모든 프로그램 공통 (2026-12-10 08:07~08:08 수호: 「그냥 기능만 실행하면 돼, 뭐뭐 찾는 중 이런 것도 하지 마」 「내 프로그램에서 싹 다 빼」).
   화면 글자가 「…찾는 중…」「…받는 중 40%」「확인 중…」처럼 진행 안내로 바뀌면 그 글을 비운다(기능은 그대로 돈다).
   단추 글자는 건드리지 않는다(단추가 비면 안 되므로 — 단추에 「…중」이 들어가는 곳은 각 프로그램에서 따로 뺌). 악보 그림(alphaTab) 안은 보지 않는다(가볍게). */
(function () {
  'use strict';
  if (window.__soohoNoProg) return; window.__soohoNoProg = true;
  var RE = /(는|준비|확인|계산|생각|분석|처리|변환|연결|설치|업로드|다운로드)\s?중(?=$|[\s…\.!,·(%\d이입])/;
  var SKIP = 'button, [role="button"], .btn, .icon-btn, .at-surface, svg, script, style, textarea, input, select, option, [data-np-skip]';   /* [data-np-skip] = 지난 기록을 보여 주는 칸(도움말 창) — 12-14 20:13 */
  function fix(t) {
    if (!t || t.nodeType !== 3) return; var s = t.nodeValue, p = t.parentElement; if (!p) return;
    if (!s || s.length > 400 || !RE.test(s)) { if (p.__npHid && String(p.textContent || '').trim()) { p.style.visibility = ''; p.__npHid = false; } return; }
    if (p.closest && p.closest(SKIP)) return;
    var row = p.closest && p.closest('.sc-row'); if (row) { row.remove(); return; }   // 알림 말풍선이면 그 줄째로
    t.nodeValue = '';
    if (/\b(pill|chip)\b/.test(p.className || '') && !String(p.textContent || '').trim()) { p.style.visibility = 'hidden'; p.__npHid = true; }   // 빈 딱지는 자리만 두고 안 보이게(옆 것이 안 밀리게)
  }
  function scan(n) {
    if (!n) return;
    if (n.nodeType === 3) { fix(n); return; }
    if (n.nodeType !== 1 || (n.closest && n.closest(SKIP))) return;
    var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), k = 0, x;
    while ((x = w.nextNode()) && k++ < 3000) fix(x);
  }
  function start() {
    scan(document.body);
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) { var m = ms[i];
        if (m.type === 'characterData') fix(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) scan(m.addedNodes[j]); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
