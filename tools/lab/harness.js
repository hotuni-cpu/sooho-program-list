const fs=require('fs');
let src=fs.readFileSync(process.env.V||'/home/claude/repo/viewer.html','utf8');
const cut=n=>{const m=src.match(new RegExp('\\n  (async )?function '+n+'\\('));if(!m)throw Error(n);const e=src.indexOf('\n',m.index+1);const line=src.slice(m.index+1,e);if(/\}\s*(\/\/.*)?$/.test(line)&&(line.match(/{/g).length===line.match(/}/g).length))return line;return src.slice(m.index+1,src.indexOf('\n  }\n',m.index)+4);};
exports.cut=cut;
const names=['firstBeatTools','exactHits','microGrid','syncFromPart','auxEnvelope','dbNear','auxBarAt','syncBarTime','syncWithPoints'].concat((process.env.MORE||'').split(',').filter(Boolean));
const drumK=/const drumKind=/.test(src)?src.match(/const drumKind=.*/)[0]+'\n':'';if(drumK)names.push('drumBands','drumFollow','drumStrike','wmed','drumFine','drumLayers','drumFit');
const code=(drumK?src.match(/const DRUM_FIT=.*/)[0]+'\n':'')+drumK+names.map(cut).join('\n');
exports.make=(stemMono)=>new Function('stemMono','S','commonReferenceIndex','AUX','STEM',code+`
 const auxMonoOf=b=>b.getChannelData(0),syncStem=async()=>stemMono;return {${names.join(',')}};`)(stemMono,{score:{}},()=>0,{stem:{key:'x'}},()=>({SR:44100}));
exports.median=a=>{a=a.slice().sort((x,y)=>x-y);return a[a.length>>1];};
const P={k:36,s:38,h:42,c:49,t:45};
// 곡 하나 → 엔진이 쓰는 모양
exports.job=async(s,own)=>{
  const E=exports.make(own?s.drum:null),n=s.bars.length-1,q=.5,b0=s.bars[0];
  const T={bars:s.bars.slice(0,n).map(b=>b-b0),end:s.bars[n]-b0,bpm:120,drum:true};
  T.barSec=T.bars.map(b=>b*q);T.endSec=T.end*q;
  const inside=s.notes.filter(v=>v.b<s.bars[n]-1e-6);T.notes=inside.map(v=>({t:(v.b-b0)*q,p:P[v.c],d:.1}));
  T.onsets=[...new Set(inside.map(v=>Math.round((v.b-b0)*1000)/1000))].sort((a,b)=>a-b);
  const mk=x=>({length:x.length,sampleRate:44100,numberOfChannels:1,getChannelData:()=>x}),buf=mk(s.mix),full=E.auxEnvelope(buf).env,env=own?E.auxEnvelope(mk(s.drum)).env:full;
  const pk=[];for(let f=1;f<env.length-1;f++)if(env[f]>0&&env[f]>=env[f-1]&&env[f]>env[f+1])pk.push(env[f]);pk.sort((a,b)=>b-a);
  const top=pk.slice(0,Math.max(8,T.onsets.length)),ref=top.reduce((a,v)=>a+v,0)/top.length;
  const J={n,buf,full,parts:[{i:0,name:'드럼',which:'drums',T,env,ref,edges:T.bars.concat(T.end),own}],points:y=>Array.from({length:n+1},(_,j)=>E.auxBarAt(y,T,j))};
  if(E.drumLayers){const O=J.parts[0].O=await E.drumBands(own?s.drum:s.mix,44100);Object.assign(J.parts[0],{mono:{x:own?s.drum:s.mix,sr:44100},bands:O});J.parts[0].layers=E.drumLayers(O,T,n);}return {E,J,T,n,inside};
};
exports.oldEngine=async(X,base,D,fine=true,kick=true)=>{
  const {E,J,T}=X,F=E.firstBeatTools(J,base,D,kick),q0=F.rate(base);let best={y:base,q:q0};
  const make=P=>{const list=[E.syncWithPoints(base,P)];if(D){const r=E.microGrid(T,P,null,D,J.full,F.skip),rd=v=>Math.round(v*1000)/1000;if(J.n>1)r.pts[J.n]=F.endOf(r.pts);list.push({...list[0],pts:r.pts.map(rd),off:rd(r.pts[0]),beats:r.grid.map(r=>r.length>1?r.map(rd):null)});}return list;};
  const take=P=>{for(const y of make(P)){const q=F.rate(y);if(q&&q.total>best.q.total+.01)best={y,q};}};
  take(F.P0);take(F.fit({down:.6,even:4,stay:.1}));
  X.F=F;X.preFine=best;
  if(fine){const H=await E.exactHits(J,()=>true,kick);let m=H?.measure(best.y);if(m)for(let k=0;k<3;k++){const y=H.pull(best.y,m),next=y&&H.measure(y),q=y&&F.rate(y);if(!next||!q||next.off>m.off||next.off===m.off&&Math.abs(next.mean)>=Math.abs(m.mean)||q.total<best.q.total-.08)break;best={y,q};m=next;}}
  return best.y;
};
// 싱크 y 로 악보 음이 나는 시각
exports.timer=(X,y)=>{const {T,n,J}=X,P=J.points(y),edges=T.bars.concat(T.end);return beat=>{let j=0;while(j<n-1&&beat>=edges[j+1]-1e-6)j++;const f=(beat-edges[j])/(edges[j+1]-edges[j]),row=y.beats?.[j]?.length>1?y.beats[j].map(v=>v-y.pts[j]+P[j]).concat(P[j+1]):[P[j],P[j+1]],q=Math.min(row.length-2,Math.floor(f*(row.length-1)+1e-9));return row[q]+(f*(row.length-1)-q)*(row[q+1]-row[q]);};};
// 정답: 드럼만 있는 녹음에서 사람이 적은 시각 둘레 0.03초의 솟는 순간(0.001초)
exports.truth=s=>{const x=s.drum,ms=44.1;for(const v of s.notes){if(v.x!==undefined)continue;const W=30,e=[];const o=v.t*44100-(W+6)*ms;v.x=null;if(o<0||o+(2*W+14)*ms>x.length)continue;
  for(let k=0;k<2*W+14;k++){let a=0,c=0;for(let q=Math.floor(o+k*ms),z=Math.floor(o+(k+1)*ms);q<z;q++){a+=Math.abs(x[q]);c++;}e.push(a/c);}
  let top=0,at=0;for(let k=6;k<e.length-6;k++){let r=0;for(let i=0;i<5;i++)r+=e[k+i]-e[k-1-i];if(r>top){top=r;at=k;}}if(!top)continue;
  let low=0;for(let k=Math.max(0,at-10);k<at-3;k++)low+=e[k];low/=Math.max(1,Math.min(at,10)-3);let hi=0;for(let k=at;k<Math.min(e.length,at+8);k++)hi=Math.max(hi,e[k]);if(hi<low*2)continue;
  let k=Math.min(e.length-1,at+4);while(k>Math.max(0,at-6)&&e[k-1]>low+(hi-low)*.25)k--;v.x=v.t+(k-W-6)/1000;}};
exports.stat=(X,s,y)=>{const f=exports.timer(X,y),b0=s.bars[0],e=[],ks=[];for(const v of X.inside){if(v.x==null)continue;const d=(f(v.b-b0)-v.x)*1000;e.push(d);if(v.c==='k'||v.c==='s')ks.push(d);}
  const q=(a,p)=>{a=a.map(Math.abs).sort((x,y)=>x-y);return a[Math.floor(a.length*p)]??0;};return {m:q(ks,.5),p90:q(ks,.9),all:q(e,.5),all90:q(e,.9),far:ks.filter(d=>Math.abs(d)>25).length/(ks.length||1)*100};};
let seed=7;const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;};exports.rnd=rnd;exports.seed=v=>seed=v;
exports.starts=(X,s)=>{ // 처음 싱크 여러 모양
  const t=s.bars.map(b=>s.t[b]),mk=p=>({pts:p,off:p[0],nudge:0,shifts:[]}),len=(t.at(-1)-t[0])/X.n;exports.seed(11);
  return {'정답 박자리':mk(t),'0.06초 밀림':mk(t.map(v=>v+.06)),'흔들림 0.03':mk(t.map(v=>v+(rnd()*2-1)*.05)),'반 박 밀린 네 마디':mk(t.map((v,j)=>j>2&&j<7?v+len/8:v)),'한 박 밀린 네 마디':mk(t.map((v,j)=>j>2&&j<7?v+len/4:v)),'흐름 0.15':mk(t.map((v,j)=>v+.15*Math.sin(j/X.n*3.1)))};
};
