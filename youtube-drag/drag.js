(() => {
  'use strict';
  let armed;
  function videoLink() {
    const u = new URL(location.href);
    const id = u.pathname === '/watch' ? u.searchParams.get('v') :
      u.pathname.match(/^\/(?:shorts|live)\/([\w-]{11})\/?$/)?.[1];
    return /^[\w-]{11}$/.test(id || '') ? 'https://youtu.be/' + id : '';
  }
  function release() {
    if (!armed) return;
    const {el, attr, style, priority} = armed;
    armed = null;
    if (attr === null) el.removeAttribute('draggable');
    else el.setAttribute('draggable', attr);
    el.style.setProperty('-webkit-user-drag', style, priority);
  }
  window.addEventListener('pointerdown', e => {
    release();
    const el = e.target;
    if (e.pointerType !== 'mouse' || e.button !== 0 || !videoLink() ||
        !(el instanceof HTMLElement) || !el.closest('#movie_player, .html5-video-player') ||
        !el.matches('video, .html5-video-container, .html5-video-player, .ytp-cued-thumbnail-overlay-image') ||
        el.closest('.ad-showing, .ytp-miniplayer-ui, .ytp-player-minimized, a, button, [role="slider"]')) return;
    armed = {el, attr:el.getAttribute('draggable'), style:el.style.webkitUserDrag,
      priority:el.style.getPropertyPriority('-webkit-user-drag'), link:videoLink()};
    el.draggable = true;
    el.style.setProperty('-webkit-user-drag', 'element', 'important');
  }, true);
  window.addEventListener('dragstart', e => {
    if (!armed || armed.el !== e.target || !e.dataTransfer || videoLink() !== armed.link) return;
    const dt = e.dataTransfer;
    dt.clearData();
    dt.effectAllowed = 'copy';
    dt.setData('text/uri-list', armed.link);
    dt.setData('text/plain', armed.link);
    const badge = document.createElement('canvas');
    badge.width = 210; badge.height = 38;
    const ctx = badge.getContext('2d');
    ctx.fillStyle = '#17472a'; ctx.fillRect(0,0,210,38);
    ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = 'white';
    ctx.fillText('수호 악보에 영상 링크 놓기', 12, 25);
    dt.setDragImage(badge, 12, 19);
    e.stopPropagation();
  }, true);
  for (const name of ['pointerup','dragend','pagehide']) window.addEventListener(name, release, true);
  window.addEventListener('pointercancel', () => { if (armed) release(); }, true);
})();
