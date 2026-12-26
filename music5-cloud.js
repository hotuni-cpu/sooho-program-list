/* 수호의 프로그램 리스트 — 5번 수호 뮤직의 기기 사이 이어 쓰기와 음원 정보 읽기
 * PC에서 나눈 노래를 mp3 여섯 개와 정보 하나로 수호의 저장소(R2 music-score, 잠금 폴더)에 두고 휴대폰에서 받는다.
 *   m5__<번호>__vocals.mp3 … · m5__<번호>__meta.json     <번호> = 곡 열쇠(이름|크기)의 SHA-256 앞 16자
 * mp3 는 풀 때 앞에 짧은 빈 소리가 붙고 그 길이가 브라우저마다 다르다. 원래 소리 한 토막을 정보에 같이 넣어 두고, 받은 뒤 맞춰 보아 그만큼 잘라 낸다. */
(function (root) {
  'use strict';
  const HOST = 'https://sooho-sound.hotuni.workers.dev', DIR = '/r2/music-score', PRE = 'm5__', OK = 'sooho.m5.owner', E = root.StemEngine, FIT = 4096, REACH = 3000;
  const key = () => { try { return (localStorage.getItem('sooho.shKey') || localStorage.getItem('gpv.soundKey') || '').trim(); } catch (e) { return ''; } };
  const hash = async t => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map(b => b.toString(16).padStart(2, '0')).join('');
  async function req(method, name, body, type) {
    const h = { Authorization: 'Bearer ' + key() }; if (type) h['Content-Type'] = type;
    const r = await fetch(HOST + DIR + name, { method, headers: h, body, cache: 'no-store', credentials: 'omit' });
    if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error(r.status === 403 ? '저장소를 쓸 권한이 없어요' : '저장소 오류 ' + r.status);
    return r;
  }
  /* 수호만 쓰기: 관리자 암호를 서버가 확인한다. 한 번 확인한 기기는 인터넷이 없어도 열린다 → 'ok' · 'no' · 'offline' */
  async function owner(k) {
    k = (k || key()).trim(); if (!k) return 'no';
    const mark = await hash('m5:' + k);
    try {
      const r = await fetch(HOST + '/admin-room', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ key: k, action: 'access' }) });
      if (r.ok && (await r.json()).admin) { localStorage.setItem('sooho.shKey', k); localStorage.setItem(OK, mark); return 'ok'; }
      if (r.status === 401 || r.status === 403) { localStorage.removeItem(OK); return 'no'; }
    } catch (e) { /* 인터넷 없음 */ }
    return localStorage.getItem(OK) === mark ? 'ok' : 'offline';
  }

  const id = async k => (await hash(k)).slice(0, 16), file = (i, part) => '/' + encodeURIComponent(PRE + i + '__' + part);
  async function list() {   // → Map(번호 → { parts, at })
    const out = new Map(); let c = '';
    do {
      const r = await (await req('GET', '?p=' + PRE + (c ? '&c=' + encodeURIComponent(c) : ''))).json();
      r.items.forEach(o => { const m = /^m5__([0-9a-f]{16})__(\w+)\./.exec(o.name); if (!m) return; const v = out.get(m[1]) || { parts: [], at: '' }; if (m[2] === 'meta') v.at = o.at; else v.parts.push(m[2]); out.set(m[1], v); });
      c = r.cursor;
    } while (c);
    return out;
  }
  const getMeta = async i => (await req('GET', file(i, 'meta.json'))).json();

  /* ---------- 올리기 ---------- */
  // 악기마다 소리에 알맞은 용량. 보컬·기타는 그대로, 나머지는 조금 줄여 326곡이 무료 공간(10GB)에 들어가게 한다
  const RATE = { vocals: 128, guitar: 128, drums: 112, piano: 96, other: 96, bass: 80 };
  function toMp3(pcm, kbps) {
    return new Promise((ok, no) => { const w = new Worker(E.base + 'mp3-worker.js'); w.onerror = e => { w.terminate(); no(new Error(e.message || 'mp3 오류')); };
      w.onmessage = e => { w.terminate(); if (e.data.err) no(new Error(e.data.err)); else ok(new Blob(e.data.parts, { type: 'audio/mpeg' })); }; w.postMessage({ id: 1, pcm, sr: E.SR, kbps }, [pcm.buffer]); });
  }
  const mono = (a, at, n) => { const o = new Int16Array(n); for (let i = 0; i < n; i++) { const j = (at + i) * 2; o[i] = j >= 0 && j + 1 < a.length ? (a[j] + a[j + 1]) >> 1 : 0; } return o; };
  // 맞춰 볼 토막: 앞 1분 안에서 소리가 가장 큰 곳
  function loudest(a) { let top = 0, at = REACH; for (let i = REACH; i + FIT < Math.min(a.length / 2 - REACH, E.SR * 60); i += FIT) { let s = 0; for (let k = 0; k < FIT; k += 7) s += Math.abs(a[(i + k) * 2]); if (s > top) { top = s; at = i; } } return { at, top }; }
  const slim = m => { const o = Object.assign({}, m); ['lists', 'state', 'stems'].forEach(k => delete o[k]); return o; };
  const putMeta = async (i, m) => req('PUT', file(i, 'meta.json'), JSON.stringify(slim(m)), 'application/json');
  const silent = (m, n) => !!(m.peaks && m.peaks[n] && Math.max(...m.peaks[n]) < 1);   // 그 악기가 없는 곡: 올리지 않고 받을 때 빈 소리로 채운다
  async function push(k, tell) {
    const i = await id(k), names = E.SOURCES, m0 = await E.get(k); let fit = null, done = 0;
    for (const n of names) {
      const a = await E.stemInt16(k, n);
      if (a && !silent(m0, n)) { const q = loudest(a); if (!fit || q.top > fit.top) fit = { stem: n, at: q.at, top: q.top, pcm: Array.from(mono(a, q.at, FIT)) }; await req('PUT', file(i, n + '.mp3'), await toMp3(a, RATE[n]), 'audio/mpeg'); }
      if (tell) tell(++done / names.length);
    }
    const m = await E.updateMeta(k, { cloud: i, m5at: Date.now(), fit }); await putMeta(i, m); return m;
  }

  /* ---------- 받기 ---------- */
  // 받은 소리가 몇 표본 밀렸나: 원래 토막과 가장 닮은 자리
  function shiftOf(L, R, fit) {
    const T = fit.pcm; let best = 0, bs = -Infinity;
    const at = (d, step) => { let c = 0, e = 0; for (let i = 0; i < T.length; i += step) { const j = fit.at + d + i, v = j >= 0 && j < L.length ? L[j] + R[j] : 0; c += v * T[i]; e += v * v; } return c / Math.sqrt(e + 1e-9); };
    for (let d = -REACH; d <= REACH; d++) { const s = at(d, 4); if (s > bs) { bs = s; best = d; } }
    const b = best; bs = -Infinity; for (let d = b - 3; d <= b + 3; d++) { const s = at(d, 1); if (s > bs) { bs = s; best = d; } }
    return best;
  }
  async function pull(i, tell) {
    const m = await getMeta(i), n = Math.round(m.dur * E.SR), get = async s => { const r = await req('GET', file(i, s + '.mp3')); return E.decode(await r.arrayBuffer()); };
    const order = E.SOURCES.filter(s => m.peaks && m.peaks[s]); let shift = 0, done = 0, first = null;
    if (m.fit) { const a = await get(m.fit.stem); shift = shiftOf(a.left, a.right, m.fit); first = [m.fit.stem, a]; if (tell) tell(1 / (order.length + 1)); }
    const cut = x => { const o = new Float32Array(n); if (shift >= 0) o.set(x.subarray(shift, shift + n)); else o.set(x.subarray(0, n + shift), -shift); return o; };
    const stems = {}; order.forEach(s => { stems[s] = async () => { if (silent(m, s)) { done++; return [new Float32Array(n), new Float32Array(n)]; } const a = first && first[0] === s ? first[1] : await get(s); if (first && first[0] === s) first = null; if (tell) tell((++done + 1) / (order.length + 1)); return [cut(a.left), cut(a.right)]; }; });
    const saved = await E.save({ key: m.key, name: m.name, size: m.size, dur: m.dur, ms: m.ms, backend: m.backend, overlap: m.overlap }, stems);
    if (order.some(s => !saved.peaks[s])) { await E.remove(m.key); throw new Error('노래를 다 받지 못했어요'); }
    const keep = slim(m); ['key', 'peaks', 'bytes', 'at'].forEach(k => delete keep[k]); return E.updateMeta(m.key, keep);
  }
  async function remove(i) { for (const s of E.SOURCES) await req('DELETE', file(i, s + '.mp3')); await req('DELETE', file(i, 'meta.json')); }

  /* ---------- 노래 파일 안의 제목·가수·장르·그림 (mp3 ID3v2, m4a) ---------- */
  async function tags(f) {
    const out = {}; try {
      const head = new Uint8Array(await f.slice(0, 10).arrayBuffer());
      if (head[0] === 73 && head[1] === 68 && head[2] === 51) {
        const v = head[3], syn = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3], b = new Uint8Array(await f.slice(10, 10 + syn(head, 6)).arrayBuffer());
        const text = (a, enc) => new TextDecoder(['euc-kr', 'utf-16', 'utf-16be', 'utf-8'][enc] || 'utf-8').decode(a).replace(/\0+/g, ' ').trim();
        if (v >= 3) for (let o = 0; o + 10 < b.length && b[o];) {
          const nm = String.fromCharCode(...b.subarray(o, o + 4)), n = v === 4 ? syn(b, o + 4) : new DataView(b.buffer, o + 4).getUint32(0), d = b.subarray(o + 10, o + 10 + n); o += 10 + n; if (!n) break;
          const to = { TIT2: 'title', TPE1: 'artist', TCON: 'genre' }[nm]; if (to) out[to] = text(d.subarray(1), d[0]);
          if (nm === 'APIC') { let p = 1; while (p < d.length && d[p]) p++; const mime = text(d.subarray(1, p), 3); p += 2; const wide = d[0] === 1 || d[0] === 2; while (p < d.length && (d[p] || (wide && d[p + 1]))) p += wide ? 2 : 1; out.pic = new Blob([d.subarray(p + (wide ? 2 : 1))], { type: mime || 'image/jpeg' }); }
        }
      } else if (String.fromCharCode(...head.subarray(4, 8)) === 'ftyp') {
        const walk = async (a, z, path) => { for (let o = a; o + 8 <= z;) {
          const h = new DataView(await f.slice(o, o + 16).arrayBuffer()); let n = h.getUint32(0), skip = 8; const nm = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
          if (n === 1 && h.byteLength >= 16) { n = Number(h.getBigUint64(8)); skip = 16; } if (n === 0) n = z - o; if (n < 8) return;
          if (nm === path[0]) { if (path.length > 1) return walk(o + skip + (nm === 'meta' ? 4 : 0), o + n, path.slice(1));
            const b = new Uint8Array(await f.slice(o + skip, o + n).arrayBuffer()), dv = new DataView(b.buffer);
            for (let q = 0; q + 24 < b.length;) { const len = dv.getUint32(q); if (len < 24) break; const k = String.fromCharCode(b[q + 4], b[q + 5], b[q + 6], b[q + 7]), val = b.subarray(q + 24, Math.min(q + len, q + 8 + dv.getUint32(q + 8))), to = { '©nam': 'title', '©ART': 'artist', '©gen': 'genre' }[k]; if (to) out[to] = new TextDecoder().decode(val); if (k === 'covr') out.pic = new Blob([val]); q += len; }
            return; }
          o += n; } };
        await walk(0, f.size, ['moov', 'udta', 'meta', 'ilst']);
      }
      if (out.pic) { const im = await createImageBitmap(out.pic), s = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 160; c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 160, 160); out.cover = c.toDataURL('image/jpeg', 0.8); }
    } catch (e) { console.warn('음원 정보', e); }
    delete out.pic; ['title', 'artist', 'genre'].forEach(k => { if (!out[k]) delete out[k]; else out[k] = out[k].slice(0, 200); }); return out;
  }

  root.Music5Cloud = { owner, id, list, getMeta, putMeta, push, pull, remove, tags, _shiftOf: shiftOf };
})(window);
