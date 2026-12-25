/* 뮤트 X 소리 (2026-12-25 15:12 수호: 「x에서 소리가나 x는 모양만 x가 아니라 기타프로의 x와 같은거야 뮤팅''」).
   alphaTab 은 X 에도 프렛 자리의 음높이로 짧은 음을 낸다. 기타프로처럼 음높이 없이 「착」 하는 소리로 바꾼다.
   소리는 여기서 계산해 만든 것(남의 녹음 아님): 줄을 짚어 막은 채 긁는 짧은 잡음. 뱅크 125 · 프로그램 0 기타, 1 베이스. 건반 위치로 세 가지가 번갈아 난다.
   악보·저장·화면은 건드리지 않는다. 미디를 만드는 동안만 X 의 프렛을 표시값(200+줄)으로 두고, 처리기가 그 값을 보고 소리를 바꿔 낸 뒤 원래 악기로 되돌린다 */
(function(root){
'use strict';
const BANK=125,MARK=200,SR=44100;
function hit(bass,k){   // 짧은 잡음 + 빨리 죽는, 서로 배음이 아닌 울림 몇 개
  const n=Math.round(SR*(bass?.12:.09)),x=new Float32Array(n);let z=7919*(k+1)+(bass?31:0);
  const rnd=()=>{z=(z*1103515245+12345)%2147483648;return z/1073741824-1;};
  const F=bass?[[92,.020,.9],[163,.014,.6],[410,.008,.35],[1130,.004,.25]]:[[210,.012,.7],[467,.010,.6],[1090,.007,.5],[2370,.005,.4]];
  let l1=0,l2=0;const cut=1-Math.exp(-2*Math.PI*(bass?2200:5200)/SR),tilt=1+.06*(k-1);
  const R=F.map(([f,d,g])=>{const r=Math.exp(-1/(d*SR)),w=2*Math.PI*f*tilt/SR;return {a:2*r*Math.cos(w),b:-r*r,g:g*Math.sin(w),y1:0,y2:0};});
  for(let i=0;i<n;i++){
    const t=i/SR,e=rnd()*Math.exp(-t/(bass?.006:.005))*Math.min(1,t/.0004);
    l1+=cut*(e-l1);l2+=cut*(l1-l2);let v=l2*(bass?.35:.7);
    for(const q of R){const y=e*q.g+q.a*q.y1+q.b*q.y2;q.y2=q.y1;q.y1=y;v+=y;}
    x[i]=v*Math.min(1,(n-i)/600);
  }
  let top=0;for(const v of x)top=Math.max(top,Math.abs(v));for(let i=0;i<n;i++)x[i]*=.85/top;
  return x;
}
let made=null;
function font(){   // 가장 작은 SF2
  if(made)return made;
  const S=[];for(const b of [false,true])for(let k=0;k<3;k++)S.push(hit(b,k));
  const len=S.reduce((a,x)=>a+x.length+46,0),pcm=new Int16Array(len),at=[];let p=0;for(const x of S){at.push(p);for(let i=0;i<x.length;i++)pcm[p+i]=x[i]*32767;p+=x.length+46;}
  const U=(size,f)=>{const b=new Uint8Array(size),d=new DataView(b.buffer);f(d,b);return b;},name=(b,o,s)=>{for(let i=0;i<s.length;i++)b[o+i]=s.charCodeAt(i);};
  const chunk=(id,b)=>U(8+b.length+b.length%2,(d,o)=>{name(o,0,id);d.setUint32(4,b.length,true);o.set(b,8);});
  const join=a=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let q=0;for(const x of a){o.set(x,q);q+=x.length;}return o;};
  const list=(id,a)=>{const h=new Uint8Array(4);name(h,0,id);return chunk('LIST',join([h,...a]));};
  const gens=a=>U(a.length*4,d=>a.forEach(([g,v],i)=>{d.setUint16(i*4,g,true);if(Array.isArray(v)){d.setUint8(i*4+2,v[0]);d.setUint8(i*4+3,v[1]);}else d.setInt16(i*4+2,v,true);}));
  const names=['Muted guitar','Muted bass'],ig=[],ib=[];
  for(let j=0;j<2;j++)for(let k=0;k<3;k++){ib.push(ig.length);ig.push([43,[[0,62],[63,65],[66,127]][k]],[56,0],[58,60],[38,-3600],[54,0],[53,j*3+k]);}   // 건반 구역 · 음높이 따라가지 않음 · 기준 건반 · 0.12초 풀림 · 되풀이 없음 · 소리
  ib.push(ig.length);ig.push([0,0]);
  const pdta=[
    chunk('phdr',U(38*3,(d,b)=>[...names,'EOP'].forEach((s,j)=>{name(b,j*38,s);d.setUint16(j*38+20,j,true);d.setUint16(j*38+22,j<2?BANK:0,true);d.setUint16(j*38+24,j,true);}))),
    chunk('pbag',U(12,d=>[0,1,2].forEach(j=>d.setUint16(j*4,j,true)))),chunk('pmod',new Uint8Array(10)),chunk('pgen',gens([[41,0],[41,1],[0,0]])),
    chunk('inst',U(22*3,(d,b)=>[...names,'EOI'].forEach((s,j)=>{name(b,j*22,s);d.setUint16(j*22+20,j*3,true);}))),
    chunk('ibag',U(ib.length*4,d=>ib.forEach((v,i)=>d.setUint16(i*4,v,true)))),chunk('imod',new Uint8Array(10)),chunk('igen',gens(ig)),
    chunk('shdr',U(46*7,(d,b)=>[...S,null].forEach((x,i)=>{const o=i*46;name(b,o,x?'mute'+i:'EOS');if(!x)return;d.setUint32(o+20,at[i],true);d.setUint32(o+24,at[i]+x.length,true);d.setUint32(o+28,at[i]+8,true);d.setUint32(o+32,at[i]+x.length-8,true);d.setUint32(o+36,SR,true);b[o+40]=60;d.setUint16(o+44,1,true);})))];
  const head=new Uint8Array(4);name(head,0,'sfbk');
  return made=chunk('RIFF',join([head,
    list('INFO',[chunk('ifil',new Uint8Array([2,0,1,0])),chunk('isng',U(8,(d,b)=>name(b,0,'EMU8000'))),chunk('INAM',U(12,(d,b)=>name(b,0,'Sooho mute')))]),
    list('sdta',[chunk('smpl',new Uint8Array(pcm.buffer))]),list('pdta',pdta)]));
}
const isMute=n=>n.isDead&&!n.isTieDestination&&n.isStringed!==false&&n.string>0;
function each(score,f){for(const t of score?.tracks||[])for(const st of t.staves)if(!st.isPercussion)for(const b of st.bars)for(const v of b.voices)for(const bt of v.beats)for(const n of bt.notes)if(isMute(n)&&f(n)===false)return;}
function has(score){let y=false;each(score,()=>{y=true;return false;});return y;}
function mark(score){const old=[];each(score,n=>{const open=n.realValue-n.fret;old.push([n,'fret',n.fret]);n.fret=MARK+n.string-open;});return old;}   // [대상, 이름, 원래 값]
function patch(H){
  const P=H?.prototype;if(!P||P.__mute)return;P.__mute=true;
  const note=P.addNote,cc=P.addControlChange,pc=P.addProgramChange,bend=P.addNoteBend,now=(h,c)=>{const m=h.__now||(h.__now=new Map());let v=m.get(c);if(!v)m.set(c,v={0:0,32:0,p:0});return v;};
  P.addControlChange=function(t,at,c,k,v){if(k===0||k===32)now(this,c)[k]=v;return cc.call(this,t,at,c,k,v);};
  P.addProgramChange=function(t,at,c,p){now(this,c).p=p;return pc.call(this,t,at,c,p);};
  if(bend)P.addNoteBend=function(t,at,c,key,v){if(key>=MARK-24&&c!==9)return;return bend.call(this,t,at,c,key,v);};
  P.addNote=function(t,at,len,key,vel,c){
    if(!(key>=MARK-24)||c===9)return note.apply(this,arguments);
    const v=now(this,c),bass=v.p>=32&&v.p<40,k=((key%9)+9)%9;
    cc.call(this,t,at,c,0,0);cc.call(this,t,at,c,32,BANK);pc.call(this,t,at,c,bass?1:0);
    const same=v.at===at||v.at!=null&&Math.abs(at-v.at)<60;v.at=at;   // 여러 줄을 한 번에 긁은 X 는 뒤 줄을 작게(합쳐서 커지지 않게)
    note.call(this,t,at,Math.max(len,120),60+k,Math.max(1,Math.round(vel*(same?.38:.6))),c);
    cc.call(this,t,at,c,0,v[0]);cc.call(this,t,at,c,32,v[32]);pc.call(this,t,at,c,v.p);
  };
}
root.DeadNote={font,has,mark,patch,FILE:'dead-note'};
if(typeof module!=='undefined')module.exports=root.DeadNote;
})(typeof window!=='undefined'?window:globalThis);
