const assert=require('assert');
/* 2026-12-17: 48k/32k/96k/8kHz 등에서 음원 시간과 FFT 음높이가 틀어지는 회귀 방지. 합성 20마디, 6초 뒤 시작. */
require('../syncengines.js');const fixed=globalThis.SyncEngines;
let seed=717;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const B=20,beat=.5,bar=4*beat,lead=3*bar,tail=2*bar,bs=Array.from({length:B+1},(_,i)=>i*bar),dur=lead+B*bar+tail,downs=Array.from({length:Math.floor(dur/bar)+1},(_,i)=>i*bar);
const notes=[];for(let b=0;b<B;b++)for(let k=0;k<4;k++)notes.push({t:b*bar+k*beat,d:.37,p:38+Math.floor(rnd()*24)});
function wave(sr){const x=new Float32Array(Math.round(dur*sr));for(const nt of notes){const a=Math.round((lead+nt.t)*sr),n=Math.round(nt.d*sr),hz=440*2**((nt.p-69)/12);for(let i=0;i<n;i++){let t=i/sr;x[a+i]=.5*Math.sin(2*Math.PI*hz*t)*Math.exp(-6*t)*Math.min(1,i/(sr*.01))}}return x}
const metrics=r=>{if(!r||!r.pts)return {fail:true};let ok=0,err=0;for(let i=0;i<=B;i++){let e=Math.abs(r.pts[i]-(lead+bs[i]));err+=e;if(e<.15)ok++}return {correct:ok,mae:+(err/(B+1)).toFixed(3),sim:r.simNew,first:r.pts[0],last:r.pts[B]}};
// 영상 싱크용 0.1초 분석 칸을 매번 정수로 반올림하면 마지막 칸이 빠진다.
// 50초에 분석 창 하나를 더한 길이이므로 0초부터 50초까지 501칸이 나와야 한다.
async function checkFrames(sr) {
  const dec = Math.max(1, Math.round(sr / 11025));
  const x = new Float32Array(50 * sr + 4096 * dec);
  for (let i = 50 * sr; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * 220 * i / sr);
  const f = await fixed.audioFeat(x, sr);
  assert.strictEqual(f.n, 501, sr + ' Hz 영상 분석 칸 수');
  assert.strictEqual(f.a1, f.n - 1, sr + ' Hz 마지막 소리 위치');
}

(async () => {
  for (const sr of [44100, 48000, 32000, 96000, 11025, 8000]) {
    const b = metrics(await fixed.sync10(wave(sr), sr, downs, notes, bs, {order:[1]}));
    console.log(sr, JSON.stringify(b));
    assert(b.correct === B + 1 && b.mae <= .15 && b.sim >= .8, sr + ' Hz 싱크 오류');
  }
  for (const sr of [44100, 48000, 11025, 22050]) await checkFrames(sr);
})().catch(e => { console.error(e); process.exitCode = 1; });
