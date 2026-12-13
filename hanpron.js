/* 영어 가사 → 소리 나는 대로 한글 (2026-12-13 수호: 「영어 가사를 소리 나는 대로 읽는 가사로 바꾸는 버튼」「up on 이면 "어폰" 이렇게 유창한 영어로 들리게끔」)
 * 낱말 소리: CMU 발음 사전(cmudict.txt, 공개 자료) — 없는 낱말은 글자로 어림.
 * 이어 읽기: 한 줄 전체를 소리(음소)로 이어 놓고 다시 음절로 나눈다 →
 *   ① 받침이 다음 낱말 모음으로 넘어감(up on → 어폰) ② 모음 사이 t·d 는 ㄹ(out of → 아우러브) ③ 자음 앞 끝소리는 받침으로(bearded barley → 비어딛 발리)
 *   ④ 약하게 읽는 짧은 낱말(the·to·and·of·a) ⑤ 붙어서 줄어드는 말(want to → 워너) ⑥ 모음 뒤 r 은 안 읽음(barley → 발리, beard → 비어드)
 * HanPron.load() → 사전 받기(한 번). HanPron.words(['up','on']) → [{h:'어', glue:false},{h:'폰', glue:true}] (glue = 앞 낱말에 붙여 씀)
 * 저사양 기기: 사전을 통째로 나누지 않고 글 하나로 두고 낱말마다 찾기만(메모리 적게). 줄마다 결과는 기억 */
(function (root) {
  'use strict';
  var BASE = (function () { try { var s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*(\?.*)?$/, '') : ''; } catch (e) { return ''; } })();
  var DICT = null, loading = null, MEMO = new Map();
  function load() {
    if (DICT) return Promise.resolve(true);
    /* 사전은 페이지와 같은 곳에서(다른 공용 파일처럼 'cmudict.txt') — 스크립트 주소로 찾으면 Claude 창 안에서 엉뚱한 곳을 받아 모든 낱말을 글자로 어림했다(20:09 수호 화면: 이아우위어싸…).
       받은 글이 정말 사전인지(the·you 가 있는지) 보고, 아니면 스크립트 주소로 한 번 더 */
    var ok = function (t) { return t && t.indexOf('\nthe ') >= 0 && t.indexOf('\nyou ') >= 0; };
    var get = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error('사전 ' + r.status); return r.text(); }).then(function (t) { t = '\n' + String(t).replace(/\r/g, ''); if (!ok(t)) throw new Error('사전 내용이 아님'); return t; }); };
    if (!loading) loading = get('cmudict.txt').catch(function () { return BASE ? get(BASE + 'cmudict.txt') : Promise.reject(new Error('사전 없음')); })
      .then(function (t) { DICT = t; MEMO.clear(); return true; }).catch(function (e) { loading = null; console.warn('발음 사전', e); return false; });
    return loading;
  }
  function look(w) { if (!DICT) return null; var i = DICT.indexOf('\n' + w + ' '); if (i < 0) return null; var j = DICT.indexOf('\n', i + 1); return DICT.slice(i + w.length + 2, j < 0 ? undefined : j).trim().split(' '); }
  // 약하게 읽는 낱말 · 붙어서 줄어드는 말
  var WEAK = { the: 'DH AH0', to: 'T AH0', and: 'AE0 N', a: 'AH0', of: 'AH0 V', an: 'AH0 N', for: 'F ER0', your: 'Y UH1 R', "you're": 'Y UH1 R', 'gonna': 'G AA1 N AH0', 'wanna': 'W AA1 N AH0', 'gotta': 'G AA1 T AH0', 'oh': 'OW1' };
  var BREAK = { oh: 1, ooh: 1, ah: 1, aah: 1, oo: 1, whoa: 1, woah: 1, yeah: 1, hey: 1 };
  var OVR = { lead: 'L IY1 D', live: 'L IH1 V', tear: 'T IH1 R', wind: 'W IH1 N D' };   // 사전 첫 소리가 노래에서 드문 것
  var PAIR = { 'want to': 'W AA1 N AH0', 'going to': 'G AA1 N AH0', 'got to': 'G AA1 T AH0', 'let me': 'L EH1 M IY0', 'give me': 'G IH1 M IY0', 'kind of': 'K AY1 N AH0' };
  // 글자로 어림(사전에 없는 낱말)
  function guess(w) {
    var out = [], s = w.replace(/e$/, ''), i = 0, V = { a: 'AE1', e: 'EH1', i: 'IH1', o: 'AA1', u: 'AH1', y: 'IY0' };
    var D = { ee: 'IY1', ea: 'IY1', oo: 'UW1', ou: 'AW1', ow: 'OW1', ai: 'EY1', ay: 'EY1', oa: 'OW1', oi: 'OY1', oy: 'OY1', th: 'TH', sh: 'SH', ch: 'CH', ph: 'F', ng: 'NG', ck: 'K', qu: 'K W', wh: 'W' };
    var C = { b: 'B', c: 'K', d: 'D', f: 'F', g: 'G', h: 'HH', j: 'JH', k: 'K', l: 'L', m: 'M', n: 'N', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', v: 'V', w: 'W', x: 'K S', z: 'Z' };
    while (i < s.length) { var two = s.slice(i, i + 2); if (D[two]) { out.push.apply(out, D[two].split(' ')); i += 2; continue; } var c = s[i]; if (V[c]) out.push(V[c]); else if (C[c]) out.push.apply(out, C[c].split(' ')); i++; }
    return out.length ? out : null;
  }
  var isV = function (p) { return /\d$/.test(p); }, base = function (p) { return p.replace(/\d$/, ''); }, str = function (p) { var m = /(\d)$/.exec(p); return m ? +m[1] : null; };
  // 한글 짜 맞추기
  var LJ = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', VJ = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', TJ = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  function syl(o, v, c) { var a = LJ.indexOf(o || 'ㅇ'), b = VJ.indexOf(v), t = TJ.indexOf(c || ''); if (a < 0) a = 11; if (b < 0) b = 18; if (t < 0) t = 0; return String.fromCharCode(0xAC00 + (a * 21 + b) * 28 + t); }
  var ON = { B: 'ㅂ', CH: 'ㅊ', D: 'ㄷ', DH: 'ㄷ', F: 'ㅍ', G: 'ㄱ', HH: 'ㅎ', JH: 'ㅈ', K: 'ㅋ', L: 'ㄹ', M: 'ㅁ', N: 'ㄴ', NG: 'ㅇ', P: 'ㅍ', R: 'ㄹ', S: 'ㅅ', SH: 'ㅅ', T: 'ㅌ', TH: 'ㅆ', V: 'ㅂ', W: 'ㅇ', Y: 'ㅇ', Z: 'ㅈ', ZH: 'ㅈ', FL: 'ㄹ' };
  var CO = { P: 'ㅂ', B: 'ㅂ', T: 'ㅅ', D: 'ㄷ', K: 'ㄱ', G: 'ㄱ', M: 'ㅁ', N: 'ㄴ', NG: 'ㅇ', L: 'ㄹ', FL: 'ㄹ' };
  var VOW = { AA: 'ㅏ', AE: 'ㅐ', AH: 'ㅓ', AO: 'ㅗ', AW: 'ㅏ', AY: 'ㅏ', EH: 'ㅔ', ER: 'ㅓ', EY: 'ㅔ', IH: 'ㅣ', IY: 'ㅣ', OW: 'ㅗ', OY: 'ㅗ', UH: 'ㅜ', UW: 'ㅜ' };
  var TAIL = { AW: 'ㅜ', AY: 'ㅣ', EY: 'ㅣ', OY: 'ㅣ' };   // 두 소리 모음의 뒷소리(따로 한 음절)
  var GW = { 'ㅏ': 'ㅘ', 'ㅓ': 'ㅝ', 'ㅐ': 'ㅙ', 'ㅔ': 'ㅞ', 'ㅣ': 'ㅟ', 'ㅗ': 'ㅝ', 'ㅜ': 'ㅜ' }, GY = { 'ㅏ': 'ㅑ', 'ㅓ': 'ㅕ', 'ㅐ': 'ㅒ', 'ㅔ': 'ㅖ', 'ㅗ': 'ㅛ', 'ㅜ': 'ㅠ', 'ㅣ': 'ㅣ' };
  var SCH = { CH: 'ㅣ', JH: 'ㅣ', SH: 'ㅣ', ZH: 'ㅣ' };   // 홀로 남은 자음: 치·지·시·지, 나머지는 ㅡ
  function words(list) {
    var key = list.join(' '); if (MEMO.has(key)) return MEMO.get(key);
    var W = list.map(function (w) { return { raw: w, w: String(w || '').toLowerCase().replace(/[^a-z']/g, '').replace(/^'+|'+$/g, '') }; });
    var res = W.map(function () { return { h: '', glue: false }; });
    // 소리 줄 세우기
    var P = [];   // {p, wi, o(철자에 o)}
    for (var i = 0; i < W.length; i++) {
      var x = W[i];
      if (!x.w || !/[a-z]/.test(x.w)) { res[i] = { h: String(x.raw || '').replace(/[^가-힣A-Za-z0-9]/g, ''), glue: false, keep: true }; P.push({ br: true }); continue; }
      var ph = null, pair = i + 1 < W.length ? PAIR[x.w + ' ' + W[i + 1].w] : null;
      if (pair) { ph = pair.split(' '); pair = true; }
      else if (OVR[x.w]) ph = OVR[x.w].split(' ');
      else ph = (WEAK[x.w] && W.length > 1 ? WEAK[x.w].split(' ') : null) || look(x.w) || look(x.w.replace(/'/g, '')) || (x.w.slice(-2) === "in" && look(x.w + 'g') ? look(x.w + 'g').map(function (q) { return q === 'NG' ? 'N' : q; }) : null) || guess(x.w);
      if (x.w === 'the' && i + 1 < W.length && /^[aeiou]/.test(W[i + 1].w)) ph = ['DH', 'IY0'];
      if (BREAK[x.w] && P.length) P.push({ br: true });   // oh 등 감탄사는 앞 낱말과 이어 읽지 않음 (20:40 수호: 「oh 는 오로 따로, 마우쓰 오 · 드레스 오~」)
      var oo = /o/.test(x.w) && !/a/.test(x.w);
      (ph || []).forEach(function (q) { P.push({ p: q, wi: i, o: oo }); });
      if (pair) { i++; res[i] = { h: '', glue: true, keep: true }; }
    }
    // t·d 가 모음 사이(뒤 모음이 약하거나 다음 낱말)면 ㄹ
    for (var k = 1; k + 1 < P.length; k++) { var a = P[k]; if (!a.p || (base(a.p) !== 'T' && base(a.p) !== 'D')) continue; var pv = P[k - 1], nx = P[k + 1];
      if (pv.p && nx.p && pv.wi === a.wi && isV(pv.p) && isV(nx.p) && (str(nx.p) === 0 || nx.wi !== a.wi)) a.p = 'FL'; }   // 낱말 첫소리 t·d 는 그대로(to → 투), r 뒤도 그대로(bearded)
    // 음절 만들기 (끊긴 자리 br 마다 따로)
    var S = [];   // {o, v, c, wi, moved, ln(L 겹침 허용)}
    var seg = []; P.concat([{ br: true }]).forEach(function (q) { if (!q.br) { seg.push(q); return; } build(seg); seg = []; });
    function addCons(c, wi) { S.push({ o: ON[c] || 'ㅇ', v: SCH[c] || 'ㅡ', c: '', wi: wi, ex: true }); }
    var LONG = /[ㅣ]$/;
    function coda(prev, c, end) {   // 앞 음절 받침으로 — 못 넣으면 false. 다음 낱말의 첫 자음(the green 의 g)은 받침으로 당기지 않음
      if (!prev || prev.c || prev.wi !== c.wi) return false;
      if (c.p === 'D' && (end || prev.lv)) return false;   // 줄 끝·긴 모음 뒤 d 는 「드」(리드·비사이드)
      if (c.p === 'R') { if (/[ㅣㅔㅞㅖㅟ]/.test(prev.v) && !prev.ex) S.push({ o: 'ㅇ', v: 'ㅓ', c: '', wi: c.wi }); return true; }   // 비어·헤어, 그 밖은 안 읽음
      if (CO[c.p]) { prev.c = CO[c.p] === 'ㄷ' ? 'ㄷ' : CO[c.p]; return true; }
      return false;
    }
    function build(q) {
      var C = [], first = true;
      for (var j = 0; j <= q.length; j++) {
        var t = q[j];
        if (t && !isV(t.p)) { C.push({ p: base(t.p), wi: t.wi }); continue; }
        var prev = first ? null : S[S.length - 1];
        if (!t) {   // 줄 끝: 남은 자음
          C.forEach(function (c, n) { if (n === 0 && coda(prev, c, true)) return; if (c.p === 'R') { if (n === 0 && prev && prev.wi === c.wi && /[ㅣㅔㅞㅖㅟ]/.test(prev.v) && !prev.ex) S.push({ o: 'ㅇ', v: 'ㅓ', c: '', wi: c.wi }); return; } addCons(c.p, c.wi); });
          break;
        }
        // 첫소리 고르기
        var on = null, gl = null, rest = C.slice();
        var last = rest[rest.length - 1];
        if (last && (last.p === 'W' || last.p === 'Y')) { gl = last.p; rest.pop(); var b2 = rest[rest.length - 1];
          if (b2 && (gl === 'Y' ? b2.p !== 'R' && b2.p !== 'L' : /^(K|G|HH)$/.test(b2.p))) { on = rest.pop(); } }
        else if (last) { on = rest.pop(); }
        if (on && on.p === 'NG') { if (prev && !prev.c) prev.c = 'ㅇ'; on = null; }   // ng 뒤 모음은 이어 읽지 않음(싱잉)
        // 사이에 남은 자음: 첫째는 앞 음절 받침, 나머지는 ㅡ 음절
        rest.forEach(function (c, n) { var pv2 = !first ? S[S.length - 1] : null; if (n === 0 && coda(pv2, c)) return; if (c.p === 'R') return; addCons(c.p, c.wi); });
        var vb = base(t.p), vj = VOW[vb] || 'ㅓ'; if (vb === 'AA' && t.o) vj = 'ㅗ';
        if (on && on.p === 'SH') gl = gl || 'Y';
        if (gl === 'W') vj = GW[vj] || vj; else if (gl === 'Y') vj = GY[vj] || vj;
        var oj = on ? (ON[on.p] || 'ㅇ') : 'ㅇ', pS = S[S.length - 1];
        if (on && gl === 'Y' && (on.p === 'T' || on.p === 'D')) { oj = on.p === 'T' ? 'ㅊ' : 'ㅈ'; }   // don't you → 돈츄, hold your → 홀쥬어
        // L 첫소리: 같은 낱말 안 모음 뒤·자음 묶음 뒤·앞 낱말에서 넘어온 L 이면 앞 음절 받침 ㄹ 도 (발리·플레이·텔릿)
        if (on && on.p === 'L' && pS && !pS.c && !first && (on.wi === t.wi ? pS.wi === t.wi : true)) pS.c = 'ㄹ';   // 같은 낱말 안(발리·플레이) 또는 앞 낱말에서 넘어온 l(텔릿)
        if (on && on.p === 'FL' && pS && !pS.c && on.wi === t.wi && false) pS.c = 'ㄹ';
        var lv = /^(IY|EY|AY|OW|UW|AW|OY)$/.test(vb);
        S.push({ o: oj, v: vj, c: '', wi: t.wi, moved: !!(on && on.wi !== t.wi), lv: lv && !TAIL[vb] });
        if (TAIL[vb]) S.push({ o: 'ㅇ', v: TAIL[vb], c: '', wi: t.wi, lv: true });
        if (vb === 'ER' && C.length === 0) { /* 어 */ }
        C = []; first = false;
      }
    }
    // 낱말마다 모으기
    S.forEach(function (s) { var r = res[s.wi]; if (!r || r.keep) return; r.h += syl(s.o, s.v, s.c); if (s.moved) r.glue = true; });
    res.forEach(function (r, n) { if (!r.keep && !r.h) r.glue = n > 0; delete r.keep; });
    if (res.length) res[0].glue = false;
    MEMO.set(key, res); if (MEMO.size > 600) MEMO.delete(MEMO.keys().next().value);
    return res;
  }
  root.HanPron = { load: load, ready: function () { return !!DICT; }, words: words, line: function (list) { var r = words(list); return r.map(function (x, i) { return (i && !x.glue ? ' ' : '') + x.h; }).join(''); } };
})(typeof window !== 'undefined' ? window : globalThis);
