/* node tests/photo-tone-check.js — 이미지 파일, 브라우저, 네트워크 없이 사진 전처리 확인 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// 합성 사진은 미리보기와 같은 크기다. 원본 복사와 띠 단위 읽기·쓰기만 구현한다.
const w = 480, h = 199; // 마지막 띠는 7줄
const rotated = new Error('회전 명령 확인 후 중단');
let radians;
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
function canvas() {
  return {
    getContext() { return this; },
    fillRect() {},
    save() {}, translate() {},
    rotate(a) { radians = a; throw rotated; },
    drawImage(src, x, y, width, height) {
      assert.deepEqual([x, y, width, height], [0, 0, w, h]);
      this.data = src.data.slice();
    },
    getImageData(x, y, width, height) {
      assert.equal(x, 0);
      assert.equal(width, w);
      return { width, height, data: this.data.slice(y*w*4, (y+height)*w*4) };
    },
    putImageData(strip, x, y) { this.data.set(strip.data, 4*(y*w+x)); }
  };
}

const window = {};
vm.runInNewContext(fs.readFileSync(require.resolve('../score-recognition.js'), 'utf8'), {
  window, document: { createElement: canvas }, createImageBitmap: async file => file
});
// 실제 인식기에 전달되는 변환 함수를 사용한다. 기울어진 입력은 회전 명령까지만 확인한다.
let convert, readers;
const api = window.SoohoRecognition.create({
  recognize(files, options) { convert = options.photoCanvas; return { tab: {} }; },
  partTabs(models, canvases, options) { readers = options; },
  summary() {}
});

function sample(bg, ink, kind, angle) {
  const data = new Uint8ClampedArray(4*w*h);
  const slope = Math.tan(angle*Math.PI/180);
  const lines = kind === 'pair' ? [51, 63] : kind === 'uneven' ? [51, 59, 77, 101] :
    kind === 'five' ? [51, 63, 75, 87, 99] : [51, 63, 75, 87, 99, 111];
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    const i = 4*(y*w+x), row = y-Math.round((x-w/2)*slope);
    const line = x >= 32 && x < (kind === 'short' ? 220 : w-32) && lines.includes(row);
    let v = line ? ink : bg;
    if (kind === 'blank') v = bg;
    if (kind === 'header') v = row > 25 && row < 50 ? ink : bg;
    if (kind === 'margin') v = x > 44 && x < 425 && row > 30 && row < 169 && !line ? ink : bg;
    data[i] = data[i+1] = data[i+2] = v;
    if (kind === 'blue' && !line) { data[i] = bg < 92 ? 10 : 180; data[i+2] = bg < 92 ? 85 : 255; }
    data[i+3] = 255;
  }
  data.set([216, 35, 48, 255], 4*(w-2)); // 빨간 계이름
  // 마지막 띠에서 계조와 가장자리 화소를 확인한다.
  for (let step = 0; step <= 4; step++) {
    const v = bg + (ink-bg)*step/4;
    data.set([v, v, v, 255], 4*(w*h-1-step));
  }
  return { width: w, height: h, data };
}

(async () => {
  await api.recognize([], {onParts() {}});
  let count = 0;
  for (const [bg, ink] of [[255, 0], [0, 255], [22, 236], [55, 204], [98, 233], [112, 225]]) {
    for (const kind of ['five', 'six', 'blank', 'short', 'pair', 'uneven', 'header', 'margin', 'blue']) {
      const name = [kind, bg, ink].join(' ');
      const img = sample(bg, ink, kind, 0), before = img.data.slice();
      const page = await convert(img);
      const staff = kind === 'five' || kind === 'six';
      assert(same(before, img.data), name + ' 원본 손상');
      assert.deepEqual(Array.from(page.data.slice(4*(w-2), 4*(w-1))), [216, 35, 48, 255], name);
      if (staff) {
        for (let step = 0; step <= 4; step++) {
          const v = page.data[4*(w*h-1-step)+1];
          assert(Math.abs(v - 255*(1-step/4)) <= 7, name + ' 계조 ' + step);
        }
        assert(page.data[4*(51*w+80)+1] <= 7, name + ' 선');
        if (bg === 255) assert(same(before, page.data), name + ' 흰 배경');
      } else {
        assert(same(before, page.data), name + ' 잘못된 변환');
      }
      count++;
    }
    for (const angle of [-3.5, 1.6]) {
      const img = sample(bg, ink, 'six', angle);
      await assert.rejects(convert(img), e => e === rotated);
      assert(Math.abs(radians*180/Math.PI + angle) < .1, [bg, ink, angle, radians].join(' '));
      count++;
    }
  }
  for (const ink of [140, 162]) {
    const img = sample(72, ink, 'six', 0);
    const page = await convert(img);
    assert(same(img.data, page.data), '명암 차가 작은 사진의 잘못된 반전');
    count++;
  }
  // 가짜 인식기에서 전달받은 실제 판독 함수로 점음표와 점쉼표를 확인한다.
  const sheet = sample(255, 0, 'blank', 0);
  const rect=(x,y,width,height)=>{
    for(let j=y;j<y+height;j++) for(let i=x;i<x+width;i++)
      sheet.data.fill(0,4*(j*w+i),4*(j*w+i)+3);
  };
  const melody={top:65,bot:121};
  rect(112,72,2,51); // 4분음표 기둥
  const page=await convert(sheet);
  const read=readers.melodyReader(page,melody,14);
  const dotted=[{x:58,units:2,head:'fill',step:2},{x:112,units:3,head:'fill',step:0,dots:1},{x:210,rest:true,units:8}];
  const corrected=read(dotted,16,20,310);
  assert.deepEqual(Array.from(corrected,e=>e.units),[2,6,8]);
  assert.equal(dotted[1].units,3);
  assert.equal(read(dotted,12,20,310),dotted);
  rect(104,72,18,6); // 빔이 있으면 점4분으로 늘리지 않는다.
  const beamed=readers.melodyReader(await convert(sheet),melody,14);
  assert.equal(beamed(dotted,16,20,310),dotted);
  const tab={gap:16,top:48,bot:128,lines:Array.from({length:6},(_,i)=>({y:48+i*16}))};
  const bar={_x:[50,400],beats:[{units:16,_u:4,src:{x:80},notes:[{string:0,fret:3,pitch:43}]}]};
  function inspect(dot,box,unit) {
    const dark=(x,y)=>(box && Math.abs(x-160)<=10 && y>=72 && y<=80) ||
      (dot && Math.hypot(x-181,y-72)<3);
    return readers.repeatChord(bar,tab,dark,page,[40,45,50,55,59,64],null,{},unit);
  }
  const pair=inspect(true,true,16);
  assert.deepEqual(Array.from(pair,b=>b.units),[4,12]);
  assert(pair[1].rest && !pair[1].notes.length);
  assert.equal(inspect(false,true,16),undefined);
  assert.equal(inspect(true,false,16),undefined);
  assert.equal(inspect(true,true,12),undefined);
  // 마디선, 오선, 붙임줄이 겹친 경우. 실제 임시표가 있거나 붙임줄이 없으면 유지한다.
  const line={top:65,bot:121,bars:[{events:[{step:2,x:222}]}]};
  const first=[{x:292,step:2,acc:true,head:'fill',units:4}];
  const checkHead=async(tied,accidental)=>{
    const photo=await convert(sheet);
    const arc=readers.arcReader(photo,line,14);
    assert.equal(arc(222,292,107,false),tied);
    const read=readers.melodyReader(photo,line,14);
    assert.equal(read(first,4,249,380)[0].acc,accidental);
    assert(first[0].acc,'원래의 후보는 바꾸지 않는다');
  };
  for(let y=65;y<=121;y+=14) rect(180,y-1,190,3);
  rect(248,65,3,57);
  for(const x of [222,292]) { rect(x,58,2,51); rect(x-14,103,14,9); }
  await checkHead(false,true);
  for(let i=6;i<=64;i++) {
    const y=107+14*(1.32-.57*(i/35-1)**2);
    rect(214+i,Math.round(y)-1,1,3);
  }
  await checkHead(true,false);
  rect(263,91,2,24);
  rect(267,99,2,23);
  rect(263,101,6,2);
  rect(263,112,6,2);
  await checkHead(true,true);
  // 16분쉼표의 오독. 두 번째 점이 확인되면 부족한 한 칸을 임의로 채우지 않는다.
  sheet.data.fill(255);
  const onset=x=>({x,units:2,kind:'8',head:'fill',step:0});
  const rhythm=[{x:62,rest:true,units:8,kind:'R2'}, {x:140,rest:true,units:1,kind:'R16'}, ...[188,224,260].map(onset)];
  const inspectMelody=async(events,unit)=>{
    const read=readers.melodyReader(await convert(sheet),melody,14);
    return read(events,unit,20,310);
  };
  rect(188,70,74,6);
  for(const x of [188,224,260]) rect(x,70,2,53);
  rect(134,82,7,7);
  assert.equal(await inspectMelody(rhythm,16),rhythm);
  for(let y=84;y<=106;y++) rect(146-Math.round((y-85)*.28),y,2,1);
  assert.deepEqual(Array.from(await inspectMelody(rhythm,16),b=>b.units),[8,2,2,2,2]);
  rect(132,97,7,7);
  assert.equal(await inspectMelody(rhythm,16),rhythm);
  // 끝음에 굽은 꼬리가 확인될 때만 그 앞의 4분음표를 되찾는다.
  sheet.data.fill(255);
  const ending=[{x:30,rest:true,units:6,dots:1}, ...[60,96,132,204].map(onset)];
  rect(60,70,38,6);
  for(const x of [60,96,132,204]) rect(x,70,2,53);
  assert.equal(await inspectMelody(ending,16),ending);
  for(let y=71;y<=103;y++) rect(204+Math.round(12*(1-Math.cos((y-70)*.103))/2),y,2,1);
  assert.deepEqual(Array.from(await inspectMelody(ending,16),b=>b.units),[6,2,2,4,2]);
  // 가깝게 붙은 16분·8분음표를 X로 읽은 경우. 두 기둥, 머리와 이중 빔을 함께 대조한다.
  sheet.data.fill(255);
  const hit=(x,units)=>({x,units,head:'fill',step:-2});
  const packed=[{x:38,rest:true,units:8},hit(116,2),hit(154,.5),
    {x:177,units:2,head:'x',step:null},hit(238,2)];
  for (const x of [116,154,177,200,238]) {
    const y=x<200 ? 86 : 74;
    rect(x,y,2,135-y);
    if (x!==177) rect(x-15,130,15,10);
  }
  rect(116,86,63,7); rect(200,74,40,7);
  rect(154,97,10,6); rect(168,97,11,6);
  assert.equal(await inspectMelody(packed,16),packed);
  rect(164,97,4,6);
  assert.equal(await inspectMelody(packed,16),packed);
  for(let k=0;k<13;k++) {
    rect(163+k,128+k,2,2);
    rect(163+k,140-k,2,2);
  }
  assert.equal(await inspectMelody(packed,16),packed); // 실제 X의 두 사선만으로 보정하지 않는다.
  rect(162,130,15,10);
  const recovered=await inspectMelody(packed,16);
  assert.deepEqual(Array.from(recovered,b=>b.units),[8,2,1,1,2,2]);
  assert(recovered.slice(1).every(b=>b.head==='fill' && b.step===-2));
  assert.equal(packed[3].head,'x');
  console.log(count,'photo tone checks, dotted rhythms, ties and accidentals passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
