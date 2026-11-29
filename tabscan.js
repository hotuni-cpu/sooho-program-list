/* 공용 악보 인식 엔진 — 수호의 프로그램 1·2·3번이 함께 쓴다 (2026-11-29, Claude).
 * 악보 그림(사진·캡처) -> V4 인식(score-v3.js + score-v4.js + learn.js) -> 타브 자료(tabgp.js 형식) -> 기타프로 파일
 *
 *   TabScan.ready()                      인식 엔진 파일을 불러온다 (이미 있으면 그대로)
 *   TabScan.recognize(그림들, opt)        그림/파일 목록 -> { models, tab, report }
 *   TabScan.toTab(models, opt)           V4 인식 결과(모델 목록, 위에서 아래 순서) -> 타브 자료
 *   TabScan.mount(상자, opt)              "악보 사진 → 기타프로" 작은 화면을 붙인다 (1·2번에서 사용)
 *
 * 박자: 기둥에 붙은 빔·꼬리 개수로 음 길이를 정한다 (없음=4분, 1개=8분, 2개=16분). 기둥이 없으면 4분음표로 보고,
 * 마디가 박자표보다 짧으면 쉼표로 채우고, 길면 음 길이를 반씩 줄여 맞춘다. 줄 번호: 맨 위 줄 = 가장 높은 줄. */
(function (root) {
  'use strict';
  const STD = { 6: [40, 45, 50, 55, 59, 64], 4: [28, 33, 38, 43] };
  const REST_UNITS = { wrest: 16, hrest: 8, qrest: 4, erest: 2, srest: 1, trest: 1 };
  const ALLOWED = [16, 12, 8, 6, 4, 3, 2, 1];

  function base() {
    const s = document.querySelector('script[src*="tabscan.js"]');
    return s ? s.src.replace(/tabscan\.js.*$/, '') : '';
  }
  function load(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src + ' 을(를) 불러오지 못했어요'));
      document.head.appendChild(s);
    });
  }
  let readyP = null;
  function ready() {
    if (root.ScoreV3 && root.ScoreV4 && root.TabGP) return Promise.resolve();
    if (readyP) return readyP;
    const b = base(), v = '?v=4.4.1';
    readyP = (root.ScoreV3 ? Promise.resolve() : load(b + 'score-v3.js' + v))
      .then(() => root.ScoreV4 ? null : load(b + 'score-v4.js' + v))
      .then(() => root.ScoreLearn ? null : load(b + 'learn.js?v=7').catch(() => null))
      .then(() => root.TabGP ? null : load(b + 'tabgp.js' + v))
      .catch(e => { readyP = null; throw e; });
    return readyP;
  }

  // ---------- 그림 준비 ----------
  function toCanvas(src) {
    if (src && src.getContext) return Promise.resolve(src);
    return createImageBitmap(src).then(bm => {
      const k = Math.min(1, 3840 / Math.max(bm.width, bm.height), Math.sqrt(8000000 / (bm.width * bm.height)));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
      if (bm.close) bm.close();
      return c;
    });
  }

  // ---------- 음 길이 ----------
  function fitUnits(u) { for (const a of ALLOWED) if (a <= u + 1e-6) return a; return 1; }
  function fillRests(units) { const out = []; let r = units; while (r >= 1) { const a = fitUnits(r); out.push(a); r -= a; } return out; }

  // 한 마디 안의 사건(음·쉼표)들을 박자표 길이에 맞춘다
  function settle(evs, barUnits) {
    if (!evs.length) return [{ units: barUnits >= 16 ? 16 : fitUnits(barUnits), notes: [], rest: true }].concat(fillRests(barUnits - fitUnits(barUnits)).map(u => ({ units: u, notes: [], rest: true })));
    const known = evs.some(e => e.timed);
    // 박자 정보가 하나도 없으면 마디를 고르게 나눈다
    if (!known) { const u = fitUnits(barUnits / evs.length); evs.forEach(e => { e.units = u; }); }
    let sum = evs.reduce((a, e) => a + e.units, 0), guard = 0;
    while (sum > barUnits && guard++ < 3) { evs.forEach(e => { e.units = Math.max(1, fitUnits(e.units / 2)); }); sum = evs.reduce((a, e) => a + e.units, 0); }
    const out = evs.map(e => ({ units: e.units, notes: e.notes, chord: e.chord, rest: !e.notes.length }));
    if (sum < barUnits) fillRests(barUnits - sum).forEach(u => out.push({ units: u, notes: [], rest: true }));
    return out;
  }

  // ---------- 인식 결과 -> 타브 자료 ----------
  /* models: ScoreV4.analyze 결과 목록 (위에서 아래 순서). opt: { title, artist, bpm, edits(행별 교정 목록, 3번용) } */
  function toTab(models, opt) {
    opt = opt || {};
    const E3 = root.ScoreV3;
    const bars = [], report = { staves: 0, measures: 0, notes: 0, uncertain: 0, timedBeats: 0, guessedBeats: 0, rests: 0 };
    let nLines = 0, timeSig = null, bpm = +opt.bpm || 0;
    models.forEach(m => {
      if (!m || !m.staves) return;
      if (!bpm && m.tempo && +m.tempo.value) bpm = +m.tempo.value;
      const staves = m.staves.slice().sort((a, b) => a.top - b.top);
      staves.forEach(s => {
        const G = s.gap, lines = s.lines.map(l => l.y);
        if (!nLines) nLines = lines.length;
        report.staves++;
        if (!timeSig && s.header && s.header.time && +s.header.time.n && +s.header.time.d) timeSig = [+s.header.time.n, +s.header.time.d];
        const inStaff = d => d.y >= s.top - G * .3 && d.y <= s.bot + G * .3;
        const digits = (m.digits || []).filter(d => !d.ignored && !d.reject && !d.merged && inStaff(d) && /^\d{1,2}$/.test(String(d.label)));
        const rests = (m.rests || []).filter(r => { const y = (r.box[1] + r.box[3]) / 2; return y >= s.top - G && y <= s.bot + G; });
        const chords = (m.texts || []).filter(t => t.kind === 'chord' && (t.value || t.guess) && t.box[3] <= s.top + G * .2 && t.box[3] >= s.top - G * 4.5);
        const rh = s.rhythm || { stems: [], beams: [], flags: [] };
        // 같은 세로줄(한 박)에 있는 숫자 묶기
        const cols = [];
        digits.slice().sort((a, b) => a.x - b.x).forEach(d => {
          const c = cols.find(c => Math.abs(c.x - d.x) < G * .55);
          if (c) { c.ds.push(d); c.x = (c.x * (c.ds.length - 1) + d.x) / c.ds.length; } else cols.push({ x: d.x, ds: [d] });
        });
        const events = cols.map(c => {
          const notes = [], used = {};
          c.ds.forEach(d => {
            let li = 0; lines.forEach((y, i) => { if (Math.abs(y - d.y) < Math.abs(lines[li] - d.y)) li = i; });
            const string = lines.length - 1 - li; if (used[string]) return; used[string] = 1;
            const fret = +d.label;
            if (E3 && E3.eligible && !E3.eligible(d)) report.uncertain++;
            notes.push({ string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret });
          });
          // 음 길이: 가장 가까운 기둥 + 빔/꼬리 개수
          const st = rh.stems.filter(t => Math.abs(t.x - c.x) < G * .45).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
          let units = 4, timed = false;
          if (st) {
            const fl = rh.flags.find(f => Math.abs(f.x - st.x) < G * .25 && f.dir === st.dir);
            const nb = rh.beams.filter(b => st.x >= b.l - G * .22 && st.x <= b.r + G * .22 && b.dir === st.dir && Math.abs(b.y - st.far) < G * 1.1).length;
            const n = fl ? fl.n : nb; units = n >= 2 ? 1 : n === 1 ? 2 : 4; timed = true;
          }
          timed ? report.timedBeats++ : report.guessedBeats++;
          return { x: c.x, notes, units, timed };
        });
        rests.forEach(r => { const u = REST_UNITS[r.label]; if (!u) return; report.rests++; events.push({ x: (r.box[0] + r.box[2]) / 2, notes: [], units: u, timed: true }); });
        events.sort((a, b) => a.x - b.x);
        chords.forEach(t => {
          const v = String(t.value || t.guess).replace(/♭/g, 'b').replace(/♯/g, '#');
          const e = events.find(e => e.x >= t.box[0] - G * .6) || events[events.length - 1];
          if (e && !e.chord) e.chord = v;
        });
        // 마디 나누기: 마디선 사이. 첫 마디선 앞(머리글 칸)에 아무것도 없으면 건너뜀
        const edges = [s.x0].concat((s.bars || []).filter(x => x > s.x0 + G * .3 && x < s.x1 - G * .3).sort((a, b) => a - b), [s.x1]);
        for (let i = 1; i < edges.length; i++) {
          const evs = events.filter(e => e.x > edges[i - 1] && e.x <= edges[i]);
          if (!evs.length) continue;
          bars.push({ evs });
        }
      });
    });
    timeSig = timeSig || [4, 4];
    const barUnits = 16 * timeSig[0] / timeSig[1];
    const tabBars = bars.map(b => ({ beats: settle(b.evs, barUnits) }));
    if (!tabBars.length) tabBars.push({ beats: settle([], barUnits) });
    tabBars.forEach(b => b.beats.forEach(bt => { report.notes += bt.notes.length; }));
    report.measures = tabBars.length;
    const tuning = (STD[nLines] || STD[6]).slice();
    return {
      title: opt.title || '인식한 악보', artist: opt.artist || '', bpm: bpm || 90, timeSig, tuning, capo: 0,
      instrument: nLines === 4 ? 'bass4' : 'acoustic', bars: tabBars, key: null, report,
      // 2번 프로그램 화면에서 재생할 때 쓰는 시간표 (16분음표 하나의 초)
      map: { mode: 'fixed', shift: 0, offset: 0, spu: 60 / (bpm || 90) / 4 }, noteCount: report.notes, dropped: 0, simplified: 0, piano: false
    };
  }

  /** 그림 목록 -> 인식 -> 타브 자료. onProgress(i, n) */
  function recognize(list, opt) {
    opt = opt || {};
    const files = Array.from(list || []);
    return ready().then(() => {
      const models = [];
      let p = Promise.resolve();
      files.forEach((f, i) => {
        p = p.then(() => toCanvas(f)).then(c => new Promise(r => setTimeout(() => r(c), 0))).then(c => {
          if (opt.onProgress) opt.onProgress(i + 1, files.length);
          const m = root.ScoreV4.analyze(c, { first: i === 0, tempo: opt.bpm || 0 });
          models.push(m);
        });
      });
      return p.then(() => {
        const tab = toTab(models, opt);
        return { models, tab, report: tab.report };
      });
    });
  }

  function summary(r) {
    return `${r.staves}줄 · ${r.measures}마디 · 음 ${r.notes}개` + (r.rests ? ` · 쉼표 ${r.rests}` : '') +
      (r.guessedBeats ? ` · 박자를 못 읽은 박 ${r.guessedBeats}개(4분음표로 둠)` : '') + (r.uncertain ? ` · 확실하지 않은 숫자 ${r.uncertain}개` : '');
  }

  /* 작은 화면: 사진 고르기 -> 인식 -> [기타프로 파일 저장] (+ opt.actions: [{label, run(tab, bytes, name)}]) */
  function mount(host, opt) {
    opt = opt || {};
    const box = document.createElement('div');
    box.className = 'tabscan';
    box.style.cssText = 'border:1px solid #cfd8e3;border-radius:12px;padding:10px 12px;margin:8px 0;background:#f7fafd;color:#111;font:14px/1.5 system-ui,sans-serif';
    box.innerHTML = '<b>📷 악보 사진 → 기타프로 파일</b> <span style="color:#596579">' + (opt.hint || '타브 악보 사진(여러 장 가능)을 고르면 숫자·마디·박자를 읽어 .gp 파일로 만들어요.') + '</span>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">' +
      '<label style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:8px;background:#1565c0;color:#fff;cursor:pointer;font-weight:700">사진 고르기<input type="file" accept="image/*" multiple hidden data-f></label>' +
      '<input data-t type="text" placeholder="곡 제목" style="padding:7px;border:1px solid #bbb;border-radius:8px;width:150px">' +
      '<input data-b type="number" min="20" max="300" placeholder="템포" style="padding:7px;border:1px solid #bbb;border-radius:8px;width:80px">' +
      '<span data-acts style="display:inline-flex;gap:8px;flex-wrap:wrap"></span></div>' +
      '<div data-s role="status" style="margin-top:6px;color:#2e4a66;min-height:20px"></div>';
    host.appendChild(box);
    const $ = q => box.querySelector(q), status = t => { $('[data-s]').textContent = t; };
    let last = null;
    const acts = [{ label: '💾 기타프로 파일 저장', run: (tab, bytes, name) => root.TabGP.save(bytes, name).then(r => status(root.TabGP.savedText(r))).catch(e => { if (!e || e.code !== 'declined') throw e; status('저장을 취소했어요.'); }) }].concat(opt.actions || []);
    const btns = acts.map(a => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = a.label; b.disabled = true;
      b.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid #1565c0;background:#fff;color:#1565c0;font-weight:700;cursor:pointer';
      b.onclick = () => { if (!last) return; Promise.resolve(a.run(last.tab, last.bytes, last.name)).catch(e => status('실패: ' + (e && e.message || e))); };
      $('[data-acts]').appendChild(b); return b;
    });
    $('[data-f]').addEventListener('change', e => {
      const files = Array.from(e.target.files || []); e.target.value = '';
      if (!files.length) return;
      const title = $('[data-t]').value.trim() || files[0].name.replace(/\.[^.]+$/, '');
      status('인식 엔진을 준비하는 중…'); btns.forEach(b => { b.disabled = true; });
      recognize(files, { title, bpm: +$('[data-b]').value || 0, onProgress: (i, n) => status(`악보를 읽는 중… ${i} / ${n}`) }).then(r => {
        const bytes = root.TabGP.writeGp(r.tab), name = title.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) + '.gp';
        last = { tab: r.tab, bytes, name };
        btns.forEach(b => { b.disabled = false; });
        status('다 읽었어요: ' + summary(r.report));
        if (opt.onResult) opt.onResult(r.tab, bytes, name);
      }).catch(err => { console.error(err); status('읽지 못했어요: ' + (err && err.message || err)); });
    });
    return box;
  }

  root.TabScan = { ready, recognize, toTab, mount, summary };
})(typeof window !== 'undefined' ? window : globalThis);
