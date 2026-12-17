/* node tests/strum-rhythm-check.js — 합성한 단선 리듬보. 원본 그림이나 네트워크 불필요.
 * 실제 그림도 검사할 때는 RGBA 파일 경로, 가로, 세로를 추가한다. */
'use strict';
const assert = require('node:assert/strict');
const { read } = require('../strum-rhythm.js');

function render(g, options = {}) {
  const { repeat = true, staff = false, rows = 1, padding = 2, omitDot = false, omitTie = false } = options;
  const width = (43 + 2*padding)*g, height = (rows*7 + 2*padding)*g;
  const data = new Uint8ClampedArray(width*height*4).fill(255);
  function rect(x, y, w, h, shade = 0) {
    for (let v = Math.round(y*g); v < Math.round((y+h)*g); v++) {
      for (let u = Math.round(x*g); u < Math.round((x+w)*g); u++) {
        const p = (v*width+u)*4;
        data[p] = data[p+1] = data[p+2] = shade;
      }
    }
  }
  for (let row = 0; row < rows; row++) {
    const y = padding + 4 + row*7;
    const left = padding + 1;
    for (const i of staff ? [-2,-1,0,1,2] : [0]) rect(padding, y+i*.6, 43, .08, 170);
    for (const x of [left,left+16,left+25,left+41]) rect(x, y-.5, .10, 1);
    if (repeat) {
      for (const d of [1,-1]) {
        const x = d > 0 ? left : left+41;
        rect(x-.34*d-.08, y-.5, .23, 1);
        for (const sign of [-1,1]) rect(x+.34*d-.05, y+.25*sign-.10, .19, .19);
      }
    }
    function note(x, dir, length, beams) {
      for (let i = 0; i < g; i++) rect(x+.5-i/g-.11, y-.5+i/g, .26, 1/g);
      const stem = x + .6;
      rect(stem-.04, y-1.6, .09, 1.12);
      if (beams) {
        const [main, second] = beams;
        rect(stem-.04, y-1.6, main+.08, .23);
        if (second) rect(stem+Math.min(0,second)-.04, y-1.22, Math.abs(second)+.08, .23);
      }
      if (length === 3 && !omitDot) rect(x+.86, y-.36, .18, .18);
      if (dir === 'd') {
        rect(x-.3, y+.78, .6, .17);
        for (const sign of [-1,1]) rect(x+sign*.26-.04, y+.78, .09, .62);
      } else if (dir === 'u') {
        for (const sign of [-1,1]) for (let j=0; j<g; j++)
          rect(x+sign*.25*(1-j/g)-.05, y+.78+j/g, .10, 1/g);
      }
    }
    // 8분음표 여덟 개. 세 번째와 네 번째만 묶고, 여섯 번째는 방향 표시 없이 둔다.
    for (let i=0; i<8; i++) note(left+1.5+i*1.8, 'dud-u-du'[i], 2, i%2 ? null : [1.8]);
    if (!omitTie) {
      for (let i=0; i<1.8*g; i++) {
        const t = i/(1.8*g);
        rect(left+5.1+i/g, y+.6-.22*(2*t-1)**2, 1/g, .11);
      }
    }
    for (let i=0; i<4; i++) note(left+17.5+i*2, 'd', 4);
    // 점8분+16분 / 8분 두 개 / 16분 네 개 / 8분 두 개
    const lengths = [3,1,2,2,1,1,1,1,2,2];
    const beams = [[1.6], [0,-.65], [1.5], null, [4.5,4.5], null, null, null, [1.5]];
    lengths.forEach((len,i) => note(left+26+i*1.5+(i ? .1 : 0), i%2?'u':'d',len,beams[i]));
  }
  return {data, width, height};
}

const signature = line => line.bars.map(bar => bar.beats.map(b =>
  b.units + (b.tieDest ? 't' : b.stroke?.[0] ?? '-')).join(''));

for (const g of [12,20,32]) {
  for (const repeat of [false,true]) {
    const padding = repeat ? 2 : 9;
    const frame = render(g,{repeat,padding,rows:2});
    const before = frame.data.slice();
    const lines = read(frame);
    assert.deepEqual(frame.data,before);
    assert.equal(lines.length,2,'단 개수 ' + g);
    for (const [i,line] of lines.entries()) {
      assert.equal(line.repeatStart,repeat);
      assert.equal(line.repeatEnd,repeat);
      assert(Math.abs(line.left-(padding+1)*g) < .2*g);
      assert(Math.abs(line.right-(padding+42)*g) < .2*g);
      assert(Math.abs(line.top-(padding+2.4+i*7)*g) < .15*g);
      assert(Math.abs(line.bottom-(padding+5.78+i*7)*g) < .18*g);
      assert.deepEqual(signature(line),['2d2u2d2t2u2-2d2u','4d4d4d4d','3d1u2d2u1d1u1d1u2d2u']);
      assert.equal(line.bars[0].beats[3].stroke,null);
      for (const bar of line.bars) {
        assert.equal(bar.beats.reduce((n,b)=>n+b.units,0),16);
        assert(bar.beats.every((b,j) => b.x > (bar.beats[j-1]?.x ?? bar.left) && b.x < bar.right));
      }
    }
  }
}
assert.equal(read(render(20,{omitTie:true}))[0].bars[0].beats[3].tieDest,undefined);
assert.deepEqual(read(render(20,{omitDot:true})),[]);
assert.deepEqual(read(render(20,{staff:true})),[]);
assert.deepEqual(read({data:new Uint8ClampedArray(80*100*4),width:80,height:100}),[]);
assert.deepEqual(read({}),[]);
const night = render(20);
const expected = read(night);
for (let j=0; j<night.data.length; j++) if (j%4!==3) night.data[j] = 234 - night.data[j]*.75;
assert.deepEqual(read(night),expected);

if (require.main === module && process.argv[2]) {
  const [file, w, h] = process.argv.slice(2);
  const result = read({data:require('node:fs').readFileSync(file),width:+w,height:+h});
  assert.equal(result.length,1);
  assert(result[0].repeatStart && result[0].repeatEnd);
  const later='1d1u2d3d1u1t1u2d2d1d1u';
  assert.deepEqual(signature(result[0]),['2d2d2d1d1u1t1u2d2d1d1u',later,later,later]);
}
console.log('스트로크 박자·방향·붙임줄·도돌이표 검사 통과');
module.exports = { render };
