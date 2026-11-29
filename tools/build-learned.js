/* Claude 안 「수호의 프로그램 리스트」 저장소(db)에서 꺼낸 학습 자료 -> GitHub 학습 파일
 *   node tools/build-learned.js <꺼낸폴더>
 * <꺼낸폴더> 는 ArtifactData list ... out_dir 로 저장한 폴더 (shapes/*.json, fixes/*.json, state/*.json).
 * 만드는 파일 (기존 내용과 합침, 지우지 않음):
 *   learned.json        숫자·코드 모양 학습(ScoreLearn 형식) + 가사 글자 교정 규칙(lyric.sub) + 그린 기호
 *   learned-fixes.json  파일 지문별 고친 답 (같은 악보 파일을 다시 넣으면 그대로 적용)
 * 공개 저장소이므로 가사 문장 기억(lyric.mem)·곡별 기록(songs)·원본 그림은 넣지 않는다 (AGENTS.md 규칙). */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), dir = process.argv[2];
if (!dir) { console.log('사용: node tools/build-learned.js <꺼낸폴더>'); process.exit(1); }
const readDir = sub => { const d = path.join(dir, sub); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => ({ id: f.replace(/\.json$/, ''), v: JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')) })) : []; };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch (e) { return d; } };

// 1) 모양 학습
const L = readJson('learned.json', { app: 'sooho-tab-learn', v: 1, samples: [] });
L.samples = L.samples || [];
const have = new Map(L.samples.map(s => [s.l + '|' + s.z, s]));
let added = 0, bumped = 0;
readDir('shapes').forEach(({ v }) => {
  if (!v || typeof v.l !== 'string' || !Array.isArray(v.items)) return;
  v.items.forEach(it => {
    if (!it || typeof it.z !== 'string') return;
    const k = v.l + '|' + it.z, h = have.get(k);
    if (h) { if ((+it.n || 1) > h.n) { h.n = +it.n || 1; bumped++; } return; }
    const s = { l: v.l, r: +it.r || 1, n: +it.n || 1, t: +it.t || 0, z: it.z };
    L.samples.push(s); have.set(k, s); added++;
  });
});
// 가사 글자 교정 규칙(문장 아님)과 그린 기호만
const state = Object.fromEntries(readDir('state').map(({ id, v }) => [id, v]));
if (state.lyric && state.lyric.sub) {
  L.lyric = L.lyric || { sub: {}, ok: {}, lines: 0 };
  Object.keys(state.lyric.sub).forEach(c => { const t = L.lyric.sub[c] || (L.lyric.sub[c] = {}); Object.keys(state.lyric.sub[c]).forEach(k => { t[k] = Math.max(t[k] || 0, +state.lyric.sub[c][k] || 0); }); });
  Object.keys(state.lyric.ok || {}).forEach(c => { L.lyric.ok = L.lyric.ok || {}; L.lyric.ok[c] = Math.max(L.lyric.ok[c] || 0, +state.lyric.ok[c] || 0); });
  delete L.lyric.mem;
}
if (state.symbols && state.symbols.syms) { L.symbols = L.symbols || {}; Object.keys(state.symbols.syms).forEach(k => { const v = state.symbols.syms[k]; if (!L.symbols[k] || (+v.t || 0) > (+L.symbols[k].t || 0)) L.symbols[k] = v; }); }
delete L.songs;
L.app = 'sooho-tab-learn'; L.v = 1; L.saved = new Date().toISOString();
fs.writeFileSync(path.join(root, 'learned.json'), JSON.stringify(L));

// 2) 고친 답
const F = readJson('learned-fixes.json', { app: 'sooho-fixes', v: 1, fixes: {} });
let fixN = 0;
readDir('fixes').forEach(({ id, v }) => {
  if (!v || !Array.isArray(v.digits)) return;
  const cur = F.fixes[id] || { digits: [] };
  v.digits.forEach(q => { if (typeof q.x !== 'number' || typeof q.y !== 'number') return; const i = cur.digits.findIndex(o => Math.abs(o.x - q.x) < .004 && Math.abs(o.y - q.y) < .004); const o = { x: q.x, y: q.y, label: q.label == null ? null : String(q.label) }; if (i >= 0) cur.digits[i] = o; else cur.digits.push(o); fixN++; });
  cur.t = Math.max(+cur.t || 0, +v.t || 0); F.fixes[id] = cur;
});
F.saved = new Date().toISOString();
fs.writeFileSync(path.join(root, 'learned-fixes.json'), JSON.stringify(F));
console.log(`learned.json: 모양 ${L.samples.length}개 (새로 ${added}, 횟수 늘림 ${bumped}) · learned-fixes.json: 파일 ${Object.keys(F.fixes).length}개, 이번 반영 자리 ${fixN}개`);
