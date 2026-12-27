/* 9번 일렉 솔로 레슨 — 진행. 말하기 → 시범 → 듣기 → 답하기 를 한 구절씩 주고받는다.
   선생님은 실시간 AI(수호의 구독, PC 도우미 또는 Claude 화면). AI 가 없으면 저장된 답이나 대본으로 끝까지 간다. */
(function () {
  'use strict';
  var X = window.SOLO9, $ = function (id) { return document.getElementById(id); }, HOST = 'https://sooho-sound.hotuni.workers.dev', FILE = '/r2/music-learn/solo9-lines-v1.json';
  var store = { get: function (k, d) { try { var v = JSON.parse(localStorage.getItem('solo9.' + k)); return v == null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem('solo9.' + k, JSON.stringify(v)); } catch (e) { /* 가득 차도 레슨은 계속 */ } } };
  var S = { li: Math.min(store.get('at', 0), X.LESSONS.length - 1), si: 0, run: 0, tries: 0, voice: store.get('voice', true), phones: store.get('phones', false), done: store.get('done', {}), talk: [], on: false, last: [] };
  var STOP = {}, live = function (r) { if (r !== S.run) throw STOP; };
  var wait = function (ms, r) { return new Promise(function (ok) { setTimeout(ok, ms); }).then(function () { live(r); }); };

  /* ---------- 화면 ---------- */
  function fit() { var w = innerWidth, h = innerHeight, k = Math.min(w / 1600, h / 1000); $('stage').style.transform = 'translate(' + (w - 1600 * k) / 2 + 'px,' + (h - 1000 * k) / 2 + 'px) scale(' + k + ')'; }
  addEventListener('resize', fit); fit();
  var F0 = 3, F1 = 10, X0 = 96, FW = (1600 - X0 - 20) / (F1 - F0 + 1), Y0 = 40, SH = 58, dots = {};
  var fx = function (f) { return X0 + (f - F0 + 0.5) * FW; }, sy = function (s) { return Y0 + (s - 1) * SH; };
  (function board() {
    var h = '<svg width="1600" height="392" viewBox="0 0 1600 392" role="img" aria-label="기타 지판, 맨 위가 1번 줄">', f, s;
    for (f = F0; f <= F1 + 1; f++) h += '<rect x="' + (X0 + (f - F0) * FW - 3) + '" y="22" width="6" height="326" fill="#b9b3a4"/>';
    [3, 5, 7, 9].forEach(function (f) { h += '<circle cx="' + fx(f) + '" cy="' + (Y0 + 2.5 * SH) + '" r="13" fill="#d9cfb8" opacity=".5"/>'; });
    for (f = F0; f <= F1; f++) h += '<text x="' + fx(f) + '" y="380" text-anchor="middle" font-size="24" font-weight="700" fill="#e9dfc8">' + f + '</text>';
    for (s = 1; s <= 6; s++) h += '<rect x="' + X0 + '" y="' + (sy(s) - (1 + s * 0.5)) + '" width="' + (1600 - X0) + '" height="' + (2 + s) + '" fill="#d8d3c6"/><text x="44" y="' + (sy(s) + 9) + '" text-anchor="middle" font-size="26" font-weight="700" fill="#e9dfc8">' + s + '</text>';
    for (s = 1; s <= 6; s++) for (f = F0; f <= F1; f++) h += '<g id="d' + s + '_' + f + '" visibility="hidden"><circle cx="' + fx(f) + '" cy="' + sy(s) + '" r="27" stroke-width="5"/><text x="' + fx(f) + '" y="' + (sy(s) + 9) + '" text-anchor="middle" font-size="25" font-weight="800">' + X.ko(X.midi(s, f)) + '</text></g>';
    $('board').innerHTML = h + '</svg>';
    for (s = 1; s <= 6; s++) for (f = F0; f <= F1; f++) dots[s + '_' + f] = $('d' + s + '_' + f);
  })();
  var LOOK = { show: ['#25330c', '#a9cf46', '#fff'], play: ['#ffe45c', '#fff', '#25330c'], hear: ['#e4572e', '#fff', '#fff'] };
  function light(list, kind) { list.forEach(function (p) { var g = dots[p[0] + '_' + p[1]]; if (!g) return; var c = LOOK[kind]; g.firstChild.setAttribute('fill', c[0]); g.firstChild.setAttribute('stroke', c[1]); g.lastChild.setAttribute('fill', c[2]); g.setAttribute('visibility', 'visible'); }); }
  function base(st) { for (var k in dots) dots[k].setAttribute('visibility', 'hidden'); if (st && st.show) light(st.show, 'show'); }
  /* 같은 음이 여러 자리에 있으면 이번 단계에서 쓰는 자리를 먼저 고른다(소리만으로는 어느 줄인지 알 수 없다) */
  function placeOf(m, st) { var l = (st.show || []).filter(function (p) { return X.midi(p[0], p[1]) === m; }); if (l.length) return l[0]; for (var s = 1; s <= 6; s++) { var f = m - X.midi(s, 0); if (f >= F0 && f <= F1) return [s, f]; } return null; }
  var who = function (t) { $('who').textContent = t; };
  function text(t) { $('line').textContent = t; $('line').style.fontSize = t.length > 120 ? '33px' : t.length > 90 ? '37px' : ''; }
  function chips(n, st) { var b = $('heard'); b.textContent = ''; n.slice(-12).forEach(function (x) { var c = document.createElement('span'); c.textContent = X.ko(x.midi); if ((st.show || []).some(function (p) { return (X.midi(p[0], p[1]) - x.midi) % 12 === 0; })) c.className = 'good'; b.appendChild(c); }); }
  function panel(quiz) { $('opts').hidden = !quiz; $('heard').hidden = !!quiz; $('cap').textContent = quiz ? '골라 보세요' : '제가 들은 음'; }
  function tabs() { var t = $('tabs'); t.textContent = ''; X.LESSONS.forEach(function (l, i) { var b = document.createElement('button'); b.type = 'button'; b.textContent = l.name; b.setAttribute('aria-current', String(i === S.li)); if (S.done[l.id]) b.className = 'done'; b.onclick = function () { go(i, 0); }; t.appendChild(b); }); }
  function toggles() { $('bVoice').textContent = S.voice ? '목소리 켜짐' : '목소리 꺼짐'; $('bVoice').setAttribute('aria-pressed', S.voice); $('bPhones').textContent = S.phones ? '이어폰으로 듣기' : '스피커로 듣기'; $('bPhones').setAttribute('aria-pressed', S.phones); }

  /* ---------- 소리 (증폭·압축 없음) ---------- */
  var ctx, out, cache = {}, nodes = [];
  function audio() { if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = 0.8; out.connect(ctx.destination); } if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  function pluck(m, tone) {   // 줄 튕김(카플러스-스트롱). 한 번 만들면 꺼내 쓴다
    var k = m + tone; if (cache[k]) return cache[k];
    var sr = ctx.sampleRate, f = 440 * Math.pow(2, (m - 69) / 12), len = Math.floor(sr * (tone === 'lead' ? 3 : 2)), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0), P = sr / f - 0.5, N = Math.floor(P), a = (1 - (P - N)) / (1 + (P - N)), line = new Float32Array(N), i, p = 0, prev = 0, ap = 0, apIn = 0, peak = 0, damp = Math.pow(tone === 'lead' ? 0.35 : 0.2, 1 / f), lp = 0, soft = tone === 'lead' ? 0.55 : 0.3, seed = 7;
    for (i = 0; i < N; i++) { seed = (seed * 16807) % 2147483647; lp += soft * ((seed / 1073741823.5 - 1) - lp); line[i] = lp; }
    for (i = 0; i < len; i++) { var v = line[p], y = damp * 0.5 * (v + prev); prev = v; var z = a * y + apIn - a * ap; apIn = y; ap = z; line[p] = z; p = p + 1 === N ? 0 : p + 1; d[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v); }
    for (i = 0; i < len; i++) d[i] *= 0.9 / (peak || 1) * Math.min(1, (len - i) / (sr * 0.2));
    return cache[k] = b;
  }
  function hiss() { if (cache.h) return cache.h; var n = Math.floor(ctx.sampleRate * 0.05), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), q = 0; for (var i = 0; i < n; i++) { var r = Math.random() * 2 - 1; d[i] = (r - q) * 0.5 * Math.pow(1 - i / n, 3); q = r; } return cache.h = b; }
  function hit(buf, t, vol, dur) { var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.setValueAtTime(vol, t); if (dur) { g.gain.setValueAtTime(vol, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.08); s.stop(t + dur + 0.1); } s.connect(g); g.connect(out); s.start(t); nodes.push(s); s.onended = function () { var i = nodes.indexOf(s); if (i >= 0) nodes.splice(i, 1); }; }
  function hush() { nodes.splice(0).forEach(function (s) { try { s.stop(); } catch (e) { /* 이미 끝남 */ } }); }
  var CH = { Am: [45, 52, 57, 60], F: [41, 48, 53, 57], C: [48, 52, 55, 60], G: [43, 50, 55, 59] }, BPM = { ballad: 72, blues: 84 };
  var beatOf = function (st) { return 60 / BPM[(st.back || {}).style || 'ballad']; };
  function backing(st, t0, bars, quiet) {
    var bt = beatOf(st), b = st.back, i, k;
    for (i = 0; i < bars; i++) { var c = CH[b.chords[i % b.chords.length]], t = t0 + i * 4 * bt;
      for (k = 0; k < 4; k++) hit(hiss(), t + k * bt, k ? 0.1 : 0.18);
      if (quiet) continue;
      if (b.style === 'blues') for (k = 0; k < 4; k++) { hit(pluck(c[0], 'low'), t + k * bt, 0.3, bt * 0.6); hit(pluck(c[0] + (k % 2 ? 9 : 7), 'low'), t + (k + 0.667) * bt, 0.2, bt * 0.28); if (k % 2) c.slice(1).forEach(function (m) { hit(pluck(m, 'low'), t + k * bt, 0.09, bt * 0.3); }); }
      else for (k = 0; k < 8; k++) hit(pluck(c[[0, 1, 2, 3, 2, 1, 2, 3][k]], 'low'), t + k * bt / 2, k ? 0.13 : 0.28, bt * 1.4);
    }
  }
  /* 박자 불과 코드 이름: 소리 시계를 보고 켠다 */
  function lamps(st, t0, bars, r) {
    var bt = beatOf(st), cells = $('beats').children, was = -1;
    (function tick() { if (r !== S.run) return; var b = Math.floor((ctx.currentTime - t0) / bt); if (b >= bars * 4) { for (var i = 0; i < 4; i++) cells[i].className = ''; return; }
      if (b !== was && b >= -4) { was = b; for (i = 0; i < 4; i++) cells[i].className = i <= ((b % 4) + 4) % 4 ? 'on' : ''; $('ch').textContent = b < 0 ? String(b + 5) : st.back.chords[Math.floor(b / 4) % st.back.chords.length]; if (b >= 0 && b % 4 === 0 && st.ends && S.hearing) { base(st); light([st.ends[b / 4]], 'play'); } }
      setTimeout(tick, 25); })();
  }
  function perform(notes, st, r) {   // 시범
    audio(); hush(); var bt = beatOf(st), t0 = ctx.currentTime + 0.12, at = 0, len = notes.reduce(function (a, n) { return a + n[2]; }, 0), bars = Math.max(1, Math.ceil(len / 4));
    backing(st, t0, bars); lamps(st, t0, bars, r);
    notes.forEach(function (n) { var t = t0 + at * bt, d = n[2] * bt; at += n[2]; if (!n[0]) return; hit(pluck(X.midi(n[0], n[1]), 'lead'), t, 0.42, d * 0.95);
      if (!st.hide) { setTimeout(function () { if (r === S.run) { base(st); light([n], 'play'); } }, (t - ctx.currentTime) * 1000); setTimeout(function () { if (r === S.run) base(st); }, (t + d * 0.9 - ctx.currentTime) * 1000); } });
    return wait((bars * 4 * bt + 0.2) * 1000, r).then(function () { hush(); });
  }

  /* ---------- 목소리 ---------- */
  var tts = null; if (window.claude && window.claude.use) window.claude.use('tts').then(function (t) { tts = t; }).catch(function () {});
  function speak(t, r) {
    text(t); var read = 900 + t.length * 60;
    if (!S.voice) return wait(read, r);
    if (tts) return tts.speak(t, { language: 'ko' }).catch(function () { return wait(read, r); }).then(function () { live(r); });
    var y = window.speechSynthesis; if (!y || !window.SpeechSynthesisUtterance) return wait(read, r);
    return new Promise(function (ok) { var u = new SpeechSynthesisUtterance(t), end = 0, began = 0, fin = function () { if (!end) { end = 1; ok(); } };
      u.lang = 'ko-KR'; u.rate = 1.05; var v = y.getVoices().filter(function (v) { return /^ko/i.test(v.lang); })[0]; if (v) u.voice = v;
      S.utter = u; u.onstart = function () { began = 1; }; u.onend = fin; u.onerror = function () { setTimeout(fin, began ? 0 : read); };
      y.cancel(); y.speak(u); setTimeout(function () { if (!began) fin(); }, read + 1500); setTimeout(fin, 5000 + t.length * 260); }).then(function () { live(r); });
  }
  function mute() { try { if (tts) tts.stop(); if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* 무시 */ } }

  /* ---------- 귀 ---------- */
  var mic = null, ear = null, an = null, buf = null;
  function openMic() {
    if (mic) return Promise.resolve(true);
    if (!navigator.mediaDevices || !window.isSecureContext) return Promise.resolve(false);
    return window.soohoPhoneMic({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }).then(function (st) {
      audio(); mic = st; var src = ctx.createMediaStreamSource(st), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(); an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0;
      hp.type = 'highpass'; hp.frequency.value = 70; lp.type = 'lowpass'; lp.frequency.value = 1600; src.connect(hp); hp.connect(lp); lp.connect(an);
      buf = new Float32Array(4096); ear = new window.SoloEar(window.__tunerPitch, window.__tunerRefine); S.micNode = src; return true;
    }).catch(function (e) { console.warn('마이크', e); return false; });
  }
  /* 한 구절 듣기. gap: 새 음이 이만큼 없으면 한마디가 끝난 것(줄이 계속 울려도), bars: 정해진 마디만큼 */
  function hear(st, r) {
    var L = st.listen, bt = beatOf(st), t0 = 0, end = Infinity; ear.reset(); chips([], st); base(st); audio(); S.hearing = true;
    if (L.bars) { var c = ctx.currentTime + 0.15; for (var k = 0; k < 4; k++) hit(hiss(), c + k * bt, 0.3); t0 = c + 4 * bt; end = t0 + L.bars * 4 * bt; backing(st, t0, L.bars, !S.phones); lamps(st, t0, L.bars, r); }
    else { $('ch').textContent = st.back.chords[0]; if (S.phones) { t0 = ctx.currentTime + 0.1; } }
    var seen = 0, mark = null, nextBar = t0;
    return new Promise(function (ok, no) { var began = ctx.currentTime, tm = setInterval(function () {
      if (r !== S.run) { clearInterval(tm); S.hearing = false; return no(STOP); }
      var t = ctx.currentTime; an.getFloatTimeDomainData(buf);
      if (!L.bars && S.phones && t > nextBar - 0.3) { backing(st, nextBar, 1); nextBar += 4 * bt; }
      if (L.bars && t < t0 - bt * 0.4) { return; }
      ear.step(buf, ctx.sampleRate, t); $('lv').style.transform = 'scaleX(' + Math.min(1, Math.sqrt(ear.level) * 2.2) + ')';
      var now = ear.now && ear.cur ? placeOf(ear.cur.midi, st) : null, key = now ? now.join('_') : ''; if (key !== mark) { mark = key; base(st); if (now) light([now], 'hear'); }
      if (ear.notes.length !== seen) { seen = ear.notes.length; chips(ear.notes, st); }
      var n = ear.notes, l = n[n.length - 1];
      if (L.bars ? t > end + 0.25 : l ? t - l.start > L.gap && (!ear.now || t - l.start > L.gap + 0.4) : t - began > 25) {
        clearInterval(tm); S.hearing = false; hush(); base(st); $('lv').style.transform = 'scaleX(0)';
        ok(n.map(function (x) { return { midi: x.midi, start: x.start, end: x.end, bar: L.bars ? Math.max(0, Math.min(L.bars - 1, Math.floor((x.start - 0.06 - t0) / bt / 4 + 0.03))) : 0, beat: (x.start - (L.bars ? t0 : n[0].start)) / bt }; }));
      } }, 25); });
  }

  /* ---------- 실시간 AI 선생님 ---------- */
  var RULE = '너는 일렉 기타 솔로를 가르치는 솔직한 선생님이다. 배우는 사람은 통기타 코드와 노래는 오래 했지만 솔로는 처음이다. 한국어 높임말로, 소리 내어 읽을 말만 한다. 두 문장, 90자 안팎. 칭찬을 부풀리지 말고, 들은 기록에 있는 사실만 말한다. 음색·감정·손 모양은 듣지 못하니 아는 척하지 않는다. 음 이름은 라, 도, 시처럼 한글로. 한 번에 고칠 것 하나만.';
  var AI = { kind: '', sample: null, session: '' };
  function connect() {
    if (AI.kind || AI.busy) return; AI.busy = true;
    var viaClaude = window.claude && window.claude.use ? window.claude.use('sample').catch(function () { return null; }) : Promise.resolve(null);
    viaClaude.then(function (s) {
      if (s) { AI.sample = s; AI.kind = 'sample'; return; }
      var A = window.SoohoAstra, key = ''; try { key = localStorage.getItem('sooho.shKey') || localStorage.getItem('gpv.soundKey') || ''; } catch (e) { /* 무시 */ }
      if (!A || !(A.mine() || key)) return;
      return (A.pc() && A.mine() ? A.start({ wait: true }) : Promise.resolve()).then(function () { return A.fetch('status', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sooho-Drum': 'connect' }, body: '{}', signal: AbortSignal.timeout(90000) }); })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.coach && j.session) { AI.session = j.session; AI.kind = 'pc'; AI.name = A.name(j.model); } else if (j) AI.old = true; });
    }).catch(function (e) { console.warn('AI 연결', e); }).then(function () { AI.busy = false; label(); });
  }
  var label = function () { who(AI.kind === 'pc' ? '선생님: ' + AI.name : AI.kind ? '선생님: Claude' : AI.old ? '선생님: 저장된 레슨 (PC 도우미를 새 판으로 바꾸면 실시간 AI)' : '선생님: 저장된 레슨'); };
  function asking(prompt) {
    var p = AI.kind === 'sample' ? AI.sample(RULE + '\n\n' + prompt, { cache: false, signal: AbortSignal.timeout(25000) }).then(function (x) { return x.text; })
      : window.SoohoAstra.fetch('coach', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sooho-Drum': AI.session }, body: JSON.stringify({ rule: RULE, text: prompt }), signal: AbortSignal.timeout(40000) }).then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.text) throw new Error(j.error || 'AI'); return j.text; }); });
    return p.then(function (t) { var m = /\{[\s\S]*\}/.exec(t), j = m && JSON.parse(m[0]); if (!j || typeof j.say !== 'string' || !j.say.trim()) throw new Error('답 모양'); j.say = j.say.trim().slice(0, 260); return j; });
  }
  /* 지나간 레슨: AI 가 한 답 가운데 누구에게나 맞는 말(keep)을 경우마다 하나씩 남겨, AI 없는 사람에게 꺼내 준다 */
  var lines = store.get('lines', {}), dirty = false;
  fetch(HOST + FILE, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.lines && typeof j.lines === 'object') { for (var k in j.lines) if (!lines[k] && typeof j.lines[k] === 'string') lines[k] = j.lines[k].slice(0, 260); } }).catch(function () {});
  function share() { if (!dirty) return; dirty = false; store.set('lines', lines); fetch(HOST + FILE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, at: Date.now(), lines: lines }) }).then(function (r) { if (!r.ok) dirty = true; }).catch(function () { dirty = true; }); }
  function fill(t, n) { var nm = function (x) { return x ? X.ko(x.midi) : '빈 마디'; }, end = function (b) { return nm(X.last(X.inBar(n, b))); };
    return t.replace(/\{(\w+)\}/g, function (_, k) { return k === 'first' ? nm(n[0]) : k === 'last' ? nm(X.last(n)) : k === 'count' ? n.length : k === 'heard' ? n.slice(0, 9).map(nm).join(', ') : k === 'bar1' ? X.inBar(n, 0).length : k === 'bar2' ? X.inBar(n, 1).length : k === 'end2' ? end(1) : k === 'ends' ? [0, 1, 2, 3].map(end).join(', ') : ''; }); }
  function reply(st, key, c, n, extra) {
    var script = fill(c.say, n), id = X.LESSONS[S.li].id + '.' + st.id + '.' + key;
    var plain = function () { return { say: lines[id] || script, again: !!c.again }; };
    if (!AI.kind || key === 'none') return Promise.resolve(plain());
    var rec = n.map(function (x, i) { var g = n[i + 1] ? n[i + 1].start - x.start : 0; return X.ko(x.midi) + (st.listen && st.listen.bars ? ' ' + (x.bar + 1) + '마디' : '') + (g ? ' (다음 음까지 ' + g.toFixed(2) + '초)' : ' (마지막)'); }).join(', ');
    var p = '레슨: ' + X.LESSONS[S.li].name + '\n원리: ' + X.LESSONS[S.li].idea + '\n방금 시킨 것: ' + st.say + '\n' + (extra || '기기가 들은 기록: ' + (rec || '없음')) + '\n판단: ' + key + (c.again ? ' (한 번 더 하게 한다)' : ' (통과, 다음으로 넘어간다)') + '\n가르칠 뜻: ' + script + '\n시도: ' + (S.tries + 1) + '번째\n지난 대화: ' + (S.talk.slice(-4).join(' / ') || '없음') +
      '\n\n가르칠 뜻을 지키되, 이 사람이 실제로 친 것에 맞춰 새로 말하라. 지난 대화와 같은 문장을 되풀이하지 말라. 새 과제를 주지 말라.\nJSON 하나만: {"say":"이 사람에게 할 말","keep":"같은 상황의 다른 사람 누구에게나 맞는 말(횟수나 특정 음 언급 없이)"}';
    return asking(p).then(function (j) { if (typeof j.keep === 'string' && j.keep.trim() && !/\{/.test(c.say)) { lines[id] = j.keep.trim().slice(0, 260); dirty = true; } return { say: j.say, again: !!c.again, ai: true }; }).catch(function (e) { console.warn('AI 답', e); return plain(); });
  }

  /* ---------- 레슨 진행 ---------- */
  function pick(st, r) { panel(true); var b = $('opts'); b.textContent = ''; return new Promise(function (ok) { st.quiz.opts.forEach(function (o, i) { var k = document.createElement('button'); k.type = 'button'; k.textContent = o; k.onclick = function () { ok(i); }; b.appendChild(k); }); }).then(function (i) { live(r); panel(false); return i; }); }
  async function step(r, from) {
    var L = X.LESSONS[S.li], st = L.steps[S.si]; panel(false); chips([], st); base(st); $('ch').textContent = st.back.chords[0];
    if (from !== 'play') { if (from !== 'demo') await speak(st.say, r); else text(st.say); if (st.demo) await perform(st.demo, st, r); }
    var n = [], key, extra;
    if (st.quiz) { var i = await pick(st, r); key = i === st.quiz.ans ? 'ok' : 'no'; extra = '고른 답: ' + st.quiz.opts[i] + ' (정답: ' + st.quiz.opts[st.quiz.ans] + ')'; }
    else { if (from === 'play') text(st.say); if (!await openMic()) { live(r); await speak('마이크를 켜지 못했습니다. 브라우저의 마이크 허용을 확인한 뒤 「다시 치기」를 눌러 주세요.', r); return; } live(r); n = await hear(st, r); key = n.length ? st.judge(n) : 'none'; }
    var c = key === 'none' ? X.NONE : st.cases[key], a = await reply(st, key, c, n, extra); live(r);
    S.talk.push('나: ' + (extra || n.slice(0, 16).map(function (x) { return X.ko(x.midi); }).join(' ')) + ' → 선생님: ' + a.say); if (S.talk.length > 12) S.talk.shift(); S.last.push({ step: st.id, key: key, notes: n, ai: !!a.ai });
    await speak(a.say, r);
    if (st.after && st.after[key]) await perform(st.after[key], st, r);
    if (a.again && ++S.tries < 4) { if (key === 'none' && S.tries > 1) { stop(); return; } return step(r, 'play'); }
    if (a.again) await speak('여기서 오래 붙잡지 않겠습니다. 다음으로 가고, 나중에 다시 와도 됩니다.', r);
    return advance(r);
  }
  async function advance(r) {
    S.tries = 0; var L = X.LESSONS[S.li];
    if (S.si + 1 < L.steps.length) { S.si++; await wait(500, r); return step(r); }
    S.done[L.id] = 1; store.set('done', S.done); tabs(); share(); base();
    await speak('오늘 깨달은 것은 이것입니다. ' + L.idea, r);
    if (S.li + 1 < X.LESSONS.length) { S.li++; S.si = 0; store.set('at', S.li); tabs(); await wait(1200, r); stop(); text('다음은 「' + X.LESSONS[S.li].name + '」입니다. 준비되시면 시작을 눌러 주세요.'); }
    else { stop(); text('1장을 모두 마치셨습니다. 마음에 드는 레슨은 위에서 골라 다시 하실 수 있습니다.'); }
  }
  function begin(from) { var r = ++S.run; hush(); mute(); audio(); S.hearing = false; S.on = true; $('bGo').textContent = '멈춤'; connect(); step(r, from).catch(function (e) { if (e !== STOP) { console.error(e); stop(); } }); }
  function stop() { S.run++; S.on = false; S.hearing = false; hush(); mute(); panel(false); base(X.LESSONS[S.li].steps[S.si]); $('bGo').textContent = '시작'; $('lv').style.transform = 'scaleX(0)'; }
  function go(i, s) { S.li = i; S.si = s; S.tries = 0; store.set('at', i); tabs(); stop(); text(X.LESSONS[i].name + '. 시작을 눌러 주세요.'); }
  $('bGo').onclick = function () { if (S.on) stop(); else begin(); };
  $('bHear').onclick = function () { begin(X.LESSONS[S.li].steps[S.si].demo ? 'demo' : ''); };
  $('bAgain').onclick = function () { begin('play'); };
  $('bNext').onclick = function () { var r = ++S.run; hush(); mute(); S.on = true; S.hearing = false; $('bGo').textContent = '멈춤'; audio(); connect(); advance(r).catch(function (e) { if (e !== STOP) { console.error(e); stop(); } }); };
  $('bVoice').onclick = function () { S.voice = !S.voice; store.set('voice', S.voice); if (!S.voice) mute(); toggles(); };
  $('bPhones').onclick = function () { S.phones = !S.phones; store.set('phones', S.phones); toggles(); };
  $('ask').onsubmit = function (e) { e.preventDefault(); var q = $('q').value.trim(); if (!q) return; $('q').value = ''; $('q').blur(); stop(); var r = S.run; audio(); connect();
    if (!AI.kind) { text('질문은 실시간 AI 선생님이 연결됐을 때만 답할 수 있습니다. 레슨은 그대로 하실 수 있습니다.'); return; }
    asking('레슨: ' + X.LESSONS[S.li].name + '\n원리: ' + X.LESSONS[S.li].idea + '\n지금 과제: ' + X.LESSONS[S.li].steps[S.si].say + '\n지난 대화: ' + (S.talk.slice(-4).join(' / ') || '없음') + '\n배우는 사람의 질문: ' + q + '\n\n세 문장까지 써도 된다. 모르면 모른다고 한다.\nJSON 하나만: {"say":"대답"}').then(function (j) { live(r); S.talk.push('질문: ' + q + ' → 선생님: ' + j.say); return speak(j.say, r); }).catch(function (x) { if (x !== STOP && r === S.run) text('답을 받지 못했습니다. 잠시 뒤에 다시 물어봐 주세요.'); }); };
  document.addEventListener('visibilitychange', function () { if (document.hidden && S.on) stop(); });
  addEventListener('pagehide', function () { share(); if (mic) mic.getTracks().forEach(function (t) { t.stop(); }); });
  window.__solo9 = { S: S, AI: AI, lines: function () { return lines; }, reply: reply };
  tabs(); toggles(); base(X.LESSONS[S.li].steps[0]); label(); text('안녕하세요. 제가 말하면 기타로 대답하시면 됩니다. 앰프는 깨끗한 소리(클린)로 맞추고 시작을 눌러 주세요.');
})();
