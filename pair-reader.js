/* 오선 + 6줄 타브 한 쌍 악보를 마디마다 정확히 읽는다 (13번 두 기타 한 번에, 2026-12-24).
 * 타브 안에 박자 기둥·빔·빗금(앞 코드 그대로)이 함께 인쇄된 커버 영상 악보용이다.
 * 프렛 숫자는 공용 엔진(TabScan)이 읽은 것을 쓰고, 여기서는 언제 치는지(박자)와 주법을 그림에서 읽는다.
 * 한 마디의 길이가 박자표와 꼭 맞을 때만 sure:true 로 돌려준다. 음을 끼워 맞추지 않는다. */
(function(root){
'use strict';
const med=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[b.length>>1]:0;};
function gray(f){
  if(f.g)return f.g;
  const d=f.data,g=new Uint8Array(f.w*f.h);
  for(let i=0;i<g.length;i++)g[i]=(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29)>>8;
  return f.g=g;
}
// 가로줄 묶음: 5줄(오선), 6줄(타브)
function staves(f){
  const {w,h}=f,g=gray(f),rows=[];
  for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)if(g[y*w+x]<150)n++;if(n>w*.62)rows.push(y);}
  const lines=[];for(const y of rows)if(lines.length&&y-lines.at(-1).at(-1)<=2)lines.at(-1).push(y);else lines.push([y]);
  const ys=lines.map(a=>(a[0]+a.at(-1))/2),out=[];
  for(let i=0;i<ys.length;){
    let j=i+1;const gap=ys[j]-ys[i];
    while(j+1<ys.length&&Math.abs(ys[j+1]-ys[j]-gap)<Math.max(1.6,gap*.15))j++;
    if(j-i>=4&&j-i<=5&&gap>5){out.push({n:j-i+1,ys:ys.slice(i,j+1),gap:(ys[j]-ys[i])/(j-i)});i=j+1;}else i++;
  }
  return out;
}
function comps(m,w,h){   // 이어진 획
  const lab=new Int32Array(w*h),out=[],stack=[];
  for(let s=0;s<m.length;s++){
    if(!m[s]||lab[s])continue;
    const id=out.length+1;let x0=w,x1=0,y0=h,y1=0,n=0;stack.push(s);lab[s]=id;
    while(stack.length){
      const p=stack.pop(),x=p%w,y=(p-x)/w;n++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const q=Y*w+X;if(m[q]&&!lab[q]){lab[q]=id;stack.push(q);}}
    }
    out.push({id,x0,x1,y0,y1,n,w:x1-x0+1,h:y1-y0+1});
  }
  out.lab=lab;return out;
}
function system(f){
  const {w,h}=f,g=gray(f),st=staves(f);
  // 영상에서는 앞 줄의 끝이나 다음 줄의 시작이 함께 보인다. 오선 바로 아래의 타브만 한 쌍이다
  let score=st.find((s,i)=>s.n===5&&st[i+1]?.n===6&&st[i+1].ys[0]-s.ys[4]<st[i+1].gap*9);
  let tab=score&&st[st.indexOf(score)+1];
  if(!score)score=st.find(s=>s.n===5);
  let alone=null;
  if(!score){   // 오선 없이 타브만 있는 악보: 타브 위에 빈 오선이 있는 셈 친다
    alone=st.find(s=>s.n===6);if(!alone)return null;
    const g=alone.gap*.6,y=alone.ys[0]-alone.gap*3.6;score={n:0,gap:g,ys:[4,3,2,1,0].map(k=>y-k*g)};
  }
  if(alone)tab=alone;
  const ink=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<150;
  const full=(x,s)=>{let n=0;const a=Math.round(s.ys[0]),b=Math.round(s.ys.at(-1));for(let y=a;y<=b;y++)if(ink(x,y)||ink(x+1,y)||ink(x-1,y))n++;return n>=(b-a+1)*.97;};
  const G=(tab||score).gap,cols=[];
  for(let x=0;x<w;x++)if((alone||full(x,score))&&(!tab||full(x,tab))){if(cols.length&&x-cols.at(-1).x1<G*.6)cols.at(-1).x1=x;else cols.push({x0:x,x1:x});}
  if(cols.length<2)return null;
  // 5·6줄이 시작하는 왼쪽 끝
  let left=0;{const y=Math.round((alone||score).ys[2]);let run=0;for(let x=0;x<w;x++){if(ink(x,y)||ink(x,y-1)||ink(x,y+1)){if(++run>G*2){left=x-run+1;break;}}else run=0;}}
  const edges=[left,...cols.map(c=>c.x0).filter(x=>x>left+G*3)],bars=[];
  for(let i=1;i<edges.length;i++)bars.push({x0:i===1?edges[0]:cols.find(c=>c.x0===edges[i-1]).x1,x1:edges[i],double:cols.find(c=>c.x0===edges[i]).x1-edges[i]>G*.2});
  return {f,w,h,g,ink,score,tab,G,bars,left};
}
const BW=14,BH=18;
// 타브 줄 위의 글자 조각. 줄을 지우는 방법 세 가지로 끊긴 글자까지 찾는다
function glyphs(S){
  if(S.glyphs)return S.glyphs;
  const {w,ink,G,tab}=S,out=[];if(!tab)return S.glyphs=out;
  const R=Math.round(G*.62),H=2*R+1;
  tab.ys.forEach((yy,s)=>{
    const y=Math.round(yy),raw=new Uint8Array(w*H),a=R-1,b=R+1;
    for(let j=0;j<H;j++)for(let x=S.left;x<w;x++)if(ink(x,y-R+j))raw[j*w+x]=1;
    const got=[];
    for(const way of [0,1,2]){
      const m=raw.slice(),r=way;
      for(let x=0;x<w;x++){
        let up=0,dn=0;for(let k=-r;k<=r;k++){if(raw[(a-1)*w+x+k]||raw[(a-2)*w+x+k])up=1;if(raw[(b+1)*w+x+k]||raw[(b+2)*w+x+k])dn=1;}
        if(way===0?!(up||dn):!(up&&dn))for(let j=a;j<=b;j++)m[j*w+x]=0;
      }
      const cs=comps(m,w,H);
      for(const c of [...cs]){   // 붙어 찍힌 두 자리 수는 가장 가는 곳에서 나눠 본다
        if(c.w<G*.68||c.w>G*1.02||c.h<G*.55||c.h>G*.98)continue;
        let at=0,min=1e9;for(let x=c.x0+Math.round(c.w*.28);x<=c.x0+c.w*.62;x++){let n=0;for(let y=c.y0;y<=c.y1;y++)if(cs.lab[y*w+x]===c.id)n++;if(n<min){min=n;at=x;}}
        if(min>G*.16)continue;
        for(const [p,q] of [[c.x0,at-1],[at+(min?1:0),c.x1]]){
          let y0=1e9,y1=-1,n=0;for(let y=c.y0;y<=c.y1;y++)for(let x=p;x<=q;x++)if(cs.lab[y*w+x]===c.id){n++;y0=Math.min(y0,y);y1=Math.max(y1,y);}
          if(n)cs.push({id:c.id,x0:p,x1:q,y0,y1,n,w:q-p+1,h:y1-y0+1,cut:true});
        }
      }
      for(const c of cs){
        if(c.h<G*.55||c.h>G*.98||c.w<G*.15||c.w>G*.86||c.n<G*G*.055||c.y0<1||c.y1>H-2)continue;
        const bits=new Float32Array(BW*BH),k=c.h/BH,cx=(c.x0+c.x1)/2;
        for(let v=0;v<BH;v++)for(let u=0;u<BW;u++){const X=Math.round(cx+(u-(BW-1)/2)*k),Y=Math.min(c.y1,Math.round(c.y0+(v+.5)*k-.5));if(X>=(c.cut?c.x0:0)&&X<=(c.cut?c.x1:w-1)&&cs.lab[Y*w+X]===c.id)bits[v*BW+u]=1;}
        // 화면마다 반 픽셀씩 어긋나므로 이웃과 고르게 한다
        const soft=new Float32Array(BW*BH);
        for(let v=0;v<BH;v++)for(let u=0;u<BW;u++){let a=0,n=0;for(let p=-1;p<=1;p++)for(let q=-1;q<=1;q++){const V=v+p,U=u+q;if(V<0||U<0||V>=BH||U>=BW)continue;const k=p||q?p&&q?.5:1:2;n+=k;a+=k*bits[V*BW+U];}soft[v*BW+u]=a/n;}
        got.push({s,way,cut:!!c.cut,x:cx,x0:c.x0,x1:c.x1,y0:y-R+c.y0,y1:y-R+c.y1,h:c.h,w:c.w,n:c.n,bits:soft});
      }
    }
    out.push(...got);
  });
  return S.glyphs=out;
}
const dist=(a,b)=>{let d=0;for(let i=0;i<a.length;i++)d+=Math.abs(a[i]-b[i]);return d/a.length;};
// 같은 악보의 숫자는 글꼴이 하나다. 엔진이 읽은 이름을 모아 글자마다 견본 하나를 만들고 모두 그것으로 다시 읽는다
function learn(list){
  const bag=new Map();
  for(const {f,digits} of list){
    const S=f.S??=system(f);if(!S?.tab)continue;const G=S.G;
    for(const c of glyphs(S)){
      const d=digits.find(d=>/^\d{1,2}$/.test(d.label)&&Math.abs(d.y-S.tab.ys[c.s])<G*.3&&c.x>=d.box[0]-2&&c.x<=d.box[2]+2);
      if(!d)continue;
      const ch=d.label.length===1?d.label:c.x<(d.box[0]+d.box[2])/2?d.label[0]:d.label[1];
      if(!bag.has(ch))bag.set(ch,[]);bag.get(ch).push(c.bits);
    }
  }
  const out={};
  for(const [ch,v] of bag){
    let use=v,mean;
    for(let k=0;k<4;k++){mean=new Float32Array(BW*BH);for(const b of use)for(let i=0;i<b.length;i++)mean[i]+=b[i]/use.length;use=[...v].sort((p,q)=>dist(p,mean)-dist(q,mean)).slice(0,Math.max(1,Math.ceil(v.length*.6)));}
    out[ch]={mean,n:v.length};
  }
  return out;
}
function label(bits,T){
  let best=9,ch='',second=9;for(const k in T){const d=dist(bits,T[k].mean);if(d<best){second=best;best=d;ch=k;}else if(d<second)second=d;}
  return {ch,d:best,gap:second-best};
}
function read(f,T={},timeSig=[4,4],hints=[],heard=null){
  const S=f.S??=system(f);if(!S)return null;
  if(!S.tab)return {rest:true,bars:S.bars.map(()=>({rest:true,sure:true,beats:[{units:16*timeSig[0]/timeSig[1],notes:[],rest:true}]}))};
  const {w,h,ink,tab,G,bars}=S,ty=tab.ys,mid=(ty[2]+ty[3])/2;
  const top=Math.max(0,Math.round(ty[0]-G*3.4)),bot=Math.min(h-1,Math.round(ty[5]+G*2.6));
  /* 빔: 두께 .2~.42칸의 굵은 가로 획 */
  const beams=[],lo=Math.max(3,Math.round(G*.17)),hi=Math.round(G*.48);
  {
    const live=[];
    for(let x=S.left;x<w;x++){
      const runs=[];
      for(let y=top;y<=bot;y++){if(!ink(x,y))continue;let e=y;while(e+1<=bot&&ink(x,e+1))e++;const t=e-y+1;if(t>=lo&&t<=hi)runs.push([(y+e)/2,t]);else if(t>hi&&t<=G*.85)runs.push([y+(t<G*.62?t*.25:G*.14),t],[e-(t<G*.62?t*.25:G*.14),t]);y=e;}
      for(const b of live)b.hit=false;
      for(const [y] of runs){const b=live.find(b=>!b.hit&&Math.abs(b.y-y)<=1.6);if(b){b.y=y;b.x1=x;b.hit=true;b.ys.push(y);}else live.push({x0:x,x1:x,y,ys:[y],hit:true,miss:0});}
      for(let i=live.length-1;i>=0;i--){const b=live[i];if(b.hit){b.miss=0;continue;}if(++b.miss>4){live.splice(i,1);beams.push(b);}}
    }
    beams.push(...live);
  }
  const bm=beams.filter(b=>{
    const n=b.x1-b.x0+1;if(n<G*.36||b.ys.length<n*.8)return false;
    const a=b.ys[0],z=b.ys.at(-1);if(Math.abs(z-a)/n>.6)return false;
    // 곧은 획만. 숫자의 가로획은 짧고, 붙임줄은 굽어 있다
    const m=b.ys.length,e=Math.max(1,Math.round(m*.2)),A=med(b.ys.slice(0,e)),Z=med(b.ys.slice(-e)),k=m>e?(Z-A)/(m-e):0,y0=A-k*(e-1)/2;
    let off=0;b.ys.forEach((y,i)=>{if(Math.abs(y-y0-k*i)>1.7)off++;});
    if(off>m*.15)return false;
    b.y0=y0;b.k=k;return true;
  });
  const beamAt=(b,x)=>b.y0+b.k*(x-b.x0);
  /* 숫자·X */
  const nums=[],one=[],arcs=[];
  for(const c of glyphs(S)){
    const r=label(c.bits,T),d=hints.find(d=>/^\d$/.test(d.label)&&Math.abs(d.x-c.x)<G*.2&&Math.abs(d.y-ty[c.s])<G*.3);
    // 닮은 숫자(5·8, 3·8)는 엔진이 읽은 쪽이 거의 같은 점수면 그것을 따른다
    if(d&&d.label!==r.ch&&T[d.label]){const e=dist(c.bits,T[d.label].mean);if(e<r.d+.035){r.ch=d.label;r.d=Math.min(e,r.d);}}
    if(r.ch==='1'&&(c.w<G*.2||c.h>G*.92&&c.w<=G*.32))continue;
    if(r.d<=(c.cut?.3:c.h<G*.82?.29:.205))one.push({...c,ch:r.ch,d:r.d});
    else if(c.w<=G*.36&&c.h>=G*.62)arcs.push(c);
  }
  // 같은 자리를 여러 방법으로 찾았으면 견본과 가장 닮은 것만
  one.sort((p,q)=>p.d-q.d);
  const keep=[];for(const c of one)if(!keep.some(q=>q.s===c.s&&Math.abs(q.x-c.x)<G*.3))keep.push(c);
  keep.sort((p,q)=>p.s-q.s||p.x-q.x);
  for(let i=0;i<keep.length;i++){
    const a=keep[i],b=keep[i+1],two=b&&b.s===a.s&&(a.ch==='1'||a.ch==='2')&&b.x0-a.x1<G*.3&&b.x-a.x<G*.95&&Math.abs(a.h-b.h)<G*.2;
    const x1=two?b.x1:a.x1;
    nums.push({s:a.s,fret:+(two?a.ch+b.ch:a.ch),x:(a.x0+x1)/2,x0:a.x0,x1,y0:a.y0,y1:a.y1,small:Math.max(a.h,two?b.h:0)<=G*.82,d:Math.max(a.d,two?b.d:0),paren:false});
    if(two)i++;
  }
  const has=(s,x)=>nums.some(n=>n.s===s&&x>=n.x0-G*.25&&x<=n.x1+G*.25);
  for(let s=0;s<6;s++){
    const R=Math.round(G*.3);
    for(let x=S.left+Math.round(G);x<w-R;x++)for(const y of [0,-1,1,-2,2].map(k=>Math.round(ty[s])+k)){
      let on=0,n=0,off=0;const near=(X,Y)=>ink(X,Y)||ink(X+1,Y)||ink(X-1,Y);
      for(let k=-R;k<=R;k++){if(Math.abs(k)<2)continue;n+=2;if(near(x+k,y+k))on++;if(near(x+k,y-k))on++;}
      if(on<n*.9)continue;
      const q=Math.round(R*.7);
      for(const [i,j] of [[0,-q],[0,q],[-R,-2],[R,-2],[-R,2],[R,2]])if(ink(x+i,y+j))off++;
      if(off<=1&&!nums.some(n=>!n.dead&&n.s===s&&Math.abs(n.x-x)<G*.5&&n.x1-n.x0>G*.42)&&!nums.some(v=>v.dead&&v.s===s&&Math.abs(v.x-x)<G)){for(let i=nums.length-1;i>=0;i--)if(nums[i].s===s&&!nums[i].dead&&Math.abs(nums[i].x-x)<G*.5)nums.splice(i,1);nums.push({s,dead:true,fret:0,x,x0:x-R,x1:x+R,y0:y-R,y1:y+R});x+=R*2;break;}
    }
  }
  /* 괄호 숫자 = 앞에서 이어지는 소리 */
  for(const n of nums)if(!n.dead){
    const near=q=>arcs.some(c=>c.s===n.s&&(q<0?n.x0-c.x1<G*.4&&n.x0-c.x0>0&&c.x<n.x0:c.x0-n.x1<G*.4&&c.x>n.x1));
    const wall=q=>{   // 숫자 옆의 휘어진 세로 획: 가운데가 가장 멀고 위아래가 숫자 쪽으로 굽는다
      const at=[];for(let y=Math.round(ty[n.s]-G*.5);y<=ty[n.s]+G*.5;y++){if(Math.abs(y-ty[n.s])<2)continue;let hit=null;for(let k=2;k<=G*.5;k++){const X=Math.round(q<0?n.x0-k:n.x1+k);if(ink(X,y)){hit=k;break;}}at.push(hit);}
      const ok=at.filter(v=>v!=null);if(ok.length<at.length*.85)return false;
      const e=Math.max(2,Math.round(at.length*.2)),end=[...at.slice(0,e),...at.slice(-e)].filter(v=>v!=null),mid=at.slice(Math.round(at.length*.35),Math.round(at.length*.65)).filter(v=>v!=null);
      return mid.length>0&&end.length>0&&med(mid)>=med(end);
    };
    n.paren=near(-1)&&near(1)||wall(-1)&&wall(1);
  }
  /* 빗금 = 앞 코드를 다시 친다. 셋째 줄 위의 굵은 사선 */
  const slashes=[];
  {
    const cy=Math.round(ty[2]),R=Math.round(G*.42);
    for(let x=S.left+R;x<w-R;x++){
      let on=0,n=0;for(let k=-R;k<=R;k++){for(const t of [-1,0,1]){n++;if(ink(x+k+t,cy-k))on++;}}
      if(on<n*.86)continue;
      let off=0,m=0;for(let k=-R;k<=R;k++){for(const t of [-Math.round(G*.36),Math.round(G*.36)]){if(Math.abs(cy-k-cy)<2)continue;m++;if(ink(x+k+t,cy-k))off++;}}
      if(off>m*.3||has(2,x))continue;
      const last=slashes.at(-1);if(last&&x-last.x<G*.6){if(on>last.on)Object.assign(last,{x,on});}else slashes.push({x,on});
    }
  }
  const inBar=(x,b)=>x>b.x0&&x<b.x1;
  /* 쉼표: 숫자·빔이 없는 가운데 덩어리 */
  const m=new Uint8Array(w*h),wipe=(x0,y0,x1,y1)=>{for(let y=Math.max(0,Math.round(y0));y<=Math.min(h-1,y1);y++)m.fill(0,y*w+Math.max(0,Math.round(x0)),y*w+Math.min(w,Math.round(x1)+1));};
  for(let y=Math.max(0,Math.round(ty[0]-G*.4));y<=ty[5]+G*.4;y++)for(let x=S.left;x<w;x++)if(ink(x,y))m[y*w+x]=1;
  const m2=m.slice();
  for(const y0 of ty)for(let x=S.left;x<w;x++){   // 줄만 지운다. 좁게 보는 것과 넓게 보는 것 두 가지
    const a=Math.floor(y0-1),b=Math.ceil(y0+1),near=y=>ink(x,y)||ink(x-1,y)||ink(x+1,y),wide=y=>near(y)||ink(x-2,y)||ink(x+2,y)||near(y+(y<y0?-1:1));
    if(!(wide(a-1)&&wide(b+1)))for(let y=a;y<=b;y++)m[y*w+x]=0;
    if(!(near(a-1)&&near(b+1)))for(let y=a;y<=b;y++)if(!ink(x,a-1)&&!ink(x,b+1)||y>=y0-1&&y<=y0+1)m2[y*w+x]=0;
  }
  const raw=comps(m,w,h),rests=[],arrows=[];
  for(const c of [...raw,...comps(m2,w,h)]){
    const cx=(c.x0+c.x1)/2,cy=(c.y0+c.y1)/2;
    if(nums.some(n=>c.x1>=n.x0-2&&c.x0<=n.x1+2)||slashes.some(s=>Math.abs(s.x-cx)<G*.7))continue;
    if(cy<ty[1]-G*.3||cy>ty[4]+G*.3)continue;
    if(bars.some(b=>Math.abs(b.x1-cx)<G*.4||Math.abs(b.x0-cx)<G*.4))continue;
    if(cx<bars[0].x0+G*1.6&&!0)continue;
    let kind='';
    if(c.w>=G*.6&&c.w<=G*1.1&&c.h>=G*.2&&c.h<=G*.48&&c.n>c.w*c.h*.85)kind='block';
    else if(c.w>=G*.4&&c.w<=G*1&&c.h>=G*1.25&&c.h<=G*2.4&&c.n>c.w*c.h*.25&&cy>ty[1]&&cy<ty[4])kind='quarter';
    else if(c.w>=G*.4&&c.w<=G*.95&&c.h>=G*.75&&c.h<G*1.35&&c.n<c.w*c.h*.55)kind='eighth';
    if(!kind)continue;
    if(kind!=='block'&&bm.some(b=>cx>=b.x0-3&&cx<=b.x1+3&&Math.abs(beamAt(b,cx)-cy)<G*1.2))continue;
    if(!rests.some(q=>Math.abs(q.x-cx)<G*.6))rests.push({x:cx,kind,y0:c.y0,y1:c.y1,box:c});
  }
  /* 밴딩 화살표 (위: 올림, 아래: 내림) */
  const span=(x,y)=>{let k=0;while(k<3&&!ink(x,y)){k++;if(ink(x-k,y)){x-=k;break;}if(ink(x+k,y)){x+=k;break;}}if(!ink(x,y))return null;let a=x,b=x;while(ink(a-1,y))a--;while(ink(b+1,y))b++;return [a,b];};
  const ups=[],downs=[];
  for(const [list,d] of [[ups,1],[downs,-1]]){
    // 화살촉의 넓은 밑변: 한쪽은 가는 대로, 다른 쪽은 뾰족하게 좁아진다
    const from=d>0?Math.round(S.score.ys[4]+G*.6):Math.round(ty[0]-G*2),to=d>0?Math.round(ty[0]):Math.round(ty[5]);
    for(let y=from;y<=to;y++)for(let x=S.left+Math.round(G);x<w-4;x++){
      if(!ink(x,y)||ink(x-1,y))continue;
      let e=x;while(ink(e+1,y))e++;const W=e-x+1;if(W<G*.3||W>G*.62){x=e;continue;}
      const mx=Math.round((x+e)/2);x=e;
      const tail=[.26,.4,.55].map(k=>span(mx,y+d*Math.round(G*k))),tip=span(mx,y-d*Math.round(G*.22));
      if(tail.some(t=>!t||t[1]-t[0]+1>G*.24||Math.abs((t[0]+t[1])/2-mx)>G*.24))continue;
      if(!tip||tip[1]-tip[0]+1>=W||tip[1]-tip[0]+1<2||Math.abs((tip[0]+tip[1])/2-mx)>G*.15||!span(mx,y-d*Math.round(G*.33)))continue;
      if(list.some(v=>Math.abs(v.x-mx)<G*.6))continue;
      list.push({x:mx,y:y-d*G*.4});
    }
  }
  // 올림 화살표 위에는 full·1/2 글씨가 있다. 숫자 꼬리나 꾸밈음 깃발은 뺀다
  const lift=ups.filter(a=>{if(a.y>ty[0]-G*.25)return false;let n=0;for(let y=Math.round(a.y-G*1.35);y<a.y-G*.1;y++)for(let x=Math.round(a.x-G);x<=a.x+G;x++)if(ink(x,y))n++;return n>G*G*.22;})
    .map(a=>{let L=1e9,R=-1;for(let y=Math.round(a.y-G*1.3);y<a.y-G*.15;y++)for(let x=Math.round(a.x-G*1.4);x<=a.x+G*1.4;x++)if(ink(x,y)){L=Math.min(L,x);R=Math.max(R,x);}return {...a,half:R-L<G*1.32};});
  for(let i=lift.length-1;i>=0;i--)if(lift.some(q=>q!==lift[i]&&Math.abs(q.x-lift[i].x)<G*1.15&&q.x>lift[i].x))lift.splice(i,1);
  const fall=downs.filter(a=>nums.some(n=>Math.abs(n.x-a.x)<G*.4&&(n.y0??0)-a.y>-G*.35&&(n.y0??0)-a.y<G*1.2));
  const drops=new Set(fall);
  /* 마디마다 치는 순간을 모은다 */
  const out=[],full16=16*timeSig[0]/timeSig[1];
  const rowInk=(y)=>ty.some(t=>Math.abs(t-y)<=1.6);
  bars.forEach((b,bi)=>{
    const ev=[];
    const ns=nums.filter(n=>n.x>b.x0+G*.2&&n.x<b.x1-G*.1).sort((p,q)=>p.x-q.x);
    for(const n of ns){
      const last=ev.findLast(e=>e.kind===(n.small?'grace':'note')&&Math.abs(e.x-n.x)<G*.42);
      if(last&&!last.nums.some(q=>q.s===n.s))last.nums.push(n);else if(!last)ev.push({kind:n.small?'grace':'note',x:n.x,nums:[n]});
    }
    for(const q of slashes)if(inBar(q.x,b)&&!ev.some(e=>Math.abs(e.x-q.x)<G*.5))ev.push({kind:'slash',x:q.x-G*.38,nums:[]});
    for(const q of rests)if(inBar(q.x,b)&&!ev.some(e=>Math.abs(e.x-q.x)<G*.55))ev.push({kind:'rest',x:q.x,nums:[],rest:q});
    const nb=heard?.find(q=>Math.abs(q.x0-b.x0)<G*1.6&&Math.abs(q.x1-b.x1)<G*1.6);
    if(nb){
      // 오선에도 있는 쉼표만 믿는다. 타브에서 덩어리가 깨졌으면 오선의 쉼표 자리에 잉크가 있는지 본다
      for(let i=ev.length-1;i>=0;i--)if(ev[i].kind==='rest'&&ev[i].rest.kind==='eighth'&&!nb.events.some(e=>e.rest&&Math.abs(e.x-ev[i].x)<G*.7))ev.splice(i,1);
      for(const q of nb.events)if(q.rest&&!ev.some(e=>Math.abs(e.x-q.x)<G*.62)){
        let n=0;for(let y=Math.round(ty[1]-G*.4);y<=ty[4]+G*.4;y++)if(!ty.some(t=>Math.abs(t-y)<=1.6))for(let x=Math.round(q.x-G*.45);x<=q.x+G*.45;x++)if(ink(x,y))n++;
        if(n>G*G*.12&&q.units<=8)ev.push({kind:'rest',x:q.x,nums:[],rest:{kind:q.units>=8?'block':q.units>=4?'quarter':q.units>=2?'eighth':'sixteenth',box:{x1:q.x+G*.35}},say:q.units});
      }
    }
    ev.sort((p,q)=>p.x-q.x);
    // 올림 화살표: 이미 친 음 위면 그 음의 벤딩, 아니면 올라간 소리가 시작하는 자리
    for(const a of lift.filter(a=>inBar(a.x,b))){
      const on=ev.find(e=>e.kind==='note'&&Math.abs(e.x-a.x)<G*.42);
      if(on){on.pre=a;continue;}
      const from=ev.findLast(e=>(e.kind==='note'||e.kind==='grace'||e.kind==='bent')&&e.x<a.x+G*.2);
      if(from){ev.push({kind:from.kind==='grace'?'bent':'held',x:a.x,nums:[],from,half:a.half});ev.sort((p,q)=>p.x-q.x);from.up=a;}
    }
    // 벤딩을 붙들고 있는 소리: 오선에는 음표가 있고 타브에는 숫자가 없다
    if(nb)for(const q of nb.events)if(!q.rest&&!ev.some(e=>Math.abs(e.x-q.x)<G*.6)){
      const from=ev.findLast(e=>e.kind!=='rest'&&e.x<q.x);
      if(from&&(from.kind==='bent'||from.kind==='held')&&q.x-from.x<G*4)ev.push({kind:'held',x:q.x,nums:[],from});
    }
    ev.sort((p,q)=>p.x-q.x);
    const main=ev.filter(e=>e.kind!=='grace');
    // 마디 앞이 비어 있으면 읽지 못한 쉼표가 있다
    if(main.some(e=>e.kind!=='rest')&&main[0].x-b.x0>G*(bi?3.4:5.2))main.unshift({kind:'rest',x:b.x0+G*(bi?1.1:4),nums:[],rest:{kind:'any',box:{x1:0}},lost:true});
    for(const e of main){
      /* 박자 증거: 빔 수, 깃발, 기둥, 점 */
      const X=Math.round(e.x);
      const over=bm.filter(q=>X>=q.x0-3&&X<=q.x1+3).map(q=>({q,y:beamAt(q,X)}));
      const long=over.filter(o=>o.q.x1-o.q.x0>=G*.9&&main.filter(v=>Math.abs(v.x-o.q.x0)<G*.25||Math.abs(v.x-o.q.x1)<G*.25).length>=2);
      const part=over.filter(o=>!long.includes(o)&&o.q.x1-o.q.x0<=G*.95&&(Math.abs(o.q.x0-X)<=3||Math.abs(o.q.x1-X)<=3)&&long.some(l=>Math.abs(l.y-o.y)>G*.28&&Math.abs(l.y-o.y)<G*.75));
      const ys=[...long,...part].map(o=>o.y).sort((p,q)=>p-q).filter((y,i,a)=>!i||y-a[i-1]>G*.25);
      // 한 기둥의 빔은 서로 붙어 있다
      let group=[],now=[];for(const y of ys){if(now.length&&y-now.at(-1)>G*.8)now=[];now.push(y);if(now.length>group.length)group=now;}
      e.beams=group.length;
      if(e.kind==='note'||e.kind==='slash'){
        const nsY=e.nums.map(n=>ty[n.s]),hiY=nsY.length?Math.min(...nsY):ty[2],loY=nsY.length?Math.max(...nsY):ty[2]+G*.3;
        const run=(y,d)=>{let n=0,miss=0;for(let k=0;k<G*9;k++){const Y=Math.round(y+d*k);if(Y<top||Y>bot)break;if(ink(X,Y)||ink(X-1,Y)||ink(X+1,Y)){n=k+1;miss=0;}else if(++miss>2)break;}return n;};
        const u=run(hiY-G*.62,-1),d=run(loY+G*(e.kind==='slash'?.3:.62),1);
        e.stem=Math.max(u,d)>=G*.55;
        const dir=d>=u?1:-1,len=Math.max(u,d),y0=dir>0?loY+G*(e.kind==='slash'?.3:.62):hiY-G*.62,yEnd=y0+dir*len;
        let c=0;if(!e.beams&&e.stem)for(let k=0;k<Math.min(len,G*2.6);k++){const y=Math.round(yEnd-dir*k);if(rowInk(y))continue;let on=false;for(let j=Math.round(G*.18);j<=G*.6;j++)if(ink(X+j,y)){on=true;break;}if(on)c++;}
        e.flag=c>=G*.55?1:0;e.fk=c;
        // 점: 숫자 오른쪽 줄 사이의 작은 덩어리
        const right=e.kind==='note'?Math.max(...e.nums.map(n=>n.x1)):X+G*.8;
        const dots=raw.filter(c=>c.w<=G*.34&&c.h<=G*.34&&c.w>=G*.12&&c.h>=G*.12&&c.x0>right+G*.15&&c.x0<right+G*1.6&&(e.kind==='slash'?Math.abs((c.y0+c.y1)/2-ty[2])<G*.9:nsY.some(y=>Math.abs((c.y0+c.y1)/2-y)<G*.75)));
        e.dots=Math.min(2,new Set(dots.map(d=>Math.round(d.x0/(G*.3)))).size);
        e.st=raw.some(c=>c.w<=G*.34&&c.h<=G*.34&&c.w>=G*.12&&c.h>=G*.12&&Math.abs((c.x0+c.x1)/2-X)<G*.2&&Math.abs((c.y0+c.y1)/2-(dir>0?hiY-G:loY+G))<G*.75);
      }
      if(e.kind==='rest')e.dots=raw.some(c=>c.w<=G*.34&&c.h<=G*.34&&c.w>=G*.12&&c.h>=G*.12&&c.x0>e.rest.box.x1&&c.x0<e.rest.box.x1+G*1.1)?1:0;
    }
    const told=nb&&Math.abs(nb.units-full16)<.01;
    if(told)for(const e of main){const q=nb.events.find(q=>Math.abs(q.x-e.x)<G*.6);if(q)e.told=q.units;}
    const U=[1,2,3,4,6,7,8,12,16].filter(u=>u<=full16);
    const cost=(e,u)=>{
      if(e.lost)return [2,4,8].includes(u)?.6:2.5;
      if(e.kind==='rest'){const k=e.rest.kind,base=k==='block'?(main.length===1?full16:8):k==='quarter'?4:k==='eighth'?2:1;
        if(u===base*(e.dots?1.5:1))return 0;if(u===base)return .8;return k==='eighth'&&u===1?2:5;}
      const n=e.beams||e.flag;
      if(n){const base=4/2**n;if(u===base)return e.dots?1.6:0;if(u===base*1.5)return e.dots?0:1.6;return e.flag&&u===1?1.5:4;}
      if(e.kind==='held'||e.kind==='bent')return u<=8?.3:2;
      if(e.stem)return u===4||u===8?(e.dots?1.6:0):u===6||u===12?(e.dots===1?0:1.8):u===7?(e.dots===2?0:3):u===16?1.5:3;
      return u===16||u===full16?0:u>=8?1.2:2;
    };
    const res={x0:b.x0,x1:b.x1,ev,main,sure:false};out.push(res);
    if(!main.length){res.main=[{kind:'rest',x:(b.x0+b.x1)/2,t:0,units:full16,nums:[]}];res.sure=true;return;}
    const solve=main=>{
      const q=(b.x1-main[0].x)/full16;let best=new Map([[0,{c:0,path:[]}]]);
      main.forEach((e,i)=>{
        const next=new Map(),gap=(main[i+1]?.x??b.x1)-e.x;
        for(const [t,v] of best)for(const u of U){
          const T=t+u;if(T>full16)continue;
          const c=v.c+(e.told===u?Math.min(.4,cost(e,u)):cost(e,u)+(e.told?1:0))+Math.min(2.5,Math.abs(Math.log(Math.max(1,gap)/(q*u)))*1.1)+(t%2&&u>2?.3:0);
          const old=next.get(T);if(!old||c<old.c)next.set(T,{c,path:[...v.path,u]});
        }
        best=next;
      });
      return best.get(full16);
    };
    // 쉼표와 벤딩 자리는 물결선·꼬리를 잘못 본 것일 수 있다. 빼 보았을 때 길이가 분명히 더 잘 맞으면 뺀다
    const doubt=main.filter(e=>e.kind==='rest'||e.kind==='held'||e.kind==='bent').slice(0,7);
    let use=main,end=solve(main),bestC=(end?.c??99);
    for(let bit=1;bit<1<<doubt.length;bit++){
      const drop=doubt.filter((_,i)=>bit>>i&1),list=main.filter(e=>!drop.includes(e));if(!list.length)continue;
      const r=solve(list),c=(r?.c??99)+drop.reduce((s,e)=>s+(e.lost?.2:e.kind==='rest'?1.3:1.6),0);
      if(c<bestC-.4){bestC=c;end=r;use=list;}
    }
    if(use.every(e=>e.kind==='rest')){use=[use[0]];end={c:0,path:[full16]};}
    if(!end)return;
    for(const e of main)if(!use.includes(e)&&e.kind==='held'&&e.half!=null&&e.from)e.from.lifted=e.half;
    res.main=use;res.units=end.path;res.cost=end.c;let t=0;use.forEach((e,i)=>{e.t=t;e.units=end.path[i];t+=e.units;});
    res.sure=use.reduce((s,e)=>s+(e.told===e.units?Math.min(.1,cost(e,e.units)):cost(e,e.units)),0)<=use.length*.12+.7&&use.length>=main.length-1;
  });
  return {S,bm,beamAt,nums,slashes,rests,raw,m,timeSig,ty,G,ups:lift,downs:fall,out,bars};
}
/* 음 사이의 주법: 타브 위 글씨 H·P·S 와 붙임줄·물결선 */
function marks(R){
  const {S,ty,G,bm,beamAt}=R,{w,h,ink}=S;
  const y0=Math.max(Math.round(S.score.ys[4]+G*.4),Math.round(ty[0]-G*3)),y1=Math.round(ty[0]+G*.2),H=y1-y0+1;
  const m=new Uint8Array(w*H);for(let y=0;y<H;y++)for(let x=S.left;x<w;x++)if(ink(x,y0+y)&&Math.abs(y0+y-ty[0])>1)m[y*w+x]=1;
  const cs=comps(m,w,H),out=[];
  for(const c of cs){
    if(c.h<G*.62||c.h>G*1.05||c.w<G*.4||c.w>G*1.25||c.n<c.w*c.h*.13||c.n>c.w*c.h*.62)continue;
    let br=0,bn=0;for(let y=Math.round(c.y0+c.h*.58);y<=c.y1-1;y++)for(let x=Math.round(c.x0+c.w*.55);x<=c.x1;x++){bn++;if(cs.lab[y*w+x]===c.id)br++;}
    const kind=c.w>=G*.8?'H':br>bn*.16?'S':'P';
    out.push({x:(c.x0+c.x1)/2,y:y0+(c.y0+c.y1)/2,kind,w:c.w});
  }
  R.letters=out;
  // 두 자리 사이의 가는 활 모양 선
  const beamNear=(x,y,xa,xb)=>bm.some(b=>!(b.x0>xa+3&&b.x1<xb-3)&&x>=b.x0-2&&x<=b.x1+2&&Math.abs(beamAt(b,x)-y)<G*.3);
  R.arc=(xa,xb,s)=>{
    const a=Math.round(xa+G*.4),b=Math.round(xb-G*.4);if(b-a<G*.16)return false;
    for(const d of [-1,1]){
      const ys=[];
      for(let x=a;x<=b;x++){
        let hit=null;
        for(let k=Math.round(G*.3);k<=G*(b-a>G*3?2.6:1.9);k++){const y=Math.round(ty[s]+d*k);if(ty.some(t=>Math.abs(t-y)<=1.3)||beamNear(x,y,xa,xb))continue;if(ink(x,y)){let t=1;while(t<14&&ink(x,y+d*t))t++;if(t<=G*.45)hit=k;break;}}
        ys.push(hit);
      }
      const ok=ys.filter(v=>v!=null);if(ok.length<ys.length*.72)continue;
      const third=Math.max(1,Math.floor(ys.length/4)),e=[...ys.slice(0,third),...ys.slice(-third)].filter(v=>v!=null),c=ys.slice(third,-third).filter(v=>v!=null);
      if(!c.length||!e.length||med(c)>=med(e)-.5)return true;
    }
    return false;
  };
  // 아래로 미끄러지는 물결선
  R.fallAfter=(x,ys)=>{
    let on=0,n=0;const y=med(ys);
    for(const slope of [.8,1,1.25])for(const off of [-G,-G*.75,-G*.5,-G*.25,0,G*.25,G*.5]){
      on=n=0;for(let k=G*.75;k<=G*2;k+=1){n++;const X=Math.round(x+k),Y=y+off+(k-G*.75)*slope;let hit=false;for(let j=-4;j<=4;j++){const yy=Math.round(Y+j);if(ink(X,yy)&&!ty.some(t=>Math.abs(t-yy)<=1.3))hit=true;}if(hit)on++;}
      if(on>=n*.86)return true;
    }
    return false;
  };
}
/* 여러 줄(한 파트)을 이어 하나의 타브로 만든다 */
function toTab(list,{timeSig=[4,4],tuning=[40,45,50,55,59,64],T=null}={}){
  T=T||learn(list.filter(v=>v.digits?.length));const bars=[],report={sure:0,unsure:[],rest:0};
  let prev=null,last=null,lastR=null;
  const full=16*timeSig[0]/timeSig[1];
  const note=(s,fret,more={})=>({string:5-s,fret,pitch:tuning[5-s]+fret,...more});
  list.forEach((v,page)=>{
    const R=read(v.f,T,timeSig,v.digits||[],v.heard);if(!R)return;
    if(R.rest){for(const b of R.bars){bars.push({beats:[{units:full,notes:[],rest:true}],at:{page}});report.rest++;report.sure++;}last=null;return;}
    marks(R);const {G,ty}=R,used=new Set();
    R.out.forEach((o,bi)=>{
      const beats=[],all=o.ev.filter(e=>e.kind==='grace'||o.main.includes(e));
      for(const e of o.main){
        let ns=[],tie=false;
        if(e.kind==='note'){ns=e.nums.map(n=>n.dead?note(n.s,0,{dead:true}):note(n.s,n.fret,n.paren?{tieDest:true}:{}));}
        else if(e.kind==='slash')ns=(prev||[]).map(n=>note(5-n.string,n.fret,n.dead?{dead:true}:{}));
        else if(e.kind==='bent')ns=e.from.nums.map(n=>note(n.s,n.fret));
        else if(e.kind==='held'){ns=(last?.notes||[]).map(n=>note(5-n.string,n.fret,{tieDest:true}));}
        const beat={units:e.units,notes:ns,rest:!ns.length};
        // 두 줄을 같이 치는 벤딩은 프렛이 높은 쪽을 올린다
        const lift=(b,half)=>{const n=[...b.notes].filter(n=>!n.dead).sort((p,q)=>q.fret-p.fret)[0];if(n)n.bendSemitones=half?1:2;};
        if(e.kind==='bent')lift(beat,e.half);
        else if(e.kind==='held'&&e.from.kind!=='bent'&&last&&!last.notes.some(n=>n.tieDest))lift(last,e.half);
        else if(e.lifted!=null)lift(beat,e.lifted);
        else if(e.pre&&!ns.every(n=>n.tieDest))lift(beat,e.pre.half);
        if(e.st)for(const n of ns)n.staccato=true;
        // 앞의 꾸밈음
        const g=e.kind==='bent'?null:all.findLast(q=>q.kind==='grace'&&q.x<e.x&&e.x-q.x<G*1.9&&!used.has(q)&&!o.main.some(m=>m!==e&&m.x>q.x&&m.x<e.x));
        if(g&&ns.length){
          used.add(g);const letter=R.letters.find(l=>l.x>g.x-G*.6&&l.x<e.x+G*.6);
          beat.grace=g.nums.map(n=>{const to=ns.find(k=>k.string===5-n.s&&k.fret!==n.fret),v=note(n.s,n.fret);if(to){if(letter?.kind==='S')v.slide=2;else{v.hopoOrigin=true;to.hopoDest=true;}}return v;});
        }
        // 앞 음과의 관계
        if(last&&ns.length&&!g&&e.kind==='note'){
          const same=ns.filter(n=>last.notes.some(p=>p.string===n.string&&p.fret===n.fret&&!p.dead&&!n.dead));
          const near=lastR===R,xa=near?last.x:R.S.bars[0].x0,edge=!near||last.bar!==bi;
          if(same.length===ns.length&&!ns.some(n=>n.tieDest)&&last.kind!=='rest'){
            const ss=ns.map(n=>5-n.string),hit=near?ss.some(s=>[Math.min(...ss),Math.max(...ss)].includes(s)&&R.arc(last.x,e.x,s))||ss.length>1&&ss.filter(s=>R.arc(last.x,e.x,s)).length>=Math.ceil(ss.length/2):ss.some(s=>R.arc(xa-G*.2,e.x,s))&&e.x-R.S.bars[0].x0<G*5;
            if(hit)for(const n of ns)n.tieDest=true;
          }else if(near)for(const n of ns){
            const p=last.notes.find(p=>p.string===n.string&&p.fret!==n.fret&&!p.dead&&!n.dead);if(!p)continue;
            const letter=R.letters.find(l=>!l.used&&l.x>last.x-G*.35&&l.x<e.x+G*.35&&Math.abs(l.x-(last.x+e.x)/2)<Math.max(G*.75,(e.x-last.x)*.3));
            if(!letter||!R.arc(last.x,e.x,5-n.string))continue;
            letter.used=true;if(letter.kind==='S')p.slide=2;else{p.hopoOrigin=true;n.hopoDest=true;}
          }
        }
        for(const n of ns)if(n.tieDest){const p=last?.notes.find(p=>p.string===n.string&&p.fret===n.fret);if(p)p.tieOrigin=true;else delete n.tieDest;}
        if(e.kind==='note'||e.kind==='slash'){const next=o.main[o.main.indexOf(e)+1];if((!next||next.x-e.x>G*2)&&R.fallAfter(e.x+(e.kind==='slash'?G*.4:0),e.nums.length?e.nums.map(n=>ty[n.s]):[ty[2]]))for(const n of ns)n.slide=(n.slide||0)|4;}
        const cut=beat.units===7?[6,1]:beat.units===14?[12,2]:[beat.units];
        beats.push({...beat,units:cut[0],src:{x:e.x}});let tail=beats.at(-1);
        for(const u of cut.slice(1)){for(const n of tail.notes)n.tieOrigin=true;tail={units:u,rest:tail.rest,notes:tail.notes.map(n=>({string:n.string,fret:n.fret,pitch:n.pitch,tieDest:true}))};beats.push(tail);}
        last={notes:tail.notes,x:e.x,kind:ns.length?e.kind:'rest',bar:bi};lastR=R;
        if(e.kind==='note'&&ns.length&&ns.every(n=>!n.dead))prev=ns;
      }
      if(!beats.length)beats.push({units:full,notes:[],rest:true});
      bars.push({beats,at:{page,left:o.x0,edge:o.x1,sure:o.sure},...(o.double?{}:{})});
      if(o.sure)report.sure++;else report.unsure.push(bars.length);
    });
  });
  return {timeSig,tuning,bars,report};
}
const API={gray,staves,comps,system,glyphs,learn,label,read,marks,toTab};
root.PairReader=API;if(typeof module!=='undefined')module.exports=API;
})(typeof window!=='undefined'?window:globalThis);
