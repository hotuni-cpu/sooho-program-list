/* 7번 캡처 엔진 시험: node tests/cap7.js 영상파일 [출력폴더] [mode]
 * ffmpeg 로 영상을 10장/초의 그림으로 풀어 엔진(capture7-core.js)에 넣고, 찾은 악보 줄을 PPM 그림으로 적는다. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
require('../capture7-core.js');
const file = process.argv[2], out = process.argv[3] || '/tmp/cap7out', mode = process.argv[4] || 'auto', FPS = +process.env.FPS || 10;
if (!file) { console.log('사용: node tests/cap7.js 영상 [출력폴더] [auto|page|flow]'); process.exit(1); }
fs.mkdirSync(out, { recursive: true }); for (const n of fs.readdirSync(out)) if (/\.ppm$/.test(n)) fs.unlinkSync(path.join(out, n));
const pr = JSON.parse(cp.execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file]));
const W = pr.streams[0].width, H = pr.streams[0].height, dur = +pr.format.duration;
const raw = path.join(out, 'frames.raw');
cp.execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', 'fps=' + FPS, '-pix_fmt', 'rgb24', '-f', 'rawvideo', raw]);
const fd = fs.openSync(raw, 'r'), N = Math.floor(fs.statSync(raw).size / (W * H * 3)), buf = Buffer.alloc(W * H * 3);
let grabs = 0;
const src = { width: W, height: H, duration: dur, grab(t, R, ow, oh) {
  grabs++;
  const k = Math.max(0, Math.min(N - 1, Math.round(t * FPS))); fs.readSync(fd, buf, 0, buf.length, k * W * H * 3);
  R = R || { x: 0, y: 0, w: W, h: H };
  const d = new Uint8ClampedArray(ow * oh * 4);
  for (let y = 0; y < oh; y++) { const sy = R.y + Math.min(R.h - 1, Math.floor((y + 0.5) * R.h / oh));
    for (let x = 0; x < ow; x++) { const sx = R.x + Math.min(R.w - 1, Math.floor((x + 0.5) * R.w / ow)), p = (sy * W + sx) * 3, q = (y * ow + x) * 4; d[q] = buf[p]; d[q + 1] = buf[p + 1]; d[q + 2] = buf[p + 2]; d[q + 3] = 255; } }
  return Promise.resolve({ w: ow, h: oh, data: d });
} };
function ppm(f, name) { const b = Buffer.alloc(f.w * f.h * 3); for (let i = 0, j = 0; i < f.data.length; i += 4) { b[j++] = f.data[i]; b[j++] = f.data[i + 1]; b[j++] = f.data[i + 2]; } fs.writeFileSync(name, Buffer.concat([Buffer.from(`P6\n${f.w} ${f.h}\n255\n`), b])); }
const t0 = Date.now(); let lastP = '';
Cap7.run(src, { mode }, (t, f) => { const s = t.replace(/\d+/g, ''); if (s !== lastP) { lastP = s; } }).then(r => {
  console.log(JSON.stringify({ mode: r.mode, region: r.region, auto: r.autoRegion, speed: Math.round(r.speed), info: r.info, systems: r.systems.map(s => s.w + 'x' + s.h + (s.n ? ' n' + s.n : '') + (s.occ ? ' o' + s.occ.toFixed(2) : '')), grabs, sec: (Date.now() - t0) / 1000 }, null, 1));
  const st = Cap7.stitch(r.systems, {});
  console.log('이어 붙이기:', JSON.stringify({ captured: r.systems.length, joins: st.joins, dupes: st.dupes, chains: st.chains, lines: st.lines.map(l => l.w + 'x' + l.h), detail: st.detail.slice(0, 30) }));
  st.lines.forEach((s, i) => ppm(s, path.join(out, 'sys' + String(i).padStart(2, '0') + '.ppm')));
  (r.strips || []).forEach((s, i) => ppm(s, path.join(out, 'strip' + i + '.ppm')));
  fs.closeSync(fd); fs.unlinkSync(raw);
}).catch(e => { console.error(e); process.exit(1); });
