// node tests/strum-diagrams-check.js [원본.rgba 너비 높이] — 원본은 저장소에 포함하지 않는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { read, nameOf } = require('../strum-diagrams');
const chords = {
  C: [-1, 3, 2, 0, 1, 0], Cmaj7: [-1, 3, 2, 0, 0, 0], C7: [-1, 3, 2, 3, 1, 0],
  D: [-1, -1, 0, 2, 3, 2], Am7: [-1, 0, 2, 0, 1, 0], G: [3, 2, 0, 0, 0, 3],
  F: [1, 3, 3, 2, 1, 1], E: [0, 2, 2, 1, 0, 0], 'C/G': [3, 3, 2, 0, 1, 0]
};
const progression = ['C', 'Cmaj7', 'C7', 'Cmaj7'];
for (const [name, frets] of Object.entries(chords)) assert.equal(nameOf(frets), name);
for (const bad of [[], null, [0, 0, 0, 0, 0, 0], [-1, -1, -1, -1, -1, 0], [0, 2, 2, 1, 0, 0.5]]) {
  assert.equal(nameOf(bad), '');
}
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(require.resolve('../strum-diagrams'), 'utf8'), context);
assert.equal(context.window.StrumDiagrams.nameOf(chords.G), 'G');
assert.equal(typeof context.window.StrumDiagrams.read, 'function');

// 사진을 복사하지 않고 독립적으로 그린 격자·검은 점·개방현·뮤트.
function page(width, height, dark = false) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  if (dark) for (let i = 0; i < data.length; i += 4) data.fill(18, i, i + 3);
  const pixel = (x, y) => {
    const i = (y * width + x) * 4;
    data.fill(dark ? 238 : 12, i, i + 3);
  };
  function draw(x, y, gap, step, frets, vertical = false, count = 3) {
    const half = Math.max(0.5, gap * 0.085);
    for (let u = -gap; u <= count * step + half; u++) {
      for (let v = -gap; v <= 6 * gap; v++) {
        const row = Math.round(v / gap);
        if (row < 0 || row > 5) continue;
        const f = frets[vertical ? row : 5 - row];
        const dy = Math.abs(v - row * gap), dx = Math.abs(u - (f > 0 ? step * (f - 0.5) : -gap * 0.6));
        const radius = Math.hypot(dx, dy);
        const line = u >= 0 && u <= count * step && dy <= half;
        const wire = v >= 0 && v <= 5 * gap && Math.abs(u - Math.round(u / step) * step) <= half;
        const mark = f > 0 ? radius < gap * 0.42 : f === 0 ? Math.abs(radius - gap * 0.31) < half :
          f === -1 && Math.abs(dx - dy) <= half && Math.max(dx, dy) <= gap * 0.32;
        if (line || wire || mark) pixel(x + (vertical ? v : u), y + (vertical ? u : v));
      }
    }
  }
  return { width, height, data, draw, pixel };
}
function verify(image, names) {
  const found = read(image);
  assert.deepEqual(found.map(d => d.name), names);
  assert.deepEqual(found.map(d => d.frets), names.map(n => chords[n]));
  return found;
}
for (const gap of [5, 10, 16, 26]) {
  const step = Math.round(gap * 1.4), x = 3 * gap, y = 2 * gap;
  const img = page(gap * 34, gap * 10, gap === 16);
  progression.forEach((name, i) => img.draw(x + i * gap * 8, y, gap, step, chords[name]));
  verify(img, progression).forEach((d, i) => {
    const left = x + i * gap * 8;
    assert.ok(Math.abs(d.left - left) < 1.2 && Math.abs(d.right - left - 3 * step) < 1.2);
    assert.ok(Math.abs(d.top - y) < 1.2 && Math.abs(d.bottom - y - 5 * gap) < 1.2);
  });
}
const vertical = page(560, 420);
const names = ['D', 'Am7', 'G', 'F', 'E', 'C/G'];
names.forEach((name, i) => vertical.draw(60 + (i % 3) * 150, 88 + Math.floor(i / 3) * 132, 14, 19, chords[name], true, 4));
verify(vertical, names);

const score = page(420, 310);
score.draw(100, 20, 10, 14, []);
score.draw(100, 120, 10, 14, chords.F);
for (let x = 20; x < 400; x++) {
  for (let i = 0; i < 6; i++) score.pixel(x, 120 + i * 10);
  for (let i = 0; i < 5; i++) score.pixel(x, 230 + i * 10);
}
for (let x = 40; x <= 305; x += 24) for (let y = 230; y <= 270; y++) score.pixel(x, y);
assert.deepEqual(read(score), []);
assert.deepEqual(read(page(150, 100)), []);
assert.deepEqual(read({ width: 320, height: 200, data: [] }), []);

if (require.main === module && process.argv[2]) {
  const data = fs.readFileSync(process.argv[2]), width = Number(process.argv[3]), height = Number(process.argv[4]);
  assert.equal(data.length, 4 * width * height);
  verify({ width, height, data }, progression);
  console.log('원본 네 코드의 개방현·뮤트·누른 위치 확인');
}
console.log('가로·세로 운지표, 격자 좌표, 크기·여백·배경색, 코드 이름과 오선·타브 제외 확인');
module.exports = { page };
