import { createRequire } from 'module'; const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright'); import fs from 'fs';
const R = new URL('..', import.meta.url).pathname.replace(/\/$/, ''), T = JSON.parse(fs.readFileSync('truth.json', 'utf8'));
T[0].notes = T[0].notes.filter((n, i) => !(i === 0 && /^4+$/.test(n.f)));
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message.slice(0, 200)));
await p.goto('file://' + R + '/tests/engine-host.html'); await p.waitForTimeout(800);
{ const src = fs.readFileSync(R + '/capture7.html', 'utf8'); const pick = n => { const i = src.indexOf('\nfunction ' + n + '('); const one = src.indexOf('\n', i + 1); return /\}\s*$/.test(src.slice(i, one)) ? src.slice(i, one) : src.slice(i, src.indexOf('\n', src.indexOf('\n}', i) + 1)); };
  await p.addScriptTag({ content: ['mk', 'staffBoost', 'enhanceLine', 'cleanCanvas'].map(pick).join('\n') }); }
function lev(a, c) { const m = a.length, n = c.length, d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === c[j-1] ? 0 : 1)); return d[m][n]; }
for (const vv of (process.argv[2] || 'v_raw,v_bic,v_ai').split(',')) { const [v, op] = vv.split(':');
  let tot = 0, err = 0, errS = 0, staffOk = 0, barOk = 0; const rows = [];
  for (let i = 0; i < T.length; i++) {
    const u = 'data:image/png;base64,' + fs.readFileSync(v + '/sys' + String(i).padStart(2, '0') + '.png').toString('base64');
    const r = await p.evaluate(async ([u, op]) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
      if (op === 'boost') { const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height); staffBoost(d.data, c.width, c.height); x.putImageData(d, 0, 0); } else if (/^k/.test(op || '')) { const k = +op.slice(1), h = mk(Math.round(c.width * k), Math.round(c.height * k)), hx = h.getContext('2d'); hx.imageSmoothingQuality = 'high'; hx.drawImage(c, 0, 0, h.width, h.height); const d = hx.getImageData(0, 0, h.width, h.height); staffBoost(d.data, h.width, h.height); hx.putImageData(d, 0, 0); c.width = h.width; c.height = h.height; c.getContext('2d').drawImage(h, 0, 0); } else if (op === 'half') { const h = mk(c.width / 2, c.height / 2), hx = h.getContext('2d'); hx.imageSmoothingQuality = 'high'; hx.drawImage(c, 0, 0, h.width, h.height); const x = hx, d = x.getImageData(0, 0, h.width, h.height); staffBoost(d.data, h.width, h.height); x.putImageData(d, 0, 0); c.width = h.width; c.height = h.height; c.getContext('2d').drawImage(h, 0, 0); }
      try { const m = ScoreV4.analyze(c, { first: true }), s = m.staves && m.staves[0]; if (!s) return { no: 1 };
        const ys = s.lines || s.ys || []; const ds = (m.digits || []).filter(d => !d.reject).sort((a, b) => a.x - b.x);
        return { n: (s.lines || []).length, keys: Object.keys(s).join(','), bars: (s.bars || []).length, ds: ds.map(d => [String(d.label), d.line != null ? d.line : (d.string != null ? d.string : -1)]) , dk: ds[0] ? Object.keys(ds[0]).join(',') : '' }; } catch (e) { return { err: String(e).slice(0, 100) }; } }, [u, op]);
    if (i === 0 && v === 'v_raw') console.log(JSON.stringify(r).slice(0, 400));
    const tr = T[i].notes.map(n => String(n.f).toLowerCase()), got = (r.ds || []).map(d => d[0].toLowerCase()), e = lev(tr, got);
    tot += tr.length; err += e; if (r.bars === T[i].bars.length) barOk++; rows.push(i + ':' + e + '/' + tr.length + (r.no ? '(보표 못 찾음)' : ''));
    if (process.argv[3] && e) console.log(i, 'T', tr.join(' '), '\n  G', got.join(' '));
  }
  console.log(vv, '숫자 정확도', (100 * (1 - err / tot)).toFixed(1) + '%', '틀림', err, '/', tot, '마디선 맞은 줄', barOk + '/16', rows.join(' '));
}
await b.close();
