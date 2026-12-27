/* 9번 귀 시험: 합성한 기타 소리(깨끗한 소리·찌그러진 소리·잡음)에서 음과 시각을 맞게 적는지. 진짜 앰프 녹음은 아니다 */
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..'),src=fs.readFileSync(path.join(root,'tuner.js'),'utf8');
const cut=n=>{const a=src.indexOf('  function '+n+'(');let d=0,i=src.indexOf('{',a);for(;;i++){if(src[i]==='{')d++;if(src[i]==='}'&&--d===0)break;}return src.slice(a,i+1);};
const {pitchOf,refine}=new Function(cut('pitchOf')+cut('refine')+';return {pitchOf,refine}')();
const Ear=require('../solo9-ear.js'),X=require('../solo9-lessons.js'),SR=48000;
let seed=3;const rnd=()=>(seed=seed*16807%2147483647)/1073741823.5-1;
function guitar(notes,total,{drive=0,noise=0.0006,vol=0.12}={}){
  const out=new Float32Array(Math.ceil(total*SR));
  notes.forEach(([m,t,d])=>{const f=440*2**((m-69)/12),P=SR/f,N=Math.floor(P-0.5),a=(1-(P-0.5-N))/(1+(P-0.5-N)),l=Array.from({length:N},rnd);let p=0,pr=0,ap=0,ai=0;
    const n0=Math.floor(t*SR),n1=Math.min(out.length,Math.floor((t+d)*SR));
    for(let i=n0;i<n1;i++){const v=l[p],y=0.998*0.5*(v+pr);pr=v;const z=a*y+ai-a*ap;ai=y;ap=z;l[p]=z;p=(p+1)%N;out[i]+=v*Math.min(1,(n1-i)/600);}});
  for(let i=0;i<out.length;i++){let v=out[i];if(drive)v=Math.tanh(v*drive);out[i]=v*vol+rnd()*noise;}
  return out;
}
function listen(x){const e=new Ear(pitchOf,refine),b=new Float32Array(4096);for(let i=4096;i<x.length;i+=1200){b.set(x.subarray(i-4096,i));e.step(b,SR,i/SR);}return e.notes;}
function lesson(st){const bt=0.8;let t=0.6,o=[];for(const [s,f,d] of st.demo){if(s)o.push([X.midi(s,f),t,d*bt]);t+=d*bt;}return [o,t+0.8];}
let bad=0,all=0,worst=0;
for(const [name,opt] of [['깨끗',{}],['찌그러짐',{drive:6}],['작은 소리',{vol:0.015}],['잡음',{noise:0.004}]])
 for(const L of X.LESSONS)for(const st of L.steps)if(st.demo){const [o,end]=lesson(st),n=listen(guitar(o,end,opt)),want=o.map(x=>X.ko(x[0])).join(' '),got=n.map(x=>X.ko(x.midi)).join(' ');all++;
  if(want!==got){bad++;console.log('틀림',name,L.id,st.id,'|',want,'→',got);}else n.forEach((x,i)=>worst=Math.max(worst,Math.abs(x.start-o[i][1])));}
if(listen(guitar([],6)).length){bad++;console.log('소리가 없는데 음을 적음');}
console.log(`solo9-ear ${all-bad}/${all} · 시각 오차 최대 ${worst.toFixed(3)}초`);process.exit(bad?1:0);
