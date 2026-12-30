/* 레슨 영상 저장소(Backblaze) 연결 창. 9번(solo)·12번(bass) 화면의 「영상 저장소 연결」을 누를 때만 받는다.
   2026-12-30 수호: 이 일에 수호 뮤직 화면을 쓰지 않는다 → 5번에 있던 칸을 레슨 화면으로 옮겼다. 기타와 베이스는 서로 다른 계정이라 그 화면의 레슨만 연결한다.
   열쇠는 서버(worker/guest.js admin keys)가 써 보고 읽어 본 뒤 잠가서 둔다. 이 기기·주소·코드에는 남기지 않는다. 관리자 암호는 공유악보와 같은 자리(sooho.shKey)를 쓴다 */
window.filmStore = function (kind, name, done) {
  'use strict';
  var KEY = 'sooho.shKey', saved = ''; try { saved = localStorage.getItem(KEY) || ''; } catch (e) { saved = ''; }
  function el(t, css, text) { var x = document.createElement(t); if (css) x.style.cssText = css; if (text) x.textContent = text; return x; }
  var d = el('dialog', 'width:min(440px,calc(100vw - 32px));padding:20px;border:0;border-radius:16px;background:var(--card);color:var(--ink);font:inherit'), f = el('form'), box = {}, trim = function (v) { return v.replace(/[\s\u200b-\u200f\u2060\ufeff]/g, ''); };
  function field(id, label, value, hint, secret) { var l = el('label', 'display:block;margin:0 0 10px;font-size:15px;color:var(--soft)', label), i = el('input', 'display:block;width:100%;height:44px;margin-top:4px;padding:0 12px;border:1px solid var(--soft);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit'); i.type = secret ? 'password' : 'text'; i.value = value; i.placeholder = hint; i.autocomplete = 'off'; i.autocapitalize = 'off'; i.spellcheck = false; i.name = id; l.append(i); f.append(l); box[id] = i; return l; }
  f.append(el('h2', 'margin:0 0 6px;font-size:20px', name + ' 영상 저장소'), el('p', 'margin:0 0 14px;color:var(--soft);font-size:15px', 'Backblaze 화면에 나온 것을 그대로 넣으세요. 열쇠는 잠가서 서버에만 둬요.'));
  field('url', 'Endpoint', '', 's3.us-west-004.backblazeb2.com'); field('bucket', '버킷 이름', '', 'sooho-' + kind + '-…'); field('id', 'keyID', '', ''); field('secret', 'applicationKey', '', '', true);
  var pass = field('pass', '수호의 관리자 암호 (공유악보와 같은 암호)', saved, '', true); pass.hidden = !!saved; if (saved) pass.style.display = 'none';
  var msg = el('p', 'margin:0 0 12px;min-height:1.5em;font-size:15px'), row = el('div', 'display:flex;gap:10px;justify-content:flex-end'), css = 'height:44px;padding:0 18px;border:0;border-radius:12px;font:inherit;font-weight:800;cursor:pointer;', no = el('button', css + 'background:transparent;color:var(--ink)', '닫기'), go = el('button', css + 'background:var(--lime);color:var(--bg)', '연결');
  msg.setAttribute('role', 'status'); no.type = 'button'; no.onclick = function () { d.close(); }; row.append(no, go); f.append(msg, row); d.append(f); d.addEventListener('close', function () { d.remove(); });
  f.onsubmit = function (e) {
    e.preventDefault(); var key = box.pass.value.trim(); if (!key) { msg.textContent = '관리자 암호를 넣으세요.'; return; } go.disabled = true; msg.textContent = '연결해 보는 중';
    fetch('https://sooho-guest.hotuni.workers.dev/g/admin', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, credentials: 'omit', cache: 'no-store', body: JSON.stringify({ action: 'keys', film: kind, guest: { url: trim(box.url.value), bucket: trim(box.bucket.value), id: trim(box.id.value), secret: trim(box.secret.value) } }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw Object.assign(new Error(j.error || '연결하지 못했어요 (' + r.status + ')'), { status: r.status }); return j; }); }, function () { throw new Error('인터넷 연결을 확인하세요.'); })
      .then(function () { try { localStorage.setItem(KEY, key); } catch (e2) { /* 다음에 다시 물으면 된다 */ } box.secret.value = ''; f.textContent = ''; f.append(el('h2', 'margin:0 0 8px;font-size:20px', '연결했어요'), el('p', 'margin:0 0 14px', name + ' 영상을 이 저장소로 옮길 수 있어요. 영상은 지금처럼 볼 수 있어요.'), no); no.focus(); if (done) done(); })
      .catch(function (e3) { go.disabled = false; if (e3.status === 401) { pass.hidden = false; pass.style.display = 'block'; box.pass.value = ''; msg.textContent = '관리자 암호가 맞지 않아요. 다시 넣으세요.'; box.pass.focus(); } else msg.textContent = e3.message; });
  };
  document.body.append(d); d.showModal(); box.url.focus();
};
