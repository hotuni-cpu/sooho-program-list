const assert=require('assert');
/* 2026-12-17: 48k/32k/96k/8kHz 등에서 음원 시간과 FFT 음높이가 틀어지는 회귀 방지. 합성 20마디, 6초 뒤 시작. */
require('../syncengines.js');const fixed=globalThis.SyncEngines;
let seed=717;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const B=20,beat=.5,bar=4*beat,lead=3*bar,tail=2*bar,bs=Array.from({length:B+1},(_,i)=>i*bar),dur=lead+B*bar+tail,downs=Array.from({length:Math.floor(dur/bar)+1},(_,i)=>i*bar);
const notes=[];for(let b=0;b<B;b++)for(let k=0;k<4;k++)notes.push({t:b*bar+k*beat,d:.37,p:38+Math.floor(rnd()*24)});
function wave(sr){const x=new Float32Array(Math.round(dur*sr));for(const nt of notes){const a=Math.round((lead+nt.t)*sr),n=Math.round(nt.d*sr),hz=440*2**((nt.p-69)/12);for(let i=0;i<n;i++){let t=i/sr;x[a+i]=.5*Math.sin(2*Math.PI*hz*t)*Math.exp(-6*t)*Math.min(1,i/(sr*.01))}}return x}
const metrics=r=>{if(!r||!r.pts)return {fail:true};let ok=0,err=0;for(let i=0;i<=B;i++){let e=Math.abs(r.pts[i]-(lead+bs[i]));err+=e;if(e<.15)ok++}return {correct:ok,mae:+(err/(B+1)).toFixed(3),sim:r.simNew,first:r.pts[0],last:r.pts[B]}};
(async()=>{let all=true;for(const sr of [44100,48000,32000,96000,11025,8000]){let x=wave(sr);const b=metrics(await fixed.sync10(x,sr,downs,notes,bs,{order:[1]}));console.log(sr,JSON.stringify(b));if(b.correct!==B+1||b.mae>.15||b.sim<.8)all=false;}if(!all)process.exitCode=1})().catch(e=>{console.error(e);process.exitCode=1})
