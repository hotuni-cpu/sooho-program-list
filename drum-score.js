// 오선 드럼 초안. 캡처와 뷰어에서 같은 좌표, 타격, 박자 기준을 쓴다.
(function(root){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
function runs(a,min,gap=0) {
  const out=[];
  let i=0;
  while(i<a.length){
    if(a[i]<min){i++;continue;}
    let lo=i,hi=i;
    while(++i<a.length && i-hi<=gap+1)if(a[i]>=min)hi=i;
    out.push([lo,hi]);
  }
  return out;
}
// 줄 전체의 명암이 바로 위아래보다 어두운지 본다. 연주 영상, 자막, 색 있는 바탕은 잉크로 세지 않는다.
function find(frame,layout,minShare=.19){
  const {w,h,data}=frame;
  if(!(w>=90&&h>=28&&data.length>=4*w*h))return [];
  const grey=new Uint8Array(w*h);
  for(let i=0,j=0;i<grey.length;i++,j+=4)grey[i]=(data[j]+2*data[j+1]+data[j+2])>>2;
  const d=Math.max(2,Math.round(w/600)), peaks=[],power=[];
  const ink=(x,y)=>{const k=y*w+x;return Math.min(grey[k-d*w],grey[k+d*w])-grey[k]>24 && grey[k]<218;};
  const rows=new Int32Array(h);
  for(let y=d;y<h-d;y++)for(let x=0;x<w;x+=2)if(ink(x,y))rows[y]+=2;
  for(const [l,r] of runs(rows,w*minShare)){
    let sum=0,m=0;for(let i=l;i<=r;i++){sum+=rows[i]*i;m+=rows[i];}
    peaks.push(sum/m);power.push(Math.max(...rows.subarray(l,r+1)));
  }
  // 오선이 없는 타브와 오선+타브를 모두 검사한다. 5선 가운데 네 줄은 베이스로 세지 않는다.
  if(layout){
    for(const n of [6,4]){
      for(let i=0;i+n<=peaks.length;i++){
        const y=peaks[i],g=(peaks[i+n-1]-y)/(n-1),tol=Math.max(1.15,g*.17);
        if(g<3 || g>w/17 || Math.abs(peaks[i-1]-y+g)<tol || Math.abs(peaks[i+n]-y-g*n)<tol)continue;
        if(!peaks.slice(i,i+n).every((v,j)=>Math.abs(v-y-g*j)<tol))continue;
        // A short cymbal ledger line above five full lines is not a sixth TAB string.
        if(n===6 && power[i]<.8*power.slice(i+1,i+6).sort((a,b)=>a-b)[2])continue;
        let span=0;
        for(let x=0;x<w;x+=4){
          let hit=0;
          for(let j=0;j<n;j++)if(ink(x,Math.round(peaks[i+j])))hit++;
          if(hit>=n-1)span+=4;
        }
        if(span>=w*.30){layout.strings=n;break;}
      }
      if(layout.strings)break;
    }
  }
  const staves=[];
  for(let i=0;i<peaks.length-4;i++){
    const top=peaks[i],gap=(peaks[i+4]-top)/4;
    if(gap<3||gap>w/17||[1,2,3].some(j=>Math.abs(peaks[i+j]-top-j*gap)>Math.max(1.1,gap*.15)))continue;
    // 라이드 덧줄이 줄줄이 이어지면 여섯째 줄처럼 보인다. 진짜 줄은 나머지 다섯 줄만큼 길다.
    const long=.8*[...power.slice(i,i+5)].sort((a,b)=>a-b)[2];
    if(power[i+5]>=long&&Math.abs(peaks[i+5]-top-5*gap)<gap*.19 || power[i-1]>=long&&Math.abs(peaks[i-1]-top+gap)<gap*.19)continue;
    const lines=peaks.slice(i,i+5),cols=new Uint8Array(w);
    for(let x=0;x<w;x++)for(const y of lines)if(ink(x,Math.round(y)))cols[x]++;
    const span=runs(cols,2,Math.ceil(gap*3)).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
    if(!span || span[1]-span[0]<Math.max(.19*w,12*gap))continue;
    const [left,right]=span;
    const y0=Math.max(0,Math.floor(top-7.6*gap)),y1=Math.min(h,Math.ceil(top+11*gap));
    const x0=Math.max(0,Math.round(left-1.6*gap)),x1=Math.min(w,Math.ceil(right+1.7*gap));
    staves.push({left,right,top,gap,lines,box:{x:x0,y:y0,w:x1-x0,h:y1-y0},grey,w,h});i+=4;
  }
  // 짧은 빔이 오선 위의 여섯째 줄처럼 보일 때만 긴 선으로 재검사한다.
  // 기존 오선을 모두 보존하고 새 오선마다 심벌과 킥/스네어가 확인돼야 한다.
  if(minShare===.19 && (layout?.strings===6 || (!staves.length && !layout?.strings))){
    const strong={}, longer=find(frame,strong,.49);
    const same=(a,b)=>Math.abs(a.top-b.top)<a.gap*.4;
    if(!strong.strings && longer.length>staves.length &&
       staves.every(a=>longer.some(b=>same(a,b))) &&
       longer.filter(b=>!staves.some(a=>same(a,b))).every(b=>{
         const row=readRow(b);
         // 라이드의 덧줄이 여섯째 줄로 보이는 경우, 주변 드럼 오선과 같은 크기·폭일 때만 복구한다.
         return kitRow(row,.20) || (row.cross>=2 && row.bars.length>=3 &&
           row.groups.filter(g=>g.ids.includes(36)||g.ids.includes(38)).length>=8 &&
           staves.some(a=>Math.abs(a.gap-b.gap)<b.gap*.08 && Math.abs(a.left-b.left)<3*b.gap &&
             Math.abs(a.right-b.right)<3*b.gap && kitRow(readRow(a),.35)));
       }) &&
       longer.filter(b=>kitRow(readRow(b))).length*2>=longer.length){
      if(layout)delete layout.strings;
      return longer;
    }
  }
  return staves;
}
// 오선 밖으로 이어지는 음표 기둥과 오선 안에서 끝나는 마디선을 구별한다.
function barStrokes({left,right,top,gap:g,grey,w,h}){
  const pix=(x,y)=>x<0||x>=w||y<0||y>=h?255:grey[Math.round(y)*w+Math.round(x)]??255;
  // 마디선은 오선의 네 칸을 모두 가로지르는 세로선이다.
  // 스캔/축소로 회색이 된 선은 옆의 흰 공간과의 대비로 읽는다.
  const v=new Uint16Array(w),ny=Math.floor(3.8*g);
  const off=Math.max(2,Math.round(g*.25));
  for(let x=left;x<=right;x++)for(let i=0;i<ny;i++){
    const y=top+g*.1+i,phase=(y-top)/g;
    if(Math.abs(phase-Math.round(phase))<.12)continue;
    const c=pix(x,y),bg=Math.min(pix(x-off,y),pix(x+off,y));
    if(c<220 && bg-c>22)v[x]++;
  }
  const stem=(a,b)=>{
    for(let x=a;x<=b;x++)for(const dir of [-1,1]){
      const edge=top+(dir===1?4*g:0);
      let dark=0,seen=0;
      for(let j=Math.ceil(.22*g);j<=.93*g;j++){
        const y=edge+dir*j;
        if(y<0||y>=h)break;
        seen++;
        const c=pix(x,y);
        if(c<200 && (c<128 || Math.max(pix(x-off,y),pix(x+off,y))-c>22))dark++;
      }
      if(seen>=.57*g && dark>=seen*.82)return true;
      // 빔이 오선에 바짝 붙으면 기둥이 짧다. 오선 밖에서 끊기지 않고 가로 빔에 닿으면 기둥이다.
      for(let j=Math.ceil(.15*g);j<=.93*g;j++){
        const y=edge+dir*j;
        if(pix(x,y)>=200)break;
        if(j>=.25*g&&[-1,1].some(side=>{for(let k=1;k<=1.1*g;k++)if(pix(x+side*k,y)>=190)return false;return true;}))return true;
      }
    }
    return false;
  };
  const rules=runs(v,ny*.46,1).filter(([a,b])=>b-a<g*.6 && !stem(a,b)).map(([a,b])=>(a+b)/2);
  return {rules,stem};
}
function halfOpenText({left,right,top,gap:g,grey,w}){
  // 각 문자를 5×5 격자로 나타낸다. 작은 점과 빔은 한 줄에 모인 대문자로 세지 않는다.
  const letters=[
    ['10001','10001','11111','10001','10001'],
    ['00100','01010','01010','11111','10001'],
    ['10000','10000','10000','10000','11111'],
    ['11111','10000','11110','10000','10000'],
    ['01110','10001','10001','10001','01110'],
    ['11110','10001','11110','10000','10000'],
    ['11111','10000','11110','10000','11111'],
    ['10001','11001','10101','10011','10001']
  ];
  const x0=Math.max(0,Math.round(left)),x1=Math.min(w,Math.floor(right)),y0=Math.max(0,Math.floor(top-7*g));
  const height=Math.floor(top-2*g)-y0;
  if(height<g)return null;
  const cols=new Uint8Array(x1-x0);
  for(let y=y0;y<y0+height;y++)for(let x=x0;x<x1;x++)if(grey[y*w+x]<196)cols[x-x0]++;
  // 세로획을 시작점으로 삼아 글자의 위아래를 찾는다.
  for(const [lo,hi] of runs(cols,Math.ceil(.78*g))){
    if(hi-lo>.5*g)continue;
    const x=x0+Math.floor((lo+hi)/2);
    const mask=Array.from({length:height},(_,i)=>+(grey[(y0+i)*w+x]<196));
    for(const [a,b] of runs(mask,1,1)){
      const h=b-a+1;
      if(h<.85*g||h>1.65*g)continue;
      for(const scale of [1,.98,1.02,.96,1.04,.94,1.06,.92,1.08,.90,1.10,.88,1.12]){
        const pitch=h*scale;
        if(x+8*pitch>x1)continue;
        let good=0;
        for(let j=0;j<8;j++){
          const xL=x+pitch*(j+(j>=4?.32:0));
          let ok=0;
          letters[j].forEach((line,row)=>{
            const y=Math.round(y0+a+(h-1)*[.06,.26,.48,.72,.94][row]);
            for(let k=0;k<5;k++){
              const u=Math.round(xL+pitch*.16*k),v=y*w+u;
              const d=Math.max(1,Math.round(pitch*.065));
              const dark=Math.min(grey[v-1],grey[v],grey[v+1],grey[v-w],grey[v+w],
                grey[v-d],grey[v+d],grey[v-w*d],grey[v+w*d])<201;
              if(dark===(line[k]==='1'))ok++;
            }
          });
          if(ok>=16)good++;
          if(j-good>=1)break;
        }
        if(good>=7)return {x,y:y0+a,h};
      }
    }
  }
  return null;
}
function readRow(st){
  const {left,right,top,gap:g,grey,w,h}=st;
  const pix=(x,y)=>x<0||x>=w||y<0||y>=h?255:grey[Math.round(y)*w+Math.round(x)]??255;
  const dark=(x,y)=>pix(x,y)<137 || (pix(x,y)<168 && pix(x-2,y)>190 && pix(x+2,y)>190);
  const {rules}=barStrokes(st);
  const bars=[left];
  for(const x of rules)if(x-bars.at(-1)>g*6 && right-x>g*4)bars.push(x);
  bars.push(right);
  const notes=[];
  function best(y0,id,cross){
    const score=new Float32Array(w);
    for(let x=left+1;x<right;x++){
      const at=(u,b)=>pix(x+u*g,y0+b*g)<150 ? 1:0;
      let s=0;
      if(cross){
        for(const k of [-1,1])for(const a of [-1,1]){
          s+=at(.36*k,.36*a)+at(.23*k,.23*a);
          s-=.55*at(.34*k,.1*a)+.45*at(.06*k,.39*a);
        }
        if(!at(0,-.1)&&!at(0,.1))s=0;
      }else{
        for(const u of [-.38,-.18,0,.18,.38])for(const b of [-.22,0,.22])s+=at(u,b);
        s-=at(0,-.68)+at(0,.68);
      }
      score[x]=s;
    }
    for(const [a,b] of runs(score,cross?5.3:12,Math.floor(.22*g))){
      let peak=a;for(let x=a+1;x<=b;x++)if(score[x]>score[peak])peak=x;
      const x=(a+b+2*peak)/4;
      if((!cross && x-left<6*g && rules.some(q=>Math.abs(x-q)<.65*g)) || x-left<g*1.4 || right-x<g*.6)continue;
      // 빈 동그라미가 있는 열린 하이햇과 속이 찬 탐을 구별한다.
      if(cross && g>=8 && [-.35,.35].every(v=>pix(x+v*g,y0)<160) && [-.19,.19].every(v=>pix(x,y0+v*g)<160))continue;
      notes.push({x,id,score:score[peak]});
    }
  }
  best(top-g,49,true);best(top-.5*g,42,true);best(top,51,true);best(top+.5*g,50,false);best(top+g,48,false);best(top+1.5*g,38,false);best(top+2.5*g,45,false);best(top+3.5*g,36,false);
  // 영상의 가는 심벌은 한 화소 두께라 정해진 점만 찍으면 획이 빠진다.
  // 두 대각선 네 팔과 가운데의 빈 공간을 함께 확인한다.
  // Solid triangular cymbal heads at the hi-hat position have no X arms.
  // Require a taper, a separate stem and several matching heads on the row.
  if(g>=9){
    const heads=[];
    for(let x=Math.ceil(left+1.5*g);x<right-g;x++){
      const hit=(u,v)=>pix(x+u*g,top+v*g)<165;
      if(![-.76,-.55,-.34,-.2].every(y=>hit(0,y)) ||
         ![-1,1].every(d=>hit(.26*d,-.25)&&!hit(.29*d,-.77)&&!hit(.24*d,-1.12)))continue;
      if(![.34,.39,.44,.49,.54,.59].some(u=>[-1.15,-1.44,-1.8].every(y=>hit(u,y))))continue;
      heads.push(x);x+=Math.round(g*.86);
    }
    if(heads.length>=3)for(const x of heads)
      if(!notes.some(n=>[42,46,49,51].includes(n.id)&&Math.abs(n.x-x)<.6*g))notes.push({x,id:51,triangle:true,score:7});
  }
  if(g>=8)for(const [level,id] of [[-1.5,49],[-1,49],[-.5,42],[0,51]]){
    const y=top+level*g;
    for(let x=left+1.5*g;x<right-.6*g;x++){
      if(Math.min(pix(x,y),pix(x,y-1),pix(x,y+1),pix(x,y+2),pix(x,y-2))>204)continue;
      if(notes.some(n=>[42,46,49,51].includes(n.id)&&Math.abs(n.x-x)<.6*g))continue;
      if([-.32,.32].some(v=>pix(x,y+v*g)<164) || [-.36,.36].some(v=>pix(x+v*g,y)<151))continue;
      let hits=0;
      for(const i of [-1,1])for(const j of [-1,1]){
        let arm=0;
        for(const k of [.19,.29,.4]){
          const u=x+i*k*g,v=y+j*k*g*.89;
          if(Math.min(pix(u,v),pix(u,v-1),pix(u,v+1),pix(u,v+2),pix(u,v-2))<194)arm++;
        }
        if(arm>=2)hits++;
      }
      if(hits===4 && [-1,1].some(dir=>[1,1.45,1.9].every(k=>[-.16,-.10,-.04,0,.06,.12,.18].some(off=>pix(x+(dir*.54+off)*g,y-dir*k*g)<202)))){notes.push({x,id,score:6});x+=.55*g;}
    }
  }
  // 덧줄 위의 X(라이드)와 스네어 자리에 있는 X(림 클릭)는 음표의 네 팔과 빈 중앙 윗부분을 확인한다.
  if(g>=9)for(const [height,id] of [[-1,51],[1.5,37]]){
    const y=top+height*g;
    for(let x=Math.ceil(left+2*g);x<right-g;x++){
      const at=(u,v)=>pix(x+u*g,y+v*g)<174;
      const dirs=[-1,1];
      if(!at(0,0)||at(0,-.39)||at(0,.39))continue;
      if(!dirs.every(d=>dirs.every(e=>[.31,.39,.46].filter(r=>at(d*r,e*r*.85)).length>=2)))continue;
      if(![.47,.53,.59,.65,.71].some(u=>[-.78,-1.1,-1.45].every(v=>at(u,v))))continue;
      if(id===51 && (!dirs.every(d=>[.69,.79].some(u=>[-.07,0,.07].some(v=>at(d*u,v))))||
         [-.6,-.53,.53,.6].some(v=>at(0,v))))continue;
      for(let j=notes.length-1;j>=0;j--){
        const n=notes[j];
        if(Math.abs(n.x-x)<.75*g && (id===51?[42,49,51]:[38]).includes(n.id))notes.splice(j,1);
      }
      notes.push({x,id,score:7});x+=Math.floor(.95*g);
    }
  }
  // 덧줄 중앙의 동그라미 X와, 기둥 양쪽에 나란히 붙은 두 종류의 심벌을 분리한다.
  if(g>=9)for(let x=Math.ceil(left+1.5*g);x<right-g;x++){
    const y=top-g;
    if(!notes.some(n=>n.id===36&&Math.abs(n.x-x)<.1*g)&&notes.some(n=>Math.abs(n.x-x)<1.5*g))continue;
    if(pix(x,y)>180||notes.some(n=>[49,51].includes(n.id)&&Math.abs(n.x-x)<.65*g))continue;
    const dirs=[-1,1];
    const ring=[0,-.09,.09].some(dx=>[0,-.08,.08].some(dy=>{
      const hit=(u,v)=>pix(x+g*(u+dx),y+g*(v+dy))<180;
      return dirs.every(d=>[.5,.6,.7].some(t=>hit(0,d*t)) && [.56,.68,.76].some(t=>hit(d*t,0)) &&
       dirs.every(e=>[.36,.44,.52].some(t=>hit(d*t,e*.36))))&&
       !hit(0,-.28)&&!hit(0,.28)&&hit(0,0);
    }));
    if(ring){
      notes.push({x,id:49,score:8});x+=Math.floor(.7*g);
    }
  }
  // X 바깥의 고리와 기둥 위의 표시는 다른 기호다. 하이햇 위치에서만 반열림을 판정한다.
  const hy=top-.5*g;
  if(g>=9)for(let x=Math.ceil(left+1.5*g);x<right-g;x++){
    if(pix(x,hy)>155)continue;
    const at=(u,v)=>pix(x+g*u,hy+g*v)<180;
    if(![-1,1].every(d=>[-1,1].every(e=>[.16,.23,.30].some(t=>at(t*d,t*e*.85)))))continue;
    if(![-1,1].every(d=>[.45,.53,.61,.69].some(t=>at(d*t,0))))continue;
    // 아래쪽 오선 자체를 원으로 세지 않도록 위쪽 호와 빈 내부를 확인한다.
    if(![.36,.43,.5,.57].some(t=>at(0,-t))||at(0,-.23)||at(-.29,0)||at(.29,0))continue;
    const other=notes.find(n=>[42,49,51].includes(n.id)&&Math.abs(n.x-x)<.52*g);
    if(other){other.id=92;other.x=x;}
    else notes.push({x,id:92,score:7});
    x+=Math.floor(.7*g);
  }
  // 142는 초안에서만 쓰는 명시적 닫기 표시로 GP에는 42와 표시 위치를 따로 저장한다.
  const label=g>=9&&notes.some(n=>n.id===42)?halfOpenText(st):null;
  for(const n of notes)if(n.id===42||n.id===49){
    const x=n.x;
    let hit=42;
    for(let cy=top-(n.id===49?7:5.6)*g;cy<top-2*g;cy+=Math.min(1,.12*g)){
      for(let cx=x-.48*g;cx<x+1.12*g;cx+=Math.min(1,.13*g)){
        if(pix(cx,cy)<180){
          const arm=(dx,dy)=>[.12,.19,.26].every(k=>pix(cx+dx*k*g,cy+dy*k*g)<180);
          if(g>=9 && arm(-1,0)&&arm(1,0)&&arm(0,-1)&&arm(0,1) &&
             [-1,1].every(d=>[-1,1].every(e=>pix(cx+d*.27*g,cy+e*.27*g)>180)) &&
             [-1,1].every(d=>pix(cx+d*.62*g,cy)>175&&pix(cx,cy+d*.60*g)>175)){hit=142;break;}
          continue;
        }
        if(n.id===49)continue;
        if(label && cx>=label.x-g && cx<=label.x+10*label.h &&
           cy>=label.y-.2*label.h && cy<=label.y+1.2*label.h)continue;
        let filled=0,faint=0;
        for(let j=0;j<12;j++){
          const t=Math.PI*j/6;
          const shade=Math.min(...[.30,.36,.42,.48].map(r=>pix(cx+Math.cos(t)*g*r,cy+Math.sin(t)*g*r)));
          if(shade<160)filled++;
          if(shade<225)faint++;
        }
        if((filled>=10 || (filled>=6&&faint>=11&&pix(cx,cy)>242)) && pix(cx-.8*g,cy-.4*g)>150 && pix(cx+.8*g,cy+.4*g)>150 &&
            pix(cx,cy-.72*g)>155 && pix(cx,cy+.73*g)>155 && pix(cx-.72*g,cy)>155 && pix(cx+.72*g,cy)>155){hit=46;break;}
      }
      if(hit!==42)break;
    }
    if(n.id===49)n.close=hit===142;else n.id=hit;
  }
  if(g>=9)for(const hat of notes.filter(n=>[42,46,142].includes(n.id))){
    if(!notes.some(n=>n.id===36&&Math.abs(n.x-hat.x)<.6*g))continue;
    for(let x=hat.x+.94*g;x<hat.x+1.48*g;x++){
      const at=(u,v)=>pix(x+u*g,top+(v-1)*g)<180;
      if(!at(0,0)||at(0,-.4)||at(0,.4)||![.64,.74,.84].some(r=>at(r,0)))continue;
      if(![-1,1].every(d=>[-1,1].every(e=>[.28,.35,.43].some(r=>at(d*r,e*r*.85)))))continue;
      for(let j=notes.length-1;j>=0;j--)if([49,51].includes(notes[j].id)&&(Math.abs(notes[j].x-x)<.7*g||Math.abs(notes[j].x-hat.x)<.6*g))notes.splice(j,1);
      notes.push({x:hat.x,id:51,score:8});break;
    }
  }
  // HALF OPEN 문자는 오선 위에서 여덟 글자의 세로·가로획과 흰 공간을 함께 검사한다.
  // 다음 명시적 열기/닫기 또는 줄 끝에서 적용을 끝낸다.
  if(label){
      const start=label.x;
      const hats=notes.filter(n=>[42,46,142].includes(n.id)&&n.x>=start-g).sort((a,b)=>a.x-b.x);
      for(const n of hats){if(n.id!==42)break;n.id=92;}
  }
  // 줄 앞의 박자표(4/4)는 오선 안에 꽉 차고 기둥이 없다. 음표는 기둥이 오선 위나 아래로 나간다.
  const digits=x=>{
    const band=(y0,y1)=>{let n=0;for(let y=Math.round(y0);y<=y1;y++)for(let u=Math.round(x-1.1*g);u<=x+1.1*g;u++)if(pix(u,y)<150)n++;return n;};
    if(band(top-g,top-.3*g)>.12*g*g||band(top+4.3*g,top+5*g)>.12*g*g)return false;
    return [0,1,2,3].every(k=>band(top+(k+.25)*g,top+(k+.75)*g)>.17*g*g);
  };
  const front=notes.filter(n=>n.x-left<8.5*g&&n.x<(bars[1]??right)&&digits(n.x));
  for(const n of front)notes.splice(notes.indexOf(n),1);
  // 마디 앞에 작게 찍힌 마디 번호는 심벌 높이에 있지만 기둥이 없다. 마디선에 바짝 붙었거나 바로 뒤에 진짜 첫 음이 있을 때만 뺀다.
  const cross={49:-1,51:0,42:-.5,46:-.5,92:-.5,142:-.5};
  const stemmed=n=>{
    const y0=top+cross[n.id]*g;
    for(const dir of [-1,1])for(let u=Math.floor(n.x-1.1*g);u<=n.x+1.1*g;u++){
      if(bars.some(x=>Math.abs(x-u)<.4*g))continue;   // 마디선은 기둥이 아니다
      let hit=0,all=0;
      for(let k=.7;k<=2;k+=.1){all++;const y=y0+dir*k*g;if(Math.min(pix(u,y),pix(u-1,y),pix(u+1,y))<185)hit++;}
      if(hit>=all-1)return true;
    }
    return false;
  };
  for(const n of notes.filter(n=>n.id in cross)){
    const start=bars.findLast(x=>x<=n.x)??left;
    if((n.x-start<1.7*g||notes.some(q=>q.x-n.x>.8*g&&q.x-n.x<2.7*g&&!(q.id in cross&&!stemmed(q))))&&!stemmed(n))notes.splice(notes.indexOf(n),1);
  }
  notes.sort((a,b)=>a.x-b.x);
  const groups=[];
  for(const n of notes){
    let p=groups.at(-1);
    if(!p || n.x-p.x>.72*g){p={x:n.x,ids:[]};groups.push(p);}
    if(n.close)p.close=true;
    if(n.triangle)p.triangle=true;
    if(!p.ids.includes(n.id))p.ids.push(n.id);
  }
  // 같은 기둥의 원 안 X 아래쪽 호를 하이햇으로 한 번 더 세지 않는다.
  for(const p of groups)if(p.ids.includes(49)&&p.ids.some(id=>[42,46,92,142].includes(id))){
    const ring=[-1,1].every(dir=>[.48,.56,.64].some(k=>pix(p.x,top-g+dir*k*g)<185));
    if(ring)p.ids=p.ids.filter(id=>![42,46,92,142].includes(id));
  }
  // 타악기 음자리표의 두 굵은 수직선은 스네어와 탐의 동시 타격이 아니다.
  if(groups[0] && groups[0].x-left<3*g){
    const strokes=runs(Array.from({length:w},(_,i)=>{
      let count=0;
      if(i>=left && i<left+3.6*g)for(let j=0;j<g*2;j++)if(dark(i,top+g+j))count++;
      return count;
    }),g*1.75).filter(([a,b])=>b-a>=g*.2&&b-a<=g*.65);
    if(strokes.length>=2 && strokes[1][0]-strokes[0][1]<g*.8)
      while(groups.length && groups[0].x<=strokes[1][1]+g*.35)groups.shift();
  }
  // 같은 높이의 작은 꾸밈음과 본음이 붙어 있으면 큰 쪽을 박 기준으로 쓴다.
  for(let i=groups.length-2;i>=0;i--){
    const p=groups[i],q=groups[i+1];
    if(p.ids.length===1 && p.ids[0]===38 && q.ids.includes(38) && q.x-p.x<2.45*g){
      const mass=x=>{let n=0;for(let j=-.42;j<.43;j+=.1)for(let k=-.49;k<.5;k+=.1)if(dark(x+k*g,top+(1.5+j)*g))n++;return n;};
      if(mass(p.x)<mass(q.x)*.87){
        if(q.x-p.x>1.45*g && !bars.some(x=>x>p.x&&x<=q.x))q.grace=true;
        groups.splice(i,1);
      }
    }
  }
  // 스네어 양옆의 괄호를 찾는다. 오선과 겹치는 높이는 제외하고 안쪽 여백도 확인한다.
  if(g>=8)for(const p of groups){
    if(!p.ids.includes(38))continue;
    const y=top+1.5*g;
    p.ghost=[0,.05,-.05,.1,-.1].some(shift=>[-1,1].every(dir=>{
      let sides=0,space=0,upper=false,lower=false;
      for(const dy of [-.72,-.32,-.16,0,.16,.32,.72]){
        // 색으로 강조된 약음은 괄호도 흐리다. 흰 여백은 그대로 두고 획의 주변 화소를 검사한다.
        const ink=d=>pix(p.x+(shift+dir*d)*g,y+dy*g)<(pix(p.x,y)>65?237:228);
        if([.83,.9,.97,1.04,1.11,1.18].some(ink)){
          sides++;
          if(dy<0)upper=true;else if(dy>0)lower=true;
          if(!ink(.67)||!ink(.73)||!ink(.79))space++;
        }
      }
      return upper&&lower&&sides>=4&&space>=2;
    }));
  }
  // 오른쪽 괄호가 본음과 맞닿으면 같은 스네어를 한 번 더 읽을 수 있다.
  // 별도 기둥이 없는 한 음표 폭 이내의 조각만 제거한다.
  for(let j=groups.length-1;j>0;j--){
    const leftNote=groups[j-1],q=groups[j];
    if(!leftNote.ghost||q.ghost||q.ids.length!==1||q.ids[0]!==38||q.x-leftNote.x>=g)continue;
    const stem=[-.6,.6].some(d=>[-1.2,-.7,-.25].every(v=>pix(q.x+d*g,top+v*g)<150));
    if(!stem)groups.splice(j,1);
  }
  // 괄호의 윗부분이 탐으로 중복 검출될 때, 실제 탐 머리가 없는 경우만 제외한다.
  for(const p of groups)if(p.ids.includes(38)){
    p.ids=p.ids.filter(id=>{
      if(id!==48&&id!==50)return true;
      const y=top+(id===48?1:.5)*g;
      return [-.27,-.16].every(v=>[-.25,0,.25].every(u=>pix(p.x+u*g,y+g*v)<175));
    });
  }
  return {bars,groups,cross:notes.filter(n=>[49,46,42,51,92,142].includes(n.id)).length,box:st.box,g};
}
function region(frame){
  const rows=find(frame).map(readRow).filter(r=>r.cross>=2 && r.groups.length>=4 && r.bars.length>=3);
  if(!rows.length)return null;
  const x=Math.min(...rows.map(r=>r.box.x)),y=Math.min(...rows.map(r=>r.box.y));
  return {x,y,w:Math.max(...rows.map(r=>r.box.x+r.box.w))-x,h:Math.max(...rows.map(r=>r.box.y+r.box.h))-y,drum:true};
}
// 첫 오선 왼쪽 위에서만 '=' 두 획과 바로 옆 숫자 묶음을 찾는다.
// 캡처 경계에서 음표 기호가 잘린 경우도 허용한다. 마디 번호와 4/4는 후보가 아니다.
function printedTempo(st,bounds){
  const E=root.ScoreV3;
  if(!E || !st || typeof document==='undefined')return 0;
  const {grey,w,top,left,right,gap:g}=st;
  const x0=Math.max(0,Math.floor(left-4*g)),y0=Math.max(0,Math.floor(top-11*g));
  const W=Math.min(w,right+1,Math.ceil(left+26*g))-x0,H=Math.floor(top-.6*g)-y0;
  if(W<16||H<7)return 0;
  const raw=new Uint8Array(W*H),hist=new Uint32Array(256);
  for(let y=0;y<H;y++){
    const k=(y+y0)*w+x0;
    raw.set(grey.subarray(k,k+W),y*W);
  }
  for(const v of raw)hist[v]++;
  let bg=255,sum=0;
  while(bg>0 && (sum+=hist[bg])<raw.length*.3)bg--;
  if(bg<128)return 0;
  const choices=new Set();
  for(const contrast of [85,52,32,24]){
    const ink=raw.map(v=>clamp(255-(bg-v)*95/contrast,0,255));
    const cs=E.components(ink,W,H,0,0,W-1,H-1);
    const strokes=cs.filter(c=>c.w>=Math.max(3,.32*g)&&c.w<=1.9*g&&c.w>=2.3*c.h&&c.n>=.68*c.w*c.h);
    for(const a of strokes)for(const b of strokes){
      const [l,t,r,d]=a.box, [L,T,R,B]=b.box;
      if(T<=d+1||T-d>Math.max(3,.9*a.w)||Math.max(Math.abs(l-L),Math.abs(r-R))>Math.max(1,.21*a.w))continue;
      const mid=(t+B)/2,end=Math.max(r,R),u=Math.max(a.w,b.w);
      if(B-t+1>u*1.25||B-t+1<u*.3)continue;
      // 연한 숫자의 가는 사선이 끊겨도 세로 투영으로 한 글자씩 묶는다.
      const start=end+1,stop=Math.min(W,start+Math.ceil(6*u));
      const low=Math.max(0,Math.floor(mid-1.24*u)),high=Math.min(H-1,Math.ceil(mid+1.24*u));
      const cols=new Uint16Array(stop-start);
      for(let y=low;y<=high;y++)for(let x=start;x<stop;x++)if(ink[y*W+x]<160)cols[x-start]++;
      const digits=[];
      for(const [x1,x2] of runs(cols,1)){
        const x=start+x1,z=start+x2;
        if(x-(digits.length?digits.at(-1)[2]:end)>(digits.length ? .85 : 1.55)*u+1)break;
        let y1=high,y2=low;
        for(let y=low;y<=high;y++)for(let k=x;k<=z;k++)if(ink[y*W+k]<160){y1=Math.min(y1,y);y2=Math.max(y2,y);}
        const h=y2-y1+1;
        if(h<Math.max(6,.73*u,.45*g)||h>Math.min(2.4*g,2.35*u)||Math.abs((y1+y2)/2-mid)>.43*u)break;
        // 굵은 숫자끼리 빈 열이 없더라도 획이 이어지지 않으면 각 글자의 경계로 나눈다.
        if(z-x+1>1.1*h){
          const parts=cs.filter(c=>c.box[0]>=x && c.box[2]<=z && c.box[1]>=low && c.box[3]<=high && c.h>=.74*h)
            .sort((a,b)=>a.box[0]-b.box[0]);
          if(parts.length<2 || digits.length+parts.length>3 || parts[0].box[0]>x+1 ||
             parts.at(-1).box[2]<z-1 || parts.some((c,i)=>c.w>1.1*c.h || (i && c.box[0]<=parts[i-1].box[2])))break;
          digits.push(...parts.map(c=>c.box));
          continue;
        }
        digits.push([x,y1,z,y2]);
      }
      if(digits.length<2||digits.length>3)continue;
      const heights=digits.map(d=>d[3]-d[1]+1);
      if(Math.min(...heights)<Math.max(...heights)*.74)continue;
      const ts=E.templates().filter(t=>/^\d$/.test(t.label));
      const hits=digits.map(d=>{
        const p=E.crop(ink,W,H,d);
        // PDF를 확대하면 가는 1의 테두리가 번진다. 실제로 긴 세로획이 있는지 확인한다.
        if(p.w/p.h<=.35 && p.h>=7){
          for(let x=d[0];x<=d[2];x++){
            let vertical=0;
            for(let y=d[1];y<=d[3];y++)if(ink[y*W+x]<160)vertical++;
            if(vertical>=p.h*.86)return {label:'1',score:.85,margin:.1};
          }
        }
        return E.classify(p,ts);
      });
      const value=Number(hits.map(t=>t.label).join(''));
      if(value<30||value>300||hits[0].label==='0'||hits.some(h=>h.score<.69||h.margin<.012))continue;
      const q=hits.reduce((sum,h)=>sum+h.score+Math.min(.10,h.margin),0)/hits.length;
      if(q>=.81){
        choices.add(value);
        if(bounds){
          const left=digits[0][0],right=digits.at(-1)[2],top=Math.min(...digits.map(d=>d[1])),bottom=Math.max(...digits.map(d=>d[3]));
          Object.assign(bounds,{x:x0+left,y:y0+top,w:right-left+1,h:bottom-top+1});
        }
      }
    }
  }
  return choices.size===1 ? choices.values().next().value : 0;
}
// 확인 창에서 숫자와 견줄 수 있게 빠르기 표시(음표 = 숫자) 자리를 원본 그대로 오린다. 숫자를 못 찾으면 찾아본 자리 전체를 보여 준다.
function tempoPicture(frame,st,b){
  if(typeof document==='undefined'||!st)return '';
  const g=st.gap,h=b?.h;
  let x0=h?b.x-5*h:st.left-4*g,x1=h?b.x+b.w+1.2*h:st.left+26*g,y0=h?b.y-1.2*h:st.top-11*g,y1=h?b.y+2.2*h:st.top-.6*g;
  x0=Math.max(0,Math.floor(x0));y0=Math.max(0,Math.floor(y0));x1=Math.min(frame.w,Math.ceil(x1));y1=Math.min(frame.h,Math.ceil(y1));
  const w=x1-x0,H=y1-y0;
  if(w<8||H<6)return '';
  const c=document.createElement('canvas');c.width=w;c.height=H;
  const ctx=c.getContext('2d'),im=ctx.createImageData(w,H);
  for(let y=0;y<H;y++){const k=((y0+y)*frame.w+x0)*4;im.data.set(frame.data.subarray(k,k+w*4),y*w*4);}
  ctx.putImageData(im,0,0);
  const url=c.toDataURL('image/png');c.width=c.height=1;
  return url;
}
// 스캔한 첫 장의 맨 위 보표를 기준으로 찾는다. 기본값이나 영상 속도는 반환하지 않는다.
function sheetTempo(canvas){
  const E=root.ScoreV3;
  if(!canvas?.getContext || !E?.staves)return 0;
  try{
    const w=canvas.width,grey=E.gray(canvas),s=E.staves(grey,w,canvas.height)[0];
    return s ? printedTempo({grey,w,top:s.top,left:s.x0,right:s.x1,gap:s.gap}) : 0;
  }catch(e){return 0;}
}
function textTempo(text){
  const m=String(text).match(/(?:[=＝]|\bBPM\s*[:：]?)\s*([1-9]\d{1,2})(?![\d.,]\d|\d)/i);
  return m&&+m[1]>=30&&+m[1]<=300 ? +m[1] : 0;
}
function suggestTempo(m){
  if(m.manualBpm)return {bpm:m.manualBpm,source:'직접 입력'};
  if(m.printedBpm)return {bpm:m.printedBpm,source:'악보에서 읽음'};
  const tempos=m.starts.slice(1).map(([i,t],j)=>240*(i-m.starts[j][0])/(t-m.starts[j][1])).filter(v=>v>=40&&v<=250);
  if(tempos.length>=2)return {bpm:Math.round(median(tempos)),source:'영상에서 추정'};
  return {bpm:m.bpm,source:'임시값'};
}
function draft(title,duration=0){
  return {title,duration,bars:[],starts:[],bpm:120,preview:[]};
}
/* 우리 프로그램이 그린 색 드럼 악보(7번 PDF·그림)를 다시 읽을 때 (2026-12-24 수호: 「완전 다르잖아 방법이 없을까?」)
   색을 버리고 읽으면 밝은 음표가 빠지고 색칠된 기둥이 마디선이 되어 마디가 밀렸다. 악기는 색과 자리로, 길이는 빔·꼬리·쉼표로 읽고 한 마디가 정확히 네 박일 때만 쓴다.
   검은 악보와 영상 캡처에는 쓰지 않는다. */
const ownInk=[[36,34,90,190,3.5],[38,198,60,48,1.5],[50,6,84,48,.5],[48,152,206,36,1],[45,20,192,100,2.5],[0,168,88,8,0]];
function ownRow(frame,st){
  const {left,right,top,gap:g}=st,{w,h,data}=frame;
  if(g<9)return null;
  const near=(k,x,y,t=80)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w||y>=h)return false;const j=(y*w+x)*4,c=ownInk[k];
    return Math.abs(data[j]-c[1])+Math.abs(data[j+1]-c[2])+Math.abs(data[j+2]-c[3])<t;};
  const black=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w||y>=h)return false;const j=(y*w+x)*4;
    return Math.max(data[j],data[j+1],data[j+2])<118&&Math.max(data[j],data[j+1],data[j+2])-Math.min(data[j],data[j+1],data[j+2])<30;};
  const share=(hit,x,y,rx,ry)=>{let n=0,m=0;for(let v=-ry;v<=ry;v+=Math.max(1,g*.08))for(let u=-rx;u<=rx;u+=Math.max(1,g*.08)){m++;if(hit(x+u,y+v))n++;}return n/m;};
  // 마디선: 오선 네 칸을 모두 지나는 검은 선. 기둥은 색이 있어 섞이지 않는다
  const wall=new Uint8Array(w);
  for(let x=Math.max(0,Math.round(left-.3*g));x<=Math.min(w-1,right+.3*g);x++){let n=0,m=0;for(let y=top+.1*g;y<top+3.95*g;y++){m++;if(black(x,y))n++;}if(n>=m*.93)wall[x]=1;}
  const bars=runs(wall,1,Math.ceil(.75*g)).filter(([a,b])=>b-a<1.3*g).map(([a,b])=>[a,b]);
  if(bars.length<2)return null;
  const notes=[];
  for(const [k,[id,,,,at]] of ownInk.entries())if(id){
    const y=top+at*g,on=new Float32Array(w);
    for(let x=Math.round(left);x<right;x++)on[x]=near(k,x,y)?share((a,b)=>near(k,a,b),x,y,.3*g,.24*g):0;
    for(const [a,b] of runs(on,.86,2))notes.push({x:(a+b)/2,id,small:b-a<.12*g});
    if(id===38)for(const [a,b] of runs(Float32Array.from(on,(v,x)=>near(k,x,y)?share((a,b)=>near(k,a,b),x,y,.14*g,.14*g):0),.95,1))
      if(!notes.some(n=>n.id===38&&Math.abs(n.x-(a+b)/2)<.8*g)&&b-a>.18*g&&b-a<.75*g&&!near(k,(a+b)/2,y+.62*g)&&!near(k,(a+b)/2,y-.62*g))notes.push({x:(a+b)/2,id,grace:true});
  }
  const cross=(hit,y,id,mid=hit)=>{
    const on=new Uint8Array(w);
    // 네 팔이 모두 보이고 위아래 가운데는 비어 있다. 한두 화소의 어긋남은 허용한다
    const arm=(x,a,b)=>[.24,.32,.4].filter(d=>[-1,0,1].some(e=>[-1,0,1].some(k=>hit(x+a*d*g+k,y+b*d*.84*g+e)))).length>=2;
    for(let x=Math.round(left);x<right;x++)on[x]=+([-1,0,1].some(e=>mid(x,y+e))&&[-1,1].every(a=>[-1,1].every(b=>arm(x,a,b)))&&!hit(x,y-.42*g)&&[-1,1].every(a=>[-1,1].every(b=>[0,-1,1].some(k=>hit(x+a*.17*g+k,y+b*.14*g)))));   // 옆 기둥과 옆 심벌의 끝이 우연히 X로 보이는 것은 가운데가 비어 있다
    for(const [a,b] of runs(on,1,Math.ceil(.3*g)))notes.push({x:(a+b)/2,id});
  };
  cross((x,y)=>black(x,y)&&data[(Math.round(y)*w+Math.round(x))*4+2]<62,top-.5*g,42,black);cross((x,y)=>near(5,x,y,130),top-g,51,(x,y)=>near(5,x,y,130)||black(x,y));
  if(!notes.length)return null;
  notes.sort((a,b)=>a.x-b.x);
  const cols=[];
  for(const n of notes){const p=cols.at(-1);if(p&&!n.grace&&!p.grace&&n.x-p.x<1.42*g){if(!p.ids.includes(n.id))p.ids.push(n.id);}else cols.push({x:n.x,ids:[n.id],grace:n.grace});}
  // 「HALF OPEN →」: 오선 위에 가로로 길게 이어진 검은 글자. 바로 아래 하이햇이 반열림이다
  const words=new Uint8Array(w);
  for(let x=Math.round(left);x<right;x++)for(let y=Math.round(top-9.5*g);y<top-2.3*g;y++)if(black(x,y)){words[x]=1;break;}
  for(const [a,b] of runs(words,1,Math.ceil(.7*g)))if(b-a>4.5*g){
    const hat=cols.find(p=>p.ids.includes(42)&&p.x>a-2*g&&p.x<a+4*g);
    if(hat)hat.ids[hat.ids.indexOf(42)]=92;
  }
  const teal=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w)return false;const j=(y*w+x)*4;return data[j]<120&&data[j+1]>data[j]+45&&data[j+2]>data[j]+45&&Math.abs(data[j+1]-data[j+2])<60;};
  for(const p of cols){
    if(p.ids.includes(42)){
      let n=0;for(let y=top-8*g;y<top-1.2*g;y++)for(let u=-.5;u<.9;u+=.06)if(teal(p.x+u*g,y))n++;
      if(n>g)p.ids[p.ids.indexOf(42)]=46;
    }
    if(p.ids.includes(38)&&!p.grace)p.ghost=[-1,1].every(d=>{let n=0;for(let u=.86;u<1.4;u+=.05)for(let v=-.4;v<=.4;v+=.05)if(near(1,p.x+d*u*g,top+(1.5+v)*g))n++;return n>=6;});
  }
  const brown=(x,y)=>near(5,x,y,90);
  const layers=(x,low)=>{const scan=[];for(let y=top-9*g;y<top+low*g;y++)scan.push(+brown(x,y));return runs(scan,1).filter(([a,b])=>b-a+1>=.3*g&&b-a+1<=.75*g).length;};
  const colored=(x,y)=>[0,1,2,3,4,5].some(k=>near(k,x,y,90));
  const out=[];
  for(let i=1;i<bars.length;i++){
    const from=bars[i-1][1],to=bars[i][0],mine=cols.filter(p=>p.x>from&&p.x<to),main=mine.filter(p=>!p.grace),ev=[];
    for(const p of main){
      let n=0;for(const d of [-.3,.3])for(const e of [-.12,0,.12])n=Math.max(n,layers(p.x+(.55+d+e)*g,p.ids.some(id=>[42,46,51,92].includes(id))?-1.7:Math.min(...p.ids.map(id=>ownInk.find(c=>c[0]===id)[4]))-.62));   // 심벌 X의 팔이나 음표 머리를 빔으로 세지 않는다
      if(!n){   // 빔이 없으면 기둥 오른쪽의 꼬리
        const scan=[];for(let y=top-7*g;y<top+1.2*g;y++)scan.push(+colored(p.x+1.02*g,y));
        n=runs(scan,1).filter(([a,b])=>b-a+1>=.12*g&&b-a<2*g).length?1:0;
      }
      ev.push({x:p.x,p,d:n===0?4:n===1?2:1});
    }
    // 쉼표: 음표 머리·괄호·기둥이 아닌 빨간 획
    const ink=new Float32Array(w),low=new Float32Array(w).fill(1e9),high=new Float32Array(w).fill(-1);
    for(let x=from+2;x<to-1;x++){
      if(mine.some(p=>p.ids.includes(38)?Math.abs(p.x-x)<(p.ghost?1.5:.85)*g:Math.abs(p.x+.55*g-x)<.16*g))continue;
      for(let y=top+.3*g;y<top+3.9*g;y++)if(near(1,x,y,110)){ink[x]++;low[x]=Math.min(low[x],y);high[x]=Math.max(high[x],y);}
    }
    const tiny=[];
    for(const [a,b] of runs(ink,1,Math.ceil(.12*g))){
      if(b-a<.45*g||b-a>1.6*g)continue;
      let y0=1e9,y1=-1;for(let x=a;x<=b;x++){y0=Math.min(y0,low[x]);y1=Math.max(y1,high[x]);}
      const next=main.find(p=>p.ids.includes(38)&&p.x>(a+b)/2&&p.x-(a+b)/2<2.5*g);
      if(next){next.graced=true;tiny.push({x:(a+b)/2,d:1,rest:true,next});continue;}   // 바로 뒤 스네어에 붙은 작은 꾸밈음이다
      const tall=(y1-y0)/g;ev.push({x:(a+b)/2,d:tall<.8?8:tall<2?2:0,rest:true});
    }
    ev.sort((a,b)=>a.x-b.x);
    const open=ev.filter(e=>!e.d),left16=16-ev.reduce((n,e)=>n+e.d,0);   // 긴 쉼표는 4분이나 16분이고 네 박에 맞는 쪽이다
    if(open.length){let fours=(left16-open.length)/3;if(!Number.isInteger(fours)||fours<0||fours>open.length)fours=-1;if(fours>=0&&(fours===0||fours===open.length))for(const e of open)e.d=fours?4:1;}
    const sum=()=>ev.reduce((n,e)=>n+e.d,0),eights=ev.filter(e=>e.rest&&e.d===2);
    if(sum()!==16&&sum()-eights.length===16)for(const e of eights)e.d=1;
    // 꾸밈음으로 본 것이 사실은 쉼표여야 네 박이 되면 쉼표다
    if(tiny.length&&sum()!==16)for(const d of [1,2]){
      const rest=n=>eights.length&&n===1?eights.length:0,loose=ev.filter(e=>!e.d),all=sum()+d*tiny.length+loose.length;
      if(all===16||all-rest(d)===16){if(all!==16)for(const e of eights)e.d=1;for(const e of loose)e.d=1;for(const e of tiny){e.d=d;e.next.graced=false;ev.push(e);}ev.sort((a,b)=>a.x-b.x);break;}
    }
    // 8분과 16분 쉼표는 모양이 비슷해 네 박에 맞는 쪽으로 정한다
    const slots=Array.from({length:16},()=>[]),extra={ghost:[],grace:[]};let at=0,good=true;
    if(ev.length){
      for(const e of ev){if(!e.d||at+e.d>16){good=false;break;}if(e.p){for(const id of e.p.ids)slots[at].push(id);if(e.p.ghost)extra.ghost.push(at);if(e.p.graced||mine.some(q=>q.grace&&q.x<e.p.x&&e.p.x-q.x<2.6*g))extra.grace.push(at);}at+=e.d;}
      good&&=at===16;
    }
    out.push({good,slots,...extra,edges:[from,to],rest:!ev.length||!main.length});
  }
  return out;
}
const ownPrint=frame=>{
  if(frame.own!==undefined)return frame.own;
  const {w,h,data}=frame,seen=ownInk.map(()=>0);
  for(let i=0;i<w*h;i+=3){const j=i*4,r=data[j],g=data[j+1],b=data[j+2];if(Math.max(r,g,b)-Math.min(r,g,b)<60)continue;
    const k=ownInk.findIndex(c=>Math.abs(r-c[1])+Math.abs(g-c[2])+Math.abs(b-c[3])<48);if(k>=0)seen[k]++;}
  return frame.own=[0,1,5].every(k=>seen[k]>40);   // 킥 파랑·스네어 빨강·빔 갈색이 모두 있을 때만
};
function kitRow(r,ratio=.35){
  return r.cross>=4 && r.groups.length>=4 && r.cross>=r.groups.length*ratio &&
    r.groups.filter(q=>q.ids.some(id=>id===36||id===38)).length>=2;
}
// PDF, 사진, 영상에서 같은 행 경계와 재판독 규칙을 사용한다.
function rowSlices(frame){
  const staves=find(frame,{});
  if(staves.length<2)return [{y:0,end:frame.h,g:staves[0]?.gap}];
  let y=0;
  return staves.map((st,k)=>{
    const next=staves[k+1],end=next?Math.round((st.top+4*st.gap+next.top)/2):frame.h;
    // 앞 오선과 겹치지 않는 범위에서 위쪽의 하이햇 열림·닫힘 표시와 글자를 남긴다.
    const prev=staves[k-1];
    const from=prev?Math.max(Math.ceil(prev.top+4.5*prev.gap),Math.min(y,Math.floor(st.top-(ownPrint(frame)?9.5:6.4)*st.gap))):0;
    const row={y:from,end,g:st.gap};y=end;return row;
  });
}
// 사선과 한 화소짜리 기둥은 최근접 확대 시 폭이 들쭉날쭉해진다. 화소 중심 사이의 밝기를 보간한다.
function variant(f,k,contrast){
  const w=Math.round(f.w*k),h=Math.round(f.h*k),data=new Uint8ClampedArray(w*h*4);
  const gray=new Uint8Array(f.w*f.h);
  for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(f.data[j]+2*f.data[j+1]+f.data[j+2])>>2;
  const coord=(j,size,out)=>clamp((j+.5)*size/out-.5,0,size-1);
  const xs=Array.from({length:w},(_,x)=>coord(x,f.w,w));
  for(let y=0,j=0;y<h;y++){
    const v=coord(y,f.h,h),lo=Math.floor(v),fy=v-lo,row=lo*f.w,next=Math.min(lo+1,f.h-1)*f.w;
    for(let x=0;x<w;x++){
      const u=xs[x],i=Math.floor(u),r=Math.min(i+1,f.w-1),fx=u-i;
      const a=gray[row+i]*(1-fx)+gray[row+r]*fx,b=gray[next+i]*(1-fx)+gray[next+r]*fx;
      // 밝은 회색 오선이 대비 변환 때 흰색으로 포화되지 않게 양 끝을 고정한다.
      const v=(1-fy)*a+fy*b;
      data[j]=data[j+1]=data[j+2]=v+(contrast-1)*(v-160)*(1-Math.abs(v-128)/128);j+=3;data[j++]=255;
    }
  }
  return {w,h,data};
}
// 온쉼표는 둘째 선에 매달린 짧은 검은 사각형이다. 빈 영역이나 지워진 마디는 통과시키지 않는다.
function wholeRest(st,left,right){
  const {top,gap:g,grey,w}=st;
  if(g<7||right-left<5*g)return false;
  const start=Math.ceil(left+g),end=Math.floor(right-g),y=top+g;
  const dark=(x,v)=>grey[Math.round(y+v*g)*w+x]<155;
  const mask=Array.from({length:end-start},(_,j)=>[.19,.31,.43].every(v=>dark(start+j,v))?1:0);
  const blocks=runs(mask,1);
  if(blocks.length!==1)return false;
  const [a,b]=blocks[0],center=start+(a+b)*.5;
  if(Math.abs(center-(left+right)*.5)>g||b-a+1<1.05*g||b-a+1>2.2*g)return false;
  for(let x=start;x<end;x++){
    for(const v of [-1.6,-.5,.68,1.5,2.5,3.5])if(dark(x,v))return false;
  }
  return true;
}
// 동기 판독은 테스트와 외부 호출용이고 화면에서는 매 회차마다 제어권을 돌려준다.
function append(m,...args){
  for(const step of passes({},m,...args)){}
}
/* 오래 걸리는 일은 화면 가운데 세워 두지 않는다 (2026-12-23 수호: 「이걸 고정화면에 하지말고 진행바 오른쪽에 버튼을 만들어서 진행중에는 깜빡거리게 하고 버튼을 누르면 자세히 볼수 있게 바꿔줘''」).
   창(dialog)은 열린 채 감춰 두고, 아래 진행바 오른쪽의 비어 있던 10% 자리에 단추를 둔다. 다른 것의 자리는 움직이지 않는다. 진행바가 없는 화면(7번·전체 화면)에서는 오른쪽 아래. */
const tray={list:[],btn:null};
function trayStyle(){
  if(document.getElementById('workTrayCss'))return;
  const st=document.createElement('style');st.id='workTrayCss';
  st.textContent='#workTray{position:absolute;right:3px;top:1px;width:calc(10% - 7px);height:22px;padding:0 2px;margin:0;border:1px solid #1b6b3a;border-radius:7px;background:#246646;color:#fff;font:700 11px/20px system-ui,sans-serif;text-align:center;white-space:nowrap;overflow:hidden;cursor:pointer;z-index:3;min-width:0;min-height:0}'+
    '#workTray.free{position:fixed;right:12px;top:auto;bottom:calc(12px + env(safe-area-inset-bottom,0px));width:auto;min-width:96px;height:38px;padding:0 14px;font-size:14px;line-height:36px;border-radius:19px;z-index:10030;box-shadow:0 3px 12px #0004}'+
    '#workTray.run{animation:workTray 1.2s steps(1) infinite}#workTray.need{background:#b3261e;border-color:#8c1d18}@keyframes workTray{50%{background:#baee72;color:#193a17}}'+
    'dialog.inTray{position:fixed!important;inset:0!important;margin:auto!important;height:fit-content;z-index:10040}dialog.inTray.tucked{display:none!important}';
  document.head.append(st);
}
function trayDraw(){
  const top=tray.list.at(-1);
  if(!top){tray.btn?.remove();tray.btn=null;return;}
  if(!tray.btn){
    const b=tray.btn=document.createElement('button');b.type='button';b.id='workTray';
    b.onclick=e=>{e.stopPropagation();const t=tray.list.at(-1);if(t)t.d.classList.contains('tucked')?t.show():t.tuck();};
  }
  const b=tray.btn,line=document.getElementById('timeline'),room=line&&line.getClientRects().length>0,home=room?line:document.body;
  if(b.parentNode!==home){home.append(b);if(room&&getComputedStyle(line).position==='static')line.style.position='relative';}
  b.className=(room?'':'free ')+(top.state==='run'?'run':top.state);
  const small=room&&b.clientWidth<74,text=top.state==='need'?(small?'확인':top.name+' 확인'):small?top.brief||top.name:(top.name+' '+top.brief).trim();
  if(b.textContent!==text)b.textContent=text;
  b.title=b.ariaLabel=top.name+(top.state==='need'?' · 확인이 필요합니다':' · 진행 중')+(top.brief?' · '+top.brief:'')+' · 누르면 자세히 봅니다';
}
function toTray(d,name){
  const old=tray.list.find(t=>t.d===d);if(old)return old;
  if(d.matches(':modal')){   // 고르던 창을 그대로 이어 쓴다. 닫힘 알림이 일을 끝낸 것으로 전해지지 않게 한 번 막는다
    d.addEventListener('close',e=>e.stopImmediatePropagation(),{capture:true,once:true});d.close();
  }
  if(!d.isConnected)document.body.append(d);
  d.classList.add('inTray','tucked');trayStyle();   // 먼저 감춰야 여는 순간 화면이 밀리지 않는다
  if(!d.open)d.show();
  const t={d,name,brief:'',state:'run',
    show(){d.classList.remove('tucked');trayDraw();},
    tuck(){d.classList.add('tucked');if(d.contains(document.activeElement))document.activeElement.blur();trayDraw();},
    set(brief,state='run'){if(t.brief===brief&&t.state===state)return;t.brief=brief;t.state=state;trayDraw();}};
  const away=e=>{if(!d.classList.contains('tucked')&&!d.contains(e.target)&&!e.target.closest?.('dialog,#workTray'))t.tuck();};
  const esc=e=>{if(e.key==='Escape'&&!d.classList.contains('tucked')&&!document.querySelector('dialog:modal')){e.preventDefault();e.stopPropagation();t.tuck();}};
  document.addEventListener('pointerdown',away,true);document.addEventListener('keydown',esc,true);
  const end=()=>{if(tray.list.includes(t)&&!d.classList.contains('tucked'))tray.seen=Date.now();document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',esc,true);tray.list=tray.list.filter(x=>x!==t);trayDraw();};
  setTimeout(()=>d.addEventListener('close',end,{once:true}));t.end=end;
  if(d.contains(document.activeElement))document.activeElement.blur();
  tray.list.push(t);if(Date.now()-(tray.seen||0)<4000)t.show();   // 자세히 보던 중이면 다음 단계도 이어서 보여 준다
  trayDraw();return t;
}
async function inspectDraft(m,work){
  // 한 오선에서 판독한 동시 타격은 한 기둥에 쓴다. 분리 성부는 AI가 원본에서 확인한 경우만 사용한다.
  m.shared=true;
  const box=document.createElement('dialog');
  box.style.cssText='padding:20px;border:1px solid #c1d6ac;border-radius:16px;color:#173621;background:white;max-width:88vw';
  box.innerHTML='<b>드럼 악보 자동 재검사</b><p role="status"></p><button type="button" style="padding:10px 22px;border-radius:9px;background:#ffefee;border:1px solid #ba3930;color:#97231c">중지</button> <small>재검사를 멈추고 초안을 남깁니다.</small>';
  const button=box.querySelector('button'),label=box.querySelector('p'),state={full:true};
  button.onclick=()=>{state.stop=m.stopped=true;button.disabled=true;label.textContent='재검사 중지 · 남은 줄은 한 번만 읽고 있습니다.';};
  box.oncancel=e=>{e.preventDefault();if(!button.hidden)button.click();};
  if(['fast','step','once','preview'].includes(m.mode)){
    state.stop=true;button.hidden=box.querySelector('small').hidden=true;
    box.querySelector('b').textContent='드럼 악보의 마디 자리를 찾는 중';
  }
  const chip=toTray(box,'드럼 읽기');
  try{
    await work(async(...args)=>{
      for(const step of passes(state,m,...args)){
        if(!state.stop||button.hidden)label.textContent=step;
        chip.set(m.bars.length?m.bars.length+'마디':'');
        await painted();
      }
    });
    applySwaps(m,learnedSwaps());
  }finally{box.remove();chip.end();}
}
// 진행 글이 화면에 그려진 신호를 받고 잇는다. 가려진 창은 그리지 않으므로 바로 잇고, 신호가 없으면 0.1초 뒤 빠져나온다.
const painted=()=>typeof document==='undefined'?Promise.resolve():new Promise(done=>{
  let sent=false;
  const go=()=>{
    if(sent)return;sent=true;clearTimeout(limit);document.removeEventListener('visibilitychange',go);
    const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();done();};c.port2.postMessage(0);
  };
  const limit=setTimeout(go,100);
  if(document.hidden)return go();
  document.addEventListener('visibilitychange',go);requestAnimationFrame(go);
});
function* passes(state,m,frame,time,measureLines,planRow){
  yield (m.bars.length+1)+'마디부터 원본 판독 중';
  const slices=rowSlices(frame);
  for(const {y,end} of slices){
    const f=slices.length===1?frame:{w:frame.w,h:end-y,data:frame.data.subarray(y*frame.w*4,end*frame.w*4),own:ownPrint(frame)};
    const row=(slices.length===1&&planRow)||root.Cap7?.repeatRow(f,true);
    const lines=slices.length===1&&measureLines||row?.lines;
    const start=m.bars.length;
    appendOnce(m,f,y?null:time,lines,row);
    if(m.shared&&state.full){
      const c=document.createElement('canvas');c.width=f.w;c.height=f.h;
      c.getContext('2d').putImageData(new ImageData(f.data,f.w,f.h),0,0);
      const row={frame:new Promise(resolve=>c.toBlob(resolve,'image/png')),edges:m.edges.slice(start),count:m.bars.length-start};
      for(let i=start;i<m.bars.length;i++)(m.sources??=[])[i]={row,index:i-start};
      c.width=c.height=1;
    }
    if(m.own&&m.bars.length>start&&m.bars.slice(start).every((_,i)=>m.own[start+i])){   // 색과 길이가 모두 맞아떨어진 줄은 흐리게 바꿔 가며 다시 읽지 않는다
      m.bars.slice(start).forEach((b,i)=>{(m.audit??=[])[start+i]={limited:false,marksDiffer:false,tries:14,valid:14,agree:14,ref:cloneBar(b),conflict:false,original:null};});
      continue;
    }
    const initial=m.bars.slice(start),checks=initial.map(()=>[]),marksDiffer=new Set();
    const marks=(score,i)=>JSON.stringify([score.ghost?.[i]||[],score.grace?.[i]||[],score.closeCrash?.[i]||[],score.rolls?.[i]||[],!!score.rests?.[i]]);
    // 매번 원본 픽셀에서 출발한다. 재판독에는 첫 판독의 마디선을 강제로 주지 않는다.
    let tries=0;
    const standard=[[1,1.35],[1.25,.92],[1.5,1.2],[1,.83],[1.12,1.6],[1.75,1],[1.4,.86],[.96,1.15],[2,1.3],[1.6,1.1]];
    const extra=[[1.08,1.05],[1.32,1.12],[1.48,.97],[1.85,1.08]];
    const clean=()=>!marksDiffer.size&&checks.every((votes,i)=>(initial[i].some(s=>s.length)||m.rests?.[start+i])&&
      votes.length===tries&&votes.every(b=>equalBar(b,initial[i])));
    for(const [round,settings] of [standard,extra].entries()){
      if(state.stop || (round && !state.full && tries>=3 && clean()))break;
      if(round)m.rechecked=(m.rechecked||0)+initial.length;
      for(const [scale,contrast] of settings){
        if(f.w*f.h*scale*scale>14000000)continue;
        if(state.stop)break;
        yield (round?'마디선 독립 검수 · ':'')+(start+1)+'~'+m.bars.length+'마디 · '+(tries+1)+'차 재검사';
        if(state.stop)break;
        tries++;
        const alt=draft('',0);
        try{
          const other=variant(f,scale,contrast);
          // 추가 검수는 해당 확대본에서 마디선과 반복 기호를 별도로 다시 찾는다.
          const repeat=round?root.Cap7?.repeatRow(other,true):null;
          try{appendOnce(alt,other,null,repeat?.lines,repeat,true);}
          catch(error){
            // 대비 변환으로 가는 오선이 사라졌을 때 해당 배율은 유지하고 원래 명암에서 다시 검출한다.
            if(alt.bars.length||contrast===1)throw error;
            // 축소 시 소실된 얇은 선을 복구하도록 중간 명암을 완화한다.
            const neutral=variant(f,scale,scale<1 ? .89 : 1);
            appendOnce(alt,neutral,null,null,null,true);
          }
        }catch{continue;}
        if(alt.bars.length!==initial.length)continue;
        alt.bars.forEach((b,i)=>{
          const edges=m.edges[start+i];
          if(edges.every((x,j)=>Math.abs(x-alt.edges[i][j])<.012)){
            checks[i].push(b);
            if(marks(m,start+i)!==marks(alt,i))marksDiffer.add(i);
          }
        });
        if(!state.full&&tries>=3&&clean())break;
      }
    }
    (m.audit??=[]);
    initial.forEach((b,i)=>{
      const votes=checks[i],counts=new Map();
      for(const v of votes){
        const key=JSON.stringify(v.map(slot=>[...slot].sort()));
        const group=counts.get(key)||{n:0,bar:v};group.n++;counts.set(key,group);
      }
      const [best,next]=[...counts.values()].sort((a,b)=>b.n-a.n);
      const winner=best?.n>=2&&best.n>(next?.n||0)?best:null;
      // 9px 미만 오선에서는 반열림·림 클릭 검출기를 실행할 수 없다.
      const limited=!!m.limited?.[start+i];
      const conflict=limited||marksDiffer.has(i)||votes.length!==tries||tries<3||votes.some(v=>!equalBar(b,v))||(!b.some(s=>s.length)&&!m.rests?.[start+i]);
      // 한 타격만 다르고 다양한 조건에서 압도적으로 일치할 때만 초안 보정. 검토 표시는 유지한다.
      const ref=winner?.bar;
      const diff=ref&&b.reduce((n,s,j)=>n+s.filter(x=>!ref[j].includes(x)).length+ref[j].filter(x=>!s.includes(x)).length,0);
      const changed=!state.stop&&diff===1&&winner.n>=6&&winner.n>=tries*.8&&b.flat().length>=4;
      if(changed)m.bars[start+i]=cloneBar(ref);
      m.audit[start+i]={limited,marksDiffer:marksDiffer.has(i),tries,valid:votes.length,agree:winner?.n||0,ref,conflict,original:changed?b:null};
    });
  }
}
function compareReadings(m,bars=m.bars){
  let same=0,total=0,checked=0,matched=0;
  const flags=[];
  bars.forEach((bar,i)=>{
    const a=m.audit?.[i],ref=a?.ref;
    if(!ref||a.conflict||a.tries<3||a.valid!==a.tries||a.agree!==a.valid||
       !equalBar(bar,ref)||m.uncertain?.has(i))flags.push(i);
    if(!ref)return;
    checked++;if(equalBar(bar,ref))matched++;
    for(let k=0;k<16;k++){
      const hits=bar[k].filter(id=>ref[k].includes(id)).length;
      same+=hits;total+=bar[k].length+ref[k].length-hits;
    }
  });
  const taught=m.swaps?'배운 적는 법 · '+swapText(m.swaps)+' · ':'';
  const pct=total?Math.floor(1000*same/total)/10:null;
  const label=m.once?({once:'AI 한 번에 · 원본 대조 안 함',fast:'빠른 제작 · AI 한 번 교정',step:'AI 단계 모드 · 확인할 마디 '+m.once.kept.length}[m.once.mode]):(m.stopped?'재검사 중지 · ':'')+taught+'검토용 초안 · 자동 보정 '+(m.audit||[]).filter(a=>a?.original).length+'마디 · 대표 판독 일치율 '+(pct===null?'계산 불가':pct+'% ('+same+'/'+total+'타격)')+' · 비교 '+checked+'/'+bars.length+'마디 · 불확실 '+flags.length+'마디'+(flags.length?' ('+flags.slice(0,12).map(i=>i+1).join(', ')+(flags.length>12?' 외':'')+')':'');
  return {same,total,checked,matched,flags,pct,label};
}
// 재판독 대표값이 같아도 일부 판독 실패·기호 충돌·중지·미검사 마디가 있으면 합치지 않는다.
function partHold(m){
  if(m.stopped)return '재검사를 중지했습니다. 기존 악보와 음원을 유지합니다.';
  if(m.once)return '';   // 빠른·단계·한 번에 모드는 만든 뒤 남은 마디를 알리고 붙이는 방식이다
  if(m.shared&&(m.proof!==proofKey(m)||!m.audit||m.audit.some(a=>a?.agree!==14)))return '드럼 파트 적용 보류 · AI 원본과 GP 대조가 필요합니다.';
  const v=compareReadings(m);
  if(!m.bars.length||v.checked!==m.bars.length||v.flags.length||v.pct!==100||
     m.audit?.length!==m.bars.length||m.audit.some(a=>!(a?.tries>=3)))
    return '드럼 파트 적용 보류 · '+(v.flags.length?'불확실 '+v.flags.length+'마디 ('+v.flags.slice(0,10).map(i=>i+1).join(', ')+(v.flags.length>10?' 외':'')+')':'검수 미완료')+' · 기존 악보와 음원을 유지합니다.';
  return '';
}
function pendingDrums(score){
  if(!score.instructions?.startsWith(prefix))return false;
  try{return JSON.parse(score.instructions.slice(prefix.length)).reviewPending===true;}
  catch{return true;}
}
// Read printed drum sticking below the fifth line, never infer missing hands.
const isSticking=ly=>ly?.length===1&&/^[LR]$/.test(ly[0]);
// A printed > has two arms meeting at the right; ignore beams and open hats.
function readAccents({top,gap:g,w,h,grey},groups){
  const found=new Set();
  if(g<6)return found;
  for(const p of groups){
    const left=Math.max(0,Math.round(p.x-.88*g)),right=Math.min(w,Math.round(p.x+.88*g));
    const y0=Math.max(0,Math.floor(top-7*g)),y1=Math.min(h,Math.floor(top-1.7*g));
    const rows=new Uint16Array(h);
    for(let y=y0;y<y1;y++)for(let x=left;x<right;x++)if(grey[y*w+x]<150)rows[y]++;
    for(const [t,b] of runs(rows,1)){
      const height=b-t+1;
      if(height<.52*g||height>1.36*g)continue;
      let l=right,r=left;
      for(let y=t;y<=b;y++)for(let x=left;x<right;x++)if(grey[y*w+x]<150){l=Math.min(l,x);r=Math.max(r,x);}
      const width=r-l+1;
      if(width<.7*g||width>1.65*g||width/height<.96||Math.abs((l+r)/2-p.x)>.36*g)continue;
      let good=0,mid=0;
      for(let x=l;x<=r;x++){
        const u=(x-l)/(width-1);
        let lo=b+1,hi=t-1;
        for(let y=t;y<=b;y++)if(grey[y*w+x]<150){lo=Math.min(lo,y);hi=Math.max(hi,y);if(u<.38&&Math.abs(y-(t+b)/2)<.1*height)mid++;}
        if(hi>=lo&&Math.abs((hi+lo-t-b)/2)<.16*height&&Math.abs((hi-lo+1)/height-(1-.78*u))<.25)good++;
      }
      if(!mid&&good>=.72*width)found.add(p);
    }
  }
  return found;
}
function readSticking({top,gap:g,left,right,w,h,grey},groups){
  const labels=new Map(), base=top+4*g;
  const y0=Math.ceil(base+.14*g),y1=Math.min(h,Math.round(base+2.15*g));
  if(g<6||y1-y0<7)return labels;
  const ink=(x,y)=>grey[y*w+x]<160;
  const cols=new Uint16Array(w);
  for(let x=Math.max(0,Math.floor(left));x<Math.min(w,right);x++)
    for(let y=y0;y<y1;y++)if(ink(x,y))cols[x]++;
  for(const [l,r] of runs(cols,1)){
    const width=r-l+1;
    if(width<.36*g||width>1.28*g)continue;
    let t=y1,b=y0;
    for(let x=l;x<=r;x++)for(let y=y0;y<y1;y++)if(ink(x,y)){t=Math.min(t,y);b=Math.max(b,y);}
    const height=b-t+1;
    if(height<Math.max(7,.68*g)||height>1.8*g||width/height<.32||width/height>1.04)continue;
    // Both letters have a left stem. R has an upper bowl and a diagonal leg;
    // L leaves the upper right blank and has a full horizontal foot.
    let stem=0,upper=0,leg=0,foot=0,opening=0;
    for(let y=t;y<=b;y++){
      let stemInk=false,rightInk=false,line=0;
      for(let x=l;x<=r;x++)if(ink(x,y)){
        line++;if(x-l<width*.43)stemInk=true;if(x-l>=width*.57)rightInk=true;
      }
      const v=(y-t)/height;
      if(stemInk)stem++;
      if(v>=.12&&v<.45&&rightInk)upper++;
      if(v>=.57&&v<.82&&rightInk)leg++;
      if(v>=.2&&v<.4&&!ink(l+Math.floor(width*.46),y))opening++;
      if(v>=.8)foot=Math.max(foot,line/width);
    }
    if(stem<height*.86)continue;
    const hand=upper>=height*.22&&leg>=height*.11&&opening>=height*.07?'R':
      upper===0&&leg<=height*.17&&foot>=.74?'L':null;
    if(!hand)continue;
    const mid=(l+r)/2;
    let best=null,d=.64*g;
    for(const group of groups)if(Math.abs(group.x-mid)<d){best=group;d=Math.abs(group.x-mid);}
    if(best)labels.set(best,labels.has(best)?null:hand);
  }
  return labels;
}
function appendOnce(m,frame,time,measureLines,planRow,checking=false){
  let staves=find(frame,{});
  if(checking&&!staves.length){
    // 오선이 빔과 섞이면 다른 길이 기준에서 위치가 일치하는 다섯 선만 다시 채택한다.
    const options=[.08,.12,.15,.27,.36,.49,.6].map(t=>find(frame,{},t)).filter(r=>r.length===1);
    const same=options.find(([a])=>options.filter(([b])=>Math.abs(a.top-b.top)<a.gap*.2&&
      Math.abs(a.gap-b.gap)<a.gap*.05&&Math.abs(a.left-b.left)<a.gap&&Math.abs(a.right-b.right)<a.gap).length>=2);
    if(same)staves=same;
  }
  // 마디 경계가 확인된 영상에서 짧은 빔이 오선 후보에 끼면 긴 선만 골라 다시 확인한다.
  if(!staves.length && measureLines?.length>=2){
    const retry=[.27,.49,.55].map(k=>find(frame,null,k)).find(a=>a.length===1)||[];
    if(retry.length===1 && Math.abs(retry[0].left-measureLines[0].x)<=5*retry[0].gap &&
       Math.abs(retry[0].right-measureLines.at(-1).x)<=2*retry[0].gap)staves=retry;
  }
  const rows=staves.map(readRow);
  // 영상에서 회색 마디선 일부가 흐리면 반복 기호 검사에서 이미 확인한 같은 오선의 경계를 사용한다.
  if(rows.length===1 && measureLines?.length>=2){
    const confirmed=planRow?.w===frame.w && planRow.h===frame.h &&
      Math.abs(planRow.top-staves[0].top)<rows[0].g*.5 &&
      Math.abs(planRow.bot-staves[0].top-4*rows[0].g)<rows[0].g*.5;
    const {bars,g}=rows[0], edges=measureLines.map(l=>l.x);
    if(Math.abs(edges[0]-bars[0])<=5*g && Math.abs(edges.at(-1)-bars.at(-1))<=2*g &&
       edges.every((x,i)=>x>=0&&x<frame.w&&(!i||x-edges[i-1]>=g*3.5)) &&
       (confirmed || edges.length>bars.length && bars.slice(1,-1).every(x=>edges.some(y=>Math.abs(x-y)<g)))){
      rows[0].bars=edges;
    }
  }
  const owns=!checking&&ownPrint(frame)?staves.map(st=>ownRow(frame,st)):[];
  owns.forEach((o,i)=>{if(o)rows[i].bars=[o[0].edges[0],...o.map(v=>v.edges[1])];});
  if(!checking&&rows.length&&!m.bars.length&&m.tempoImage===undefined){
    const spot={},value=printedTempo(staves[0],spot);
    if(!m.printedBpm)m.printedBpm=value;
    m.tempoImage=tempoPicture(frame,staves[0],value===m.printedBpm?spot:null);
  }
  if(m.printedBpm)m.bpm=m.printedBpm;
  if(!rows.length)throw Error((m.bars.length+1)+'마디부터 오선이 보이지 않아요. 오선 전체가 선명한 사진이나 캡처를 골라 주세요.');
  if(Number.isFinite(time)&&time>=0&&(!m.starts.length||m.starts.at(-1)[1]<time))
    m.starts.push([m.bars.length,time]);
  for(const [ri,{bars,groups,g,box}] of rows.entries()){
    const accents=checking?null:readAccents(staves[ri],groups);
    const sticking=checking?null:readSticking(staves[ri],groups);
    const sets=bars.slice(1).map((r,i)=>groups.filter(p=>p.x>=bars[i]&&p.x<r));
    const step=median(sets.filter(a=>a.length===8).flatMap(a=>a.slice(1).map((p,i)=>p.x-a[i].x)));
    sets.forEach((a,i)=>{
      const slots=Array.from({length:16},()=>[]);
      const dx=step||(bars[i+1]-bars[i])/8;
      const start=bars[i]+(i===0?5.5:1.9)*g;
      const lead=i>0 && a.length && a[0].x-start>.78*dx?2:0;
      // 8분·16분 혼합 마디는 각 간격의 상대적인 길이와 4박 합을 함께 지킨다.
      const short=new Set();
      if(2*a.length+lead>16){
        const intervals=a.map((p,j)=>({j,d:j+1<a.length?a[j+1].x-p.x:bars[i+1]-p.x+.53*g}));
        const needed=2*a.length+lead-16;
        // 빔의 안쪽 16분음표 간격은 기둥까지의 실제 길이를 우선한다.
        // 마디선 앞 여백만 좁아진 경우는 마지막 음을 짧게 바꾸지 않는다.
        intervals.sort((x,y)=>x.d-y.d).slice(0,needed).forEach(x=>short.add(x.j));
      }
      // 쉼표가 이어진 뒤의 마지막 타격을 앞당기지 않는다. 앞머리·마디선 여백은 박에 넣지 않는다.
      const span=a.length?bars[i+1]-a[0].x+g*.55:0;
      const sparse=!lead && a.length>=2 && a.length<8 && span>5*g;
      const grid=sparse?a.map(p=>2*Math.round(8*(p.x-a[0].x)/span)):[];
      if(sparse && a.length===3 && grid[1]>=6 && a[2].x-a[1].x<.13*span){
        // 마지막 두 음에 16분음표 빔이 있는 경우만 16분 간격을 허용한다.
        const {top,grey,w}=staves[ri];
        const col=Math.round((a[1].x+a[2].x)*.5+g*.5);
        const scan=Array.from({length:Math.round(g*5)},(_,k)=>+(grey[(Math.round(top)-k)*w+col]<128));
        const beams=runs(scan,1).filter(([l,r])=>r-l+1>=.3*g);
        if(beams.length>=2){grid[1]=14;grid[2]=15;}
      }
      // 연속된 16분음표는 이웃 기둥 사이에 실제로 두 빔이 있는지 본다.
      if(a.length>8 && a.length<16 && g>=8){
        const {top,grey,w}=staves[ri];
        const linked=a.slice(1).map((p,j)=>{
          const x=Math.round((a[j].x+p.x)/2+g*.52);
          const scan=Array.from({length:Math.round(g*6)},(_,k)=>+(grey[(Math.round(top)-k)*w+x]<128));
          return runs(scan,1).filter(([l,r])=>r-l+1>=.3*g).length>=2;
        });
        const groups=runs(linked.map(Number),1);
        if(groups.length && groups.every(([l,r])=>r-l===2) && groups[0][0]===0){
          let k=0;
          for(let j=0;j<a.length;j++){
            grid.push(k);
            k+=linked[j] || (linked[j-1] && k%4===3)?1:2;
          }
        }
      }
      // 앞에 긴 쉼표가 있고 끝 네 타격이 두 줄 빔으로 묶이면 마지막 박부터 거꾸로 센다.
      // 직전의 독립된 16분음표는 짧은 간격과 기둥 옆 꼬리를 모두 확인한다.
      if((a.length===4||a.length===5)&&g>=8&&a[0].x-bars[i]>(bars[i+1]-bars[i])*.48){
        const {top,grey,w}=staves[ri],tail=a.slice(-4);
        const step=(tail[3].x-tail[0].x)/3;
        const pairs=tail.slice(1).map((p,j)=>{
          const x=Math.round((tail[j].x+p.x)/2+g*.52);
          const scan=Array.from({length:Math.round(g*5)},(_,k)=>+(grey[(Math.round(top)-k)*w+x]<178));
          return runs(scan,1).filter(([l,r])=>r-l+1>=.23*g);
        });
        const linked=pairs.every(bs=>bs.length===2&&bs.every(([l],j)=>Math.abs(l-pairs[0][j][0])<.4*g));
        const even=tail.slice(1).every((p,j)=>Math.abs(p.x-tail[j].x-step)<.32*step);
        if(linked&&even&&bars[i+1]-tail[3].x<step*1.9){
          if(a.length===4)grid.splice(0,grid.length,12,13,14,15);
          else if(tail[0].x-a[0].x<step*1.95){
            const hasFlag=[.72,.78,.84,.90,.96].some(d=>{
              const x=Math.round(a[0].x+g*d);
              const flag=Array.from({length:Math.round(g*2)},(_,k)=>+(grey[(Math.round(top)-k)*w+x]<180));
              return runs(flag,1).filter(([l,r])=>r-l+1>=.11*g).length>=2;
            });
            if(hasFlag)
              grid.splice(0,grid.length,11,12,13,14,15);
          }
        }
      }
      // 마지막 두 기둥 사이에 이중 빔이 있으면 마디 끝 여백을 간격으로 오인하지 않는다.
      if(a.length>8&&a.length<16&&g>=8&&!grid.length){
        const {top,grey,w}=staves[ri],last=a.length-1;
        const x=Math.round((a[last-1].x+a[last].x)*.5+g*.54);
        const ink=Array.from({length:Math.round(g*5)},(_,k)=>+(grey[(Math.round(top)-k)*w+x]<160));
        const beams=runs(ink,1).filter(([l,r])=>r-l+1>=.26*g);
        if(beams.length===2&&beams[0][0]>g&&beams[1][0]-beams[0][0]<g){
          const intervals=a.slice(1).map((p,j)=>({j,d:p.x-a[j].x}));
          short.clear();short.add(last);short.add(last-1);
          for(const {j} of intervals.sort((a,b)=>a.d-b.d)){
            if(short.size>=2*a.length+lead-16)break;
            short.add(j);
          }
        }
      }
      const aligned=grid.length>0 && grid.every((v,j)=>v<16 && (!j||v>grid[j-1]));
      let pos=lead;
      const sure=owns[ri]?.[i]?.good?owns[ri][i]:null;
      if(sure){
        sure.slots.forEach((v,k)=>slots[k].push(...v));(m.own??=[])[m.bars.length]=true;
        for(const k of ['ghost','grace'])if(sure[k].length)(m[k]??=[])[m.bars.length]=sure[k];
        if(sure.rest)(m.rests??=[])[m.bars.length]=true;
      }else a.forEach((p,j)=>{
        if(a.length<8 && j>0 && p.x-a[j-1].x>1.62*dx)pos+=2*(Math.round((p.x-a[j-1].x)/dx)-1);
        pos=clamp(pos,0,Math.max(0,16-(a.length-j)*(short.size?1:2)));
        if(aligned)pos=grid[j];
        const slot=slots[pos];
        // 단독 스네어와 크래시의 기둥을 가로지르는 굵은 사선 한 획. 기둥 하나의 잉크 폭과 구별한다.
        if(p.ids.length===1&&[38,49].includes(p.ids[0])&&g>=9){
          const {grey,top,w}=staves[ri],crash=p.ids[0]===49;
          let ink=0;
          for(let j=-5;j<=5;j++)for(let z=0;z<=12;z++)
            if(grey[Math.round(top+g*((crash?-2:.26)+j*.06))*w+Math.round(p.x+g*z*.1)]<175)ink++;
          if(ink>=(crash?58:72)&&(!p.ghost||a[0]!==p||p.x-bars[i]<(bars[i+1]-bars[i])*.48))
            ((m.rolls??=[])[m.bars.length]??=[]).push(pos);
        }
        if(accents?.has(p))((m.accents??=[])[m.bars.length]??=[]).push(pos);
        if(sticking?.get(p))((m.sticking??=[])[m.bars.length]??={})[pos]=sticking.get(p);
        if(p.triangle&&p.ids.includes(51))((m.rideTriangles??=[])[m.bars.length]??=[]).push(pos);
        if(p.close)((m.closeCrash??=[])[m.bars.length]??=[]).push(pos);
        if(p.grace)((m.grace??=[])[m.bars.length]??=[]).push(pos);
        if(p.ghost)((m.ghost??=[])[m.bars.length]??=[]).push(pos);
        for(const id of p.ids)if(!slot.includes(id))slot.push(id);
        pos+=short.has(j)?1:2;
      });
      if(!checking && typeof document!=='undefined'){
        const c=document.createElement('canvas'),x=Math.floor(bars[i]);
        c.width=Math.ceil(bars[i+1])-x+1;c.height=box.h;
        const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
        for(let j=0;j<c.height;j++){
          const start=((box.y+j)*frame.w+x)*4;
          im.data.set(frame.data.subarray(start,start+c.width*4),j*c.width*4);
        }
        const cWidth=c.width,cHeight=c.height;
        (m.pixels??=[]).push(digest(im.data).then(hash=>hash?cWidth+'x'+cHeight+':'+hash:''));
        ctx.putImageData(im,0,0);m.preview.push(c.toDataURL('image/jpeg',.93));c.width=c.height=1;
      }
      if(!checking&&!sure&&g<9&&slots.some(s=>s.some(id=>[38,42,46,49,51].includes(id))))
        (m.limited??=[])[m.bars.length]=true;
      if(!sure&&!a.length&&wholeRest(staves[ri],bars[i],bars[i+1]))(m.rests??=[])[m.bars.length]=true;
      (m.edges??=[]).push([bars[i]/frame.w,bars[i+1]/frame.w]);
      m.bars.push(slots);
    });
  }
}
const prefix='SOOHO_DRUM_V1 ';
// 드럼 기호의 좌표·소리·기법은 원래 악기 그대로 유지하고 일반 X와 굵은 X만 같은 선으로 그린다.
function lowerRests(r,bar){
  if(!bar.staff.isPercussion) return r;
  // 각 성부의 빔을 수평으로 맞춘다. 가장 바깥 높이를 쓰고 기존 여백·쉼표 충돌 계산은 유지한다.
  const init=r.initializeBeamDrawingInfo;
  if(init&&!r.__soohoFlatBeams){
    r.__soohoFlatBeams=true;
    r.initializeBeamDrawingInfo=function(h,direction){
      const info=init.apply(this,arguments);
      if(h.beats.length>1&&Number.isFinite(info.startY)&&Number.isFinite(info.endY)){
        const y=direction===0?Math.min(info.startY,info.endY):Math.max(info.startY,info.endY);
        info.startY=info.endY=y;
      }
      return info;
    };
    // Keep neighbouring drum beams and their open-hat rings on the same line.
    // Resolve note and rest clearance for every group before the first stem is painted.
    const ensure=r.ensureBeamDrawingInfo;
    if(ensure)r.ensureBeamDrawingInfo=function(h,direction){
      if(h.drawingInfos.has(direction))return;
      ensure.call(this,h,direction);
      if(direction!==0||h.beats.length<2||h.graceType||h.isRestBeamHelper)return;
      const groups=this.helpers.beamHelpers[h.beats[0].voice.index]||[];
      const infos=[];
      for(const g of groups){
        if(g.beats.length<2||g.graceType||g.isRestBeamHelper||this.getBeamDirection(g)!==direction)continue;
        ensure.call(this,g,direction);
        const d=g.drawingInfos.get(direction);
        if(d&&Number.isFinite(d.startY))infos.push(d);
      }
      if(infos.length<2)return;
      const y=Math.min(...infos.map(d=>d.startY));
      if(infos.some(d=>d.startY-y>this.getLineHeight(1)*1.5))return;
      for(const d of infos)d.startY=d.endY=y;
    };
  }
  if(!bar.isMultiVoice) return r;
  const c=r.collisionHelper, base=c?.applyRestCollisionOffset;
  if(!base) return r;
  c.applyRestCollisionOffset=function(beat,y,step) {
    if(beat.voice.index!==1 || !beat.isRest || !(step>0))
      return base.apply(this,arguments);
    const slots=this.reservedLayoutAreasByDisplayTime.get(beat.displayStart);
    const d=beat.duration;
    const up=d===1?0:d===2?1:d===4?3:d>=128?6:d>=32?4:2;
    const down=d===1?1:d===2?0:d===4?3:d===8?2:d>=256?8:d>=64?6:4;
    const line=2*step;
    const low=r.getScoreY(2*(bar.staff.standardNotationLineCount-1))-(d===1?line:0);
    const minY=slots ? Math.max(low,slots.bottomY+(up+.5)*step) : low;
    const dy=Math.max(0,Math.ceil((minY-y)/line-.001))*line;
    this.reserveBeatSlot(beat,y+dy-up*step,y+dy+down*step);
    return dy;
  };
  return r;
}
// 드럼 X와 덧줄은 동일한 중심과 폭을 사용한다.
function crossGeometry(metrics,x,scale,center){
  const u=metrics.musicFontSize*scale/36;
  return {u,mid:center?x:x+5.4*u,w:4.9*u,h:4*u};
}
// 위 첫 덧줄을 가로지르는 심벌 X만 진하게. 오선과 기호 자체는 원래 설정을 유지한다.
function cymbalLedger(renderer,a){
  const create=renderer.createBeatGlyphs,F=a.model.MusicFontSymbol,black=new a.model.Color(0,0,0,255);
  if(!create||!renderer.getBeatContainer)return;
  // 실제 그리기 시점의 마디 폭을 쓴다. 파트마다 다른 박 정렬과 재생 위치는 유지한다.
  // Keep the drum hand markings under the staff, independent of the TAB lyric position.
  const layout=renderer.doLayout;
  if(layout && renderer.bar.voices.some(v=>v.beats.some(b=>isSticking(b.lyrics)))){
    renderer.doLayout=function(){
      const lyric=b=>b.effect.notationElement===a.NotationElement.EffectLyrics;
      const bands=this.topEffects.infos.filter(lyric);
      if(bands.length){
        this.topEffects.infos=this.topEffects.infos.filter(b=>!lyric(b));
        this.bottomEffects.infos=[...this.bottomEffects.infos,...bands];
      }
      return layout.apply(this,arguments);
    };
  }
  const content=renderer.paintContent;
  let origin;
  renderer.paintContent=function(cx,cy,canvas){
    origin=cx+this.x;
    try{return content.apply(this,arguments);}finally{origin=undefined;}
  };
  renderer.createBeatGlyphs=function(){
    const result=create.apply(this,arguments);
    for(const v of this.bar.voices)for(const beat of v.beats){
      const on=this.getBeatContainer(beat)?.onNotes,rest=on?.restGlyph,heads=on?.noteHeads,top=heads?.minStepsNote;
      if(rest && beat.isRest && beat.duration===1 && !rest.__soohoWhole){
        const original=rest.paint;
        rest.__soohoWhole=true;
        rest.paint=function(cx,cy,canvas){
          if(!Number.isFinite(origin)||!(renderer.width>0))return original.apply(this,arguments);
          const mid=renderer.isFirstOfStaff ? (renderer.beatGlyphsStart+renderer.width)/2 : renderer.width/2;
          return original.call(this,origin+mid-this.x-this.width/2,cy,canvas);
        };
      }
      if(heads)drumCross(heads,a,beat);
      if(top?.steps!==-2 || heads.__soohoLedger)continue;
      if(top.glyph.symbol!==F.NoteheadHeavyX && top.glyph.symbol!==F.NoteheadXBlack)continue;
      const paint=heads.paint;
      heads.__soohoLedger=true;
      heads.paint=function(cx,cy,canvas){
        // 덧줄은 박 전체 폭이 아니라 실제 X의 좌우에 오선 간격의 18%씩만 남긴다.
        const g=top.glyph, r=this.renderer, rect=canvas.fillRect, own=Object.hasOwn(canvas,'fillRect');
        const x=cx+this.x+(this.noteGroup?.multiVoiceShiftX||0)+g.x;
        const y=cy+this.y+r.getLineY(-1),pad=r.getLineHeight(1)*.18*this.scale;
        const cross=crossGeometry(r.smuflMetrics,x,g.glyphScale,false);
        const mid=cross.mid;
        const half=cross.w+pad;
        if(!(g.width>0&&pad>0&&Number.isFinite(x)))return paint.apply(this,arguments);
        canvas.fillRect=function(left,topY,w,h){
          if(Math.abs(topY+h/2-y)>.01||w<=h)return rect.apply(this,arguments);
          const color=this.color, height=h*1.35;
          try{
            this.color=black;
            return rect.call(this,mid-half,y-height/2,half*2,height);
          }finally{this.color=color;}
        };
        try{return paint.apply(this,arguments);}
        finally{if(own)canvas.fillRect=rect;else delete canvas.fillRect;}
      };
    }
    return result;
  };
}
// 두 프로그램의 오선과 TAB이 같은 잉크와 선 두께를 쓰도록 렌더러에만 적용한다.
function inkStaffLines(target,a,enabled=()=>true){
  const paint=target?.paintStaffLines;
  if(!paint||Object.hasOwn(target,'__soohoStaffInk'))return;
  target.__soohoStaffInk=true;
  if(target.bar?.staff?.isPercussion)cymbalLedger(target,a);
  target.paintStaffLines=function(cx,cy,canvas){
    if(!enabled(this))return paint.apply(this,arguments);
    const res=canvas.settings.display.resources,color=res.staffLineColor,rect=canvas.fillRect;
    const own=Object.hasOwn(canvas,'fillRect');
    try{
      res.staffLineColor=new a.model.Color(37,42,46,255);
      // 얇은 선이 두 픽셀에 반씩 걸리면 같은 잉크도 회색처럼 보인다.
      // 악보 배치는 유지하고 오선·TAB의 선 안에 온전한 픽셀 한 줄을 확보한다.
      const scale=(canvas.settings.display.scale||1)*(a.Environment?.highDpiFactor||1);
      canvas.fillRect=function(x,y,w,h){
        const thick=Math.max(1.15,h*1.18,1/scale);
        let top=y-(thick-h)/2;
        if(thick*scale<2){
          const row=Math.floor((y+h/2)*scale);
          top=clamp(top,(row+1)/scale-thick,row/scale);
        }
        return rect.call(this,x,top,w,thick);
      };
      return paint.apply(this,arguments);
    }finally{
      res.staffLineColor=color;
      if(own)canvas.fillRect=rect;else delete canvas.fillRect;
    }
  };
}
// 기타 TAB 셋잇단음표는 실제 기둥 사이에만 그린다. 원래 alphaTab은
// 첫 음의 왼쪽에서 마지막 음 뒤 여백까지 괄호를 그린다.
// SVG·Canvas 공통 그리기에서만 동작하며 음 길이와 다른 박자표는 변경하지 않는다.
function tabStemGeometry(a,canvas,x,w){
  const scale=(canvas.settings.display.scale||1)*(a.Environment?.highDpiFactor||1);
  const px=Math.max(1,Math.round(w*scale));
  return {x:Math.round((x+w/2)*scale-px/2)/scale,w:px/scale};
}
function tabStemCenter(a,canvas,center,w){
  const r=tabStemGeometry(a,canvas,center-w/2,w);
  return r.x+r.w/2;
}
// 음표 앞의 샵과 제자리표는 실제 글리프 높이를 기준으로 맞춘다. 조표와 코드의 #은 그대로 둔다.
function compactScoreMarks(r,a){
  const content=r.paintContent,register=r.registerTie;
  r.paintContent=function(cx,cy,canvas){
    const undo=[];
    try{
      for(const v of this.bar.voices)for(const beat of v.beats){
        const acc=this.getBeatContainer(beat)?.preNotes?.accidentals;
        if(!acc?.width)continue;
        const paint=acc.paint,own=Object.hasOwn(acc,'paint');
        acc.paint=function(x,y,c){
          const fill=c.fillMusicFontSymbol,local=Object.hasOwn(c,'fillMusicFontSymbol');
          c.fillMusicFontSymbol=function(px,py,scale,sym,center){
            const F=a.model.MusicFontSymbol;
            if(sym!==F.AccidentalSharp&&sym!==F.AccidentalNatural)return fill.apply(this,arguments);
            const metrics=r.smuflMetrics,sharp=metrics.glyphHeights.get(F.AccidentalSharp)||22;
            const ratio=.53*sharp/(metrics.glyphHeights.get(sym)||sharp);
            const width=metrics.glyphWidths.get(sym)*scale;
            if(!center && beat.notes.length===1 && !beat.graceType){
              const head=metrics.glyphWidths.get(F.NoteheadBlack)||11;
              const right=cx+r.x+r.getNoteX(beat.notes[0],1)-head*.5-1.3;
              if(Number.isFinite(right))px=right-width*ratio;
            }else if(!center)px+=width*(1-ratio)*.5;
            return fill.call(this,px,py,scale*ratio,sym,center);
          };
          try{return paint.apply(this,arguments);}
          finally{if(local)c.fillMusicFontSymbol=fill;else delete c.fillMusicFontSymbol;}
        };
        undo.push(()=>{if(own)acc.paint=paint;else delete acc.paint;});
      }
      return content.apply(this,arguments);
    }finally{for(const restore of undo)restore();}
  };
  // 서로 다른 줄이나 마디를 잇는 슬러, 붙임줄과 슬라이드는 원래 조판을 사용한다.
  r.registerTie=function(t){
    const result=register.apply(this,arguments);
    if(!t.startNote?.isHammerPullOrigin || !t.getSlurLabels)return result;
    const paint=t.paint;
    t.paint=function(cx,cy,c){
      const seg=this.startNote.effectSlur?.segments;
      if(!this._shouldPaint || !seg?.length || this._resolvedLabelCount!==seg.length ||
         !seg.every(s=>s.fromNote.isHammerPullOrigin && s.fromNote.hammerPullDestination===s.toNote &&
           s.fromNote.string===s.toNote.string && [s.fromNote,s.toNote].every(n=>
             n.beat.voice.bar===r.bar && n.beat.notes.length===1 && !n.beat.graceType)))
        return paint.apply(this,arguments);
      const dir=this.tieDirection===1?1:-1,g=r.smuflMetrics.oneStaffSpace;
      const point=n=>[cx+r.x+r.getNoteX(n,1),cy+r.y+r.getNoteY(n,dir>0?3:1)+dir*g*.21];
      const arcs=seg.map(s=>[point(s.fromNote),point(s.toNote)]);
      if(!arcs.every(([[x,y],[u,v]])=>u-x>=g && Number.isFinite(y+v)))return paint.apply(this,arguments);
      const {textAlign,textBaseline,font}=c;
      try{
        c.textAlign=1;c.textBaseline=0; // alphaTab TextAlign.Center, TextBaseline.Top
        for(const [i,[[x,y],[u,v]]] of arcs.entries()){
          const label=this._resolvedLabels[i],mid=(x+u)/2;
          const bend=(dir>0?Math.max(y,v):Math.min(y,v))+dir*g*.76;
          c.beginPath();c.moveTo(x+.5,y);
          c.quadraticCurveTo(mid,bend,u-.5,v);
          c.quadraticCurveTo(mid,bend+dir*g*.24,x+.5,y);
          c.closePath();c.fill();
          c.font=r.resources.getFontForNotationElement(label.element);
          const edge=(y+v)*.25+bend*.5+dir*g*.35;
          const outside=dir>0?Math.max(edge,cy+r.y+r.getLineY(4)+g*.35):Math.min(edge,cy+r.y+r.getLineY(0)-g*.35);
          c.fillText(label.text,mid,outside-(dir<0?c.font.size:0));
        }
      }finally{c.font=font;c.textAlign=textAlign;c.textBaseline=textBaseline;}
    };
    return result;
  };
}
function installTabTuplets(a){
  const three=a.model.MusicFontSymbol.Tuplet3, ratio=.70;
  for(const f of a.Environment.defaultRenderers){
    const score=f.staffId==='score';
    if((!score&&f.staffId!=='tab')||f.__soohoTabTriplets)continue;
    const create=f.create;
    f.create=function(){
      const r=create.apply(this,arguments),paint=r.paintTuplets,stem=r.paintBeamingStem;
      if(score)compactScoreMarks(r,a);
      // 마지막 폭 조정 뒤 같은 길이의 3연음만 정렬한다. 숫자와 기둥을 함께 옮긴다.
      const layout=r.scaleToWidth,beam=r.paintBar;
      if(!score&&layout)r.scaleToWidth=function(){
        const result=layout.apply(this,arguments);
        for(const v of this.bar.voices)for(const first of v.beats){
          const beats=first.tupletGroup?.beats;
          if(first.tupletNumerator!==3||first.tupletDenominator!==2||beats?.length!==3||beats[0]!==first)continue;
          if(!beats.every(b=>b.voice===v&&!b.isRest&&!b.graceType&&b.duration===first.duration&&b.dots===first.dots))continue;
          const [left,mid,right]=beats.map(b=>this.getBeatX(b,3));
          const g=this.getBeatContainer(beats[1]),dx=(left+right)/2-mid;
          if(g&&left<mid&&mid<right&&Math.abs(dx)>.001)g.x+=dx;
        }
        return result;
      };
      // 16분음표 두 줄 빔은 바깥 폭을 유지하고 안쪽 여백을 늘린다.
      if(!score&&beam)r.paintBar=function(cx,cy,canvas,h){
        if(h.graceType||h.shortestDuration!==16)return beam.apply(this,arguments);
        const th=this.beamThickness, gap=this.beamSpacing;
        Object.defineProperties(this,{
          beamThickness:{value:th*.8,configurable:true},
          beamSpacing:{value:gap+th*.4,configurable:true}
        });
        try{return beam.apply(this,arguments);}
        finally{delete this.beamThickness;delete this.beamSpacing;}
      };
      // 같은 너비라도 세로선이 화면의 두 열에 반씩 걸리면 다르게 보인다.
      // 각 일반 기둥을 같은 물리 픽셀 너비로 맞추고 중심은 반 픽셀 이내에서 보존한다.
      if(!score&&stem)r.paintBeamingStem=function(beat,cy,x,top,bottom,canvas){
        if(beat?.graceType)return stem.apply(this,arguments);
        const rect=canvas.fillRect,own=Object.hasOwn(canvas,'fillRect'),th=this.smuflMetrics.stemThickness;
        canvas.fillRect=function(rx,ry,w,h){
          if(h>0&&Math.abs(w-th)<.001){
            const aligned=tabStemGeometry(a,canvas,rx,w);
            rx=aligned.x;w=aligned.w;
          }
          return rect.call(this,rx,ry,w,h);
        };
        try{return stem.apply(this,arguments);}
        finally{if(own)canvas.fillRect=rect;else delete canvas.fillRect;}
      };
      if(!paint)return r;
      r.paintTuplets=function(cx,cy,canvas){
        if(!this.bar.voices.some(v=>v.beats.some(b=>b.tupletNumerator===3&&b.tupletDenominator===2)))return paint.apply(this,arguments);
        const getX=this.getBeatX,fill=canvas.fillMusicFontSymbols;
        const widths=this.resources.engravingSettings.glyphWidths,getWidth=widths.get;
        const ownX=Object.hasOwn(this,'getBeatX'),ownFill=Object.hasOwn(canvas,'fillMusicFontSymbols'),ownWidth=Object.hasOwn(widths,'get');
        // BeatXPosition: OnNotes=1, MiddleNotes=2, Stem=3, PostNotes=4.
        // 실제 기둥이 없는 쉼표는 박의 중심을 사용한다.
        let compact=false;
        // 3:2 괄호 획만 65%로 그린다. 같은 마디의 다른 잇단음표에는 원래 굵기를 쓴다.
        const stroke=canvas.stroke,ownStroke=Object.hasOwn(canvas,'stroke');
        canvas.stroke=function(){
          if(!compact)return stroke.apply(this,arguments);
          const w=this.lineWidth;
          try{this.lineWidth=w*.65;return stroke.apply(this,arguments);}
          finally{this.lineWidth=w;}
        };
        this.getBeatX=function(beat,pos){
          const original=getX.apply(this,arguments);
          if(pos!==1&&pos!==4)return original;
          compact=beat?.tupletNumerator===3&&beat.tupletDenominator===2;
          if(!compact)return original;
          const anchor=getX.call(this,beat,beat.isRest?2:3);
          return Number.isFinite(anchor)?anchor:original;
        };
        // 기호 크기뿐 아니라 숫자 양쪽의 빈 공간도 비례해 줄인다.
        widths.get=function(sym){const w=getWidth.call(this,sym);return compact&&sym===three?w*ratio:w;};
        const shift=this.tupletSize*.5*(1-ratio);
        canvas.fillMusicFontSymbols=function(x,y,scale,symbols,center){
          return symbols?.length===1&&symbols[0]===three
            ?fill.call(this,x,y-shift,scale*ratio,symbols,center)
            :fill.apply(this,arguments);
        };
        try{return paint.apply(this,arguments);}
        finally{
          if(ownStroke)canvas.stroke=stroke;else delete canvas.stroke;
          if(ownX)this.getBeatX=getX;else delete this.getBeatX;
          if(ownFill)canvas.fillMusicFontSymbols=fill;else delete canvas.fillMusicFontSymbols;
          if(ownWidth)widths.get=getWidth;else delete widths.get;
        }
      };
      return r;
    };
    f.__soohoTabTriplets=true;
  }
}
// 7번 오선도 1번과 같은 위치에 아래 성부의 쉼표를 배치한다.
function installRests(a){
  for(const f of a.Environment.defaultRenderers){
    if(f.staffId!=='score'||f.__soohoRests)continue;
    const create=f.create;
    f.create=function(renderer,bar){const r=lowerRests(create.apply(this,arguments),bar);if(bar.staff.isPercussion)inkStaffLines(r,a);return r;};
    f.__soohoRests=true;
  }
}
// 드럼 머리를 그리는 구간만 바꾼다. 기타의 뮤트 X와 보컬은 영향받지 않는다.
function drumCross(heads,a,beat){
  if(heads.__soohoCross)return;
  const F=a.model.MusicFontSymbol,paint=heads.paint,r=heads.renderer;
  const ids=beat.notes.map(drumArt),open=ids.includes(46),half=ids.includes(92);
  const close=closeMarks.has(beat),markColor=a.model.Color.fromJson('#00756D');
  heads.__soohoCross=true;
  // 열린 햇은 GP의 원 안 X를 분리해 빔 위에 원을 남긴다. 악기 번호와 소리는 유지한다.
  const gap=r.getLineHeight(1);
  const ringY=()=>{
    const h=r.helpers.getBeamingHelperForBeat(beat);
    // BeamDirection.Up = 0, BeatXPosition.Stem = 3. 같은 묶음의 더 높은 X도 고려한다.
    if(h?.beats.length>1 && r.getBeamDirection(h)===0)
      return r.calculateBeamY(h,r.getBeatX(beat,3))-gap*.95;
    return Math.min(heads.getHighestNoteY(0),r.getScoreY(-7))-gap;
  };
  const accent=heads.belowBeatEffects?.get('Accent')||heads.aboveBeatEffects?.get('Accent');
  if(accent){
    // Position the drum accent above the beam, clear of hand labels and open-hat marks.
    accent.paint=function(cx,cy,canvas){
      const y=cy-heads.y+ringY()-((open||close)?1.2:0)*gap;
      const color=canvas.color,lw=canvas.lineWidth;
      try{
        canvas.color=a.model.Color.fromJson('#000000');canvas.lineWidth=.18*gap;
        canvas.beginPath();canvas.moveTo(cx-.55*gap,y-.38*gap);canvas.lineTo(cx+.55*gap,y);
        canvas.lineTo(cx-.55*gap,y+.38*gap);canvas.stroke();
      }finally{canvas.color=color;canvas.lineWidth=lw;}
    };
  }
  if((open||close||accent) && heads.minStepsNote)
    r.registerBeatEffectOverflows(Math.min(heads.getHighestNoteY(0),r.getScoreY(-9))-gap*1.7,heads.minStepsNote.glyph.y);
  heads.paint=function(cx,cy,canvas){
    const symbol=canvas.fillMusicFontSymbol,own=Object.hasOwn(canvas,'fillMusicFontSymbol');
    const top=cy+this.y+r.getScoreY(0);
    canvas.fillMusicFontSymbol=function(x,y,scale,sym,center){
      const circle=open && [F.NoteheadCircleX,F.NoteheadCircleXHalf,F.NoteheadCircleXWhole].includes(sym);
      const enclosed=half && sym===F.NoteheadCircleSlash;
      if(!circle && !enclosed && sym!==F.NoteheadXBlack && sym!==F.NoteheadHeavyX)
        return symbol.apply(this,arguments);
      const special=circle||enclosed;
      const pos=special&&!center?x+(r.smuflMetrics.glyphWidths.get(sym)||0)*scale/2:x;
      const {u,mid,w,h}=crossGeometry(r.smuflMetrics,pos,scale,center||special);
      const old=this.lineWidth,color=this.color;
      try{
        const steps=Math.round((y-top)*2/gap);
        const shut=close && sym===F.NoteheadXBlack && steps===-1;
        if(special||shut||steps===-1&&ids.includes(42)&&sym===F.NoteheadXBlack)
          this.color=a.model.Color.fromJson('#000000');
        this.lineWidth=1.85*u;
        this.beginPath();
        this.moveTo(mid-w,y-h);this.lineTo(mid+w,y+h);
        this.moveTo(mid-w,y+h);this.lineTo(mid+w,y-h);
        this.stroke();
        if(enclosed||ids.includes(49)&&steps===-2){
          this.lineWidth=1.45*u;
          this.strokeCircle(mid,y,Math.hypot(w,h)*.93);
        }else if(circle||shut){
          this.color=markColor;
          this.lineWidth=1.65*u;
          const ry=cy+ringY(),radius=.37*gap;
          if(circle)this.strokeCircle(mid,ry,radius);
          else {
            this.beginPath();
            this.moveTo(mid-radius,ry);this.lineTo(mid+radius,ry);
            this.moveTo(mid,ry-radius);this.lineTo(mid,ry+radius);
            this.stroke();
          }
        }
      }finally{this.lineWidth=old;this.color=color;}
    };
    try{return paint.apply(this,arguments);}
    finally{if(own)canvas.fillMusicFontSymbol=symbol;else delete canvas.fillMusicFontSymbol;}
  };
}
function drumArt(n){
  return n.beat.voice.bar.staff.track.percussionArticulations?.[n.percussionArticulation]?.id??n.percussionArticulation;
}
const closeMarks=new WeakSet();
const hatIds=[42,46,92,142];
const cymbalInk='#A45607';
// 반열림은 GP 기법 92, 소리는 GP 악기표에 정해진 대로 46이다.
const drumInk={35:'#255BBD',36:'#255BBD',38:'#C33E31',40:'#C33E31',
  50:'#07552E',48:'#9ACA24',47:'#9ACA24',45:'#14BE64',43:'#14BE64',41:'#14BE64',
  42:'#000000',44:'#000000',46:'#000000',92:'#000000',142:'#000000',
  49:cymbalInk,51:cymbalInk,52:cymbalInk,53:cymbalInk,55:cymbalInk,57:cymbalInk,59:cymbalInk};
function explicitClosings(score){
  try{
    if(score.instructions?.startsWith(prefix)){
      const data=JSON.parse(score.instructions.slice(prefix.length));
      if(Array.isArray(data.closeHats))return new Set(data.closeHats);
    }
  }catch(e){/* 외부 파일의 지시문은 보존한다. */}
  return new Set();
}
function notation(score,a,render=true){
  if(!score?.tracks.some(t=>t.staves.some(s=>s.isPercussion)))return;
  const M=a.model,B=M.BeatBeamingMode,blue=M.Color.fromJson(drumInk[36]),red=M.Color.fromJson(drumInk[38]);
  const closings=explicitClosings(score);
  const heads=render?new Map(Object.entries(drumInk).map(([id,color])=>[+id,M.Color.fromJson(color)])):null;
  const black=render?heads.get(42):null,brown=render?heads.get(49):null;
  for(const track of score.tracks)for(const staff of track.staves){
    if(!staff.isPercussion)continue;
    let wasOpen=false;
    const midi=n=>track.percussionArticulations?.[n.percussionArticulation]?.outputMidiNumber??n.percussionArticulation;
    const foot=n=>[35,36,44].includes(midi(n));
    const triangleRide=n=>midi(n)===51 && track.percussionArticulations?.[n.percussionArticulation]?.noteHeadDefault===M.MusicFontSymbol.NoteheadTriangleUpBlack;
    for(const bar of staff.bars)for(const v of bar.voices){
      const beats=v.beats,mb=bar.masterBar;
      // 4/4와 2/2의 반 마디 단위. 중간 쉼표나 셋잇단음표, 16분음표는 건드리지 않는다.
      if((mb.timeSignatureDenominator===4&&mb.timeSignatureNumerator%2===0)||
         (mb.timeSignatureDenominator===2&&mb.timeSignatureNumerator===2)){
        for(let i=0;i+3<beats.length;i++){
          const start=beats[i].displayStart;
          if(start%1920!==0)continue;
          const group=beats.slice(i,i+4);
          if(!group.every((b,j)=>b.duration===8&&!b.isRest&&!b.dots&&!b.hasTuplet&&!b.graceType&&b.displayStart===start+j*480))continue;
          group.forEach((b,j)=>b.beamingMode=j<3?B.ForceMergeWithNext:B.ForceSplitToNext);
          i+=3;
        }
      }
      if(!render)continue;
      // 한 성부에 손과 발이 섞인 GP는 높은 심벌 때문에 빔이 아래로 뒤집힌다.
      // 직접 지정한 방향과 반전은 보존하고, 발만 있는 성부는 아래로 둔다.
      if(v.index===0&&!bar.isMultiVoice){
        const dir=beats.some(b=>b.notes.some(n=>!foot(n)))?0:1; // alphaTab Up / Down
        for(const b of beats)if(!b.isRest&&b.preferredBeamDirection==null&&!b.invertBeamDirection)
          b.preferredBeamDirection=dir;
      }
      const solo=bar.voices.length===1;
      const ink=v.index%2===1||solo&&beats.some(b=>b.notes.length)&&beats.every(b=>b.notes.every(foot))?blue:red;
      (v.style??=new M.VoiceStyle()).colors.set(M.VoiceSubElement.Glyphs,ink);
      for(const b of beats){
        const style=b.style??=new M.BeatStyle();
        const top=b.notes.find(n=>hatIds.includes(drumArt(n)))||b.notes.find(n=>drumInk[midi(n)]===cymbalInk)||b.notes[0];
        const stem=top?(triangleRide(top)?black:hatIds.includes(drumArt(top))?brown:heads.get(midi(top))??ink):ink;
        for(const k of ['Stem','Flags','Beams','Tuplet','Rests'])style.colors.set(M.BeatSubElement['StandardNotation'+k],k==='Rests'?ink:stem);
        // 위쪽 성부의 가로선(빔)은 음마다 색이 달라지지 않게 모두 심벌 갈색으로 (2026-12-19 수호: 「위의 가로선은 모두다 갈색으로 통일해」). 기둥·머리 색은 그대로
        if(ink!==blue)style.colors.set(M.BeatSubElement.StandardNotationBeams,brown);
        if(b.isRest && b.duration===1)style.colors.set(M.BeatSubElement.StandardNotationRests,black);
        closeMarks.delete(b);
        for(const n of b.notes){
          const id=drumArt(n),out=midi(n);
          if(id===42 && b.text!=='+' && ((wasOpen&&bar.isMultiVoice)||closings.has(bar.index*16+b.displayStart/240)))closeMarks.add(b);
          if(hatIds.includes(id)||id===44)wasOpen=id===46||id===92;
          (n.style??=new M.NoteStyle()).colors.set(M.NoteSubElement.StandardNotationNoteHead,triangleRide(n)?black:heads.get(out)??(foot(n)?blue:ink));
        }
      }
    }
  }
}
function toGP(m,a){
  if(!m.bars.some(b=>b.some(s=>s.length)))throw Error('입력한 드럼 타격이 없어요.');
  // 기존 분리 입력과 새 단일 성부 캡처를 구별한다.
  const settings=new a.Settings(),foot=id=>id===36||id===35||id===44;
  const hands=m.bars.some(b=>b.some(s=>s.some(id=>!foot(id))));
  const feet=m.bars.some(b=>b.some(s=>s.some(foot)));
  const voices=m.shared?[null]:hands&&feet?[false,true]:[feet];
  const refs=voices.map(()=>[]);
  const tex=voices.map((lower,vi)=>m.bars.map(bar=>{
    const slots=lower===null?bar:bar.map(ids=>ids.filter(id=>foot(id)===lower));
    const beat=[],words=[];refs[vi].push(beat);
    for(let i=0;i<16;){
      if(m.shared&&slots.findIndex(s=>s.length)===11&&i<11){
        words.push(i===8?'r.8{d}':'r.4');beat.push([]);i+=i===8?3:4;continue;
      }
      // 16분 + 8분 + 16분에서 가운데 8분음표를 음표와 쉼표로 쪼개지 않는다.
      if(m.shared&&i%4===1&&slots[i-1].length&&slots[i].length&&!slots[i+1].length&&slots[i+2].length){
        words.push('r.8');beat.push(slots[i]);i+=2;continue;
      }
      let len=1;
      for(const k of [16,8,4,2])if((!slots[i].length||k<=4)&&i%k===0&&!slots.slice(i+1,i+k).some(s=>s.length)){len=k;break;}
      words.push('r.'+16/len);beat.push(slots[i]);i+=len;
    }
    return words.join(' ');
  }).join(' | ')).join('\n\\voice\n');
  const score=a.importer.ScoreLoader.loadAlphaTex('\\tempo '+clamp(Math.round(m.bpm)||120,30,300)+' .\n\\track "드럼"\n\\staff {score} \\instrument percussion\n'+(voices.length>1?'\\voice\n':'')+tex,settings);
  // GPIF의 InstrumentArticulation은 MIDI 번호가 아니라 해당 트랙 악기 목록의 순번이다.
  const empty=a.importer.ScoreLoader.loadAlphaTex('\\tempo 120 .\n\\track "Drum"\n\\staff {score} \\instrument percussion\nr.1',settings);
  const sample=new a.exporter.Gp7Exporter().export(empty,settings);
  const kit=a.importer.ScoreLoader.loadScoreFromBytes(sample,settings).tracks[0].percussionArticulations;
  const index=new Map(kit.map((v,i)=>[v.id,i]));
  const track=score.tracks[0];
  let triangleIndex=-1;
  const triangle=a.model.MusicFontSymbol.NoteheadTriangleUpBlack;
  if(m.rideTriangles?.some(row=>row?.length)){
    // An extra GP articulation keeps ordinary ride crosses intact on the same staff.
    const ride=kit[index.get(51)];
    const mark=Object.assign(Object.create(Object.getPrototypeOf(ride)),ride,{
      staffLine:-1,noteHeadDefault:triangle,noteHeadHalf:triangle,noteHeadWhole:triangle
    });
    triangleIndex=kit.push(mark)-1;
    track.percussionArticulations=kit;
  }
  if(m.shared){
    score.stylesheet.hideDynamics=true;
    track.percussionArticulations=kit;
    const ride=kit[index.get(51)],half=kit[index.get(92)],hat=kit[index.get(42)];
    ride.staffLine=-2;
    for(const name of ['noteHeadDefault','noteHeadHalf','noteHeadWhole'])half[name]=hat[name];
  }
  track.playbackInfo.primaryChannel=track.playbackInfo.secondaryChannel=9;
  track.playbackInfo.program=0;
  track.staves[0].showTablature=false;
  track.staves[0].showStandardNotation=true;
  for(const bar of track.staves[0].bars)bar.clef=a.model.Clef.Neutral;
  score.title=m.title;
  const closeHats=[];
  m.bars.forEach((bar,i)=>bar.forEach((slot,j)=>{if(slot.includes(142))closeHats.push(16*i+j);}));
  const reviewPending=!!(m.stopped||(m.shared||m.audit)&&partHold(m));
  if(m.starts.length||closeHats.length||reviewPending)score.instructions=prefix+JSON.stringify({starts:m.starts,duration:m.duration,closeHats,reviewPending});
  track.staves[0].bars.forEach((bar,i)=>bar.voices.forEach((v,vi)=>v.beats.forEach((bt,j)=>{
    const hand=m.sticking?.[i]?.[bt.displayStart/240];
    if(vi===0&&refs[vi][i][j].length&&/^[LR]$/.test(hand))bt.lyrics=[hand];
    for(const mark of refs[vi][i][j]){
      const id=mark===142?42:mark;
      if(!index.has(id))throw Error('드럼 악기 번호를 찾을 수 없어요.');
      const n=new a.model.Note();
      n.percussionArticulation=id===51&&m.rideTriangles?.[i]?.includes(bt.displayStart/240)?triangleIndex:index.get(id);
      if(vi===0 && !bt.notes.length && m.accents?.[i]?.includes(bt.displayStart/240))n.accentuated=a.model.AccentuationType.Normal;
      if(m.shared&&m.rolls?.[i]?.includes(bt.displayStart/240)){
        bt.tremoloPicking=new a.model.TremoloPickingEffect();bt.tremoloPicking.marks=1;
      }
      if(m.shared&&id===92&&m.bars[i].findIndex(s=>s.includes(92))===bt.displayStart/240&&
        (m.bars[i][0].includes(49)||!m.bars[i-1]?.some(s=>s.includes(92))))bt.text='HALF OPEN →';
      if(m.shared&&(mark===142||id===49&&m.closeCrash?.[i]?.includes(bt.displayStart/240)))bt.text='+';
      if(id===38&&m.ghost?.[i]?.includes(bt.displayStart/240))n.isGhost=true;
      bt.addNote(n);
    }
  })));
  // 악기 표본을 불러오면 alphaTab의 Beat ID가 초기화되므로 GPIF 참조가 겹치지 않게 한다.
  let nextBeat=0;
  for(const b of track.staves[0].bars)for(const v of b.voices)for(const bt of v.beats)nextBeat=Math.max(nextBeat,bt.id+1);
  // 장식음은 독립된 박자를 차지하지 않는다. 본음 앞에 GP 꾸밈음으로 넣는다.
  for(const [i,bar] of track.staves[0].bars.entries()){
    if(!m.grace?.[i]?.length)continue;
    const v=bar.voices[0];
    for(const bt of [...v.beats].reverse()){
      const k=bt.displayStart/240;
      if(!m.grace[i].includes(k)||!m.bars[i][k]?.includes(38))continue;
      const grace=new a.model.Beat(),n=new a.model.Note();
      grace.id=nextBeat++;grace.duration=16;grace.graceType=m.shared?a.model.GraceType.BeforeBeat:a.model.GraceType.OnBeat;
      n.percussionArticulation=index.get(38);grace.addNote(n);grace.voice=v;
      v.beats.splice(v.beats.indexOf(bt),0,grace);
    }
    v.beats.forEach((bt,j)=>bt.index=j);
  }
  score.finish(settings);
  notation(score,a,false);
  const bytes=new a.exporter.Gp7Exporter().export(score,settings);
  // 실제로 다시 읽은 악기의 출력 음과 박 위치가 다르면 잘못된 GP를 넘기지 않는다.
  const check=a.importer.ScoreLoader.loadScoreFromBytes(bytes,settings).tracks[0];
  if(!check.isPercussion||check.playbackInfo.primaryChannel!==9||check.staves[0].bars.length!==m.bars.length)
    throw Error('GP 드럼 트랙을 확인하지 못했어요.');
  const written=[];
  for(const [i,b] of check.staves[0].bars.entries()){
    const actual=Array.from({length:16},()=>[]),graces=[];
    if(m.shared && m.sticking?.[i])for(const bt of b.voices[0].beats){
      if(bt.graceType||!bt.notes.length)continue;
      const hand=m.sticking[i][bt.displayStart/240];
      if(hand && bt.lyrics?.[0]!==hand)throw Error((i+1)+'마디 L/R 표기를 확인하지 못했습니다.');
    }
    if(m.shared){
      const active=b.voices.filter(v=>v.beats.some(bt=>!bt.isEmpty));
      const beats=b.voices[0].beats.filter(bt=>!bt.graceType);
      if(active.length>1||beats.length!==refs[0][i].length||
        beats.some((bt,j)=>bt.notes.length!==refs[0][i][j].length))
        throw Error((i+1)+'마디의 동시 타격 또는 쉼표가 분리됐습니다.');
      if(m.bars[i].findIndex(s=>s.length)===11&&
        (beats[0].duration!==4||beats[1].duration!==4||beats[2].duration!==8||beats[2].dots!==1))
        throw Error((i+1)+'마디의 점쉼표를 확인하지 못했습니다.');
    }
    for(const v of b.voices)for(const bt of v.beats)for(const n of bt.notes){
      const art=check.percussionArticulations[n.percussionArticulation];
      if(bt.graceType&&art?.outputMidiNumber===38){graces.push(bt.displayStart/240);continue;}
      if(art?.outputMidiNumber===38&&!!n.isGhost!==!!m.ghost?.[i]?.includes(bt.displayStart/240))
        throw Error((i+1)+'마디 스네어 괄호를 저장하지 못했어요.');
      if(art?.id===92 && art.outputMidiNumber!==46)throw Error('반열림 하이햇 소리를 확인하지 못했어요.');
      if(art?.outputMidiNumber===51 && (art.noteHeadDefault===triangle)!==!!m.rideTriangles?.[i]?.includes(bt.displayStart/240))
        throw Error((i+1)+'마디 라이드 삼각형을 저장하지 못했어요.');
      actual[bt.displayStart/240].push(art?.id===92?92:art?.outputMidiNumber);
    }
    if(m.shared&&b.voices[0].beats.filter(bt=>bt.tremoloPicking?.marks===1).map(bt=>bt.displayStart/240).join()!==(m.rolls?.[i]||[]).join())
      throw Error((i+1)+'마디 트레몰로 기호를 저장하지 못했습니다.');
    if(graces.join()!==(m.grace?.[i]||[]).filter(k=>m.bars[i][k].includes(38)).join())
      throw Error((i+1)+'마디의 꾸밈음을 저장하지 못했어요.');
    if(b.clef!==a.model.Clef.Neutral || actual.some((ids,k)=>ids.sort().join()!==m.bars[i][k].map(id=>id===142?42:id).sort().join()))
      throw Error((i+1)+'마디의 드럼 기호나 소리가 바뀌어 저장하지 않았어요.');
    written.push(actual.map((slot,k)=>slot.map(id=>id===42&&m.bars[i][k].includes(142)?142:id)));
  }
  m.verification=compareReadings(m,written);
  m.verification.partReady=!partHold(m);
  m.verification.label+=' · GP 저장 검증 '+written.length+'/'+written.length+'마디';
  return bytes;
}
// Personal drum corrections. Only source hashes and confirmed slot changes stay on this device.
const drumLabels=[[36,'킥'],[38,'스네어'],[37,'림 클릭'],[42,'하이햇'],[92,'반열림'],[46,'열린 햇'],[142,'닫기 +'],[49,'크래시'],[51,'라이드'],[50,'높은 탐'],[48,'중간 탐'],[45,'낮은 탐']];
const cloneBar=b=>b.map(s=>s.slice());
const equalSlot=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
const equalBar=(a,b)=>a.every((s,j)=>equalSlot(s,b[j]));
const validSlot=s=>Array.isArray(s)&&s.length<=drumLabels.length&&new Set(s).size===s.length&&
  s.every(id=>drumLabels.some(([n])=>n===id))&&s.filter(id=>hatIds.includes(id)).length<=1;
async function digest(data){
  try{
    const buf=await root.crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
  }catch{return '';}
}
/* 드럼 학습 (2026-12-23 수호: 「드럼 학습 알고리즘도 손봐야지''」)
   악보마다 악기를 적는 줄이 다르다(예: 어떤 악보는 하이햇 자리에 라이드). 프로그램은 자리마다 악기를 하나로 정해 두어 그런 악보를 통째로 틀렸다.
   프로그램이 읽은 것과 AI가 판독한 답을 칸마다 견줘 「이 자리는 이 악기」를 배운다.
   - 한 곡 안: AI 대조에서 같은 바뀜이 여덟 번 이상, 열에 아홉 번 이상이면 그 곡 전체에 적용하고 다시 대조한다.
   - 다른 곡: AI 답이 서로 다른 두 곡에서 같게 나와야 쓴다. 반대로 나온 곡이 하나라도 있으면 쓰지 않는다.
   열기·닫기·반열림은 자리가 아니라 위의 표시로 정하므로 배우지 않는다. 곡 이름·그림은 남기지 않고 이 기기에만 저장한다. */
const learnKey='sooho.drum.learn.v1',signs=[42,46,92,142];
function slotEvidence(from,to,only=null){
  const seen={},sub={},miss={},extra={};
  const plus=(t,k)=>{t[k]=(t[k]||0)+1;};
  from.forEach((bar,i)=>{
    if(!to[i]||only&&!only.has(i))return;
    bar.forEach((s,k)=>{
      const a=to[i][k],lost=s.filter(id=>!a.includes(id)),found=a.filter(id=>!s.includes(id));
      for(const id of s)plus(seen,id);
      if(lost.length===1&&found.length===1)plus(sub,lost[0]+'>'+found[0]);
      else{for(const id of lost)plus(extra,id);for(const id of found)plus(miss,id);}
    });
  });
  return {seen,sub,miss,extra};
}
function swaps(e){
  const map={};
  for(const [key,n] of Object.entries(e.sub)){
    const [a,b]=key.split('>').map(Number);
    if(n>=8&&n>=.9*e.seen[a]&&!(signs.includes(a)&&signs.includes(b)))map[a]=b;
  }
  return map;
}
function drumLessons(){
  try{const v=JSON.parse(localStorage.getItem(learnKey)||'[]');return Array.isArray(v)?v.filter(r=>r&&r.e?.seen&&r.e.sub):[];}catch{return [];}
}
function learnedSwaps(songs=drumLessons()){
  const votes={},map={};
  for(const r of songs.filter(r=>r.by==='ai'&&r.id))for(const id of Object.keys(r.e.seen)){
    if(r.e.seen[id]<8)continue;
    const to=swaps(r.e)[id]??Number(id),v=(votes[id]??={});
    (v[to]??=new Set()).add(r.id);
  }
  for(const [id,v] of Object.entries(votes)){
    const [to,...other]=Object.keys(v);
    if(!other.length&&Number(to)!==Number(id)&&v[to].size>=2)map[id]=Number(to);
  }
  return map;
}
const swapBar=(bar,map)=>bar.map(s=>{
  const out=[];
  for(const id of s){const to=map[id]??id;if(!out.includes(to)&&!(signs.includes(to)&&out.some(x=>signs.includes(x))))out.push(to);}
  return out;
});
// m.raw 는 배운 것을 쓰기 전의 판독이다. 배운 결과를 다시 배우지 않도록 비교는 늘 raw 로 한다.
function applySwaps(m,map){
  const fresh=Object.fromEntries(Object.entries(map).filter(([k,v])=>m.swaps?.[k]!==v));
  if(!Object.keys(fresh).length)return false;
  m.raw??=m.bars.map(cloneBar);m.swaps={...m.swaps,...fresh};
  m.bars=m.bars.map(b=>swapBar(b,fresh));
  for(const a of m.audit||[]){if(a?.ref)a.ref=swapBar(a.ref,fresh);if(a?.original)a.original=swapBar(a.original,fresh);}
  return true;
}
const swapText=map=>Object.entries(map||{}).map(([a,b])=>[a,b].map(id=>drumLabels.find(x=>x[0]===Number(id))?.[1]||id).join(' 자리 → ')).join(', ');
async function learnDrums(m,answer,by,only=null){
  if(by!=='ai')return {};
  const e=slotEvidence(m.raw||m.bars,answer,only);
  if(!Object.values(e.seen).some(n=>n>=8))return {};
  const pixels=await Promise.all(m.pixels||[]);
  const id=(await digest(new TextEncoder().encode(JSON.stringify(pixels.length?pixels:m.raw||m.bars)))).slice(0,24);
  const old=drumLessons(),songs=old.filter(r=>r.id!==id||r.by!=='ai');
  songs.push({id,by,at:Date.now(),e});
  try{localStorage.setItem(learnKey,JSON.stringify(songs.slice(-80)));}catch(err){console.warn('드럼 학습 저장',err);}
  return swaps(e);
}
async function recall(m){
  if(m.memory)return m.memory;
  const original=m.bars.map((b,i)=>cloneBar(m.audit?.[i]?.original||b)), applied=new Set();
  const mem={original,applied,key:'',raw:null,data:{}};
  try{
    const hashes=await Promise.all(m.pixels||[]);
    if(!m.title?.trim()||!hashes.length||hashes.length!==original.length||hashes.some(x=>!x))return mem;
    const hash=await digest(new TextEncoder().encode(JSON.stringify([m.title.trim().normalize('NFC'),hashes])));
    if(!hash)return mem;
    const key='sooho.drum.confirmed.v1.'+hash;
    const raw=localStorage.getItem(key),data=JSON.parse(raw||'{}');
    if(!data||typeof data!=='object'||Array.isArray(data))return mem;
    Object.assign(mem,{key,raw,data});
    // 저장한 수동 편집은 보관만 하고 새 판독에 덮어쓰지 않는다.
  }catch{mem.key='';}
  finally{m.memory=mem;}
  return mem;
}
function remember(mem,bars,approved,remove){
  if(!approved.size&&!remove.size)return;
  if(!mem.key||localStorage.getItem(mem.key)!==mem.raw)throw Error('다른 창에서 기억이 바뀌었어요. 다시 열어 주세요.');
  const data={...mem.data};
  for(const i of remove)delete data[i];
  for(const i of approved){
    const edits=[];
    bars[i].forEach((after,k)=>{
      const before=mem.original[i][k];
      if(!equalSlot(before,after))edits.push({k,before,after});
    });
    if(edits.length)data[i]={confirmed:true,at:Date.now(),edits};
    else delete data[i];
  }
  if(Object.keys(data).length)localStorage.setItem(mem.key,JSON.stringify(data));
  else localStorage.removeItem(mem.key);
}
// Only the score crops and numeric slots go to the local subscription companion.
// 승인 대상은 악보 원본과 실제 GP를 다시 연 뒤의 내용이다. 교정하거나 재인식하면 승인을 무효화한다.
function proofKey(m){
  return JSON.stringify([m.bars,m.ghost,m.grace,m.closeCrash,m.rolls,m.accents,m.sticking,m.rideTriangles,m.shared,m.bpm]);
}
// only: [첫 마디, 끝 마디] 만 필요할 때. 앞뒤 한 마디까지만 그려 저사양 기기에서도 빠르다.
async function renderProof(m,a,bytes,only=null){
  if(!a)throw Error('악보 엔진을 불러오지 못했습니다.');
  const family='SoohoDrumProof';
  if(![...document.fonts].some(f=>f.family===family)){
    const font=new FontFace(family,'url('+(root.ASSETS?.bravura||'atfont/Bravura.woff2')+')');
    document.fonts.add(await font.load());
  }
  const cfg=new a.Settings();
  Object.assign(cfg.core,{useWorkers:false,enableLazyLoading:false,engine:'html5'});
  cfg.display.resources.smuflFontFamilyName=family;
  cfg.display.barsPerRow=3;
  if(only){cfg.display.startBar=Math.max(1,only[0]);cfg.display.barCount=only[1]-only[0]+(only[0]?3:2);}
  const score=a.importer.ScoreLoader.loadScoreFromBytes(bytes||toGP(m,a),cfg);
  if(!bytes)notation(score,a);
  const renderer=new a.rendering.ScoreRenderer(cfg),rows=[];
  renderer.width=1160;
  let error;
  renderer.error.on(e=>error=e);
  renderer.partialRenderFinished.on(e=>{if(e.renderResult?.width)rows.push(e);});
  try{
    renderer.renderScore(score,[0]);
    if(error)throw error;
    return score.masterBars.map((_,i)=>{
      if(only&&(i<only[0]||i>only[1]))return null;
      const b=renderer.boundsLookup.findMasterBarByIndex(i)?.realBounds;
      const r=b&&rows.find(e=>b.y+b.h/2>=e.y&&b.y+b.h/2<e.y+e.height);
      if(!r||b.w<=0||b.h<=0)throw Error((i+1)+'마디 GP 화면을 확인할 수 없습니다.');
      const c=document.createElement('canvas'),g=c.getContext('2d');
      c.width=Math.ceil(b.w)+6;c.height=Math.ceil(b.h);
      g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
      g.drawImage(r.renderResult,3+r.x-b.x,r.y-b.y,r.width,r.height);
      return c;
    });
  }finally{renderer.destroy();}
}
// 실패한 줄만 원본 픽셀에서 다시 읽는다. 이전에 통과한 마디는 결코 덮어쓰지 않는다.
async function recalibrate(m,failed,round,alive,progress,feedback){
  const rows=new Map();
  for(const i of failed){
    const item=m.sources?.[i];
    if(!item)continue;
    if(!rows.has(item.row))rows.set(item.row,[]);
    rows.get(item.row).push([i,item.index]);
  }
  let updated=0;
  for(const [row,targets] of rows){
    if(!alive())return;
    const frame=await createImageBitmap(await row.frame);
    const c=document.createElement('canvas');c.width=frame.width;c.height=frame.height;
    const ctx=c.getContext('2d');ctx.drawImage(frame,0,0);frame.close();
    const f={w:c.width,h:c.height,data:ctx.getImageData(0,0,c.width,c.height).data};
    c.width=c.height=1;
    // AI가 놓친 타격을 찾으면 약한 획을 살리고, 중복 판정은 가는 잡음을 줄인다.
    // 이전 배율을 그대로 순환하지 않도록 두 축의 간격을 다르게 잡는다.
    let delta=0;
    for(const [i] of targets)if(feedback.changes.has(i))
      delta+=feedback.proposed[i].flat().length-m.bars[i].flat().length;
    const scale=+(1+.38*((round*.61803398875)%1)).toFixed(4);
    const contrast=+(1+.24*Math.sin(round*2.4)-Math.sign(delta)*.14).toFixed(4);
    const alt=variant(f,scale,contrast);
    const trial=draft('',0),state={full:true};
    try{
      for(const step of passes(state,trial,alt,null)){
        if(!alive())return;
        progress((targets[0][0]+1)+'마디 포함 · 배율 '+scale+' · 대비 '+contrast+' · '+step);
        await painted();
      }
    }catch{continue;}
    if(trial.bars.length!==row.count)continue;
    const rawTrial=trial.bars.map(cloneBar);
    if(m.swaps)applySwaps(trial,m.swaps);
    for(const [i,j] of targets){
      const a=trial.audit[j];
      if(!a||a.conflict||a.valid!==14||a.agree!==14||m.audit[i]?.limited||
        !row.edges[j].every((x,k)=>Math.abs(x-trial.edges[j][k])<.012))continue;
      // 한 번 통과한 마디는 targets에 포함하지 않는다. AI의 제안은 픽셀 재판독 없이 쓰지 않는다.
      if(feedback.changes.has(i)&&!equalBar(feedback.proposed[i],trial.bars[j]))continue;
      m.bars[i]=cloneBar(trial.bars[j]);m.audit[i]=a;if(m.raw)m.raw[i]=rawTrial[j];
      for(const key of ['grace','ghost','closeCrash','rolls','accents','sticking','rideTriangles','rests'])(m[key]??=[])[i]=trial[key]?.[j];
      updated++;
    }
  }
  return updated;
}
// 제작 방식 창은 다른 악기와 같은 것(upload-proof.js)을 쓴다. 방식은 악보를 읽기 전에 먼저 고른다. 드럼에서 뜻이 다른 설명만 바꾼다.
const chooseMode=()=>(tray.seen=0,root.UploadProof.choosePart('드럼',{
  device:'AI를 쓰지 않습니다. 이 프로그램의 드럼 엔진이 여러 조건으로 읽고, 마디마다 원본과 넘겨 보며 확인합니다. PC 도우미와 구독이 없어도 됩니다.',
  fast:'AI가 프로그램이 읽은 초안을 원본과 보며 한 번 고칩니다. 다시 대조하지 않습니다. 끝나면 마디마다 원본과 넘겨 보며 확인한 뒤 붙입니다.',
  smart:'프로그램이 여러 조건으로 다시 읽고, 원본과 저장한 GP를 마디별로 대조합니다. 모든 마디가 일치하거나 중지할 때까지 되풀이하며 구독 사용량이 계속 소모됩니다.',
  step:'첫 마디부터 12마디씩 AI가 읽고 마디마다 원본과 대조합니다. 통과한 마디는 초록불이 켜지고 다시 손대지 않습니다. 틀린 마디만 다시 읽습니다. 끝나면 마디마다 넘겨 보며 확인한 뒤 붙입니다.'}));
/* AI에게 마디를 맡긴다. blind 면 프로그램 판독을 힌트로 주지 않는다. PC 도우미가 한 요청에 64마디까지 받으므로 나눠 보내고,
   답이 길어 끊긴 때만 받은 마디는 두고 나머지를 더 작게 나눈다. */
async function askDrums(m,ids,blind,panel,got,hold){
  const want=new Set(ids);
  for(const size of [64,32,16]){
    const skip=new Set(m.bars.map((_,i)=>i).filter(i=>!want.has(i)||got.has(i)));
    const r=await compareDrums(m,{once:blind,size,signal:panel.signal,current:panel.alive,progress:t=>panel.say(t),
      sending:list=>{panel.mark(list,'now');panel.waiting(true);},received:(i,bar)=>{panel.waiting(false);got.set(i,bar);panel.mark([i],bar?'read':'fix');}},{applied:skip});
    if(got.size)hold?.();
    if(!panel.alive())return;
    if(ids.every(i=>got.has(i)))return;
    if(size===16||/연결|로그인|구독|사용량|크레딧|사용할 수 없|변경됐|새 버전/.test(r.message))
      throw Error((r.message||'AI 답을 받지 못했습니다.')+' 다시 시도를 누르면 받은 마디 다음부터 이어 받습니다.');
  }
}
// 원본을 통째로 준 답을 타격표로 옮긴다. '?' 는 비워 두고 알린다.
async function onceDrums(m,options){
  const shelf=m.lineTimes&&root.UploadProof.keep;let store='',saved=null;   // 7번은 여기서, 1번은 파일로 이미 찾아봤다
  if(shelf)try{
    store=await shelf.key(await shelf.text(JSON.stringify(m.pages)),'드럼 쪽','once');saved=await shelf.get(store);
    if(!Array.isArray(saved?.reply?.bars))saved=null;
    if(saved){const go=await shelf.ask('드럼 '+saved.reply.bars.length+'마디',{mode:'once',at:saved.at},'once');if(go!=='use'&&go!=='new')return false;if(go==='new')saved=null;}
  }catch(e){console.warn('받아 둔 드럼 악보',e);saved=null;}
  let reply=saved?.reply||null;
  const panel=root.UploadProof.partRun('드럼','once',m.pages.length,options.current,'쪽');
  return panel.run(async()=>{
    const send=async(body,session)=>{
      let r;try{r=await SoohoAstra.fetch(session?'score-review':'status',{method:'POST',headers:{'Content-Type':'application/json','X-Sooho-Drum':session||'connect'},redirect:'error',credentials:'omit',cache:'no-store',
        body:JSON.stringify(body),signal:AbortSignal.any([panel.signal,AbortSignal.timeout(session?1230000:35000)])});}
      catch(e){if(panel.signal.aborted)throw e;throw Error('PC 도우미에 연결하지 못했습니다 · 도우미가 켜져 있는지와 브라우저의 로컬 네트워크 허용을 확인하세요.');}
      const j=await r.json().catch(()=>null);
      if(!r.ok||!j?.ok||!SoohoAstra.good(j.model))throw Error(j?.error||'AI 응답을 확인하지 못했습니다.');
      return j;
    };
    if(!reply){
    panel.say('PC 도우미 연결 중','connect');
    const info=await send({});
    if(!info.wholePages)throw Error(root.UploadProof.oldHelper);
    panel.mark(m.pages.map((_,i)=>i),'now');panel.say('원본 '+m.pages.length+'쪽을 통째로 AI에게 보냈습니다 · '+SoohoAstra.name(info.model)+'이 악보 전체를 읽는 중');panel.waiting(true);
    reply=await root.UploadProof.askPages(send,info.session,'drum',m.pages);
    if(store)shelf.put(store,{part:'드럼 쪽',mode:'once',title:m.title,reply}).catch(()=>{});
    }
    panel.waiting(false);if(!panel.alive())return;
    const empty=[],read=reply.bars.map((t,i)=>{
      const slots=Array.from({length:16},()=>[]);
      if(t==='?')empty.push(i);else if(t!=='-')for(const hit of t.trim().split(/ +/)){
        const [at,ids]=hit.split(':'),k=at-1;
        for(const x of ids.split('+')){const id=parseInt(x);if(!slots[k].includes(id))slots[k].push(id);
          if(id===38&&/g$/.test(x))((m.ghost??=[])[i]??=[]).push(k);if(id===38&&/r$/.test(x))((m.grace??=[])[i]??=[]).push(k);}
      }
      return slots;
    });
    if(!read.some(b=>b.some(s=>s.length)))throw Error('AI가 타격을 하나도 읽지 못했습니다. 기존 악보를 유지합니다.');
    m.bars=read;m.preview=read.map(()=>'');
    if(reply.tempo){m.printedBpm=reply.tempo;if(!m.manualBpm)m.bpm=reply.tempo;}
    if(m.lineTimes&&reply.systems?.length===m.lineTimes.length){let at=0;m.starts=[];reply.systems.forEach((n,i)=>{const t=m.lineTimes[i];if(Number.isFinite(t)&&(!m.starts.length||t>m.starts.at(-1)[1]))m.starts.push([at,t]);at+=n;});}
    m.once={mode:'once',kept:[],blank:[],empty:empty.map(i=>i+1),pages:m.pages.length,model:reply.model,style:''};m.uncertain=new Set();
    m.proofAI={mode:'once',pages:m.pages.length,model:reply.model,at:Date.now(),bpm:m.bpm,kept:[],raw:[reply],answers:read.map((b,i)=>[i,empty.includes(i)?null:b])};
    panel.mark(m.pages.map((_,i)=>i),'done');
  });
}
async function runDrums(m,options){
  if(m.mode==='once')return onceDrums(m,options);
  const mode=m.mode,all=m.bars.map((_,i)=>i),base=m.bars.map(cloneBar),kept=[],blank=[];
  const got=new Map(),state={done:new Set(),held:new Set()};
  // 받은 마디는 그때그때 보관한다. 같은 악보를 다시 만들면(중지했다 다시 해도) 받은 마디는 AI 에게 또 묻지 않는다
  const keep=root.UploadProof.keep;let store='',before=0;
  if(keep&&mode!=='smart'&&m.preview?.length===m.bars.length)try{
    store=await keep.key(await keep.text(JSON.stringify([m.preview,mode==='once'?0:base])),'드럼 마디',mode);
    const old=await keep.get(store);before=old?.at||0;
    const fine=b=>b===null||Array.isArray(b)&&b.length===16&&b.every(s=>Array.isArray(s)&&(!s.length||validSlot(s)));
    for(const [i,b] of old?.bars||[])if(i<m.bars.length&&fine(b)){if(mode==='step'){if(b){m.bars[i]=cloneBar(b);state.done.add(i);}}else got.set(i,b);}
  }catch(e){console.warn('받아 둔 드럼 마디',e);}
  m.fromKeep=mode==='step'?state.done.size:got.size;
  // 모두 받아 둔 악보면 다시 만들지 묻는다. 일부만 받은 것은 끊긴 자리부터 이어 받는다.
  if(m.fromKeep===all.length&&all.length){
    const go=await keep.ask('드럼 '+all.length+'마디',{mode,at:before},mode);
    if(go!=='use'&&go!=='new')return false;
    if(go==='new'){got.clear();state.done.clear();m.fromKeep=0;m.bars=base.map(cloneBar);}
  }
  const hold=()=>{if(store)keep.put(store,{part:'드럼 마디',mode,title:m.title,bars:mode==='step'?[...state.done].map(i=>[i,m.bars[i]]):[...got]}).catch(()=>{});};
  const panel=root.UploadProof.partRun('드럼',mode,m.bars.length,options.current);
  const ok=await panel.run(async()=>{
    if(mode==='smart')return smartDrums(m,panel);
    if(m.fromKeep){panel.log('전에 받아 둔 '+m.fromKeep+'마디를 꺼냈습니다 · AI에게 다시 묻지 않습니다');panel.mark(mode==='step'?[...state.done]:[...got.keys()],mode==='step'?'done':'read');}
    if(mode!=='step'){
      await askDrums(m,all,mode==='once',panel,got,hold);
      if(!panel.alive())return;
      if(mode==='once'&&![...got.values()].some(b=>b?.some(s=>s.length)))throw Error('AI가 타격을 하나도 읽지 못했습니다. 기존 악보를 유지합니다.');
      for(const i of all){
        const read=got.get(i);
        if(!read){kept.push(i);continue;}
        if(base[i].some(s=>s.length)&&!read.some(s=>s.length))blank.push(i);
        m.bars[i]=cloneBar(read);
      }
      panel.mark(all,'done');
      return;
    }
    for(const again of [false,true])for(;;){
      const rest=again?[...state.held]:all.filter(i=>!state.done.has(i)&&!state.held.has(i)),ids=rest.sort((a,b)=>a-b).slice(0,12);
      if(!ids.length)break;
      const open=new Set(ids);
      for(let n=0;n<3&&open.size;n++){
        const list=[...open].sort((a,b)=>a-b);
        if(n!==1||again){   // 첫 번째와 마지막은 원본만 보고 새로 읽고, 가운데는 대조에서 받은 수정안을 쓴다
          for(const i of list)got.delete(i);
          await askDrums(m,list,true,panel,got);
          if(!panel.alive())return;
          for(const i of list)m.bars[i]=cloneBar(got.get(i)||base[i]);
        }
        panel.mark(list,'now');panel.say((list[0]+1)+'~'+(list.at(-1)+1)+'마디 · 원본과 대조할 악보를 그리는 중');
        let proof;
        for(;;)try{proof=await renderProof(m,root.alphaTab,null,[list[0],list.at(-1)]);break;}
        catch(e){
          // 악보로 옮길 수 없는 답은 그 마디만 프로그램 판독으로 되돌린다.
          const i=parseInt(e.message)-1;
          if(!open.has(i)||equalBar(m.bars[i],base[i]))throw e;
          m.bars[i]=cloneBar(base[i]);
        }
        if(!panel.alive())return;
        const others=new Set(all.filter(i=>!open.has(i)));
        const r=await compareDrums(m,{proof,signal:panel.signal,current:panel.alive,progress:t=>panel.say(t)},{applied:others});
        if(!panel.alive())return;
        if(r.message)throw Error(r.message+' 다시 시도를 누르면 초록불 다음부터 이어 합니다.');
        for(const i of list){
          if(!r.uncertain.has(i)&&!r.changes.has(i)){open.delete(i);state.held.delete(i);state.done.add(i);panel.mark([i],'done');continue;}
          if(r.changes.has(i)){m.bars[i]=cloneBar(r.proposed[i]);got.set(i,cloneBar(r.proposed[i]));}
          panel.mark([i],'fix');
        }
        hold();
      }
      for(const i of open)if(again){state.held.delete(i);state.done.add(i);kept.push(i);}else state.held.add(i);
    }
  });
  if(!ok){if(mode==='smart')m.stopped=true;return false;}
  m.proofAI={mode,model:m.aiRaw?.at(-1)?.model||'',at:m.fromKeep&&!m.aiRaw?before:Date.now(),bpm:m.bpm,kept:kept.map(i=>i+1),raw:m.aiRaw,
    answers:mode==='step'||mode==='smart'?all.filter(i=>!kept.includes(i)).map(i=>[i,m.bars[i]]):[...got].sort((p,q)=>p[0]-q[0])};
  if(mode==='smart')return !partHold(m);
  const style=await learnDrums(m,m.bars.map((b,i)=>kept.includes(i)?null:b),'ai').catch(()=>({}));
  m.once={mode,kept:kept.map(i=>i+1),blank:blank.map(i=>i+1),style:swapText(style)};m.uncertain=new Set(kept);
  return true;
}
// 붙인 뒤에 결과를 알리고, 한 번에 모드면 학습 자료를 올린다. 창이 닫혀도 끝까지 올라가게 원본은 내용으로 받는다.
async function onceDone(m,originals,bytes,verb='붙였습니다'){
  const {mode,kept,blank,style}=m.once,n=m.bars.length;
  // 완성된 악보를 먼저 보이고 학습 자료는 뒤에서 올린다 (2026-12-30 08:49 수호: 「학습 때문에 대기하는 게 너무 많았어」)
  const saved=mode!=='once'?null:(root.ProofLearning?.pair?.(m.title+' 드럼',originals.map(f=>new File([f.data],f.name,{type:f.type})),bytes)||Promise.resolve({ok:false,why:'학습 기능을 불러오지 못했습니다'})).catch(e=>({ok:false,why:e.message}));
  const list=a=>a.slice(0,30).join(', ')+(a.length>30?' 외 '+(a.length-30)+'곳':'');
  const d=document.createElement('dialog');d.className='drumOnce';
  d.style.cssText='border:1px solid #b7d896;border-radius:16px;padding:20px;width:min(465px,88vw);background:#fff;color:#18391f;font:14px/1.6 system-ui';
  d.innerHTML='<b></b><p style="white-space:pre-line"></p><button style="padding:10px 18px;border:1px solid #9eb998;border-radius:9px;background:#c9f58f;cursor:pointer">확인</button>';
  d.querySelector('b').textContent=mode==='once'?'AI가 만든 드럼 악보를 '+verb:'드럼 악보를 '+verb+' · '+({fast:'빠른 제작',step:'AI 단계 모드',device:'드럼 전용 엔진'}[mode]||'');
  d.querySelector('p').textContent=[
    mode==='device'?'드럼 엔진이 '+n+'마디를 읽었습니다. AI는 쓰지 않았습니다.':mode==='once'?SoohoAstra.name(m.once.model)+'이 원본 '+m.once.pages+'쪽을 통째로 보고 적은 '+n+'마디입니다. 프로그램이 읽은 것은 섞지 않았습니다.':mode==='step'?'원본과 일치한 마디 '+(n-kept.length)+' / '+n:'AI가 한 번 본 마디 '+(n-kept.length)+' / '+n+' · 다시 대조하지는 않았습니다.',
    m.once.empty?.length?'AI가 읽지 못해 비워 둔 마디 · '+list(m.once.empty):'',
    kept.length?(mode==='device'?'다시 읽을 때 결과가 달랐던 마디 · ':mode==='step'?'AI가 끝까지 원본과 다르다고 본 마디 · ':'AI가 확실하지 않다고 해서 프로그램이 읽은 대로 둔 마디 · ')+list(kept):'',
    blank.length?'프로그램은 타격을 읽었는데 AI는 빈 마디라고 한 곳 · '+list(blank):'',
    style?'이 악보에서 배운 것 · '+style+' (다른 곡에서도 같게 나오면 다음부터 프로그램이 바로 읽습니다)':'',
    mode==='device'?'':'GP는 이 프로그램이 AI의 답으로 썼습니다. AI의 답 원본은 1번 메인 메뉴 「AI가 만든 GP 받기」에 있습니다.',
    ].filter(Boolean).join('\n');
  if(saved){
    const text=d.querySelector('p'),body=text.textContent;
    text.textContent=body+'\n학습 데이터 · 올리는 중입니다. 창을 닫아도 계속 올립니다.';
    saved.then(r=>{text.textContent=body+'\n'+(r.ok?'학습 데이터 · 원본과 만든 GP를 올렸습니다.':'학습 데이터를 올리지 못했습니다 · '+r.why);});
  }
  d.querySelector('button').onclick=()=>d.close();d.onclose=()=>d.remove();
  if(mode==='once'){const get=d.querySelector('button').cloneNode();get.textContent='GP 파일 받기';get.className='getGp';get.style.marginLeft='8px';get.style.fontWeight='700';get.onclick=()=>root.UploadProof.saveGP(bytes,m.title+' 드럼 (AI)');d.append(get);}
  document.body.append(d);d.showModal();
}
// 정밀 제작: 모든 마디가 일치할 때까지 대조하고, 틀린 줄은 배율과 명암을 바꿔 다시 읽는다.
// 5초·30초마다 저절로 되풀이하던 것을 없앴다 (2026-12-29 20:30 수호: 「몇초마다 응답대기 하는 방식이 싫어」). 오류가 나면 다른 모드처럼 멈추고 「다시 시도」를 기다린다.
async function smartDrums(m,panel){
  const passed=panel.done,alive=panel.alive;
  let feedback,round=0;
  const progress=t=>panel.say(round+'차 · '+t);
  while(alive()){
    round++;
    if(feedback){
      const failed=m.bars.map((_,i)=>i).filter(i=>!passed.has(i));
      progress('판독 설정 갱신 · '+failed.length+'마디');
      await recalibrate(m,failed,round-1,alive,progress,feedback);
      feedback=null;
    }
    if(!alive())return;
    progress('GP를 다시 열고 마디별 비교 화면을 만들고 있습니다.');
    const proof=await renderProof(m,root.alphaTab);
    if(!alive())return;
    const result=await compareDrums(m,{proof,signal:panel.signal,current:alive,progress,sending:list=>panel.mark(list,'now')},{applied:passed});
    if(!alive())return;
    if(result.message)throw Error(result.message+' 「다시 시도」를 누르면 일치한 마디 다음부터 이어 합니다.');
    feedback=result;
    // AI가 같은 자리를 줄곧 다른 악기로 읽으면 이 곡의 적는 법이 다른 것이다. 곡 전체를 바꾸고 다시 대조한다.
    const style=swaps(slotEvidence(m.bars,result.proposed,new Set(m.bars.map((_,i)=>i).filter(i=>result.changes.has(i)||!result.uncertain.has(i)))));
    // 이미 한 번 바꾼 악기는 다시 바꾸지 않는다. AI 답이 오락가락해도 끝없이 뒤집히지 않게 한다.
    for(const k of Object.keys(style))if(m.swaps&&(k in m.swaps||Object.values(m.swaps).includes(Number(k))))delete style[k];
    if(applySwaps(m,style)){
      passed.clear();feedback=null;m.uncertain=new Set();
      progress('이 악보에서 배움 · '+swapText(style)+' · 처음부터 다시 대조합니다.');
      continue;
    }
    m.uncertain=new Set([...result.uncertain,...result.changes]);
    const flags=new Set(compareReadings(m).flags);
    m.bars.forEach((_,i)=>{if(!passed.has(i))panel.mark([i],!flags.has(i)&&m.audit[i]?.agree===14?'done':'fix');});
    if(passed.size===m.bars.length){
      m.proof=proofKey(m);
      if(!partHold(m)){learnDrums(m,m.bars,'ai').catch(console.warn);return;}
    }
    progress('일치 '+passed.size+'/'+m.bars.length+'마디 · '+(result.reason||'판독 불일치')+' · 설정 변경 후 재검사');
    // AI 답이 온 것이 다음 차례의 신호다. 시간을 세지 않고 바로 잇는다.
    // 고칠 마디가 없는데도 보류되면 다시 물어도 같으므로 멈추고 까닭을 알린다.
    if(passed.size===m.bars.length)throw Error((partHold(m)||'검수 미완료')+' 「다시 시도」를 누르면 다시 대조합니다.');
  }
}


async function compareDrums(m,options,mem){
  const changes=new Set(),uncertain=new Set(),proposed=m.bars.map(cloneBar);
  const report={changes,uncertain,proposed,checked:0,message:''};
  const pending=m.bars.map((_,i)=>i).filter(i=>!mem.applied.has(i));
  const call=async(path,data,session,timeout)=>{
    let response;
    try{
      response=await SoohoAstra.fetch(path,{
        method:'POST',headers:{'Content-Type':'application/json','X-Sooho-Drum':session},
        redirect:'error',credentials:'omit',cache:'no-store',body:JSON.stringify(data),signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout)});
    }catch{throw Error('PC 아스트라 도우미 연결 실패 · 실행 상태와 브라우저의 로컬 네트워크 허용을 확인하세요.');}
    const result=await response.json();
    if(!response.ok||!result.ok||!SoohoAstra.good(result.model))throw Error(result.error||'AI 확인 실패');
    return result;
  };
  if(!pending.length)return report;
  try{
    options.progress('아스트라 구독 사용 가능 여부를 확인하고 있어요…');
    const status=await call('status',{},'connect',35000);
    if(!status.session)throw Error('아스트라 연결 실패');
    const paired=!!options.proof,limit=paired?8:options.size||64;
    if(paired&&!status.pairedReview)throw Error('PC 아스트라 도우미를 새 버전으로 다시 시작하세요.');
    for(let offset=0;offset<pending.length;offset+=limit){
      const batch=pending.slice(offset,offset+limit),images=[];
      for(let start=0;start<batch.length;start+=8){
        const indices=batch.slice(start,start+8);
        const c=document.createElement('canvas');c.width=1280;c.height=(paired?indices.length:Math.ceil(indices.length/2))*300;
        const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);
        for(const [n,i] of indices.entries()){
          if(!options.current())throw Error('작업이 변경됐어요.');
          const img=new Image();img.src=m.preview[i];await img.decode();
          const k=Math.min(624/img.width,258/img.height),left=paired?8:n%2*640+8,top=(paired?n:Math.floor(n/2))*300;
          x.fillStyle='black';x.font='bold 22px sans-serif';x.fillText('#'+(i+1),left,top+24);
          x.drawImage(img,left,top+32,img.width*k,img.height*k);
          if(paired){
            const gp=options.proof[i],ratio=Math.min(624/gp.width,258/gp.height);
            x.fillText('GP #'+(i+1),648,top+24);
            x.drawImage(gp,648,top+32,gp.width*ratio,gp.height*ratio);
          }
        }
        images.push(c.toDataURL('image/jpeg',.93));
        c.width=c.height=1;
      }
      if(!options.current())throw Error('작업이 변경됐어요.');
      options.progress(SoohoAstra.name(status.model)+'이 '+(options.once?'악보를 읽고 있어요':'원본과 타격을 대조하고 있어요')+' · '+(offset+1)+'~'+(offset+batch.length)+' / '+pending.length+'마디');
      options.sending?.(batch);
      const result=await call('review',{images,paired,bars:batch.map(i=>({bar:i+1,slots:options.once?m.bars[i].map(()=>[]):m.bars[i]}))},status.session,280000);
      if(!Array.isArray(result.bars)||result.bars.length!==batch.length)throw Error('아스트라 답변 누락');
      (m.aiRaw??=[]).push({at:Date.now(),model:result.model,paired,bars:result.bars});if(m.aiRaw.length>80)m.aiRaw.shift();
      for(const i of batch){
        const matches=result.bars.filter(r=>r?.bar===i+1),r=matches[0],edits=r?.edits;
        if(paired&&r?.same!==true){
          report.reason=(i+1)+'마디 · '+String(r?.reason||'AI 확인 필요').slice(0,80);
          uncertain.add(i);
        }
        if(matches.length!==1||r.sure!==true||!Array.isArray(edits)||edits.length>16||
            new Set(edits.map(e=>e?.slot)).size!==edits.length||
            !edits.every(e=>Number.isInteger(e?.slot)&&e.slot>0&&e.slot<=16&&validSlot(e.ids))){
          uncertain.add(i);options.received?.(i,null);continue;
        }
        if(options.once)proposed[i]=m.bars[i].map(()=>[]);
        for(const e of edits)proposed[i][e.slot-1]=e.ids.slice();
        if(!equalBar(proposed[i],m.bars[i]))changes.add(i);
        options.received?.(i,proposed[i]);
        report.checked++;
      }
    }
  }catch(e){
    report.message=String(e.message).slice(0,150)+' · 미검토 구간은 직접 확인하세요.';
    for(const i of pending.slice(report.checked+uncertain.size))uncertain.add(i);
  }
  return report;
}
async function review(m,options={}){
  if(m.shared&&options.forPart){
    if(m.stopped)return false;
    m.bpm=suggestTempo(m).bpm;
    if(!['fast','step','once','device'].includes(m.mode))m.mode='smart';
    if(m.mode==='device')m.once={mode:'device',kept:[...compareReadings(m).flags].map(i=>i+1),blank:[],style:''};
    else if(!await runDrums(m,options))return false;
    if(['once','smart'].includes(m.mode))return true;
    await options.ready?.();if(options.current&&!options.current())return false;
    options={...options,quick:false};   // 빠른·단계 모드는 끝난 뒤 마디마다 원본과 넘겨 보며 확인하고 붙인다
  }
  const mem=await recall(m);
  const report=options.quick?await compareDrums(m,options,mem):{changes:new Set(),uncertain:new Set(),message:''};
  if(options.current&&!options.current())return false;
  if(!m.bars.length||!m.bars.some(b=>b.some(s=>s.length)))throw Error('드럼 타격을 못 찾았어요. 오선과 심벌이 잘 보이게 다시 캡처해 주세요.');
  const suggestion=suggestTempo(m);
  m.bpm=suggestion.bpm;
  const d=document.createElement('dialog');
  d.style.cssText='width:min(760px,94vw);box-sizing:border-box;max-height:92dvh;border:1px solid #bed2e4;border-radius:14px;padding:14px;background:white;color:#143753;font:14px/1.5 system-ui';
  d.innerHTML='<b style="font-size:18px">드럼 악보 확인 · 4/4박자</b><p>인식한 초안입니다. 쉼표, 심벌과 겹친 음을 확인하세요. 칸을 누르면 타격을 넣거나 뺄 수 있어요. 하이햇 자리의 ⊗는 반열림, X 위의 ○는 열기, +는 닫기입니다. 원본 기호표와 대조해 주세요.</p><label>빠르기 <input type="number" min="30" max="300" style="width:66px;padding:6px"> BPM</label> · '+suggestion.source+'<p><button>◀ 이전</button> <strong></strong> <button>다음 ▶</button> <label><input type="checkbox"> 16분음표</label></p><div style="overflow:auto;max-height:48dvh"></div><p style="display:flex;justify-content:flex-end;gap:10px;margin-bottom:0"><button>취소</button><button style="color:white;background:#1864bf">GP 만들기</button></p>';
  const img=document.createElement('img');
  img.alt='현재 마디 원본';img.style.cssText='display:block;max-width:100%;height:clamp(65px,14dvh,126px);object-fit:contain;margin:6px auto';
  d.querySelector('div').before(img);
  if(m.tempoImage){
    const shot=document.createElement('img');
    shot.className='tempoShot';shot.alt='악보에 적힌 빠르기';shot.title='악보에서 캡처한 빠르기 부분';shot.src=m.tempoImage;
    shot.style.cssText='height:44px;max-width:min(300px,45%);object-fit:contain;vertical-align:middle;margin-left:10px;border:1px solid #bed2e4;border-radius:6px;background:white';
    d.querySelector('label').nextSibling.after(shot);
  }
  const [bpm,fine]=d.querySelectorAll('input'),[prev,next,no,yes]=d.querySelectorAll('button'),grid=d.querySelector('div');
  bpm.value=m.bpm;
  for(const b of [prev,next,no,yes])b.style.cssText+=';padding:8px;border:1px solid #93acc8;border-radius:8px;cursor:pointer';
  const approved=new Set(),remove=new Set();
  m.uncertain=new Set([...report.uncertain,...report.changes]);
  if(m.once)m.uncertain=new Set(m.once.kept.map(n=>n-1));
  const marks=[...new Set([...(m.once?m.uncertain:compareReadings(m).flags),...report.changes,...report.uncertain,...mem.applied])].sort((a,b)=>a-b);
  const summary=document.createElement('p'),tools=document.createElement('div'),desc=document.createElement('p');
  summary.style.cssText='background:#edf6ff;padding:8px;border-radius:8px';
  summary.textContent=(options.quick?('아스트라 검토 완료 '+report.checked+'마디 · 수정안 '+report.changes.size+' · 확인 필요 '+report.uncertain.size+' · '):'')+
    '저장한 교정 '+mem.applied.size+'마디 '+report.message;
  tools.innerHTML='<button type="button">다음 검토 마디</button> <button type="button">첫 인식으로</button> <button type="button">수정안 복원</button> <button type="button">기억 지우기</button><label style="display:block;padding:6px 0"><input type="checkbox"> 이 마디의 변경을 기록으로만 보관합니다 (자동 학습 제외)</label><small></small>';
  const [jump,reset,restore,forget]=tools.querySelectorAll('button'),check=tools.querySelector('input');
  tools.querySelector('small').textContent=mem.key?'체크한 마디만 이 브라우저에 저장합니다. 나머지 수정은 이번에만 반영합니다.':'원본 확인이나 기기 저장을 사용할 수 없어 이번에만 반영합니다.';
  const proposed=report.proposed||m.bars.map(cloneBar);
  const all=document.createElement('button');
  all.type='button';all.textContent='남은 수정안 모두 적용';all.hidden=!report.changes.size;
  tools.insertBefore(all,tools.querySelector('label'));
  all.onclick=()=>{
    for(const n of report.changes){
      if(!approved.has(n)&&equalBar(m.bars[n],mem.original[n]))m.bars[n]=cloneBar(proposed[n]);
    }
    draw();
  };
  const audit=document.createElement('div');
  audit.style.cssText='padding:8px 12px;background:#edf9d6;color:#243913;border-radius:8px;white-space:pre-line';
  audit.setAttribute('role','status');
  img.before(audit,summary);img.after(desc,tools);
  if(options.quick){
    yes.textContent=options.destination||'확인하고 드럼 파트에 적용';
    d.querySelector('b').textContent='드럼 원본과 수정안 확인 · 4/4박자';
  }
  else if(options.destination)yes.textContent=options.destination;
  const names=s=>s.map(id=>drumLabels.find(a=>a[0]===id)?.[1]||id).join('+')||'쉼';
  function sync(){
    const before=mem.original[i],after=m.bars[i],diff=[];
    const status=compareReadings(m),pass=m.audit?.[i],disagree=[];
    if(pass?.ref)after.forEach((s,k)=>{
      if(!equalSlot(s,pass.ref[k]))disagree.push((k+1)+'칸 '+names(s)+' ↔ '+names(pass.ref[k]));
    });
    const hold=options.forPart?partHold(m):'';
    if(options.forPart){
      yes.disabled=!!hold;
      yes.textContent=hold?'적용 보류':options.destination||'검수한 드럼 파트 적용';
      no.textContent=options.destination?'취소':'기존 악보 유지';
    }
    audit.textContent=(hold?hold+'\n':'')+(m.rechecked?'마디선 독립 검수 완료 · ':'')+status.label+'\n'+(pass?'이 마디 재검사 '+pass.tries+'회 중 같은 판독 '+pass.agree+'회':'재검사 자료 없음')+
      (disagree.length?' · 현재 ↔ 재판독 '+disagree.join(' / '):'')+
      (pass?.limited?' · 오선 간격 9픽셀 미만으로 심벌과 림 클릭 구분 불가':'')+
      (pass?.marksDiffer?' · 괄호음 또는 꾸밈음 불일치':'')+
      (pass?.valid<pass?.tries?' · 마디선 또는 오선 확인 필요':'')+'\n악기와 16분음표 위치를 비교합니다. 원본 정확도나 강약을 보장하지 않습니다.';
    after.forEach((s,k)=>{if(!equalSlot(before[k],s))diff.push((k+1)+'칸 '+names(before[k])+' → '+names(s));});
    const offer=[];
    if(report.changes.has(i))proposed[i].forEach((s,k)=>{
      if(!equalSlot(before[k],s))offer.push((k+1)+'칸 '+names(before[k])+' → '+names(s));
    });
    restore.textContent=offer.length?'아스트라 수정안 적용':'저장한 교정 복원';
    if(pass?.original&&!offer.length&&!mem.applied.has(i))restore.textContent='자동 보정 복원';
    restore.hidden=!offer.length&&!mem.applied.has(i)&&!pass?.original;
    desc.style.whiteSpace='pre-line';
    desc.textContent=(offer.length?'아스트라 제안 · '+offer.join(' / ')+'\n':'')+(remove.has(i)?'기억 삭제 예정':mem.applied.has(i)?'기억한 마디':report.uncertain.has(i)?'직접 확인 필요':'현재 적용값')+' · '+(diff.join(' / ')||'첫 인식과 동일');
    check.disabled=!mem.key||!diff.length;check.checked=approved.has(i);
    jump.disabled=!marks.some(n=>n!==i);reset.disabled=!diff.length;
    restore.disabled=equalBar(after,proposed[i]);forget.hidden=!mem.data[i]||remove.has(i);
    const accepted=[...report.changes].filter(n=>equalBar(m.bars[n],proposed[n])).length;
    summary.textContent=summary.dataset.text+(report.changes.size?' · 제안 반영 '+accepted+'마디':'')+' · 기억할 마디 '+approved.size;
    all.disabled=![...report.changes].some(n=>equalBar(m.bars[n],mem.original[n]));
  }
  summary.dataset.text=summary.textContent;
  if(options.quick){
    d.querySelector('p').textContent='원본과 아래 타격표를 비교하세요. 원하는 수정안을 적용하거나 칸을 눌러 직접 고치세요. 주황 테두리가 바뀐 타격입니다.';
    const footer=yes.parentElement;footer.style.cssText+=';position:sticky;bottom:-14px;background:white;padding:10px 0;z-index:2';
    tools.style.cssText='margin:6px 0 12px';
    for(const b of [jump,reset,restore,forget,all])b.style.cssText='border:1px solid #acc4d8;border-radius:6px;padding:6px 9px;margin:2px;background:#f2f7fc;color:#174060';
    restore.style.background='#085fa9';restore.style.color='#fff';
  }
  jump.onclick=()=>{i=marks.find(n=>n>i)??marks[0];draw();};
  check.onchange=()=>{if(check.checked){approved.add(i);remove.delete(i);}else approved.delete(i);sync();};
  reset.onclick=()=>{approved.delete(i);m.bars[i]=cloneBar(mem.original[i]);draw();};
  restore.onclick=()=>{approved.delete(i);remove.delete(i);m.bars[i]=cloneBar(proposed[i]);draw();};
  forget.onclick=()=>{remove.add(i);reset.onclick();};
  let i=[...report.changes][0]??marks[0]??0;
  function draw(){
    sync();img.style.display=m.preview[i]?'block':'none';
    if(m.preview[i])img.src=m.preview[i];
    prev.disabled=!i;next.disabled=i===m.bars.length-1;
    const slots=m.bars[i],detail=slots.some((s,k)=>k%2&&s.length);
    fine.disabled=detail;if(detail)fine.checked=true;
    d.querySelector('strong').textContent=(i+1)+' / '+m.bars.length+'마디';
    const step=fine.checked?1:2;
    grid.replaceChildren();grid.style.display='grid';grid.style.gridTemplateColumns='68px repeat('+(16/step)+',minmax(32px,1fr))';
    grid.style.gap='2px';
    const hands=m.sticking?.[i];
    for(const [id,label] of [[0,'박'],...drumLabels,...(hands?[[null,'L/R']]:[])]){
      const l=document.createElement('span');l.textContent=label;l.style.cssText='position:sticky;left:0;background:white;align-content:center';grid.append(l);
      for(let k=0;k<16;k+=step){
        const beat=k%4?['','e','&','a'][k%4]:String(1+k/4);
        const cell=document.createElement(id?'button':'span');grid.append(cell);
        cell.style.cssText='padding:0;min-width:0;height:34px;text-align:center;border:0;border-radius:5px;font:bold 15px/34px system-ui';
        if(!id){cell.textContent=id===null?(slots[k].length&&hands[k]||''):beat;continue;}
        const s=slots[k];
        cell.setAttribute('aria-label',label+' '+(k+1)+'번째 16분음표');
        function paint(){
          const on=s.includes(id);
          cell.textContent=on?({92:'⊗',46:'○',142:'+',42:'×',49:'×',51:m.rideTriangles?.[i]?.includes(k)?'▲':'×'}[id]||'●'):'·';
          if(on&&(id===46||id===142)){
            cell.style.lineHeight='15px';
            const mark=document.createElement('span');mark.textContent=cell.textContent;
            mark.style.cssText='display:block;color:#00756D;font-size:14px';
            cell.replaceChildren(mark,'×');
          }
          cell.style.outline=mem.original[i][k].includes(id)!==on?'2px solid #ce6400':'';
          cell.setAttribute('aria-pressed',String(on));
          cell.style.background=on?(hatIds.includes(id)?'#FFE6B3':drumInk[id]):k%4?'#eff5fa':'#dbe8f5';
          cell.style.color=on?(hatIds.includes(id)?'#000000':id===48||id===45?'#142E23':'white'):'#49637c';
          cell.setAttribute('aria-pressed',on);
        }
        paint();cell.onclick=()=>{
          if(s.includes(id))s.splice(s.indexOf(id),1);
          else{
            if(hatIds.includes(id))for(const old of hatIds)if(s.includes(old))s.splice(s.indexOf(old),1);
            s.push(id);
          }
          approved.delete(i);draw();
          fine.disabled=slots.some((a,j)=>j%2&&a.length);
        };
      }
    }
  }
  prev.onclick=()=>{i--;draw();};next.onclick=()=>{i++;draw();};fine.onchange=draw;
  no.onclick=()=>d.close();yes.onclick=()=>{if(!bpm.reportValidity()||!bpm.value)return;
    if(options.current&&!options.current()){d.close();return;}
    if(!m.bars.some(b=>b.some(s=>s.length))){summary.textContent='모든 마디가 비어 있어요. 타격을 확인하세요.';return;}
    try{remember(mem,m.bars,approved,remove);}
    catch(e){summary.textContent='기억 저장 실패 · '+e.message+' 다시 누르면 저장하지 않고 진행합니다.';approved.clear();remove.clear();check.checked=false;return;}
    if(m.bpm!==+bpm.value)m.manualBpm=+bpm.value;m.bpm=+bpm.value;d.close('ok');};
  if(!options.quick&&m.preview?.length===m.bars.length){
    const ai=document.createElement('button');
    ai.type='button';ai.textContent='AI 원본 재검수';
    ai.style.cssText='padding:7px 12px;border:1px solid #85a864;border-radius:7px;background:#e3f8cb';
    const info=document.createElement('small');
    info.textContent=' PC 아스트라 구독 사용 · 마디 이미지와 타격표를 AI에 전송합니다.';
    summary.after(ai,info);
    ai.onclick=async()=>{
      const controller=new AbortController();
      d.addEventListener('close',()=>controller.abort(),{once:true});
      const current=()=>d.open&&(!options.current||options.current());
      const controls=[...d.querySelectorAll('button,input')].filter(b=>b!==no&&!b.disabled);
      controls.forEach(b=>b.disabled=true);
      const result=await compareDrums(m,{current,signal:controller.signal,
        progress:t=>summary.textContent=t},{applied:new Set()});
      if(!current()){if(d.open)d.close();return;}
      controls.forEach(b=>b.disabled=false);
      Object.assign(report,result);
      result.proposed.forEach((bar,n)=>proposed[n]=bar);
      m.uncertain=new Set([...result.uncertain,...result.changes]);
      marks.splice(0,marks.length,...new Set([...compareReadings(m).flags,...mem.applied]));
      i=marks[0]??i;
      all.hidden=!result.changes.size;
      summary.dataset.text='AI 확인 '+result.checked+'마디 · 수정안 '+result.changes.size+
        ' · 확인 필요 '+result.uncertain.size+' '+result.message;
      draw();
    };
  }
  draw();document.body.append(d);d.showModal();
  return new Promise(resolve=>{d.onclose=()=>{d.remove();resolve(d.returnValue==='ok');};});
}
// 사진과 PDF를 한 장씩 처리한다. 원본은 뷰어의 GP 원본 저장 경로에만 넘긴다.
// 공통 업로드에서 첫 장의 오선과 심벌, PDF의 인쇄된 악기명을 먼저 확인한다.
async function probe(file,loadPDF){
  return files([file],loadPDF,true);
}
async function files(input,loadPDF,inspect=false,mode=''){
  let label='';const sheets=[];
  const m=draft(input[0].name.replace(/\.[^.]+$/,'').replace(/\s*드럼\s*(?:커버|악보).*$/i,'').trim()||'드럼');if(mode)m.mode=mode;
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
  function size(w,h){
    const k=Math.min(1,2400/w,3500/h);
    c.width=Math.round(w*k);c.height=Math.round(h*k);ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    return k;
  }
  const process=async add=>{
  function read(){
    const frame={w:c.width,h:c.height,data:ctx.getImageData(0,0,c.width,c.height).data};
    if(!inspect)return add(frame);
    const layout={}, rows=find(frame,layout).map(readRow);
    const kits=rows.filter(r=>kitRow(r));
    return {label,strings:layout.strings||0,staffCount:rows.length,drum:!layout.strings&&kits.length>0&&kits.length*2>=rows.length};
  }
  for(const f of input){
    if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
      const lib=await loadPDF(),pdf=await lib.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise;
      try{for(let p=1;p<=pdf.numPages;p++){
        const page=await pdf.getPage(p),v=page.getViewport({scale:3});
        const k=size(v.width,v.height);
        await page.render({canvasContext:ctx,viewport:page.getViewport({scale:3*k})}).promise;
        if(inspect){
          try{label=(await page.getTextContent()).items.slice(0,14).map(x=>x.str).join(' ');}catch(e){}
          return read();
        }
        if(!m.bars.length&&!m.printedBpm){
          try{
            const text=(await page.getTextContent()).items.slice(0,40).map(o=>o.str).join(' ');
            m.printedBpm=textTempo(text);
          }catch(e){/* 그림 PDF는 아래에서 첫 오선을 읽는다. */}
        }
        await read();page.cleanup();
      }}finally{await pdf.destroy();}
    }else{
      const img=await createImageBitmap(f);
      try{size(img.width,img.height);ctx.drawImage(img,0,0,c.width,c.height);if(inspect)return read();await read();}finally{img.close();}
    }
  }
  };
  if(!inspect&&mode==='once'){   // 통째로 줄 것이므로 읽거나 자르지 않는다. 쪽 그림만 만든다
    try{await process(async()=>{sheets.push(root.UploadProof.pageImage(c));});m.pages=sheets;m.shared=true;return m;}finally{c.width=c.height=1;}
  }
  try{if(inspect)return await process();await inspectDraft(m,process);return m;}finally{c.width=c.height=1;}
}
// 10ms 단위 저역·고역의 새 타격. 같은 시각의 겹음은 한 번만 센다.
function envelope(mono,sr,cutoff=155){
  const n=Math.floor(mono.length*100/sr),lo=new Float32Array(n),hi=new Float32Array(n);
  const k=1-Math.exp(-2*Math.PI*cutoff/sr);
  let lp=0,prev=0,lastL=0,lastH=0,i=0;
  for(let f=0;f<n;f++){
    let l=0,h=0;
    for(const end=Math.round((f+1)*sr/100);i<end;i++){
      const x=mono[i];lp+=k*(x-lp);l+=lp*lp;h+=(x-prev)**2;prev=x;
    }
    l=Math.sqrt(l);h=Math.sqrt(h);
    lo[f]=Math.max(0,l-lastL);hi[f]=Math.max(0,h-lastH);lastL=l;lastH=h;
  }
  function normalize(a){
    const scale=a.slice().sort()[Math.floor(n*.99)]||a.reduce((p,v)=>Math.max(p,v),0)||1;
    const out=new Float32Array(n);
    for(let j=0;j<n;j++)if(a[j]>0){
      const v=Math.min(1,a[j]/scale);
      for(let d=-5;d<=5;d++)if(j+d>=0&&j+d<n)out[j+d]=Math.max(out[j+d],v*(1-Math.abs(d)/6));
    }
    return out;
  }
  return [normalize(lo),normalize(hi)];
}
// 첫 박은 반복되기 쉬워 마디를 구별하는 증거에서 제외한다.
// 저역(킥)과 고역(스네어·심벌)의 타격과 빈칸을 함께 비교한다.
function compareBars(mono,sr,T,P,fresh){
  const [lo,hi]=envelope(mono,sr),n=P.length-1,bounds=T.barSec.concat(T.endSec);
  const bins=Array.from({length:n},()=>new Map());
  let b=0;
  for(const hit of T.notes.slice().sort((a,b)=>a.t-b.t)){
    while(b+1<n&&hit.t>=bounds[b+1]-.0001)b++;
    const f=(hit.t-bounds[b])/(bounds[b+1]-bounds[b]);
    if(f<.03||f>=1)continue;
    const key=Math.round(f*192),mask=hit.p===35||hit.p===36?1:2;
    bins[b].set(key,(bins[b].get(key)||0)|mask);
  }
  function measure(Q){
    return bins.map((hits,i)=>{
      if(!hits.size)return null;
      const frame=k=>Math.round(100*(Q[i]+(Q[i+1]-Q[i])*k/192));
      let total=0,weight=0;
      for(const [k,mask] of hits){
        const j=frame(k);
        if(mask&1){total+=lo[j]||0;weight++;}
        if(mask&2){total+=hi[j]||0;weight++;}
      }
      let noise=0,count=0;
      for(let k=12;k<192;k+=12)if(!hits.has(k)){
        const j=frame(k);noise+=Math.max(lo[j]||0,hi[j]||0);count++;
      }
      return Math.round(1000*Math.max(0,total/weight-.2*noise/Math.max(1,count)));
    });
  }
  const ref=measure(P),m=ref.filter(v=>v!==null).length;
  const avg=a=>Math.round(a.reduce((s,v)=>s+(v||0),0)/Math.max(1,m));
  const before=avg(ref),audit=[[0,before,0,0,m]],options=new Map();
  function add(id,Q){
    if(!Q||Q.length!==P.length||!Q.every((x,j)=>Number.isFinite(x)&&(!j||x>Q[j-1])))return;
    // 도입 쉼표나 짧은 음원 때문에 첫·끝 마디가 잘려도 실제 타격이 충분하면 비교한다.
    const end=mono.length/sr;
    if(Q[0]<0||Q[n]>end+.05){
      let heard=0,total=0;
      bins.forEach((hits,i)=>{
        for(const k of hits.keys()){
          const t=Q[i]+(Q[i+1]-Q[i])*k/192;
          total++;if(t>=0&&t<end)heard++;
        }
      });
      if(!heard||heard*2<total)return;
    }
    const values=measure(Q),score=avg(values);
    let wins=0,loss=0;
    values.forEach((v,i)=>{if(v-ref[i]>=60)wins++;if(ref[i]-v>=60)loss++;});
    audit.push([id,score,wins,loss,m]);
    if(score>=before+45&&wins>=Math.max(3,2*loss+1)&&score>=160)options.set(id,Q);
  }
  for(let d=-4;d<=4;d++)if(d&&Math.abs(d)<n){
    const at=j=>j<0?P[0]+j*(P[1]-P[0]):j>n?P[n]+(j-n)*(P[n]-P[n-1]):P[j];
    add(d,P.map((_,i)=>at(i+d)));
  }
  if(fresh&&!audit.some(([id])=>id&&options.get(id)?.every((v,i)=>Math.abs(v-fresh[i])<.04)))add(9,fresh);
  // 서로 다른 위치가 비슷하게 들리면 마디를 옮기지 않는다.
  for(const [id,Q] of options){
    const score=audit.find(r=>r[0]===id)[1];
    if(audit.some(([k,v])=>k!==id&&v>=score-20&&(!options.has(k)||
       options.get(k).some((x,i)=>Math.abs(x-Q[i])>.15))))options.delete(id);
  }
  return {audit,options};
}
async function sync(mono,sr,T,which,pass=0,alive=()=>true){
  if(!mono?.length||!sr||!T.barSec?.length)return null;
  const map=new Map();
  for(const n of T.notes){
    const t=Math.round(n.t*1000)/10;
    if(!map.has(t))map.set(t,{t,l:0,h:0});
    const e=map.get(t);
    if(n.p===36||n.p===35)e.l=1;else e.h=Math.max(e.h,n.p===38||n.p===40?1:.47);
  }
  const hits=[...map.values()].sort((a,b)=>a.t-b.t);
  if(hits.length<4)return null;
  const [lo,hi]=envelope(mono,sr,[155,105,220,130,180][pass%5]),len=lo.length;
  const power=j=>Math.max(lo[j]||0,hi[j]||0);
  let anchors=[];
  try{
    if(T.instructions?.startsWith(prefix)){
      const info=JSON.parse(T.instructions.slice(prefix.length));
      if(info.duration>0&&Math.abs(info.duration*100-len)<150)
        anchors=info.starts.filter(([b,t])=>Number.isInteger(b)&&T.barSec[b]!=null&&t>=0&&t<=info.duration).map(([b,t])=>[T.barSec[b]*100,t*100]);
    }
  }catch(e){/* 외부 GP의 지시문은 사용하지 않는다. */}
  const peak=[];
  for(let j=0;j<len;j++)if(power(j)>.15&&power(j)>power(j-1)&&power(j)>=power(j+1))peak.push(j);
  if(peak.length<4)return null;
  // 첫 타격 앞의 인트로도 검색한다. 반복 리듬은 화면 전환 시각과 입력 빠르기를 참고한다.
  const start=anchors[0]?.[1]||0;
  const seeds=peak.filter(j=>j>=start-300&&j<start+6000+hits[0].t*1.6)
    .sort((a,b)=>power(b)-power(a)).slice(0,180);
  if(!seeds.length)return null;
  const firstAttack=peak.find(j=>power(j)>.4);
  if(firstAttack!=null && !seeds.includes(firstAttack))seeds.push(firstAttack);
  // 도입부가 반복돼도 후반 필인과 마지막 타격까지 후보 선택에 참여한다.
  const sample=hits.filter((_,i)=>i%Math.ceil(hits.length/240)===pass%Math.ceil(hits.length/240));
  function fit(set,off,rate){
    let sum=0,w=0;
    for(const e of set){
      const j=Math.round(off+e.t*rate);
      w+=Math.max(e.l,e.h);
      if(j>=0&&j<len)sum+=Math.max(e.l*(.75*lo[j]+.25*hi[j]),e.h*(.8*hi[j]+.2*lo[j]));
    }
    return sum/w;
  }
  let best=-Infinity,offset=0,rate=1;
  function test(set,o,r){
    // 첫 마디가 음원 앞에서 시작하는 못갖춘마디와 앞부분의 빈 마디를 허용한다.
    if(o+hits[0].t*r< -5||o+hits.at(-1).t*r>len+5)return;
    let v=fit(set,o,r)-.05*Math.abs(1-r)-.000006*Math.max(0,o);
    // 같은 리듬을 한 마디 늦게 잡는 경우, 도입부의 첫 강한 타격도 비교한다.
    if(firstAttack!=null && Math.abs(o+hits[0].t*r-firstAttack)<10)v+=.085;
    if(anchors.length)v+=.12*anchors.reduce((s,[x,y])=>s+Math.max(0,1-Math.abs(o+r*x-y)/150),0)/anchors.length;
    if(v>best){best=v;offset=o;rate=r;}
  }
  for(let q=130;q<=320;q++){
    if(q%10===0){await new Promise(r=>setTimeout(r,0));if(!alive())return null;}
    for(const j of seeds)test(sample,j-hits[0].t*q/200,q/200);
  }
  // 첫 소리가 작을 때에도 악보 템포의 전체 허용 구간을 별도로 훑는다.
  const minOffset=Math.ceil(-hits[0].t),last=Math.min(minOffset+12000,Math.floor(len-hits.at(-1).t));
  for(let o=minOffset;o<=last;o++)test(sample,o,1);
  if(!Number.isFinite(best))return null;
  const base=rate,o0=offset,whole=hits.filter((_,i)=>!(i%Math.ceil(hits.length/350)));
  best=-Infinity;
  for(let i=-60;i<=60;i++)for(let d=-6;d<=6;d++)test(whole,o0+d,base+i*.0001);
  if(fit(whole,offset,rate)<.24)return null;
  const pts=[],bounds=T.barSec.concat(T.endSec);
  let first=0,shift=0;
  for(let b=0;b<T.barSec.length;b++){
    let end=first;
    while(end<hits.length&&hits[end].t<bounds[b+1]*100-.05)end++;
    const set=hits.slice(first,end);first=end;
    let delta=0,top=-1;
    if(set.length)for(let d=-9;d<=9;d++){
      const v=fit(set,offset+shift+d,rate)-Math.abs(d)*.012-Math.abs(shift+d)*.003;
      if(v>top){delta=d;top=v;}
    }
    if(top>.22)shift=clamp(shift+delta,-18,18);
    pts.push((offset+shift)/100+rate*bounds[b]);
  }
  pts.push((offset+shift)/100+rate*T.endSec);
  if(!pts.every((v,i)=>Number.isFinite(v)&&(!i||v>pts[i-1])))return null;
  return {method:'drum',by:which||'',scoreBpm:T.bpm,bpm:Math.round(T.bpm/rate*100)/100,off:pts[0],pts,conf:Math.round(best*40)/10,nudge:0,shifts:[]};
}
function scaled(f,w,h){
  const r=region(f);
  if(!r)return null;
  const x=Math.floor(r.x*w/f.w),y=Math.floor(r.y*h/f.h);
  return {x,y,w:Math.ceil((r.x+r.w)*w/f.w)-x,h:Math.ceil((r.y+r.h)*h/f.h)-y,drum:true};
}
// 서로 다른 대역과 표본에서 얻은 두 시간표를 원래 타격에 대입한다.
// 쉼표에는 타격 시각을 만들지 않는다. 어긋난 마디가 하나라도 있으면 후보만 반환한다.
function auditTiming(mono,sr,T,left,right){
  const n=T.barSec.length,bounds=T.barSec.concat(T.endSec);
  const valid=p=>p?.length===n+1&&p.every((x,j)=>Number.isFinite(x)&&(!j||x>p[j-1]));
  if(!valid(left)||!valid(right))return null;
  const [low,high]=envelope(mono,sr,145),pts=left.map((x,i)=>(x+right[i])/2);
  const rows=Array.from({length:n},()=>({count:0,spread:0,power:0,residual:[],outside:false}));
  const notes=T.notes.slice().sort((a,b)=>a.t-b.t);
  let b=0;
  for(const hit of notes){
    while(b+1<n&&hit.t>=bounds[b+1]-.00001)b++;
    const f=(hit.t-bounds[b])/(bounds[b+1]-bounds[b]),row=rows[b];
    const at=p=>p[b]+f*(p[b+1]-p[b]);
    const t=at(pts),idx=Math.round(t*100);
    row.count++;
    row.spread=Math.max(row.spread,Math.round(Math.abs(at(left)-at(right))*1000));
    if(f<-.001||f>=1||t<0||t>=mono.length/sr){row.outside=true;continue;}
    const band=hit.p===35||hit.p===36?low:high;
    let peak=0,lag=0;
    for(let d=-8;d<=8;d++){
      const v=band[idx+d]||0;
      // 심벌의 잔향이 뒤에서 커져도 새 타격의 첫 국소 피크와 구분한다.
      if(v<.24||v<(band[idx+d-1]||0)||v<=(band[idx+d+1]||0))continue;
      if(!peak||v/(1+Math.abs(d)*.35)>peak/(1+Math.abs(lag)*.35)){peak=v;lag=d;}
    }
    if(peak>=.24)row.residual.push(Math.abs(lag)*10);
    row.power+=band[idx]||0;
  }
  const failed=[];
  let active=0;
  rows.forEach((r,i)=>{
    if(!r.count)return;
    active++;
    r.power/=r.count;
    r.error=r.residual.length?median(r.residual):Infinity;
    if(r.outside||r.spread>60||r.error>40||r.power<.24||r.residual.length<Math.ceil(r.count*.35))failed.push(i+1);
  });
  return {pts,active,failed,rows,ok:active>0&&!failed.length};
}
/* 끝까지 통과하지 못하는 마디가 있어도 멈추지 않고 돌던 것을 고침 (2026-12-23 수호, 451차 화면: 「너무 오래걸려 프로그램 내에서 추천해주고 ai추천은 버튼으로 만들어줘''」).
   네 번 이어서 나아지지 않거나 열 번이면 그때까지 가장 나은 것을 추천하고, 근거가 부족한 마디는 doubts 로 알린다. */
function smoothDoubts(pts,T,doubts){
  const bad=new Set(doubts.map(n=>n-1)),n=pts.length-1,bs=[...T.barSec,T.endSec],out=pts.slice();
  for(let a=0;a<n;a++){
    if(!bad.has(a))continue;
    let b=a;while(bad.has(b+1))b++;
    if(b+1>=n){   // 곡 끝: 앞 여덟 마디의 빠르기로 이어 간다
      const rate=[];for(let k=a-1;k>=0&&rate.length<8;k--)if(!bad.has(k)&&bs[k+1]>bs[k])rate.push((pts[k+1]-pts[k])/(bs[k+1]-bs[k]));
      if(rate.length>=3){const v=median(rate);for(let k=a+1;k<=n;k++)out[k]=pts[a]+(bs[k]-bs[a])*v;}
    }else if(b>a&&a>0)for(let k=a+1;k<=b;k++)out[k]=pts[a]+(bs[k]-bs[a])/(bs[b+1]-bs[a])*(pts[b+1]-pts[a]);
    a=b;
  }
  return out.every((v,i)=>!i||v>out[i-1])?out:pts;
}
async function verifySync(mono,sr,T,{alive=()=>true,progress=()=>{},other=null,firstPass=0,rounds=10}={}){
  let previous=null,best=null,stale=0;
  for(let round=1;alive();round++){
    if(round>rounds||best&&stale>=4){
      const few=best&&best.failed.length<=Math.max(2,best.active*.25);
      return best?{...best,pts:few?smoothDoubts(best.pts,T,best.failed):best.pts,ok:few,doubts:best.failed,round:round-1}:null;
    }
    const src=round%2===0&&other?other:{mono,sr};
    progress(round,best);
    const candidate=await sync(src.mono,src.sr,T,'drums',firstPass+round-1,alive);
    if(!alive())break;
    if(candidate&&previous){
      const report=auditTiming(mono,sr,T,previous.pts,candidate.pts);
      if(report&&other){
        const check=auditTiming(other.mono,other.sr,T,previous.pts,candidate.pts);
        report.failed=[...new Set([...report.failed,...check.failed])];
        report.ok=report.ok&&check.ok;
        report.otherRows=check.rows;
      }
      if(report&&(!best||report.failed.length<best.failed.length)){best=report;stale=0;}else stale++;
      if(report?.ok&&alive())return {...report,round};
    }
    previous=candidate;
    if(round>=2)await painted();
  }
  return null;
}

// AI 가 보낸 타격 목록만으로 쓴 GP. 확실하지 않다고 한 마디는 비워 둔다.
function answersGP(title,answers,count,bpm,a){
  const m=draft(title),got=new Map(answers),n=count||Math.max(...got.keys())+1;
  m.shared=true;m.bars=Array.from({length:n},(_,i)=>got.get(i)?cloneBar(got.get(i)):Array.from({length:16},()=>[]));
  m.preview=m.bars.map(()=>'');m.bpm=bpm||120;m.once={mode:'once',kept:[],blank:[],style:''};
  return toGP(m,a);
}
const slotText=bar=>bar.map((s,k)=>s.length?(k+1)+'칸 '+s.map(id=>drumLabels.find(x=>x[0]===id)?.[1]||id).join('+'):'').filter(Boolean).join(' / ')||'빈 마디';
// 7번에서 만든 드럼 GP 도 같은 보관함에 남긴다
async function keepGP(m,bytes){
  const keep=root.UploadProof?.keep;if(!keep||!m.proofAI)return;
  await keep.put(await keep.key(await keep.text(JSON.stringify([m.title,m.proofAI.at])),'드럼','7:'+m.proofAI.mode),{part:'드럼',mode:m.proofAI.mode,title:m.title,count:m.bars.length,proof:m.proofAI,bytes:new Uint8Array(bytes)});
}
root.SoohoDrums={isSticking,answersGP,slotText,keepGP,toTray,slotEvidence,swaps,learnedSwaps,learnDrums,applySwaps,onceDone,chooseMode,renderPartProof:(bytes,a,only)=>renderProof(null,a,bytes,only),auditTiming,verifySync,partHold,pendingDrums,inspectDraft,rowSlices,compareReadings,notation,installTabTuplets,tabStemCenter,inkStaffLines,lowerRests,installRests,printedTempo,sheetTempo,suggestTempo,textTempo,probe,find,barStrokes,readRow,region,scaled,draft,append,toGP,review,recall,files,sync,compareBars};
})(typeof window==='undefined'?globalThis:window);
