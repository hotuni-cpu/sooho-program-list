/* 노래 이름에서 제목과 가수 가려내기 (2026-12-27 수호: 「가수와 제목을 인지하는 엔진」)
 * 차례: 가수·밴드 이름 목록(artists5.txt) → 목록에 없거나 양쪽 다 가수 이름이면 무료 음악 검색 → 그래도 모르면 후보만 돌려준다(짐작으로 채우지 않는다).
 * artists5.txt 는 한 줄에 가수 하나: 「보여 줄 이름|다른 정식 이름;별명|별명」, 앞의 * 는 한국 가수. 앞줄일수록 널리 알려진 가수라 이름이 겹치면 앞줄을 쓴다. 자료: Wikidata (CC0)
 * 밖으로는 노래 이름만 나간다. */
(function (root) {
  'use strict';
  const norm = t => String(t || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), ko = t => /[가-힣]/.test(t);
  const names = new Map(), show = [], kr = [], rows = []; let base = 0; const rank = i => i >= base ? 0 : i + 1;   // 사용자가 가르쳐 준 가수가 맨 앞
  let wait = null;   // 이름 → { i: 몇째 가수, s: 정식 이름이면 1, 별명이면 0 }
  function load(text) {
    text.split('\n').forEach(l => { if (!l) return; const k = l[0] === '*', [top, more] = (k ? l.slice(1) : l).split(';'), a = top.split('|'), i = show.push(a[0]) - 1; kr[i] = k; rows[i] = l;
      const put = (x, s) => { const n = norm(x), o = names.get(n); if (n && (!o || (s && !o.s))) names.set(n, { i, s }); }; a.forEach(x => put(x, 1)); if (more) more.split('|').forEach(x => put(x, 0)); }); base = show.length;
  }
  const learn = t => { t = String(t || '').trim(); const n = norm(t); if (n && !names.has(n)) { kr[show.length] = ko(t); rows[show.length] = t; names.set(n, { i: show.push(t) - 1, s: 1 }); } };   // 사용자가 고친 가수도 다음부터 알아본다
  const ready = () => wait || (wait = fetch('artists5.txt?v=1').then(r => { if (!r.ok) throw new Error('가수 이름 목록 ' + r.status); return r.text(); }).then(load).catch(e => { wait = null; throw e; }));
  const bare = t => t.replace(/\s*[([（][^()[\]（）]*[)\]）]\s*/g, ' ').trim(), inner = t => [...t.matchAll(/[([（]([^()[\]（）]+)[)\]）]/g)].map(m => m[1]);

  // 군더더기([MV], (Lyrics), [가사_Lyrics] …) 빼기
  const JUNK = /\bm\/?v\b|뮤직\s?비디오|official|lyrics?|가사|해석|자막|\baudio\b|\bvideo\b|visuali[sz]er|\bnarr\.|\bhd\b|\bhq\b|\b4k\b|1080p|720p|고음질|color coded|special clip|live clip|performance|teaser|세로\s?라이브|\bsub\b/i;
  // 모이세스에서 내보낸 이름의 꼬리 「-Db major-72bpm-442hz」: 제목에서 떼고 조와 빠르기를 알려 준다
  const TAIL = /[-_\s]+([A-G])([b#♭♯]?)[\s_]?(major|minor|maj|min|m)?[-_\s]+(\d{2,3}(?:\.\d+)?)\s?bpm(?:[-_\s]+(\d{3}(?:\.\d+)?)\s?hz)?(?:\s*\(\d+\))?\s*$/i;
  function mark(t) { const m = TAIL.exec(t); return m ? { title: t.slice(0, m.index).trim(), key: m[1].toUpperCase() + m[2].replace('♭', 'b').replace('♯', '#') + (/^m(in|$)/i.test(m[3] || '') ? 'm' : ''), bpm: +m[4], hz: +m[5] || 0 } : null; }
  function tidy(t) {
    const tail = mark(t); if (tail && tail.title) t = tail.title;
    const x = t.replace(/[([【「][^()[\]【】「」]*[)\]】」]/g, s => JUNK.test(s) ? '\u0001' : s).replace(/\u0001\s*\d{1,2}\s*$/, '').replace(/\u0001/g, ' ').replace(/\s+(official\s+(music\s+)?(video|audio|mv)|m\/v|mv|lyrics?|lyric video|가사)\s*$/i, '').replace(/^\s*\[[^\]]*\]\s*(?=\S)/, '').replace(/^\s*\d{1,3}\s*[.)]\s+/, '').replace(/\s+/g, ' ').replace(/^[\s\-–—|_]+|[\s\-–—|_]+$/g, '');
    return x || t.trim();
  }
  const unquote = t => t.replace(/^\s*(['"‘“「『])(.+)(['"’”」』])\s*$/, '$2').trim();
  // 한글 제목 뒤의 영어 뜻풀이는 뺀다. (Live)·(Inst.)처럼 다른 녹음이라는 말은 남긴다
  function titleText(t) { t = unquote(t); const s = t.replace(/\s*[([（]([^()[\]（）]+)[)\]）]/g, (all, x) => ko(bare(t)) && !ko(x) && !/live|inst|remix|acoustic|ver|cover|demo|\d/i.test(x) ? '' : all).replace(/\s+/g, ' ').trim(); return s || t; }

  // 한 이름의 여러 모양: 그대로, 괄호 뺀 것, 괄호 속, 한글만, 영어만
  function forms(t) { t = unquote(String(t || '')).replace(/^by\s+/i, ''); const b = bare(t), h = b.replace(/[^가-힣\s\d]+/g, ' ').replace(/\s+/g, ' ').trim(), l = b.replace(/[가-힣]+/g, ' ').replace(/\s+/g, ' ').trim(), a = [t, b, ...inner(t)]; if (/[가-힣]/.test(h) && /[A-Za-z]{2}/.test(l)) a.push(h, l); return { b, h, all: a.filter(norm) }; }
  // 이 글이 가수 이름인가 → { i, name: 보여 줄 이름, s: 믿을 만한가 } 또는 null. 한국 가수는 적힌 한글 그대로, 외국 가수는 공식 영어 이름으로
  const face = (i, h) => kr[i] && h && ko(h) ? h : show[i];
  function who(t) {
    const f = forms(t), hit = f.all.map(x => names.get(norm(x))).filter(Boolean);
    if (hit.length) { const g = hit[0], n = norm(f.b); const d = f.all.some(x => ko(x) && (names.get(norm(x)) || {}).i === g.i) && f.all.some(x => !ko(x) && (names.get(norm(x)) || {}).i === g.i); return { i: g.i, d, name: face(g.i, ko(f.b) ? f.h : ''), s: d || !!g.s && n.length > (ko(n) ? 2 : 3) }; }
    const many = f.b.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bwith\b|\s[xX×]\s)\s*/).filter(Boolean); if (many.length > 1) { const w = many.map(x => names.get(norm(x))); if (w[0]) return { i: w[0].i, name: many.map((x, k) => w[k] ? face(w[k].i, x) : x).join(', '), s: !!w[1] }; }
    return null;
  }
  const plain = t => { t = unquote(t); return ko(bare(t)) ? bare(t).replace(/([가-힣\d)])\s+[A-Za-z][A-Za-z .'&-]*$/, '$1') : t; };   // 목록에 없는 가수: 한글 뒤에 되풀이한 영어 이름을 뺀다

  // 이름만 보고 나누기 → { title, artist, sure, parts: [왼쪽, 오른쪽] 또는 [전체], at: 가수로 보이는 쪽 }
  function split(raw) {
    const t = tidy(raw), out = (P, at, sure) => ({ title: titleText(P.length > 1 ? P[1 - Math.max(0, at)] : P[0]), artist: at >= 0 ? (who(P[at]) || { name: plain(P[at]) }).name : '', sure, parts: P, at });
    const q = /^(.*?)\s*['"‘“「『]([^'"’”」』]{2,})['"’”」』]\s*(.*)$/.exec(t), rest = q && [q[1], q[3]].map(x => x.replace(/^[\s_|\-–—:]+|[\s_|\-–—:]+$/g, '')).filter(Boolean);
    if (q && rest.length === 1 && /(^|\s)['"‘“「『]/.test(t)) { const w = who(rest[0]), r = out([rest[0], q[2]], 0, !!w); if (!w) r.artist = ''; r.quoted = true; return r; }
    let P = t.split(/\s+[-–—|~_:／/]\s+|\s*[|｜]\s*|\s*[–—]\s*/).map(x => x.trim()).filter(x => norm(x));
    if (P.length < 2) { const m = /^([^-_]+)[-_]([^-_]+)$/.exec(t); if (m && (who(m[1]) || who(m[2]))) P = [m[1].trim(), m[2].trim()]; }
    if (P.length < 2) return Object.assign(out([t], -1, false), { artist: '' });
    const W = P.map(who), known = W.map((w, i) => w ? i : -1).filter(i => i >= 0);
    // 양쪽 다 가수 이름이면(「Yellow - Coldplay」): 한글과 영어 이름이 함께 적힌 쪽, 아니면 훨씬 널리 알려진 쪽
    if (P.length === 2 && known.length === 2) { const [x, y] = W, p = rank(x.i), q = rank(y.i), a = x.d !== y.d ? (x.d ? 0 : 1) : x.s && p < 3000 && p * 8 < q ? 0 : y.s && q < 3000 && q * 8 < p ? 1 : -1; if (a >= 0) return out(P, a, true); }
    if (known.length === 1) { const a = known[0], b = P.findIndex((x, i) => i !== a), two = a < b ? [P[a], P[b]] : [P[b], P[a]]; return out(two, a < b ? 0 : 1, W[a].s); }
    return Object.assign(out(P.slice(0, 2), -1, false), { title: titleText(P.slice(0, 2).join(' - ')), artist: '' });
  }

  /* 무료 음악 검색: iTunes Search API(열쇠 없음, 1분에 20번쯤) → MusicBrainz(1초에 한 번). 둘 다 노래 이름만 보낸다 */
  let last = 0; const slow = async ms => { const w = last + ms - Date.now(); last = Math.max(Date.now(), last + ms); if (w > 0) await new Promise(ok => setTimeout(ok, w)); };
  const json = async u => { const r = await fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error('검색 ' + r.status); return r.json(); };
  // 애플은 한국 가게에 노래가 없어 미국 가게에서 찾는다(한글로 찾아도 나온다). 답의 제목은 영어로 오는 때가 많다
  const apple = async term => { await slow(3200); return (await json('https://itunes.apple.com/search?media=music&entity=song&limit=25&country=US&term=' + encodeURIComponent(term))).results.map(x => ({ title: x.trackName || '', artist: x.artistName || '', dur: x.trackTimeMillis / 1000 })); };
  const brainz = async term => { const u = 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=25&query=' + encodeURIComponent(term.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')); let r; for (let i = 0; !r; i++) { await slow(1200); try { r = await json(u); } catch (e) { if (i > 1) throw e; } } return r.recordings.filter(x => x.score >= 80).map(x => ({ title: x.title, artist: (x['artist-credit'] || []).map(a => a.name + (a.joinphrase || '')).join(''), dur: (x.length || 0) / 1000 })); };
  const near = (a, b) => forms(a).all.some(x => forms(b).all.some(y => { x = norm(x); y = norm(y); return x === y || (Math.min(x.length, y.length) > 3 && (x.includes(y) || y.includes(x))); }));
  const key = t => forms(t).all.map(x => norm(x).replace(/^the(?=.{3})/, '')), sameArtist = (a, b) => { const x = who(a), y = who(b); if (x && y && x.i === y.i) return true; const k = key(b); return key(a).some(v => k.includes(v)); };
  const exact = (x, b) => { const k = names.get(norm(x)), w = who(b); return !!(k && w && k.i === w.i) || key(b).includes(norm(x).replace(/^the(?=.{3})/, '')); };   // 띄어 쓴 이름은 조각이 통째로 맞을 때만
  const nameOf = t => { const w = who(t); return w ? w.name : plain(t); };

  /* raw: 파일 이름이나 파일 안의 제목, tag: 파일 안의 가수, dur: 길이(초) → { title, artist, sure, more: [{ title, artist }], off: 인터넷에서 못 찾음 } */
  async function find(raw, tag, dur, seek) {
    await ready().catch(() => {}); const r = split(raw), P = r.parts, done = (title, artist, sure, more) => ({ title, artist, sure, more: more || [], off });
    let off = false; const ask = async term => { const out = []; for (const f of seek || (ko(term) && P.length === 1 ? [brainz, apple] : [apple, brainz])) out.push(async () => { try { return await f(term); } catch (e) { off = true; return []; } }); return out; };
    tag = String(tag || '').replace(/\s*-\s*topic$/i, '').trim(); if (/\b(official|vevo|records?|entertainment|channel)\b|채널|unknown|알 수 없/i.test(tag) && !who(tag)) tag = '';
    if (tag && P.length === 1) return done(r.title, nameOf(tag), true);
    if (tag) for (const a of [0, 1]) if (sameArtist(P[a], tag) && !sameArtist(P[1 - a], tag)) return done(titleText(P[1 - a]), nameOf(P[a]), true);
    if (r.sure) return done(r.title, r.artist, true);
    const more = [], add = (title, artist) => { if (artist && !more.some(x => norm(x.title) === norm(title) && norm(x.artist) === norm(artist))) more.push({ title, artist }); }, word = p => bare(unquote(p)) || p;
    if (P.length === 2) {
      for (const get of await ask(P.map(word).join(' '))) {
        const v = [0, 0]; for (const h of await get()) for (const a of [0, 1]) if (sameArtist(P[a], h.artist)) v[a] += near(P[1 - a], h.title) ? 3 : 1;
        const a = v[0] >= v[1] ? 0 : 1; if (v[a] > 0 && v[a] > v[1 - a] * 2) return done(titleText(P[1 - a]), nameOf(P[a]), true);
      }
      if (r.at === 0 && !r.quoted) return done(r.title, r.artist, true, [{ title: titleText(P[0]), artist: nameOf(P[1]) }]);   // 왼쪽이 아는 가수이고 아니라는 증거가 없다
      (r.quoted ? [0] : [0, 1]).forEach(a => add(titleText(P[1 - a]), nameOf(P[a]))); if (r.at === 1) more.reverse(); return done(r.quoted ? r.title : titleText(P.join(' - ')), '', false, more);
    }
    // 「YB 나는 나비」처럼 띄어 쓰기만 한 이름: 나눠 볼 만한 자리마다 검색 답과 대 본다. 제목만 있으면 같은 제목이고 길이까지 맞는 가수가 하나뿐일 때만 믿는다
    const w = word(P[0]).split(/\s+/), cuts = []; for (let i = 1; i < w.length; i++) { const x = w.slice(0, i).join(' '), y = w.slice(i).join(' '); cuts.push([y, x], [x, y]); }
    const guess = cuts.filter(c => { const k = names.get(norm(c[1])); return k && k.s && norm(c[1]).length > 1; }), hit = [];
    for (const get of await ask(word(P[0]))) {
      const H = await get(), both = cuts.filter(c => H.some(h => exact(c[1], h.artist) && (near(c[0], h.title) || (guess.includes(c) && ko(c[0]) !== ko(h.title))))); if (both.length) { both.sort((x, y) => y[1].length - x[1].length); return done(titleText(both[0][0]), nameOf(both[0][1]), true); }
      H.filter(h => key(h.title).some(k => key(P[0]).includes(k))).forEach(h => hit.push(h)); const ids = L => [...new Map(L.map(h => [(who(h.artist) || { i: norm(h.artist) }).i, h])).values()], all = ids(hit), close = dur ? ids(hit.filter(h => h.dur && Math.abs(h.dur - dur) <= 3)) : [];
      if (close.length === 1) return done(r.title, nameOf(close[0].artist), true, all.filter(h => h !== close[0]).slice(0, 4).map(h => ({ title: r.title, artist: nameOf(h.artist) })));
      if (all.length) { (close.length ? close : all).slice(0, 5).forEach(h => add(r.title, nameOf(h.artist))); return done(r.title, '', false, more); }
      if (dur) ids(H.filter(h => h.dur && Math.abs(h.dur - dur) <= 2)).slice(0, 3).forEach(h => add(r.title, nameOf(h.artist)));
    }
    guess.forEach(c => add(titleText(c[0]), nameOf(c[1]))); return done(r.title, '', false, more.slice(0, 5));
  }
  // 이 가수의 다른 이름들(찾기용): 「오아시스」로 찾아도 Oasis 가 나오게
  const also = t => { const w = t && names.size ? who(t) : null; return w ? rows[w.i] : ''; };
  const same = (a, b) => { const x = names.get(norm(a)); return !!x && x.i === (who(b) || {}).i; };   // 찾기에서 한글로 쓰든 영어로 쓰든 같은 가수인가
  const api = { find, split, tidy, who, learn, load, ready, same, also, mark, apple, brainz, count: () => show.length }; if (typeof module === 'object' && module.exports) module.exports = api; else root.SongName = api;
})(typeof self !== 'undefined' ? self : this);
