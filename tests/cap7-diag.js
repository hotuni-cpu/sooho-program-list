/* 7번 「Claude 가 직접 가져가 보는 장면」 다시 돌리기: node tests/cap7-diag.js 폴더 [출력폴더]
 * 폴더: doc.json(아티팩트 db diag7/last) + s0.jpg s1.jpg …(sheets 순서) + t0.jpg …(tsheets 순서) — 아티팩트 보관함에서 받아 저장소 밖에 둔다.
 * 프로그램이 캡처할 때 실제로 본 장면으로 엔진(capture7-core.js)을 그대로 다시 돌려, 캡처·이어 붙이기 결과를 PPM 그림으로 적는다. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
require('../capture7-core.js');
const dir = process.argv[2], out = process.argv[3] || path.join(dir, 'out');
if (!dir) { console.log('사용: node tests/cap7-diag.js 폴더 [출력폴더]'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const doc = JSON.parse(fs.readFileSync(path.join(dir, 'doc.json'), 'utf8')), frames = JSON.parse(doc.frames), thumbs = JSON.parse(doc.thumbs || '[]');
function load(prefix, list) { return list.map((s, i) => ({ w: s.w, h: s.h, n: s.n, rgb: cp.execFileSync('ffmpeg', ['-loglevel', 'error', '-i', path.join(dir, prefix + i + '.jpg'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2e9 }) })); }
const SH = load('s', doc.sheets), TH = load('t', doc.tsheets || []);
const R0 = doc.info && doc.info.region || { x: 0, y: 0, w: SH[0].w, h: SH[0].h };
function nearest(list, t) { let b = 0, bd = 1e9; for (let i = 0; i < list.length; i++) { const d = Math.abs(list[i][0] - t); if (d < bd) { bd = d; b = i; } } return list[b]; }
function sample(sheet, row, sx0, sy0, sw, sh, ow, oh) {
  const d = new Uint8ClampedArray(ow * oh * 4), W = sheet.w, base = row * sheet.h;
  for (let y = 0; y < oh; y++) { const sy = Math.min(sheet.h - 1, Math.max(0, sy0 + Math.floor((y + 0.5) * sh / oh)));
    for (let x = 0; x < ow; x++) { const sx = Math.min(W - 1, Math.max(0, sx0 + Math.floor((x + 0.5) * sw / ow))), p = ((base + sy) * W + sx) * 3, q = (y * ow + x) * 4; d[q] = sheet.rgb[p]; d[q + 1] = sheet.rgb[p + 1]; d[q + 2] = sheet.rgb[p + 2]; d[q + 3] = 255; } }
  return { w: ow, h: oh, data: d };
}
const src = { width: doc.video.w, height: doc.video.h, duration: doc.video.dur, grab(t, R, ow, oh) {
  if (!R && TH.length) { const f = nearest(thumbs, t); const s = TH[f[1]]; return Promise.resolve(sample(s, f[2], 0, 0, s.w, s.h, ow, oh)); }
  const f = nearest(frames, t), s = SH[f[1]], r = R || R0;        // 기록은 악보 자리(R0)만: 그 안의 좌표로 옮겨 읽음
  return Promise.resolve(sample(s, f[2], r.x - R0.x, r.y - R0.y, r.w, r.h, ow, oh));
} };
function ppm(f, name) { const b = Buffer.alloc(f.w * f.h * 3); for (let i = 0, j = 0; i < f.data.length; i += 4) { b[j++] = f.data[i]; b[j++] = f.data[i + 1]; b[j++] = f.data[i + 2]; } fs.writeFileSync(name, Buffer.concat([Buffer.from(`P6\n${f.w} ${f.h}\n255\n`), b])); }
const opt = { mode: (doc.info && doc.info.mode) || 'auto', region: process.env.AUTOREGION ? null : R0, perLine: (doc.info && doc.info.opts && doc.info.opts.perLine) || 0 };
console.log('기록:', doc.file, '· 엔진', doc.engine, '· 장면', frames.length, '장 · 자리', JSON.stringify(R0), '· 그때 결과', JSON.stringify(doc.info && doc.info.info));
Cap7.run(src, opt).then(r => {
  for (const n of fs.readdirSync(out)) if (/\.ppm$/.test(n)) fs.unlinkSync(path.join(out, n));
  console.log('캡처:', JSON.stringify({ mode: r.mode, region: r.region, info: r.info, systems: r.systems.map(s => s.w + 'x' + s.h + ' n' + (s.n || 0)) }));
  r.systems.forEach((s, i) => ppm(s, path.join(out, 'cap' + String(i).padStart(2, '0') + '.ppm')));
  const st = Cap7.stitch(r.systems, { perLine: opt.perLine });
  console.log('이어 붙이기:', JSON.stringify({ joins: st.joins, dupes: st.dupes, chains: st.chains, lines: st.lines.map(l => l.w + 'x' + l.h), detail: st.detail }));
  st.lines.forEach((s, i) => ppm(s, path.join(out, 'sys' + String(i).padStart(2, '0') + '.ppm')));
  ppm(Cap7.longStrip(st.strips), path.join(out, 'long.ppm'));
}).catch(e => { console.error(e); process.exit(1); });
