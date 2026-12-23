'use strict';
/* 13번: 한 영상에서 기타 1과 기타 2를 한 번에 (2026-12-24)
   화면과 캡처·PDF는 7번(capture7.html)이고 tools/make13.js 가 이어 준다. 여기에는 13번에만 있는 일을 둔다.
   1) 두 파트 나누기: 줄 왼쪽 위에 찍힌 마디 번호가 처음부터 다시 시작하는 곳을 찾는다. 위아래로 함께 나오면 세로줄 자리가 같은 것으로 안다.
   2) 한 줄씩 정밀 판독(pair-reader.js) → 파트마다 PDF와 GP. */
(function(root){
const R=root.PairReader||(typeof require==='function'?require('./pair-reader.js'):null);
const med=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[b.length>>1]:0;};
/* 캡처한 그림 한 장에서 악보 줄(오선, 타브, 오선+타브)을 찾는다 */
function rowsOf(f){
  const st=R.staves(f),out=[];
  for(let i=0;i<st.length;i++){
    const a=st[i],b=st[i+1];
    if(a.n===5&&b?.n===6&&b.ys[0]-a.ys[4]<b.gap*9){out.push({top:a.ys[0],bot:b.ys[5],gap:b.gap,tab:true});i++;}
    else out.push({top:a.ys[0],bot:a.ys.at(-1),gap:a.gap,tab:a.n===6});
  }
  return out;
}
function cut(f,y0,y1){
  y0=Math.max(0,Math.round(y0));y1=Math.min(f.h,Math.round(y1));const g=R.gray(f);
  return {w:f.w,h:y1-y0,g:g.slice(y0*f.w,y1*f.w),y0};
}
/* 그림 가장자리에 걸린 위·아래 줄의 조각과 줄 아래 멀리 있는 글자(주소, 쪽 번호)를 뺀다 */
function trim(f,row){
  const g=R.gray(f),{w,h}=f,G=row.gap,blank=y=>{let n=0;for(let x=0;x<w;x++)if(g[y*w+x]<170&&++n>1)return false;return true;};
  let y0=0,y1=h;
  if(!blank(0)){let y=0;while(y<row.top-G&&!blank(y))y++;if(y<G*1.3)y0=y;}
  let y=Math.ceil(row.bot+G*.6),run=0,last=y;
  for(;y<h;y++){if(blank(y)){if(++run>=G*.55&&y>row.bot+G*2.2){y1=Math.min(h,last+Math.round(G*.5));break;}}else{run=0;last=y;}}
  return [y0,Math.max(y1,Math.ceil(row.bot+G*.8))];
}
/* list: [{f,t}] → 줄마다 {src 자리, 마디 수, 찍힌 번호 점수, 왼쪽 자리} */
function units(list){
  const out=[];
  list.forEach(({f,t},from)=>{
    const rows=rowsOf(f);
    rows.forEach((row,k)=>{
      const lo=k?(rows[k-1].bot+row.top)/2:0,hi=rows[k+1]?(row.bot+rows[k+1].top)/2:f.h;
      let part=cut(f,lo,hi);const [a,b]=trim(part,{...row,top:row.top-part.y0,bot:row.bot-part.y0});
      part={...cut(part,a,b),y0:part.y0+a};
      const S=R.system(part);if(!S||!S.bars.length)return;
      // 종이 색: 제목이 덮인 어두운 첫 화면을 가려낸다
      const hist=new Uint32Array(256);for(let i=0;i<part.g.length;i+=7)hist[part.g[i]]++;
      let paper=0;for(let i=1;i<256;i++)if(hist[i]>=hist[paper])paper=i;
      out.push({f:{w:part.w,h:part.h,g:part.g},y0:part.y0,from,t,tab:!!S.tab,left:S.left,G:S.G,bars:S.bars.length,xs:S.bars.map(b=>b.x1),paper,rowsInShot:rows.length,
        mark:mark(part,S)});
    });
  });
  // 같은 줄이 잇달아 두 번 찍힌 것(제목이 덮인 화면, 다시 나온 화면)은 밝은 것 하나만
  const same=(a,b)=>a.bars===b.bars&&a.tab===b.tab&&[0,b.left-a.left].some(d=>a.xs.every((x,i)=>Math.abs(x+d-b.xs[i])<a.G*.25));
  const keep=[];
  for(const u of out){
    const p=keep.at(-1);
    if(p&&p.from!==u.from&&Math.abs(p.t-u.t)>.05&&same(p,u)&&(Math.abs(p.paper-u.paper)>25||alike(p,u))){if(u.paper>p.paper+25)keep[keep.length-1]={...u,t:p.t};continue;}
    keep.push(u);
  }
  return keep;
}
function alike(a,b){
  // 똑같이 생긴 줄이 이어지는 곡이 많다. 찍힌 번호까지 같을 때만 같은 줄로 보고, 번호가 없으면 둘 다 남긴다
  if(!Array.isArray(a.mark)||!Array.isArray(b.mark)||a.mark.length!==b.mark.length||a.mark.some((v,i)=>far(v,b.mark[i])>.06))return false;
  if(Math.abs(a.f.h-b.f.h)>3||a.f.w!==b.f.w)return false;
  const h=Math.min(a.f.h,b.f.h),w=a.f.w;let off=0,all=0;
  for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){const p=a.f.g[y*w+x]<120,q=b.f.g[y*w+x]<120;if(p||q)all++;if(p!==q&&(p?b.f.g[y*w+x]>200:a.f.g[y*w+x]>200))off++;}
  return off<all*.02;
}
/* 줄 왼쪽 위에 찍힌 마디 번호의 숫자 조각. 글꼴을 미리 알 필요가 없다: 아래 fit 이 이 악보의 글꼴을 스스로 배운다 */
const MW=10,MH=14;
function mark(f,S){
  const g=S.score.gap,x0=Math.max(0,Math.round(S.left-g*2)),x1=Math.min(f.w,Math.round(S.left+g*5)),y1=Math.round(S.score.ys[0]-g*.2),w=x1-x0;
  if(y1<g)return null;
  const m=new Uint8Array(w*y1);for(let y=0;y<y1;y++)for(let x=0;x<w;x++)if(f.g[y*f.w+x+x0]<205)m[y*w+x]=1;
  const cs=R.comps(m,w,y1),ok=cs.filter(c=>c.h>=g*.8&&c.h<=g*2.2&&c.w>=g*.2&&c.w<=c.h*2.4&&c.y1<y1-1&&c.y0>0).sort((a,b)=>a.x0-b.x0),groups=[];
  for(const c of ok){const q=groups.find(q=>{const z=q.at(-1);return Math.abs(z.y1-c.y1)<g*.3&&Math.abs(z.h-c.h)<g*.35&&c.x0-z.x1<g*.7;});if(q)q.push(c);else groups.push([c]);}
  const best=groups.filter(q=>q.length<=3&&x0+q[0].x0<S.left+g*1.6).sort((a,b)=>a[0].x0-b[0].x0)[0];
  if(best?.some(c=>c.w>c.h*.95))return 'joined';   // 두 숫자가 붙어 찍힌 줄은 증거로 쓰지 않는다
  return best?best.map(c=>{
    const v=new Float32Array(MW*MH+1);
    for(let y=c.y0;y<=c.y1;y++)for(let x=c.x0;x<=c.x1;x++)if(cs.lab[y*w+x]===c.id)v[Math.min(MH-1,Math.floor((y-c.y0)/c.h*MH))*MW+Math.min(MW-1,Math.floor((x-c.x0)/c.w*MW))]+=MW*MH/(c.w*c.h);
    for(let i=0;i<MW*MH;i++)v[i]=Math.min(1,v[i]);v[MW*MH]=c.w/c.h*12;return v;
  }):null;
}
const far=(a,b)=>{let d=0;for(let i=0;i<a.length;i++)d+=Math.abs(a[i]-b[i]);return d/a.length;};
/* 이 순서가 맞다면 찍힌 번호가 되어야 할 숫자를 붙여 보고, 같은 숫자끼리 정말 닮았는지 센다 */
function fit(parts){
  const bag=new Map();let seen=0,bad=0;const all=[];
  for(const part of parts)for(const u of part){
    if(!u.mark||u.mark==='joined')continue;const s=String(u.first);seen++;
    if(s.length!==u.mark.length){bad++;continue;}
    u.mark.forEach((v,i)=>{const e={v,ch:s[i],u};all.push(e);if(!bag.has(e.ch))bag.set(e.ch,[]);bag.get(e.ch).push(e);});
  }
  const wrong=new Set();
  for(const e of all){
    let own=9,other=9;
    for(const [ch,list] of bag){let d=9;for(const q of list)if(q!==e&&q.u!==e.u)d=Math.min(d,far(e.v,q.v));if(ch===e.ch)own=d;else other=Math.min(other,d);}
    if(own===9?other<.09:other<own-.02)wrong.add(e.u);
  }
  return {seen,bad:bad+wrong.size};
}
function walk(list){let n=1;for(const u of list){u.first=n;n+=u.bars;}return n-1;}
/* 두 파트로 나눈다 */
function divide(list){
  const shots=[];for(const u of list){const z=shots.at(-1);if(z&&(z[0].from===u.from||Math.abs(z[0].t-u.t)<.05))z.push(u);else shots.push([u]);}
  // 위아래로 함께: 한 화면의 두 줄은 세로줄 자리가 같다
  const pairs=shots.filter(s=>s.length===2),line=k=>pairs.filter(([a,b])=>a.bars===b.bars&&a.xs.every((x,i)=>Math.abs(x-a.xs[0]-b.xs[i]+b.xs[0])<a.G*k)).length;
  let stack=null;
  if(pairs.length>=2&&pairs.length>shots.length*.6&&line(2.5)>pairs.length*.8){
    const a=shots.map(s=>s[0]),b=shots.flatMap(s=>s.slice(1)),bars=[walk(a),walk(b)];
    stack={how:'stack',parts:[a,b],bars,...fit([a,b])};stack.sure=bars[0]===bars[1]&&(stack.seen>=2?stack.bad<=stack.seen*.12:line(.4)>pairs.length*.9);
    if(stack.sure)return stack;
  }
  // 차례로: 번호가 다시 처음부터 맞아 들어가는 곳
  // 첫 줄만 안으로 들여 쓴 악보면 그 자리가 다시 나오는 줄이 가장 큰 단서다
  const own=Math.abs(list[0].left-med(list.map(u=>u.left)))>list[0].G;
  const n1=walk(list),whole=fit([list]);let best=null;
  for(let k=1;k<list.length;k++){
    const A=list.slice(0,k),B=list.slice(k),bars=[walk(A),walk(B)],f=fit([A,B]);
    // 새 파트의 첫 줄은 악기 이름 때문에 첫 줄과 같은 자리에서 시작하고 번호가 없다
    const start=!B[0].mark||String(B[0].first)==='1'&&B[0].mark.length===1,indent=Math.abs(B[0].left-list[0].left)<list[0].G*.5;
    const cost=f.bad+(start?0:1)+(indent?0:own?2:.8)+Math.min(1.5,Math.abs(bars[0]-bars[1])*.1);
    if(!best||cost<best.cost)best={k,cost,bars,...f,start,indent};
  }
  if(stack&&(!best||stack.bad+.5<best.cost)){stack.parts.forEach(walk);return stack;}
  if(!best)return {how:'one',parts:[list,[]],bars:[n1,0],sure:false,...whole};
  return at(list,best.k,{...best,sure:best.seen>=4?best.bad<=best.seen*.12&&whole.bad>best.bad+1:best.indent&&(own||best.bars[0]===best.bars[1])});
}
/* 수호가 직접 고른 자리에서 나눈다 */
function at(list,k,more){const parts=[list.slice(0,k),list.slice(k)],bars=parts.map(walk);return {how:'turn',sure:true,...fit(parts),...more,parts,bars,k};}
/* 줄이 바뀐 시각으로 빠르기를 잰다 (온음표 4박 기준) */
function tempo(part,beats=4){
  const v=[];for(let i=1;i+1<part.length;i++){const d=part[i+1].t-part[i].t;if(d>0)v.push(60*beats*part[i].bars/d);}
  if(v.length<3)return 0;const m=med(v),ok=[];
  // 가운데 값 둘레의 줄만 모아 전체 길이로 다시 잰다
  let bars=0,sec=0;for(let i=1;i+1<part.length;i++){const d=part[i+1].t-part[i].t;if(d>0&&Math.abs(60*beats*part[i].bars/d-m)<m*.12){bars+=part[i].bars;sec+=d;ok.push(i);}}
  return sec?Math.round(60*beats*bars/sec):Math.round(m);
}
root.Pair13={rowsOf,trim,units,divide,at,walk,tempo};
if(typeof module!=='undefined')module.exports=root.Pair13;
})(typeof window!=='undefined'?window:globalThis);

/* ───── 화면: 7번이 capture13 연결을 부르면 시작한다 ───── */
if(typeof window!=='undefined')window.Cap13={attach(A){
  const {S,$,mk,radio,setRadio,setSt}=A,both=()=>radio('guitar')==='3';
  const css=document.createElement('style');
  css.textContent=`
  body.both .solo{display:none!important} body:not(.both) .duo{display:none!important}
  #duoCard .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:12px}
  #duoCard article{border:2px solid var(--g);border-radius:12px;padding:12px;min-width:0;display:flex;flex-direction:column;gap:10px}
  #duoCard h3{margin:0;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .g1{--g:#c2410c}.g2{--g:#2454a6}
  .gtag{background:var(--g);color:#fff;border-radius:999px;padding:3px 12px;font-size:14px;font-weight:700;white-space:nowrap}
  #duoCard .get{display:grid;grid-template-columns:1fr 1fr;gap:8px} #duoCard .get button{padding:12px 6px;font-weight:700}
  #duoCard .get button.main{background:var(--g);border-color:var(--g);font-size:16px}
  #duoCard .fact{min-height:3.2em;margin:0} #duoCard .page{display:block;width:100%;height:430px;border:1px solid var(--line);background:#fafbfd;object-fit:cover;object-position:top} #duoCard .page:not([src]){visibility:hidden}
  #duoCard figure{margin:0 0 10px} #duoCard figure img{max-width:100%;display:block;border:1px solid var(--line);background:#fff}
  .sys .side{flex:none;display:flex;flex-direction:column;gap:6px;align-items:stretch;width:112px} .sys .side button{padding:6px 4px;font-size:14px}`;
  document.head.append(css);
  const cards=[...document.querySelectorAll('.wrap>.card')],[one,two,...rest]=cards;rest.forEach(c=>c.classList.add('solo'));
  const card=document.createElement('div');card.className='card duo';card.id='duoCard';
  card.innerHTML=`<h2><span class="stepno">3</span> 기타 1 · 기타 2 악보</h2>
  <div id="duoSet"></div>
  <div class="row"><button id="duoMake" class="main" type="button" disabled>두 기타 악보 만들기</button><button id="duoZip" type="button" disabled>4개 한꺼번에 받기 (ZIP)</button></div>
  <p id="duoSay" class="muted" role="status" style="min-height:3em;margin:6px 0">캡처가 끝나면 두 기타의 PDF와 GP가 저절로 만들어집니다.</p>
  <div class="cols">${[1,2].map(n=>`<article class="g${n}"><h3><span class="gtag">기타 ${n}</span><span id="duoBars${n}"></span></h3>
    <div class="get"><button id="duoPdf${n}" class="main" type="button" disabled>기타 ${n} PDF 받기</button><button id="duoGp${n}" class="main" type="button" disabled>기타 ${n} GP 받기</button></div>
    <p id="duoFact${n}" class="muted fact"></p>
    <img id="duoPage${n}" class="page" alt="기타 ${n} 첫 쪽">
    <details><summary id="duoDoubt${n}">원본과 대조할 마디</summary><div id="duoList${n}" style="margin-top:8px"></div></details></article>`).join('')}</div>
  <div id="duoMsg" class="muted" role="status" style="min-height:1.6em;margin-top:6px"></div>`;
  two.after(card);
  // 제목·가수와 「그리는 방법」은 7번에 있는 것을 자리만 옮겨 쓴다
  const moved=[$('title').closest('.row'),$('artist').closest('.row'),$('songTools'),document.querySelector('input[name=draw]').closest('.row')].map(el=>{const mark=document.createComment('');el.before(mark);return [el,mark];});
  const solo=[$('astraPart'),$('autoAstra')?.closest('label'),$('autoAstra')?.closest('label')?.nextElementSibling,$('astraReview'),$('drumGp'),$('capHint'),$('capPdf')?.closest('.row')].filter(Boolean);
  solo.forEach(el=>el.classList.add('solo'));
  let made=null,busy=false,pick=null,job=0;
  function mode(){
    document.body.classList.toggle('both',both());
    for(const [el,mark] of moved)both()?$('duoSet').append(el):mark.after(el);
    $('duoMake').disabled=busy||S.busy||!S.systems.some(s=>s.on);
    marks();
  }
  document.querySelectorAll('input[name=guitar]').forEach(e=>e.addEventListener('change',mode));
  /* 캡처한 줄마다 어느 기타인지 보이고, 틀렸으면 그 줄에서 다시 나눈다 */
  function marks(){
    document.querySelectorAll('.sys .side').forEach(e=>e.remove());
    if(!both()||!S.systems.length)return;
    const rows=[...document.querySelectorAll('#sysList .sys,#sysMore .sys')];
    rows.forEach((row,i)=>{
      const s=S.systems[i];if(!s)return;const side=document.createElement('div');side.className='side';
      const tag=document.createElement('span');tag.className='gtag g'+(s.duo===2?2:1);tag.style.textAlign='center';
      tag.textContent=!s.on||s.duo===0?'안 씀':s.duo===3?'기타 1·2':s.duo?'기타 '+s.duo:'—';side.append(tag);
      if(i){const b=document.createElement('button');b.type='button';b.textContent='여기부터 기타 2';b.disabled=busy;b.onclick=()=>{pick=S.systems[i];make();};side.append(b);}
      row.firstChild.after(side);
    });
  }
  const list=A.renderSysList;
  A.hook.rendered=()=>{marks();$('duoMake').disabled=busy||S.busy||!S.systems.some(s=>s.on);};
  const ready=on=>{for(const n of [1,2])$('duoPdf'+n).disabled=$('duoGp'+n).disabled=!on;$('duoZip').disabled=!on;};
  function clear(){made=null;ready(false);for(const n of [1,2]){$('duoBars'+n).textContent=$('duoFact'+n).textContent='';$('duoPage'+n).removeAttribute('src');$('duoList'+n).replaceChildren();$('duoDoubt'+n).textContent='원본과 대조할 마디';}$('duoMsg').textContent='';}
  A.hook.captured=()=>{pick=null;clear();$('duoSay').textContent='캡처가 끝나면 두 기타의 PDF와 GP가 저절로 만들어집니다.';};
  const pause=()=>new Promise(r=>setTimeout(r,0));
  const key=()=>[S.systems.map(s=>[s.src.width,s.src.height,Math.round((s.t||0)*10),+s.on].join('.')).join('|'),pick?S.systems.indexOf(pick):'',$('title').value.trim(),$('artist').value.trim(),$('showTitle').checked,$('showArtist').checked,radio('draw'),radio('staves'),document.querySelector('meta[name=sooho-upgrade]').content].join('#');
  function fileName(n){const g=S.guitar,a=S.autoPart;S.guitar=n;S.autoPart=null;try{return A.pdfName().slice(0,-4);}finally{S.guitar=g;S.autoPart=a;}}
  function show(m){
    made=m;ready(true);
    m.parts.forEach((p,i)=>{
      const n=i+1;$('duoBars'+n).textContent=p.bars+'마디 · '+p.pages+'쪽';$('duoFact'+n).textContent=p.fact;$('duoPage'+n).src=p.page;
      $('duoDoubt'+n).textContent=p.doubt.length?'원본과 대조할 마디 '+p.doubt.length+'개 · '+p.doubt.map(d=>d.n).join(', '):'원본과 대조할 마디 없음';
      $('duoList'+n).replaceChildren(...p.doubt.map(d=>{const f=document.createElement('figure'),c=document.createElement('figcaption'),im=document.createElement('img');c.textContent=d.n+'마디';im.loading='lazy';im.src=d.img;im.alt=d.n+'마디 원본';f.append(c,im);return f;}));
    });
    $('duoSay').textContent=m.say;
  }
  async function make(){
    if(busy||S.busy||!both())return;
    const act=S.systems.filter(s=>s.on),captured=S.systems,my=++job,live=()=>my===job&&captured===S.systems;if(!act.length)return;
    busy=true;$('duoMake').disabled=true;S.busy=true;A.setGo(true);clear();marks();
    const step=(t,p)=>setSt(t,p);
    try{
      const id=key(),old=await A.kvGet('pair13');
      if(old?.id===id){captured.forEach((s,i)=>s.duo=old.duo[i]);show(old.made);setSt('다 됐어요: 만들어 둔 악보 4개를 꺼냈습니다',100,true);return;}
      step('두 기타를 나누는 중…',80);await pause();
      const shots=[];for(const s of act){shots.push({f:A.canvasToFrame(s.src),t:s.t||0});if(shots.length%8===0)await pause();}
      const all=root13.units(shots);shots.length=0;
      if(!all.some(u=>u.tab))throw Error('캡처한 그림에서 여섯 줄 타브를 찾지 못했습니다.');
      let d=root13.divide(all);
      if(pick){const k=all.findIndex(u=>act[u.from]===pick);if(k>0)d=root13.at(all,k);}
      captured.forEach(s=>s.duo=0);d.parts.forEach((p,i)=>p.forEach(u=>{const s=act[u.from];s.duo=s.duo&&s.duo!==i+1?3:i+1;}));marks();
      if(!d.parts[1].length||d.parts.some(p=>!p.some(u=>u.tab)))throw Error('기타 2가 시작하는 곳을 찾지 못했습니다. 위의 캡처한 악보에서 [여기부터 기타 2]를 눌러 주세요.');
      const draw=u=>{const c=mk(u.f.w,u.f.h);c.getContext('2d').drawImage(act[u.from].src,0,-u.y0);return c;};
      // 숫자는 공용 엔진이 먼저 읽고, 그 글꼴을 배워 두 기타를 같은 견본으로 다시 읽는다
      const reads=[];let done=0;const total=all.filter(u=>u.tab).length;
      for(const part of d.parts){
        const tabs=part.filter(u=>u.tab),cs=tabs.map(draw);
        const rec=await TabScan.recognize(cs,{capturePair:Cap7.pairedFrets,title:'',artist:'',ai:false,archive:false,solfa:false,chords:false,lyrics:false,onProgress:i=>step('악보 읽는 중 · '+Math.min(total,done+i)+' / '+total+'줄',82+10*(done+i)/total)});
        if(!live())return;done+=tabs.length;
        tabs.forEach((u,i)=>{const m=rec.models[i]||{};
          u.digits=(m.digits||[]).map(q=>({label:q.label,x:q.x,y:q.y,box:q.box}));
          u.heard=(m.noteBeat?.systems||[]).flatMap(s=>s.bars.map(b=>({x0:b.x0,x1:b.x1,units:b.units,events:b.events.map(e=>({x:e.x,units:e.units,rest:!!e.rest}))})));});
        reads.push({rec,cs,printed:rec.report?.printedBpm||rec.tab.report?.printedBpm||0});
      }
      const T=PairReader.learn(all.filter(u=>u.digits?.length)),bpm=reads.map(r=>r.printed).find(Boolean)||root13.tempo(d.parts[0])||root13.tempo(d.parts[1])||120;
      const out={say:'',parts:[]};
      for(const [i,part] of d.parts.entries()){
        step('기타 '+(i+1)+' PDF와 GP 만드는 중…',93+3*i);await pause();if(!live())return;
        const n=i+1,name=fileName(n),read=PairReader.toTab(part.map(u=>({f:u.f,digits:u.digits||[],heard:u.heard||[]})),{T}),by=part.map(()=>[]);
        for(const b of read.bars)by[b.at.page].push(b);
        const bars=[],doubt=[];let at=0;
        part.forEach((u,k)=>{
          let got=by[k];const lost=got.length!==u.bars;   // 마디는 어떤 경우에도 없애지 않는다
          if(lost)got=Array.from({length:u.bars},(_,q)=>got[q]||{beats:[{units:16,notes:[],rest:true}]});
          got.forEach((b,q)=>{if(u.tab&&(lost||b.at?.sure===false))doubt.push({n:at+q+1,u,x0:b.at?.left??(q?u.xs[q-1]:u.left),x1:b.at?.edge??u.xs[q]});});
          bars.push(...got.map(b=>({beats:b.beats})));at+=u.bars;
        });
        const tab={tuning:[40,45,50,55,59,64],title:$('title').value.trim()||name,artist:$('artist').value.trim(),capo:0,key:{accidentals:0},bpm,instrument:'electric',timeSig:[4,4],bars,systems:part.map(u=>u.bars)};
        // 줄마다 잘린 자리가 달라도 오른쪽 끝 세로줄을 한 줄로 맞춘다
        const right=[...part].map(u=>u.xs.at(-1)).sort((a,b)=>a-b)[part.length>>1],wide=[...part].map(u=>u.f.w).sort((a,b)=>a-b)[part.length>>1];
        const level=(c,u)=>{const dx=right-u.xs.at(-1);if(c.width===wide&&Math.abs(dx)<3)return c;const q=mk(wide,c.height),x=q.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,q.width,q.height);x.drawImage(c,dx,0);return q;};
        const cs=part.map(draw),track={...TabGP.INSTRUMENTS.electric,name:TabGP.INSTRUMENTS.electric.name+' '+n},set={instrumentInfo:track,tabber:'유튜브 악보 캡처 13',keepX:true};
        const o={title:($('title').value.trim()||name.replace(/\(기타\d\)$/,''))+' (기타 '+n+')',showTitle:$('showTitle').checked,showArtist:$('showArtist').checked,lyric:'cap',solfa:'off',clean:$('clean').checked,gap:+$('gapSel').value||1,preview:'pdf',list:cs.map((c,k)=>({src:level(c,part[k]),g:part[k].G}))};
        let pages;
        if(radio('draw')==='new'){const rows=tab.systems;pages=await A.drawNew(TabGP.writeGp({...tab,title:o.showTitle?o.title:'',artist:o.showArtist?tab.artist:''},set),rows);if(!live())return;}
        else pages=A.layout(o);
        const pdf=await A.makePdf(pages);if(!live())return;
        const paint=A.fullPage.get(pages[0]),first=paint?paint():pages[0],small=mk(900,Math.round(900*first.height/first.width));
        {const x=small.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(first,0,0,small.width,small.height);if(paint)first.width=first.height=1;}
        const extra=pdf.length<=30*1048576?[['Content/sooho-src/'+name+'.pdf',pdf]]:[];
        const times=part.map(u=>Math.round(u.t*1000)/1000);
        if(d.how==='turn'&&times.length>=4&&S.vdur>0&&times.every((t,k)=>!k||t>times[k-1]))extra.push(['Content/sooho-sync/video.json',new TextEncoder().encode(JSON.stringify({v:1,video:S.fileName||'',dur:Math.round(S.vdur*100)/100,t:times}))]);
        const gp=TabGP.writeGp(tab,{...set,extra});
        out.parts.push({name,pdf,gp,bars:bars.length,pages:pages.length,page:small.toDataURL('image/jpeg',.85),
          fact:part.length+'줄 · '+bpm+' BPM · 음과 박자를 읽은 마디 '+(bars.length-doubt.length)+' / '+bars.length,
          doubt:doubt.map(q=>{const x0=Math.max(0,Math.round(q.x0)-8),x1=Math.min(q.u.f.w,Math.round(q.x1)+8),c=mk(Math.max(1,x1-x0),q.u.f.h);c.getContext('2d').drawImage(act[q.u.from].src,x0,q.u.y0,c.width,c.height,0,0,c.width,c.height);return {n:q.n,img:c.toDataURL('image/jpeg',.85)};})});
      }
      const same=d.bars[0]===d.bars[1];
      out.say=(d.how==='stack'?'위아래로 함께 나오는 두 기타를 나눴습니다. ':'기타 2는 '+clock(d.parts[1][0].t)+'에 시작합니다. ')+
        (same?'두 기타 모두 '+d.bars[0]+'마디입니다. ':'마디 수가 다릅니다(기타 1 '+d.bars[0]+' · 기타 2 '+d.bars[1]+'). ')+
        (d.seen?'악보에 찍힌 마디 번호 '+d.seen+'개 중 '+(d.seen-d.bad)+'개가 맞습니다. ':'')+
        (d.sure||pick?'':'나눈 곳이 확실하지 않습니다. 틀렸으면 위의 캡처한 악보에서 [여기부터 기타 2]를 눌러 주세요.');
      if(!live())return;show(out);
      await A.kvPut('pair13',{id,pick:pick?captured.indexOf(pick):-1,made:out,duo:captured.map(s=>s.duo)});
      setSt('다 됐어요: 기타 1·2 PDF 2개와 GP 2개',100,true);$('sysMoreBox').open=false;card.scrollIntoView({block:'start'});
    }catch(e){console.error(e);setSt(e.message||String(e),0);$('duoSay').textContent=e.message||String(e);}
    finally{busy=false;S.busy=false;A.setGo(!S.vw);mode();}
  }
  const clock=t=>Math.floor(t/60)+'분 '+Math.floor(t%60)+'초';
  const root13=window.Pair13;
  $('duoMake').onclick=()=>make();
  const save=async(name,bytes,type)=>{const how=await A.saveFile(name,bytes,type,$('duoMsg'));$('duoMsg').textContent=how==='declined'?'저장을 취소했어요.':how==='claude'?'「'+name+'」 저장 완료':TabGP.savedText(how);};
  for(const n of [1,2]){
    $('duoPdf'+n).onclick=()=>made&&save(made.parts[n-1].name+'.pdf',made.parts[n-1].pdf,'application/pdf');
    $('duoGp'+n).onclick=()=>made&&save(made.parts[n-1].name+'.gp',made.parts[n-1].gp,'application/octet-stream');
  }
  $('duoZip').onclick=()=>made&&save(made.parts[0].name.replace(/\(기타\d\)$/,'')+'(기타1·2).zip',TabGP.makeZip(made.parts.flatMap(p=>[[p.name+'.pdf',p.pdf],[p.name+'.gp',p.gp]])),'application/zip');
  Object.assign(A.hook,{make,both});
  mode();A.guitarHint();
  A.restored.then(()=>{mode();A.guitarHint();if(both()&&S.systems.length&&!S.busy)A.kvGet('pair13').then(o=>{if(busy||made)return;pick=o?.pick>=0&&S.systems[o.pick]||null;if(o?.id===key()&&!busy&&!made){S.systems.forEach((s,i)=>s.duo=o.duo[i]);show(o.made);marks();}else pick=null;});});
}};
