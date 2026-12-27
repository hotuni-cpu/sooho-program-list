// 관리자 화면에서 새 배포를 확인했을 때만 짧게 한 번. 소리 재생 허용 전이나 연주 중이면 보류한다.
(() => {
  if (/ SoohoRelease\/1\b/.test(navigator.userAgent || '')) return; // 안드로이드 알림과 중복 방지
  const key = 'sooho.releaseTone.v1';
  let pending = '', busy = false;
  const admin = () => { try { return localStorage.getItem('gpv.role') === 'admin'; } catch { return false; } };
  function playing() {
    const active = doc => doc?.querySelector('body.gpv-playing,#btnPlay.is-playing');
    return active(document) || Array.from(document.querySelectorAll('iframe')).some(f => active(f.contentDocument));
  }
  async function ring() {
    if (!pending || busy || !admin() || document.hidden || playing()) return;
    const version = pending;
    if (version <= (localStorage.getItem(key) || '')) { pending = ''; return; }
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    busy = true;
    let ctx;
    try {
      ctx = new AudioContext();
      if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 400))]);
      if (ctx.state !== 'running' || playing() || document.hidden || !admin()) return;
      if (version <= (localStorage.getItem(key) || '')) return;
      const tone = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(.12, t + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, t + .32);
      tone.connect(gain).connect(ctx.destination);
      tone.start(t); tone.stop(t + .33);
      const audio = ctx;
      tone.onended = () => audio.close().catch(() => {});
      ctx = null;
      pending = '';
      localStorage.setItem(key, version);
    } finally {
      if (ctx) ctx.close().catch(() => {});
      busy = false;
    }
  }
  function retry() {
    if (!pending || busy) return;
    const op = navigator.locks ? navigator.locks.request(key, {ifAvailable:true}, lock => lock && ring()) : ring();
    op.catch(() => {});
  }
  window.soohoRelease = (html, current) => {
    if (!admin()) return;
    // 목록과 각 프로그램의 판 중 가장 최근 날짜. 예전 캐시가 뒤늦게 도착해도 다시 울리지 않는다.
    let version = '';
    for (const m of html.matchAll(/(?:upgraded: '|name="sooho-list" content=")(\d{4}-\d\d-\d\d \d\d:\d\d)/g))
      if (m[1] > version) version = m[1];
    if (!version) return;
    const last = localStorage.getItem(key);
    if (!last && current) localStorage.setItem(key, current);
    if (version > (last || current || '') && version > pending) pending = version;
    retry();
  };
  for (const name of ['pointerup','keydown','visibilitychange','pageshow'])
    window.addEventListener(name, retry, true);
  // 목록이 감싼 뷰어는 목록에서 확인한다. 단독 뷰어도 같은 배포 신호를 받는다.
  const me = document.querySelector('meta[name="sooho-upgrade"]')?.content;
  if (me && window.top === window) {
    let checking = false;
    setInterval(async () => {
      if (!admin() || checking || document.hidden) return;
      checking = true;
      try {
        const res = await fetch('index.html?t=' + Date.now(), {cache:'no-store'});
        if (res.ok) window.soohoRelease(await res.text(), me);
      } catch {} finally { checking = false; }
    }, 10000);
  }
})();
