// 첫 박 AI 의 0.02초 칸을 실제 소리로 다듬는지: 고른 곡은 곧은 줄, 바뀌는 곡은 따라가고, 소리가 없으면 그대로.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const D=new Function('window','document',fs.readFileSync(path.join(__dirname,'../downbeat.js'),'utf8')+';return window.Downbeat')({}, {currentScript:null});
const sr=22050;let sd=5;const R=()=>(sd=(sd*16807)%2147483647)/2147483647;
function song(beats,skip,syn){const m=new Float32Array(Math.ceil((beats.at(-1)+1)*sr));for(let i=0;i<m.length;i++)m[i]=(R()-.5)*.01+.05*Math.sin(i*.05);
  beats.forEach((t,k)=>{if(skip(k))return;const s=Math.round(t*sr);for(let i=0;i<1500&&s+i<m.length;i++)m[s+i]+=.5*Math.exp(-i/250)*(R()-.5)+.5*Math.exp(-i/600)*Math.sin(i*.02);});
  for(let k=0;k<beats.length*syn;k++){const s=Math.floor(R()*(m.length-3000));for(let i=0;i<2500;i++)m[s+i]+=.25*Math.exp(-i/700)*Math.sin(i*.12);}return m;}
function test(name,beats,even,limit,skip=()=>0,syn=1,bias=0){
  const m=song(beats,skip,syn),B=beats.map(t=>Math.round((t+bias+(R()-.5)*.02)/.02)*.02);
  const r=D.sharpen({beats:B,downs:B.filter((_,i)=>i%4===0)},m,sr),e=r.beats.map((t,i)=>Math.abs(t-beats[i])).sort((a,b)=>a-b);
  if(even!=null)assert.equal(r.even,even,name);assert.equal(r.beats.length,B.length);assert.equal(r.downs[5],r.beats[20]);
  assert.ok(e[e.length>>1]<=limit&&e.at(-1)<=limit*3,name+' '+e[e.length>>1]+' '+e.at(-1));console.log('OK',name,(e[e.length>>1]*1000).toFixed(1)+'ms');
}
const con=(p,n)=>Array.from({length:n},(_,i)=>1.3+i*p);
test('곧은 120',con(.5,400),1,.006);
test('곧은 120 · AI 가 0.018초 늦음',con(.5,400),1,.006,()=>0,2,.018);
test('곧은 120 · 가운데 쉼',con(.5,400),1,.006,k=>k>220&&k<250);
test('곧은 93.7',con(60/93.7,260),1,.006);
let t=1;test('흔들리는 빠르기',Array.from({length:300},(_,i)=>t+=.5+.02*Math.sin(i/14)),0,.006);
t=1;test('중간에 빨라짐',Array.from({length:300},(_,i)=>t+=i<150?.5:.46),0,.004);
t=1;test('조금 빨라짐',Array.from({length:300},(_,i)=>t+=i<150?.5:.4985),0,.004);
test('타격 없음',con(.5,200),null,.001,()=>1,3);
