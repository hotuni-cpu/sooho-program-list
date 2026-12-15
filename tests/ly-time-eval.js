/* 가사 시각 방법 재기 (12-15 12시 작업) — 수호가 고쳐 완료한 가사 시각(db vox/sync_*)을 정답으로, 나눈 보컬 소리에서 낱말이 놓이는 박 칸이 얼마나 맞는지.
   node tests/ly-time-eval.js 폴더
   폴더 = db/vox/sync_*.json(ArtifactData 로 받은 것) · dl/<공유 곡>.json(릴리스 sounds 의 정보 파일, 싱크) · <곡>.f32(릴리스의 <audioId>.s-vocal.mp3 를 ffmpeg -ac 1 -ar 44100 -f f32le 로 푼 것).
   음원·가사는 저장소에 넣지 않는다. 한계: 정답 시각은 거의 받아 적은 시각 그대로라 「안 건드림」에 유리하다. 새 방법은 여기서 「지금」보다 올라야 넣는다. */
const fs=require('fs'),R=require('path').join(__dirname,'..','viewer.html'),src=fs.readFileSync(R,'utf8').split('\n');
process.chdir(process.argv[2]||'.');
const grab=n=>{let i=src.findIndex(l=>l.startsWith('  function '+n+'('));let j=i;if(!/\}\s*$/.test(src[i])||n==='lyVocalFix'||n==='lyVoxEnv'){while(!/^  (async )?function /.test(src[j+1])&&!/^  \/\*/.test(src[j+1]))j++;}return src.slice(i,j+1).join('\n');};
const {env,fix}=new Function(grab('lyVoxEnv')+'\n'+grab('lyVocalFix')+'\nreturn {env:lyVoxEnv,fix:lyVocalFix}')();
const doc=f=>{const d=JSON.parse(fs.readFileSync(f));return d.data||d;};
const f32=f=>{const b=fs.readFileSync(f);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));};
const parse=t=>t.split(/\n\s*\n/).map(b=>{const W=[];b.split('\n').forEach(r=>{const m=/^\s*(\d+)마디\s*\[(\d+):([\d.]+)\]\s*(.*)$/.exec(r);if(!m)return;let t=+m[2]*60+ +m[3];m[4].split(/\s+/).filter(Boolean).forEach(w=>{const q=/^<(\d+):([\d.]+)>(.*)$/.exec(w);if(q){t=+q[1]*60+ +q[2];w=q[3];}W.push([t,w,+m[1]]);});});return W;}).filter(w=>w.length);
// 음 높이: 10ms 칸, 자기상관
function pitch(m,sr){const D=4,s2=sr/D,n=Math.floor(m.length/D),x=new Float32Array(n);for(let i=0;i<n;i++)x[i]=(m[i*D]+m[i*D+1]+m[i*D+2]+m[i*D+3])/4;const h=Math.round(s2*0.01),W=Math.round(s2*0.03),lo=Math.floor(s2/900),hi=Math.ceil(s2/80),N=Math.floor((n-W-hi)/h),p=new Float32Array(N);const r=new Float32Array(hi+2);
 for(let i=0;i<N;i++){const b=i*h;let e0=0;for(let k=0;k<W;k++)e0+=x[b+k]*x[b+k];if(e0<1e-4*W*0.1)continue;let bv=0;for(let L=lo;L<=hi;L++){let a=0,e=0;for(let k=0;k<W;k+=1){const y=x[b+k+L];a+=x[b+k]*y;e+=y*y;}r[L]=a/Math.sqrt(e0*e+1e-12);if(r[L]>bv)bv=r[L];}if(bv<0.8)continue;for(let L=lo+1;L<hi;L++)if(r[L]>bv*0.92&&r[L]>=r[L-1]&&r[L]>=r[L+1]){p[i]=69+12*Math.log2(s2/L/440);break;}}
 // 바뀌는 정도: 앞 60ms 와 뒤 60ms 가운데값 차이
 const md=(a,b)=>{const v=[];for(let i=Math.max(0,a);i<Math.min(N,b);i++)if(p[i])v.push(p[i]);if(v.length<4)return null;v.sort((x,y)=>x-y);return v[v.length>>1];};
 const c=new Float32Array(N);for(let i=0;i<N;i++){const a=md(i-7,i-1),b=md(i+1,i+7);if(a!=null&&b!=null){const d=Math.abs(a-b);c[i]=d<11.5?d:0;}}return c;}
function fixP(W,E,C,tMin){ // lyVocalFix + 음 높이: 센 음 시작이 없는 낱말만, ±0.15초에서 0.8반음 넘게 바뀌는 자리
 const W0=W.map(w=>w[0]),r=fix(W,E,tMin);for(let i=0;i<W.length;i++){if(W[i][0]!==W0[i])continue;const t=W[i][0],k0=Math.round(t/E.dt);let has=false;for(let k=k0-15;k<=k0+15;k++)if(E.o[k]>0.5)has=true;if(has)continue;let bk=-1,bv=0.8;for(let k=k0-15;k<=k0+15;k++)if(C[k]>bv){bv=C[k];bk=k;}if(bk>=0){const nt=bk*E.dt,lo=i?W[i-1][0]+0.08:(tMin??t-0.6),hi=i+1<W.length?W[i+1][0]-0.05:t+0.15;if(nt>=lo&&nt<=hi)W[i][0]=nt;}}return r;}
let seed=1;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;},gs=()=>Math.sqrt(-2*Math.log(rnd()+1e-9))*Math.cos(6.283*rnd());
const songs=[['흔들리는','h.f32','sync_1gmnbf3','dl/b.json'],['Kiss Me','k.f32','sync_cnxyk1','dl/c5d102d0ce48fab3ea16492d.json'],['Oasis','o.f32','sync_16lk9h3','dl/02ffe05b5efc79457f26af9a.json']];
for(const [n,a,s,j] of songs){const m=f32(a),E=env(m,44100),C=pitch(m,44100),L=parse(doc('db/vox/'+s+'.json').text),P=JSON.parse(fs.readFileSync(j)).sync.pts;
 const slot=t=>{let i=0;while(i+1<P.length&&P[i+1]<=t)i++;if(i+1>=P.length)return i*4;const q=(P[i+1]-P[i])/4,d=t-P[i];if(P[i+1]-t<=q*0.3125)return(i+1)*4;return i*4+Math.max(0,Math.min(3,Math.floor((d+q/8)/q)));};
 const tw=[].concat(...L),agree=tw.filter(w=>Math.floor(slot(w[0])/4)+1===w[2]).length;
 const run=(F,mk)=>{let ok=0,err=0,c=0,pe=null;for(const W of L){const T=W.map(w=>w[0]),X=mk(W);if(F)F(X,pe);pe=X[X.length-1][0]+0.08;X.forEach((w,i)=>{c++;ok+=slot(w[0])===slot(T[i]);err+=Math.abs(w[0]-T[i]);});}return (100*ok/c).toFixed(1)+'% '+(err/c*1000|0)+'ms';};
 const mks={그대로:W=>W.map(w=>w.slice()),흔들림:W=>{let p=-1;return W.map(w=>{p=Math.max(p+0.05,w[0]+gs()*0.12);return [p,w[1]];});},늦음:W=>W.map((w,i)=>[rnd()<0.2?Math.min(w[0]+0.3+rnd()*0.7,(W[i+1]?W[i+1][0]:1e9)-0.05):w[0],w[1]])};
 console.log(n,'낱말',tw.length,'마디 표시와 같음',agree);
 for(const k in mks){const res=[];for(const [fn,F] of [['없음',null],['지금(소리 세기)',(X,p)=>fix(X,E,p)],['+음 높이',(X,p)=>fixP(X,E,C,p)]]){seed=7;res.push(fn+' '+run(F,mks[k]));}console.log('  ',k,res.join(' | '));}
}
