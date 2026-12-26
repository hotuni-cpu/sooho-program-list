(function(root){
'use strict';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function row(bar){
  return bar.voices[0].beats.map(b=>[b.duration,b.dots,b.tupletNumerator>1?b.tupletNumerator:0,
    b.notes.map(n=>[n.string>0?n.string:0,n.string>0?n.fret:n.realValue,
      n.slideOutType===2?'slide':n.isHammerPullOrigin?'hammer':n.isPalmMute?'pm':'']).sort((a,b)=>a[0]-b[0]||a[1]-b[1])]);
}
function replacement(a,st,i,data){
  const bar=st.bars[i],v=bar.voices[0],old=v.beats,strings=st.stringTuning?.tunings?.length||0;
  if(!Array.isArray(data)||!data.length||data.length>96||bar.voices.slice(1).some(v=>v.beats.some(b=>b.notes.length))||
    old.some(b=>b.graceType||b.notes.some(n=>n.isTieOrigin||n.isTieDestination||n.isDead||n.bendPoints?.length)))return false;
  let total=0;
  for(const beat of data){
    if(!Array.isArray(beat)||beat.length!==4)return false;
    const [d,dots,tu,notes]=beat;
    if(![1,2,4,8,16,32,64].includes(d)||![0,1,2].includes(dots)||![0,3].includes(tu)||!Array.isArray(notes)||notes.length>12)return false;
    total+=3840/d*[1,1.5,1.75][dots]*(tu?2/3:1);
    const used=new Set();
    for(const item of notes){
      if(!Array.isArray(item)||item.length!==3)return false;
      const [s,f,e]=item;
      if(!Number.isInteger(s)||!Number.isInteger(f)||!['','slide','hammer','pm'].includes(e))return false;
      if(strings?(s<1||s>strings||f<0||f>24||used.has(s)):(s!==0||f<12||f>119||e||used.has(f)))return false;
      used.add(strings?s:f);
    }
  }
  if(Math.abs(total-bar.masterBar.calculateDuration())>.01)return false;
  if(old.length!==data.length&&old.some((b,k)=>k&&(b.text||b.chordId||b.lyrics?.some(t=>t&&!t.startsWith('\u2060'))||b.automations?.length)))return false;
  v.beats=[];
  data.forEach(([duration,dots,tu,notes],k)=>{
    const b=old.length===data.length||!k?old[k]:new a.model.Beat();
    b.notes=[];b.duration=duration;b.dots=dots;b.tupletNumerator=tu||-1;b.tupletDenominator=tu?2:-1;
    b.isEmpty=false;b.previousBeat=b.nextBeat=null;
    if(b.lyrics)b.lyrics=b.lyrics.map(t=>t?.replace(/\u2060[^\u2061]*/g,'')||'');
    for(const [s,f,e] of notes){
      const n=new a.model.Note();
      if(s){n.string=s;n.fret=f;}else{n.octave=Math.floor(f/12);n.tone=f%12;}
      if(e==='slide')n.slideOutType=2;
      if(e==='hammer')n.isHammerPullOrigin=true;
      if(e==='pm')n.isPalmMute=true;
      b.addNote(n);
    }
    v.addBeat(b);
  });
  return true;
}
// Empty TAB measures frequently carry the only rest on the staff above.
// Search for five evenly spaced ink runs even if the note detector missed that staff.
function upperStaff(canvas,at,gap){
  const x=Math.max(0,Math.ceil(at.left+gap*.4)),right=Math.min(canvas.width,Math.floor(at.edge-gap*.4));
  const y0=Math.max(0,Math.floor(at.top-19*gap)),w=right-x,h=Math.floor(at.top-gap*1.2)-y0;
  if(w<gap*3||h<gap*2)return null;
  const pixels=canvas.getContext('2d').getImageData(x,y0,w,h).data,lines=[];
  let last=-2;
  for(let y=0;y<h;y++){
    let count=0;
    for(let k=4*w*y;k<4*w*(y+1);k+=4)if(pixels[k+3]>100&&pixels[k+1]<218)count++;
    if(count<w*.52)continue;
    if(y>last+1)lines.push(y);
    last=y;
  }
  for(let j=lines.length-1;j>=4;j--){
    const first=lines[j-4],step=(lines[j]-first)/4;
    if(step<gap*.42||step>gap*1.5)continue;
    if(lines.slice(j-3,j+1).every((v,k)=>Math.abs(v-first-step*(k+1))<=Math.max(1.5,step*.12)))
      return y0+first;
  }
  return null;
}
// 여러 단 악보에서 이 파트의 타브가 인쇄되지 않은 줄(tabscan 의 run): 오른쪽 마디선만 있고 left·top 이 없다.
// 2026-12-23 수호 결정: 쉬는 마디로 정하고 AI 대조에서 뺀다. GP 에 음표가 있으면 해당하지 않는다.
function noStaff(at,bar){
  return !!at&&at.top===undefined&&at.left===undefined&&Number.isFinite(at.edge)&&
    !!bar&&bar.voices.every(v=>v.beats.every(b=>!b.notes.length));
}
function pair(source,index,gp,round,wide=false){
  const at=source.tab.bars[index]?.at,c=source.canvases[at?.page],m=source.models?.[at?.page];
  if(!c||!Number.isFinite(at.top)||!(at.edge>at.left))throw Error((index+1)+'마디 원본 좌표 누락 · 적용 보류');
  const staff=m?.staves?.find(t=>Math.abs(t.top-at.top)<2);
  const sys=m?.noteBeat?.systems?.filter(t=>t.top<=at.top+2).sort((a,b)=>b.top-a.top)[0];
  const gap=at.gap||staff?.gap||sys?.g||12;
  const guitar=!source.multi && (/기타/.test(source.part)||source.tab.tuning?.length===6);
  const fallback=guitar?upperStaff(c,at,gap):null;
  const upper=fallback??(sys&&at.top-sys.bot<gap*16&&!source.multi?sys.top:at.top);
  const margin=[3,4,2.5,5][round%4];
  const pad=gap*(wide?3:.45);
  const x=Math.max(0,at.left-pad),y=Math.max(0,upper-margin*gap);
  const w=Math.min(c.width,at.edge+pad)-x,h=Math.min(c.height,(staff?.bot||at.top+5*gap)+gap*margin)-y;
  if(!(w>0&&h>0))throw Error('원본 마디 영역 오류');
  const out=document.createElement('canvas');out.width=1500;out.height=540;
  const g=out.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1500,540);
  const put=(img,l,t,width,height,offset)=>{
    const r=Math.min(730/width,530/height);
    g.drawImage(img,l,t,width,height,offset+5,5,width*r,height*r);
  };
  g.filter=['none','contrast(125%)','grayscale(1) contrast(110%)','contrast(145%)'][round%4];
  put(c,x,y,w,h,0);
  if(wide){
    const scale=Math.min(730/w,530/h);
    g.filter='none';g.fillStyle='#1664d9';
    for(const edge of [at.left,at.edge]){
      const px=5+(edge-x)*scale;
      g.fillRect(px-2,0,4,10);g.fillRect(px-2,5+h*scale,4,10);
    }
  }
  g.filter='none';put(gp,0,0,gp.width,gp.height,750);
  return out.toDataURL('image/jpeg',.94);
}
// Preserve the original pair and its fingerprint. Add a separate, marked source crop.
function contextImage(source,i,detail){
  const at=source.tab.bars[i].at,c=source.canvases[at.page],gap=at.gap||12;
  const extra=detail?gap*1.4:Math.min((at.edge-at.left)*.6,gap*15);
  const left=Math.max(0,at.left-extra),right=Math.min(c.width,at.edge+extra);
  const staff=upperStaff(c,at,gap);
  const top=Math.max(0,(staff??at.top)-(staff!=null?6:source.multi?4:19)*gap);
  const bottom=Math.min(c.height,at.top+gap*(source.multi?9:12));
  const out=document.createElement('canvas');out.width=1500;out.height=540;
  const g=out.getContext('2d'),r=Math.min(1460/(right-left),508/(bottom-top));
  const x=(1500-(right-left)*r)/2;
  g.fillStyle='white';g.fillRect(0,0,1500,540);
  if(detail)g.filter='grayscale(1) contrast(150%)';
  g.drawImage(c,left,top,right-left,bottom-top,x,16,(right-left)*r,(bottom-top)*r);
  g.filter='none';g.fillStyle='#1664d9';
  for(const [edge,offset] of [[at.left,-6],[at.edge,3]]){
    const px=x+(edge-left)*r+offset;
    g.fillRect(px,2,4,12);g.fillRect(px,18+(bottom-top)*r,4,12);
    g.globalAlpha=.48;g.fillRect(px,16,2,(bottom-top)*r);g.globalAlpha=1;
  }
  return out.toDataURL('image/jpeg',.94);
}
async function call(body,session,signal){
  const r=await SoohoAstra.fetch(session?'score-review':'status',{
    method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Sooho-Drum':session||'connect'},
    signal:AbortSignal.any([signal,AbortSignal.timeout(body.whole?1230000:session?280000:35000)]),body:JSON.stringify(body)});
  let j;
  try{j=await r.json();}catch(e){
    if(signal.aborted)throw e;
    throw Object.assign(Error('PC 도우미 응답을 읽지 못했습니다.'),{http:r.status,invalid:true});
  }
  if(!r.ok||!j?.ok||!SoohoAstra.good(j.model))
    throw Object.assign(Error(j?.error||'AI 모델 확인 실패 · 아스트라 6.3과 클로드 오퍼스 5.6만 사용합니다.'),{http:r.status});
  return j;
}
const focusNames={fret:'줄·프렛',rhythm:'박자·음가',rest:'쉼표',effect:'주법',detail:'기호 선명도'};
function diagnosis(r,draft){
  const proposed=r.sure&&r.same===false&&r.beats?.length?r.beats:[];
  const events=[];
  if(proposed.length)for(let k=0;k<Math.max(proposed.length,draft.length);k++){
    if(!equal(proposed[k],draft[k]))events.push(k+1);
  }
  const why=String(r.reason||'');
  let focus=/쉼|rest/i.test(why)?'rest':/슬라이드|해머|뮤트|주법|slide|hammer|mute/i.test(why)?'effect':
    /박|리듬|음가|셋잇|분음|rhythm|beam|triplet/i.test(why)?'rhythm':/줄|프렛|fret|string/i.test(why)?'fret':'detail';
  if(events.length&&focus==='detail'){
    focus=events.some(k=>!equal(draft[k-1]?.slice(0,3),proposed[k-1]?.slice(0,3)))?'rhythm':
      events.some(k=>!equal(draft[k-1][3].map(n=>n[2]).filter(Boolean),proposed[k-1][3].map(n=>n[2]).filter(Boolean)))?'effect':
      events.some(k=>!draft[k-1][3].length||!proposed[k-1][3].length)?'rest':'fret';
  }
  return {focus,events,proposed};
}
function describeEvent(b){
  if(!b)return '없음';
  const [duration,dots,tuplet,notes]=b;
  const value=(dots?'점'.repeat(Math.min(3,Math.max(0,dots))):'')+duration+'분'+(tuplet>1?'('+tuplet+'연음)':'');
  return value+' '+(notes.map(([string,fret,effect])=>(7-string)+'번 줄 '+fret+'프렛'+(effect?' '+effect:'')).join(' / ')||'쉼표');
}
// Rank only within one independent/paired family. Evidence changes order, never approval.
function methodRank(stats,topic,method){
  const [ok,miss]=stats[topic]?.[method]||[0,0];
  return (ok+1)/(ok+miss+2);
}
function selectMethod(stats,topic,tried){
  const blind=[0,2,4],paired=[1,3,5],last=Array.from(tried).at(-1);
  let options=last!==undefined&&last%2===0?paired:blind;
  if(options.every(m=>tried.has(m)))options=options===blind?paired:blind;
  return options.filter(m=>!tried.has(m)).sort((a,b)=>methodRank(stats,topic,b)-methodRank(stats,topic,a))[0];
}
function strategyData(){
  try{
    const v=JSON.parse(localStorage.getItem('sooho.guitar.strategies.v1'));
    if(v&&Array.isArray(v.ids)&&v.stats&&['general',...Object.keys(focusNames)].every(t=>
      !v.stats[t]||(Array.isArray(v.stats[t])&&v.stats[t].length===6&&v.stats[t].every(pair=>
        Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isSafeInteger(n)&&n>=0)))))return v;
  }catch(_){}
  return {stats:{},ids:[]};
}
function guitarPanel(d,part,count,label=i=>i+1){
  d.className='gpBrief';d.setAttribute('data-np-skip','');
  d.innerHTML=`<style>
  dialog.gpBrief{width:min(620px,94vw);max-width:none;max-height:92dvh;padding:0;border:1px solid #9cb89d;border-radius:20px;box-shadow:0 20px 70px #132e2440;color:#183529;background:#fff;font:14px/1.5 system-ui,sans-serif;text-align:left;word-break:keep-all;overflow-wrap:anywhere}
  .gpBrief::backdrop{background:#142b254c}
  .gpBrief *{box-sizing:border-box}
  .gpBrief [hidden]{display:none!important}
  .gpBrief .top,.gpBrief .line{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .gpBrief .top{padding:16px 20px;border-bottom:1px solid #deeadc;position:sticky;top:0;background:#fff;z-index:1}
  .gpBrief .top strong{font-size:19px;display:block}
  .gpBrief .sub{color:#496551;font-size:13px}
  .gpBrief .body{padding:16px 20px 20px}
  .gpBrief button{font:inherit;cursor:pointer;border:1px solid #bdd0bd;background:white;color:#183529;border-radius:10px;padding:9px 14px;min-width:0;width:auto;height:auto;white-space:normal}
  .gpBrief button:focus-visible{outline:3px solid #397dac;outline-offset:2px}
  .gpBrief button:hover{border-color:#578d20}
  .gpBrief .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:12px 0}
  .gpBrief .choices button{display:flex;flex-direction:column;text-align:left;align-items:stretch;padding:15px;gap:8px;border-radius:15px;background:#f6fbe9;border:1px solid #bdd997}
  .gpBrief .choices button:hover{background:#edfbd2;border-color:#599b25}
  .gpBrief .choices strong{font-size:18px}
  .gpBrief .choices .sub{flex:1}
  .gpBrief .go{padding:9px 6px;background:#baee72;color:#193a17;font-weight:700;border-radius:9px;text-align:center}
  .gpBrief .choices button:last-child .go{background:#226344;color:white}
  .gpBrief .resume{display:flex;align-items:center;gap:6px;font-weight:600}
  .gpBrief input{width:17px;height:17px;accent-color:#478521}
  .gpBrief .notice{font-size:12px;color:#526257;margin:10px 0 0}
  .gpBrief .live{background:#f1f9e2;border-radius:12px;padding:12px 14px}
  .gpBrief .live strong{font-size:16px}
  .gpBrief .elapsed,.gpBrief .feed time{font-variant-numeric:tabular-nums}
  .gpBrief .current{margin:4px 0 0;font-size:14px;height:42px;overflow:hidden}
  .gpBrief .clock{height:20px;overflow:hidden;white-space:nowrap;font-variant-numeric:tabular-nums}
  .gpBrief .overall{display:flex;align-items:baseline;justify-content:space-between;margin-top:8px}
  .gpBrief .overall b{font-size:26px;line-height:1.2;font-variant-numeric:tabular-nums}
  .gpBrief .overall span{font-size:16px;font-weight:600;font-variant-numeric:tabular-nums}
  .gpBrief .live progress{height:12px;--fill:#207348;background:#dcebc9}
  .gpBrief .steps{list-style:none;display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:0;margin:12px 0 0}
  .gpBrief .steps li{text-align:center;padding:6px 2px;border-radius:9px;background:#edf1ee;color:#526257;font-size:13px;white-space:nowrap;border:2px solid transparent}
  .gpBrief .steps .past{background:#246646;color:#fff}
  .gpBrief .steps .on{background:#fff;border-color:#235cc2;color:#1b4794;font-weight:700}
  .gpBrief .meters{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:14px 0 8px}
  .gpBrief progress{appearance:none;border:0;border-radius:8px;background:#e7eee7;overflow:hidden;width:100%;height:9px;display:block;margin-top:5px;--fill:#7cb529}
  .gpBrief .meters div:last-child progress{--fill:#207348}
  .gpBrief progress::-webkit-progress-bar{background:#e7eee7}
  .gpBrief progress::-webkit-progress-value{background:var(--fill);border-radius:8px}
  .gpBrief progress::-moz-progress-bar{background:var(--fill);border-radius:8px}
  .gpBrief .map{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(28px,calc((100% - 45px)/16)),1fr));gap:3px;margin:10px 0 6px}
  .gpBrief .map span{background:#edf1ee;text-align:center;font:12px/clamp(18px,2.9dvh,24px) system-ui;white-space:nowrap;font-variant-numeric:tabular-nums;border-radius:4px}
  .gpBrief .map .first{background:#d3f5a2}.gpBrief .map .ok{background:#246646;color:white}
  .gpBrief .map .hold{background:#ffe2b9;color:#873d03}.gpBrief .map .now{background:#235cc2;color:white}
  .gpBrief.byBar .steps,.gpBrief.byBar .meters,.gpBrief.byBar .key span:nth-child(2){display:none}
  .gpBrief.byBar .map{margin-top:14px}
  .gpBrief.byBar .map .ok{background:#1fae4b;color:#fff;font-weight:700;box-shadow:0 0 5px #35d86a}
  .gpBrief.byBar .key span:nth-child(3){--chip:#1fae4b!important}
  .gpBrief .key{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:6px}
  .gpBrief .key span:before{content:'';display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--chip);margin-right:4px}
  .gpBrief .feed{list-style:none;padding:0;margin:6px 0 12px;height:155px;overflow:auto;font-size:13px}
  .gpBrief .feed li{display:flex;gap:10px;padding:6px 0;border-top:1px solid #e6eee4}
  .gpBrief .feed time{color:#597467;white-space:nowrap}
  .gpBrief details{margin-top:10px;font-size:13px}
  .gpBrief summary{cursor:pointer;font-weight:600}
  .gpBrief [data-proof-state=running]{animation:soohoProofPulse 2.8s ease-in-out infinite;border-radius:7px;padding:1px 5px}
  .gpBrief [data-proof-state=wait],.gpBrief [data-proof-state=error]{color:#913d00}
  @media(max-width:520px){.gpBrief .steps{gap:4px}.gpBrief .steps li{font-size:11.5px;padding:5px 0}.gpBrief .choices{grid-template-columns:1fr;gap:8px}.gpBrief .choices button{padding:10px;gap:4px}.gpBrief .body,.gpBrief .top{padding:12px}.gpBrief .map{grid-template-columns:repeat(auto-fill,minmax(24px,1fr));gap:2px}.gpBrief .map span{font-size:11px;line-height:clamp(15px,2.5dvh,21px)}.gpBrief .meters{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;font-size:12px}.gpBrief .key{gap:4px 8px;font-size:12px}}
  @media(max-height:680px){
    dialog.gpBrief{max-height:97dvh}
    .gpBrief .top,.gpBrief .body,.gpBrief .live{padding:6px 9px}
    .gpBrief .top strong,.gpBrief .live strong{font-size:14px}
    .gpBrief .current,.gpBrief .sub{font-size:12px;line-height:1.35}
    .gpBrief .map,.gpBrief .meters{margin:5px 0}
    .gpBrief .map span{line-height:16px}
  }
  @media(max-width:359px){.gpBrief .map{grid-template-columns:repeat(auto-fill,minmax(22px,1fr))}}
  @media(prefers-reduced-motion:reduce){.gpBrief [data-proof-state=running]{animation:none}}
  </style>
  <div class="top"><div><span class="sub part"></span><strong class="title">GP 제작 방식 선택</strong></div><div style="display:flex;gap:8px"><button type="button" autofocus>닫기</button><button type="button" class="tuck" hidden>접기</button></div></div>
  <div class="body">
    <section class="choose">
      <label class="resume"><input type="checkbox" checked>저장해 둔 결과 꺼내 쓰기 <small>(처음부터 새로 만들려면 끄기)</small></label>
      <label class="resume" style="margin-top:8px">쓸 AI <select class="aiPick" style="font:inherit;padding:6px 8px;border:1px solid #bdd0bd;border-radius:8px;background:#fff;color:inherit;max-width:100%"><option value="auto">자동 · 구독 중인 쪽</option><option value="astra">아스트라 6.3</option><option value="claude">클로드 오퍼스 5.6</option></select></label>
      <div class="notice">AI 방식을 선택하면 PC 도우미를 통해 원본 마디와 주변 악보, GP 이미지와 음표 정보를 고른 AI의 회사(OpenAI 또는 Anthropic)에 전송하며 구독 사용량이 소모됩니다.</div>
      <div class="choices">
        <button type="button" data-mode="fast" autofocus><strong>빠른 제작 · 추천</strong><span class="sub">AI 재대조를 건너뛰고 기기에서 마디 수·박자·줄·프렛을 검사합니다. GP 초안을 내려받거나 같은 초안에서 정밀 검수를 이어가세요.</span><span class="go">초안 만들기 →</span></button>
        <button type="button" data-mode="smart"><strong>정밀 제작</strong><span class="sub">전체 1차 검사 후 박자·줄·프렛이 일치하고 경고가 없는 단음·화음·쉼표는 통과합니다. 의심 마디와 특수 주법만 원본과 대조합니다. PC에서는 초안을 보관하고 미해결 마디만 확대 대조합니다. 통과하거나 중지할 때까지 재시도하며 구독 사용량이 계속 소모됩니다.</span><span class="go">정밀 제작 시작 →</span></button>
        <button type="button" data-mode="step"><strong>AI 단계 모드</strong><span class="sub">마디 번호로 몇 마디인지 먼저 센 뒤, 첫 마디부터 12마디씩 AI가 읽고 마디마다 원본과 대조합니다. 통과한 마디는 초록불이 켜지고 다시 손대지 않습니다. 틀린 마디만 다시 읽습니다. 끊겨도 초록불 다음부터 이어집니다.</span><span class="go">1마디부터 시작 →</span></button>
        <button type="button" data-mode="once"><strong>AI 한 번에 모드</strong><span class="sub">원본 악보를 자르지 않고 통째로 AI에게 주고, AI가 적은 악보를 GP로 받습니다. 프로그램이 읽은 것은 섞지 않습니다. 끝나면 GP 파일을 바로 받을 수 있습니다. 끝나면 원본과 받은 악보 두 개를 수호의 잠긴 학습 보관함(R2)에 올립니다. 틀린 음이 남을 수 있습니다.</span><span class="go">한 번에 받기 →</span></button>
        <button type="button" data-mode="device" hidden><strong>드럼 전용 엔진</strong><span class="sub"></span><span class="go">엔진으로 만들기 →</span></button>
      </div>
      <div class="sub">빠른 초안은 직접 확인한 경우에만 사용합니다. 판독 차이는 학습 참고용으로, AI 원본 대조를 통과한 결과는 검증 기록으로 따로 저장합니다.</div>
      <section style="padding:10px 0">
        <b class="deviceStats"></b>
        <p class="sub">이 브라우저에 원본 식별값과 교정 음표 예시를 저장합니다. 같은 원본과 기기 판독이 다시 나오면 기기 초안에만 반영합니다. 일치율은 AI가 대조한 마디 기준입니다.</p>
        <button type="button" class="device">기기만으로 초안 만들기 · AI 호출 없음</button>
        <button type="button" class="deviceSave" hidden>기기 GP 초안 저장</button>
        <div class="deviceInfo sub" role="status"></div>
      </section>
      <details><summary>다른 방식 · 전곡 AI 대조 또는 기존 엔진</summary>
      <div class="choices">
        <button type="button" data-mode="engine"><strong>엔진 제작 + AI 교정</strong><span class="sub">기존 엔진이 만든 악보를 AI가 교정하고, 어떤 판독법이 효과적이었는지 학습합니다.</span><span class="go">엔진으로 시작 →</span></button>
        <button type="button" data-mode="direct"><strong>AI 직접 제작 · 곡 전체</strong><span class="sub">AI가 곡 전체를 한 번에 판독합니다. 통과한 마디는 유지합니다. 미통과 마디는 통과하거나 중지할 때까지 자동 교정하며 구독 사용량이 소모됩니다.</span><span class="go">AI로 시작 →</span></button>
      </div>
      </details>
      <details><summary>자동 저장과 학습 안내</summary>재시작 시 계속할 수 있도록 이 브라우저에 마지막 검수의 원본 악보 이미지와 GP 초안, 진행 기록과 교정한 음표, 판독법별 성적과 오류 유형을 저장합니다. 이어서 검사를 끄면 해당 방식의 진행 기록을 지우고 처음부터 검사합니다. 새 판독법이 없으면 엔진 업데이트를 기다립니다.</details>
    </section>
    <section class="work" hidden>
      <div class="live"><div class="line"><strong class="signal"></strong><span class="elapsed"></span></div>
      <div class="plan" hidden><div class="overall"><b></b><span></span></div><progress max="1000" value="0"></progress></div>
      <div class="current" role="status"></div><div class="sub clock"></div></div>
      <ol class="steps" hidden><li>1 AI가 읽기</li><li>2 악보 만들기</li><li>3 원본과 견주기</li><li>4 고치기</li></ol>
      <div class="meters"><div>AI가 읽은 마디 <b></b><progress></progress></div><div>완성한 마디 <b></b><progress></progress></div></div>
      <div class="map" aria-label="마디별 진행 상황"></div>
      <div class="sub key"><span style="--chip:#235cc2">지금 보는 중</span><span style="--chip:#b9e881">읽음</span><span style="--chip:#246646">완성</span><span style="--chip:#ffd49b">고칠 마디</span><span style="--chip:#e8eeeb">아직</span></div>
      <strong>진행 기록</strong><ol class="feed"></ol>
      <button type="button" class="retry" hidden>다시 연결</button>
      <button type="button" class="finishEarly" hidden style="width:100%;background:#e7f8ca;font-weight:700">지금 GP 초안 저장하고 검수 중지</button>
      <div class="choices draftActions" hidden>
        <button type="button" class="applyDraft" hidden style="grid-column:1/-1;background:#bcf379;text-align:center;font-weight:700">초안을 파트에 적용</button>
        <button type="button" class="draftSave">GP 초안 저장</button>
        <button type="button" class="continueSmart">정밀 검수 이어서 →</button>
      </div>
      <details><summary>자세한 숫자</summary><div class="stats sub" style="margin:6px 0"></div></details>
    </section>
  </div>`;
  const q=s=>d.querySelector(s),stop=q('button'),signal=q('.signal'),feed=q('.feed'),map=q('.map');
  q('.part').textContent=part+' · 총 '+count+'마디';
  q('.aiPick').value=SoohoAstra.pick();q('.aiPick').onchange=e=>SoohoAstra.pick(e.target.value);
  const cells=Array.from({length:count},(_,i)=>{const c=document.createElement('span');c.textContent=label(i);map.append(c);return c;});
  let since=0,waiting=0,timer,last='',halted=0,chip=null;
  // 진행바 오른쪽 단추에 쓸 짧은 글: 끝낸 비율, 아직 없으면 남은 시간
  const brief=()=>{const v=Math.floor(q('.plan progress').value/10);return v>0?v+'%':q('.overall span').textContent.replace('남은 약 ','').replace(/초$/,'초');};
  const duration=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  function tick(){
    const now=Date.now();
    q('.elapsed').textContent='경과 '+duration((now-since)/1000);
    const sec=waiting?(now-waiting)/1000:0;
    q('.clock').textContent=waiting?'AI 답을 기다린 시간 '+duration(sec)+(asked?' · 보통 '+duration(asked)+'쯤':''):'';
    if(plan)estimate(sec);
    if(byBar)showBars();
    if(chip&&chip.state==='run')chip.set(brief());
  }
  // 걸리는 시간 = 준비 20초 + 마디당 시간. 이 기기에서 실제로 걸린 시간으로 계속 맞춘다.
  // 처음 값은 2026-12-23 수호 PC 기록(1마디 25초 · 6마디 28초 · 24마디 84초)에서 잡았다.
  const speedKey='sooho.guitar.speed.v1',each={write:2.6,check:2.6,fix:4};
  let speed={},plan=null,asked=0,askedKind='',askedBars=0,best=0;
  try{speed=JSON.parse(localStorage.getItem(speedKey)||'{}')||{};}catch(_){}
  const rate=k=>speed[k]>.1&&speed[k]<20?speed[k]:1;
  const cost=(k,n,size=24)=>n>0?rate(k)*(20*Math.ceil(n/size)+each[k]*n):0;
  function estimate(sec){
    const {read,total,done,fix}=plan;
    // 견준 마디 가운데 일부는 고치게 된다. 아직 모르는 동안은 8분의 1로 잡는다.
    const fixes=plan.step===4?fix:Math.ceil((total-done)/8);
    let left=cost('write',total-read)+cost('check',total-done)+cost('fix',fixes,12);
    const past=cost('write',read)+cost('check',done);
    let now=0;
    if(waiting&&asked){
      // 예상보다 길어지면 남은 시간을 0 으로 두지 않고 조금씩 늘려 잡는다.
      const rest=Math.max(asked-sec,5+sec*.2);
      now=Math.min(sec,asked*.95);
      left=Math.max(0,left-asked)+rest;
    }
    best=Math.max(best,Math.min(990,Math.round(1000*(past+now)/(past+now+left||1))));
    q('.overall b').textContent=Math.floor(best/10)+'%';
    q('.overall span').textContent='남은 약 '+(left<55?Math.max(5,Math.ceil(left/5)*5)+'초':Math.ceil(left/60)+'분');
    q('.plan progress').value=best;
  }
  // 한마디씩 모드: 끝낸 마디 수로 진행을 보이고, 이 기기에서 한 마디에 걸린 시간으로 남은 시간을 셈한다.
  let byBar=null;
  function showBars(){
    const {total,done,left,since:at,size=1,key='bar',base=14,unit='마디'}=byBar,each=speed[key]>.5?speed[key]:base;
    q('.overall b').textContent=done+' / '+total+unit;
    if(!halted){
      const rest=Math.max(5,left*each-Math.min(each*size*.95,(Date.now()-at)/1000));
      q('.overall span').textContent=left?'남은 약 '+(rest<55?Math.ceil(rest/5)*5+'초':rest<5400?Math.ceil(rest/60)+'분':(rest/3600).toFixed(1)+'시간'):'';
    }
    q('.plan progress').value=Math.round(1000*done/(total||1));
  }
  function log(text){
    if(!text||text===last)return;
    last=text;
    const li=document.createElement('li'),time=document.createElement('time');
    time.textContent=new Date().toTimeString().slice(0,8);
    li.append(time,document.createTextNode(text));feed.prepend(li);
    if(feed.children.length>80)feed.lastChild.remove();
  }
  function paint(first,passed,active,held,stats){
    const totals=[first.size+passed.size,passed.size];
    q('.meters').querySelectorAll('progress').forEach((bar,j)=>{
      bar.max=count||1;bar.value=totals[j];bar.previousElementSibling.textContent=totals[j]+' / '+count+(j?' ('+Math.floor(totals[j]*100/(count||1))+'%)':'');
    });
    cells.forEach((c,i)=>{
      const state=active.includes(i)?'now':passed.has(i)?'ok':held.has(i)?'hold':first.has(i)?'first':'';
      if(c.className!==state||!c.title){c.className=state;c.title=label(i)+'마디 · '+({now:'지금 보는 중',ok:'완성',first:'읽음',hold:'고칠 마디'}[state]||'아직');}
    });
    q('.stats').textContent=stats;
  }
  d.addEventListener('close',()=>clearInterval(timer));
  return {stop,signal,log,paint,resume:q('input'),work:q('.work'),retry:q('.retry'),
    start(direct,mode){
      q('.choose').hidden=true;q('.work').hidden=false;stop.textContent='중지';
      if(!chip&&root.SoohoDrums?.toTray){chip=root.SoohoDrums.toTray(d,part);const b=q('.tuck');b.hidden=false;b.onclick=chip.tuck;}
      d.classList.toggle('byBar',['step','once'].includes(mode));
      q('.title').textContent=mode==='step'?'AI 단계 모드':mode==='once'?'AI 한 번에 모드':mode==='smart'?'정밀 제작':mode==='fast'?'빠른 제작':direct?'AI 직접 제작':'엔진 제작 + AI 교정';
      if(!chip)stop.focus();since=Date.now();halted=0;tick();clearInterval(timer);timer=setInterval(tick,1000);
      log(q('.title').textContent+' 시작');
    },
    progress(p){
      plan=p;
      q('.plan').hidden=q('.steps').hidden=false;
      [...q('.steps').children].forEach((li,i)=>{li.className=i+1<p.step?'past':i+1===p.step?'on':'';});
      if(!halted)tick();
    },
    bars(p){byBar={...p,since:Date.now()};q('.plan').hidden=false;showBars();},
    // key: bar = 단계 모드, once = 한 번에 모드. 마디 하나에 걸린 초.
    barTook(sec,key='bar'){
      speed[key]=speed[key]>.5?speed[key]*.7+sec*.3:sec;
      try{localStorage.setItem(speedKey,JSON.stringify(speed));}catch(_){}
    },
    ask(kind,bars){askedKind=kind;askedBars=bars;asked=cost(kind,bars,99);},
    // 답을 제대로 받았을 때만 걸린 시간을 배운다.
    learn(){
      if(!waiting||!askedKind)return;
      const real=(Date.now()-waiting)/1000/(20+each[askedKind]*askedBars);
      speed[askedKind]=speed[askedKind]?speed[askedKind]*.6+real*.4:real;
      try{localStorage.setItem(speedKey,JSON.stringify(speed));}catch(_){}
    },
    wait(on){waiting=on?Date.now():0;if(!on)asked=0;tick();},
    status(text,state,phase){
      if(state==='idle')return;
      signal.dataset.proofState=state;
      // 사람이 눌러야 이어지는 때만 단추가 빨갛게 바뀐다. 초안이 다 되면 고를 것이 있으므로 창을 연다
      if(chip){chip.set(brief(),['error','draft'].includes(state)?'need':'run');if(state==='draft')chip.show();}
      signal.textContent=({connect:'PC 연결 중',wait:'검수 대기',error:'적용 보류',done:'검수 완료',draft:'GP 초안 완료'})[state]||phase+(/중$/.test(phase)?'':' · 검수 중');
      q('.current').textContent=text.length>200?text.slice(0,150)+' … '+text.slice(-42):text;
      if(state!=='running')waiting=0;
      // 멈춘 동안에는 경과 시간을 세지 않는다. 다시 시작하면 멈춘 시간만큼 빼고 이어 센다.
      const rest=['error','done','draft'].includes(state);
      if(!rest&&halted){since+=Date.now()-halted;halted=0;timer=setInterval(tick,1000);}
      if(!halted)tick();
      if(byBar&&rest)q('.overall span').textContent=state==='done'?'완성':'멈춤';
      if(plan&&rest){
        q('.overall span').textContent=state==='done'?'완성':state==='draft'?'초안 완성':'멈춤';
        if(state==='done'){q('.overall b').textContent='100%';q('.plan progress').value=1000;}
      }
      if(rest&&!halted&&since){halted=Date.now();clearInterval(timer);}
      if(state==='error')q('.clock').textContent='멈춤 · 아래 단추를 누르면 이어 합니다';
      log(text);
    }
  };
}
/* 드럼은 마디를 타격표로 다루므로 읽는 방법은 drum-score.js 에 있고, 창은 이 하나를 같이 쓴다. */
/* 한 번 받은 AI 결과 보관함 (2026-12-23 22:54 수호: 「PC 드라이브에 저장했다가 같은 요청이 들어오면 꺼내기만 해줘, 같은 작업 또 하는 걸 제일 싫어해」)
   열쇠 = 원본 내용 + 악기 + 제작 방식. 파일 이름이 바뀌어도 내용이 같으면 같은 것으로 본다.
   이 브라우저에 두고, PC 도우미가 켜져 있으면 PC 폴더(pc-helper/ai-results)에도 파일로 둔다. 한 번에 모드는 전에 학습 보관함에 올려 둔 쌍에서도 찾는다. */
const keep=(()=>{
  const CLOUD='https://sooho-sound.hotuni.workers.dev/r2/music-score';
  const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
  const text=t=>hex(new TextEncoder().encode(t));
  const db=(op,key,value)=>new Promise((ok,no)=>{
    const r=indexedDB.open('sooho-ai-results',1);r.onupgradeneeded=()=>r.result.createObjectStore('results');
    r.onerror=r.onblocked=()=>no(Error('AI 결과 보관함을 열 수 없습니다.'));
    r.onsuccess=()=>{const d=r.result;try{const t=d.transaction('results',op==='get'?'readonly':'readwrite'),q=op==='get'?t.objectStore('results').get(key):t.objectStore('results').put(value,key);
      t.oncomplete=()=>{d.close();ok(q.result);};t.onabort=()=>{d.close();no(t.error);};}catch(e){d.close();no(e);}};
  });
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s);};
  const pack=v=>JSON.stringify({...v,bytes:v.bytes?b64(new Uint8Array(v.bytes)):null}),unpack=v=>({...v,bytes:v.bytes?Uint8Array.from(atob(v.bytes),c=>c.charCodeAt(0)):null});
  async function pc(body){
    if(location.origin!=='https://hotuni-cpu.github.io')return null;
    try{const r=await SoohoAstra.fetch('keep',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','X-Sooho-Drum':'keep'},signal:AbortSignal.timeout(SoohoAstra.away()?40000:15000),body:JSON.stringify(body)});
      const j=r.ok?await r.json():null;return j?.ok?j:null;}catch(_){return null;}
  }
  const slot=async(key,ai)=>ai==='claude'?text(key+'|claude'):key;
  const api={
    fresh:false,   // 고르는 창에서 「꺼내 쓰기」를 끄면 새로 만든다
    async files(list){const h=[];for(const f of list)h.push(await hex(await f.arrayBuffer()));return text(JSON.stringify(h));},   // 여러 장이면 차례도 같아야 같은 악보다
    async pages(canvases){const h=[];for(const c of canvases)if(c?.width)h.push(c.width+'x'+c.height+await hex(c.getContext('2d').getImageData(0,0,c.width,c.height).data));return text(JSON.stringify(h));},
    text,
    key:(source,part,mode)=>text(JSON.stringify(['ai1',source,part,mode])),
    // 두 AI 의 결과는 따로 둔다. 「자동」이면 있는 것을 꺼내고, 하나를 골랐으면 그 AI 가 만든 것만 꺼낸다.
    async get(key){
      const want=SoohoAstra.pick();
      for(const ai of want==='auto'?['astra','claude']:[want]){const v=await api.one(await slot(key,ai));if(v)return v;}
      return null;
    },
    async one(key){
      if(api.fresh)return null;
      let v=null;try{v=await db('get',key);}catch(e){console.warn(e);}
      if(v){if(!v.pc)pc({op:'put',key,data:pack(v)}).then(r=>{if(r)db('put',key,{...v,pc:true}).catch(()=>{});});return v;}
      const r=await pc({op:'get',key});
      if(!r?.data)return null;
      try{v=unpack(JSON.parse(r.data));}catch(_){return null;}
      db('put',key,{...v,pc:true}).catch(console.warn);return v;
    },
    async put(name,value){
      const ai=value.ai||SoohoAstra.used(),key=await slot(name,ai),v={at:Date.now(),ai,...value};let ok=false;
      try{await db('put',key,v);ok=true;}catch(e){console.warn('AI 결과 저장',e);}
      if(await pc({op:'put',key,data:pack(v)})){ok=true;db('put',key,{...v,pc:true}).catch(()=>{});}
      return ok;
    },
    // 이 브라우저에 남은 AI 결과 전부 (메인 메뉴의 「AI가 만든 GP 받기」)
    list:()=>new Promise((ok,no)=>{
      const r=indexedDB.open('sooho-ai-results',1);r.onupgradeneeded=()=>r.result.createObjectStore('results');
      r.onerror=r.onblocked=()=>no(Error('AI 결과 보관함을 열 수 없습니다.'));
      r.onsuccess=()=>{const d=r.result,q=d.transaction('results').objectStore('results').getAll();q.onsuccess=()=>{d.close();ok(q.result);};q.onerror=()=>{d.close();no(q.error);};};
    }),
    // 저장본이 있으면 말없이 꺼내 쓰지 않고 묻는다 (2026-12-24 수호: 「ai가 다시 안만들고 있어」)
    async ask(what,v,mode=''){
      const go=await reviewQuestion('전에 만든 결과가 있습니다',[what+' · '+modeText(v?.mode||mode),v?.at?'만든 때 · '+new Date(v.at).toLocaleString('ko-KR'):'',mode==='device'?'':'새로 만들면 구독 사용량을 다시 씁니다.'].filter(Boolean),
        [['use','꺼내 쓰기'],['new',mode==='device'?'엔진으로 새로 만들기':'AI로 새로 만들기',true]]);
      if(go==='new')api.fresh=true;
      return go;
    },
    // 전에 한 번에 모드로 만들어 학습 보관함에 올린 쌍. 원본 내용이 완전히 같을 때만 쓴다.
    async cloud(list,fits){
      const k=localStorage.getItem('sooho.shKey')||localStorage.getItem('gpv.soundKey');
      if(api.fresh||!k||!list?.length||SoohoAstra.pick()==='claude')return null;   // 거기 있는 것은 모두 아스트라가 만든 것
      const load=(u,ms=30000)=>fetch(CLOUD+u,{headers:{Authorization:'Bearer '+k},cache:'no-store',signal:AbortSignal.timeout(ms)}).then(r=>{if(!r.ok)throw Error('학습 보관함 '+r.status);return r;});
      try{
        const sets=new Map();let c='';
        for(let n=0;n<5;n++){
          const j=await (await load('?p=learnpair__unverified__'+(c?'&c='+encodeURIComponent(c):''),12000)).json();
          for(const it of j.items||[]){const m=/^(learnpair__unverified__.+)__(original\d*\.\w+|ai\.gp)$/.exec(it.name);if(!m)continue;const s=sets.get(m[1])||{o:[],gp:''};if(m[2]==='ai.gp')s.gp=it.name;else s.o.push(it);sets.set(m[1],s);}
          if(!(c=j.cursor))break;
        }
        const sizes=JSON.stringify(list.map(f=>f.size).sort((a,b)=>a-b));let want='';
        for(const [,s] of [...sets].sort((a,b)=>a[0]<b[0]?1:-1).filter(([,s])=>s.gp&&JSON.stringify(s.o.map(x=>x.size).sort((a,b)=>a-b))===sizes).slice(0,6)){
          want||=await api.files(list);
          const old=[],no=o=>+(/__original(\d*)\.\w+$/.exec(o.name)?.[1]||0);s.o.sort((a,b)=>no(a)-no(b));for(const o of s.o)old.push(await (await load('/'+encodeURIComponent(o.name))).blob());
          if(await api.files(old)!==want)continue;
          const bytes=new Uint8Array(await (await load('/'+encodeURIComponent(s.gp))).arrayBuffer());
          if(!fits||fits(bytes))return {bytes,recovered:true};
        }
      }catch(e){console.warn('전에 만든 악보 찾기',e);}
      return null;
    }
  };
  return api;
})();
const modeText=m=>({'pdf-gp':'AI 한 번에 · PDF 원본',fast:'빠른 제작',smart:'정밀 제작',step:'AI 단계 모드',once:'AI 한 번에 모드',device:'드럼 전용 엔진',engine:'엔진 제작 + AI 교정',direct:'AI 직접 제작'}[m]||'');
/* AI 결과 목록: GP 와 AI 가 실제로 보낸 답을 받는다. 드럼은 AI 가 타격 목록만 보내고 GP 는 프로그램이 쓰므로 그 사실도 적는다. */
async function aiFiles(a){
  let rows=[],error='';
  try{rows=await keep.list();}catch(e){error=e.message;}
  const plain=t=>String(t||'제목 없음').replace(/\.(pdf|png|jpe?g|gp)$/i,'');
  const notes=rows.filter(r=>r.part==='드럼 마디'&&Array.isArray(r.bars)&&r.bars.length),used=new Set();
  const items=rows.filter(r=>r.bytes&&r.part!=='드럼 마디'&&r.mode!=='device').map(r=>{
    let ai=r.proof;
    if(!ai&&r.part==='드럼'){
      const n=notes.filter(x=>x.mode===r.mode&&plain(x.title)===plain(r.title)&&(!r.count||x.bars.length<=r.count)).sort((p,q)=>Math.abs(p.at-r.at)-Math.abs(q.at-r.at))[0];
      if(n)ai={mode:n.mode,at:n.at,answers:n.bars};
    }
    return {...r,proof:ai};
  });
  for(const r of items)for(const n of notes)if(r.proof&&n.mode===r.mode&&plain(n.title)===plain(r.title))used.add(n);
  for(const n of notes)if(!used.has(n))items.push({part:'드럼',mode:n.mode,title:n.title,at:n.at,count:n.bars.length,ai:n.ai,proof:{mode:n.mode,at:n.at,answers:n.bars}});
  items.sort((p,q)=>(q.at||0)-(p.at||0));
  const who=r=>r.proof?.model?' · '+SoohoAstra.name(r.proof.model):SoohoAstra.names[r.ai]?' · '+SoohoAstra.names[r.ai]:'';
  const save=(data,name,type)=>{const link=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));link.href=url;link.download=name.replace(/[\\/:*?"<>|]/g,'_');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};
  const d=document.createElement('dialog');d.className='aiFiles';d.dataset.npSkip='';d.setAttribute('aria-label','AI가 만든 GP');
  d.style.cssText='box-sizing:border-box;width:min(640px,94vw);max-height:90dvh;overflow:auto;border:1px solid #b7d896;border-radius:18px;padding:20px;background:#fff;color:#183529;font:14px/1.55 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere';
  const btn=(text,fn,main)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText='padding:9px 13px;border-radius:9px;border:1px solid #b6cda7;color:#183529;font-weight:600;cursor:pointer;width:auto;height:auto;background:'+(main?'#bcf379':'white');b.onclick=fn;return b;};
  const head=document.createElement('div'),h=document.createElement('strong'),close=btn('닫기',()=>d.close());
  head.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:8px;position:sticky;top:-20px;background:#fff;padding:6px 0';h.style.fontSize='19px';h.textContent='AI가 만든 GP';head.append(h,close);
  const info=document.createElement('p');info.style.margin='4px 0 12px';
  info.textContent=error||(items.length?'이 브라우저에 저장된 결과입니다. 드럼은 AI가 타격 목록만 보내고, GP 파일은 이 프로그램이 그 목록으로 씁니다.':'이 브라우저에 저장된 AI 결과가 없습니다. AI로 악보를 만들면 여기에 남습니다.');
  d.append(head,info);
  for(const r of items){
    const box=document.createElement('section'),t=document.createElement('b'),p=document.createElement('div'),row=document.createElement('div'),A=r.proof?.answers||[];
    box.style.cssText='border:1px solid #dbe8cf;border-radius:12px;padding:12px;margin:8px 0;background:#f8fcf2';t.textContent=plain(r.title)+' · '+r.part;
    const no=A.filter(([,x])=>x===null).map(([i])=>i+1),mine=(r.proof?.kept||[]).filter(n=>!no.includes(n)),stamp=new Date(r.at||0),name=plain(r.title)+' '+r.part+' '+modeText(r.mode)+' '+[stamp.getMonth()+1,stamp.getDate(),stamp.getHours(),stamp.getMinutes()].map(n=>String(n).padStart(2,'0')).join('');
    const list=x=>x.slice(0,24).join(', ')+(x.length>24?' 외 '+(x.length-24)+'곳':'');
    p.style.whiteSpace='pre-line';
    p.textContent=[modeText(r.mode)+(r.count?' · '+r.count+'마디':'')+' · '+stamp.toLocaleString('ko-KR'),
      A.length?'AI가 답한 마디 '+(A.length-no.length)+(r.count?' / '+r.count:'')+who(r):'AI의 답 원본이 남지 않은 예전 결과입니다. 어느 마디가 AI 것인지 알 수 없습니다.',
      no.length?'AI가 확실하지 않다고 한 마디 · '+list(no)+(r.proof.pages?'\n이 마디는 쉼표로 비워 두었습니다.':'\n이 마디는 프로그램이 읽은 것입니다.'):'',mine.length?'프로그램이 읽은 대로 둔 마디 · '+list(mine):''].filter(Boolean).join('\n');
    row.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:9px';
    if(r.bytes)row.append(btn('GP 받기',()=>save(r.bytes,(r.mode==='pdf-gp'?plain(r.title):name)+'.gp','application/octet-stream'),true));
    if(A.length&&r.part==='드럼'&&!r.proof.pages)row.append(btn('AI 답만으로 만든 GP',()=>{try{save(root.SoohoDrums.answersGP(plain(r.title),A,r.count,r.proof.bpm,a),name+' AI답만.gp','application/octet-stream');}catch(e){p.textContent+='\nGP 만들기 실패 · '+e.message;}}));
    if(A.length)row.append(btn('AI 답 원본 받기',()=>save('\ufeff'+[plain(r.title)+' · '+r.part+' · '+modeText(r.mode),'받은 때 '+new Date(r.proof.at||r.at).toLocaleString('ko-KR')+who(r),'',
      ...A.map(([i,x])=>(i+1)+'마디 · '+(x===null?'확실하지 않음':Array.isArray(x)?root.SoohoDrums.slotText(x):String(x))),...(r.proof.raw?['','── 받은 그대로 ──',JSON.stringify(r.proof.raw)]:[])].join('\r\n'),name+' AI답.txt','text/plain;charset=utf-8')));
    box.append(t,p,row);d.append(box);
  }
  d.onkeydown=e=>e.stopPropagation();d.onclose=()=>d.remove();document.body.append(d);d.showModal();
}
// 원본 PDF 한 건을 도우미에 맡긴다. 마디 판독, 텍스트 답변 및 이전 초안은 사용하지 않는다.
async function pdfOnce(a,file,part,current,options={}){
  if(file.size>32*1024*1024)throw Error('PDF 원본은 32MB까지 보낼 수 있습니다.');
  const d=document.createElement('dialog'),ctl=new AbortController();
  const text=document.createElement('p'),stop=document.createElement('button'),time=document.createElement('p');
  d.dataset.npSkip='';d.style.cssText='width:min(90vw,390px);box-sizing:border-box;border:1px solid #aecba3;border-radius:15px;padding:18px;box-shadow:0 8px 28px #0002';
  text.textContent='원본 PDF를 보낼 PC 도우미를 확인합니다.';
  const began=performance.now();
  let phase='준비', chip, started=0, modelKey='', estimate=0;
  const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  const tick=()=>{
    const elapsed=(performance.now()-began)/1000;
    const left=estimate-(performance.now()-started)/1000;
    const eta=estimate>0 && phase==='제작' ? (left>1?'이전 작업 기준 약 '+mmss(Math.ceil(left))+' 남음':'예상 시간 초과 · 응답 대기 중') : '완료 시간 미정';
    time.textContent='경과 '+mmss(elapsed)+' · '+eta;
    chip?.set(phase+' '+(estimate&&left>1&&phase==='제작'?mmss(Math.ceil(left))+' 남음':mmss(elapsed)));
  };
  if(options.signal?.aborted)return;
  const cancel=()=>{ctl.abort();d.close();};
  stop.type='button';stop.textContent='중지';stop.onclick=cancel;
  d.oncancel=()=>ctl.abort();d.append(text,time,stop);
  if(options.close){
    const exit=document.createElement('button');
    exit.type='button';exit.textContent='캡처 창 닫기';exit.style.marginLeft='10px';
    exit.onclick=()=>{cancel();options.close();};
    d.append(exit);
  }
  options.signal?.addEventListener('abort',cancel,{once:true});
  document.body.append(d);
  if(root.SoohoDrums?.toTray){
    options.background?.();
    chip=root.SoohoDrums.toTray(d,part+' GP');
    chip.tuck();
    const tuck=document.createElement('button');
    tuck.type='button';tuck.textContent='작업 바로 접기';tuck.onclick=chip.tuck;tuck.style.marginLeft='10px';
    d.append(tuck);
  }else d.show();
  tick();
  const timer=setInterval(tick,1000);
  const alive=()=>!ctl.signal.aborted&&current();
  try{
    const raw=new Uint8Array(await file.arrayBuffer());
    if(String.fromCharCode(...raw.subarray(0,5))!=='%PDF-')throw Error('PDF 원본을 선택하세요.');
    const key=await keep.key(await keep.files([file]),part,'pdf-gp');
    const saved=await keep.get(key).catch(()=>null);
    if(!alive())return;
    let result,model;
    if(!options.coverPages&&part!=='보컬+베이스'&&saved?.bytes&&saved.mode==='pdf-gp'&&saved.part===part){
      if(chip)chip.tuck();else d.close();
      const action=await keep.ask(part+' '+saved.count+'마디',saved,'pdf-gp');
      if(!alive()||!action)return;
      if(action==='use')result={filename:saved.title+'.gp',bytes:new Uint8Array(saved.bytes)};
      if(!chip)d.show();
    }
    if(!result){
      const info=await call({},null,ctl.signal);
      model=info.model;
      if(!alive())return;
      if(!info.session||info.pdfGp!==1)throw Error('PDF 원본을 지원하는 최신 PC 도우미를 실행해 주세요.');
      text.textContent=SoohoAstra.name(info.model)+' · '+part+' · 원본 PDF를 열고 GP 파일을 만드는 중입니다.';
      let binary='';
      for(let i=0;i<raw.length;i+=32768)binary+=String.fromCharCode(...raw.subarray(i,i+32768));
      const request={whole:'pdf-gp',part,pdf:btoa(binary)};
      if(options.coverPages){
        if(!info.coverParts)throw Error('영상 파트 분리를 지원하는 PC 도우미가 필요합니다.');
        request.coverPages=true;
      }
      if(info.videoInfo&&/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(options.url))request.video={url:options.url,part};
      if(info.videoSheet&&options.frames&&/claude/i.test(model)){
        const sheet=await Promise.race([options.frames,new Promise(resolve=>setTimeout(resolve,1200))]);
        if(sheet&&sheet.length<1400000)request.frames=sheet;
      }
      if(!alive())return;
      modelKey='sooho.pdf.seconds.v1:'+model+':'+part+':'+Math.round(Math.log2(Math.max(1,file.size)));
      try{estimate=Number(localStorage.getItem(modelKey))||0;}catch(_){}
      phase='제작';started=performance.now();tick();
      result=await call(request,info.session,ctl.signal);
      phase='확인';text.textContent='응답받은 GP 파일의 악기와 마디를 확인합니다.';tick();
      if(!alive())return;
      if(part==='보컬+베이스'){
        if(result.model!==model||result.parts?.length!==2)throw Error('보컬·베이스를 지원하는 최신 PC 도우미가 필요합니다.');
        let meter,tempo;
        const parts=['보컬','베이스'].map((name,i)=>{
          const item=result.parts.find(x=>x.part===name);
          if(!item || typeof item.gp!=='string'||item.gp.length>22000000)throw Error(name+' 파일을 받지 못했습니다.');
          const bytes=Uint8Array.from(atob(item.gp),c=>c.charCodeAt(0));
          const sc=a.importer.ScoreLoader.loadScoreFromBytes(bytes,new a.Settings()),t=sc.tracks[0],st=t?.staves[0];
          const grid=JSON.stringify(sc.masterBars.map(b=>[b.timeSignatureNumerator,b.timeSignatureDenominator]));
          if(sc.tracks.length!==1||t.name!==name||t.staves.length!==1||st.isPercussion||
             st.tuning.length!==(i?4:0)||!sc.masterBars.length||st.bars.length!==sc.masterBars.length||
             (i&&(grid!==meter||sc.tempo!==tempo)))throw Error('보컬과 베이스의 악기, 마디 수 또는 박자가 맞지 않습니다.');
          meter=grid;tempo=sc.tempo;
          const beats=st.bars.flatMap(b=>b.voices.flatMap(v=>v.beats));
          const notes=beats.reduce((n,b)=>n+b.notes.length,0);
          if(!notes)throw Error(name+' 음표가 없습니다.');
          return {kind:i?'tab':'melody',bytes,tab:{instrument:i?'bass4':'electric',bars:st.bars,report:{notes,lyrics:beats.filter(b=>b.lyrics?.some(Boolean)).length}}};
        });
        return {parts,bassMelody:true,received:true,layout:{measures:parts[0].tab.bars.length,printedBpm:tempo,bad:[],tabParts:1}};
      }
      if(result.model!==model||typeof result.gp!=='string'||result.gp.length>45000000)throw Error('선택한 파트의 GP 파일을 받지 못했습니다.');
    }
    let bytes,score;
    try{
      if(!/^[^\\/:*?"<>|\x00-\x1f]+\.gp$/i.test(result.filename))throw Error();
      bytes=model?Uint8Array.from(atob(result.gp),c=>c.charCodeAt(0)):result.bytes;
      if(bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)throw Error();
      score=a.importer.ScoreLoader.loadScoreFromBytes(bytes,new a.Settings());
      if(!score.masterBars.length||score.tracks.length!==1||score.tracks[0].name!==part||
         !score.tracks[0].staves.some(st=>st.bars.some(b=>b.voices.some(v=>v.beats.some(bt=>bt.notes.length)))))throw Error();
    }catch(_){throw Error('선택한 파트의 GP 파일을 받지 못했습니다. 기존 악보를 유지합니다.');}
    const title=result.filename.slice(0,-3),count=score.masterBars.length;
    if(!alive())return;
    if(modelKey){
      const sec=(performance.now()-started)/1000;
      if(sec>=1)try{localStorage.setItem(modelKey,String(estimate?estimate*.6+sec*.4:sec));}catch(_){}
    }
    let partPdf;
    if(options.coverPages){
      if(typeof result.partPdf!=='string'||result.partPdf.length>45000000||!result.partPdf.startsWith('JVBERi'))
        throw Error(part+' PDF를 받지 못했습니다.');
      const raw=Uint8Array.from(atob(result.partPdf),c=>c.charCodeAt(0));
      if(String.fromCharCode(...raw.subarray(0,5))!=='%PDF-')throw Error('파트 PDF 형식 오류');
      partPdf=new File([raw],title+' - '+part+'.pdf',{type:'application/pdf'});
    }
    if(!options.capture)saveGP(bytes,title);
    if(model&&!options.coverPages)await keep.put(key,{mode:'pdf-gp',part,title,count,bytes}).catch(console.warn);
    if(model&&!options.coverPages)root.ProofLearning?.pair?.(title,[file],bytes)?.then(r=>{
      if(!r?.ok)console.warn('학습 자료 저장 실패',r?.why);
    }).catch(console.warn);
    return alive()?{bytes,name:result.filename,count,partPdf}:null;
  }catch(e){
    if(!alive())return;
    throw e;
  }finally{clearInterval(timer);chip?.end();options.signal?.removeEventListener('abort',cancel);d.close();d.remove();}
}
function choosePart(part,words={}){
  return new Promise(resolve=>{
    const d=document.createElement('dialog');guitarPanel(d,part,0);
    d.querySelector('.part').textContent=part;const again=d.querySelector('.resume input');
    d.querySelector('.choose section').hidden=true;
    if(words.pdf){
      d.querySelector('[data-mode=once] strong').textContent='AI 한 번에 모드 · PDF → 제목.gp';
      d.querySelector('[data-mode=once] .sub').textContent='PDF 원본을 PC 도우미에 한 번 보내고 제목.gp로 받습니다. 아스트라는 원본의 전체 페이지를 열어 보고 클로드는 PDF를 첨부받습니다. 원본과 GP는 잠긴 학습 보관함에도 저장합니다.';
      d.querySelector('.notice').textContent='AI 한 번에 모드는 원본 PDF를 도우미에 보냅니다. 선택한 AI에 따라 OpenAI에 전체 페이지 이미지 또는 Anthropic에 PDF와 페이지 이미지가 전송되며 구독 사용량이 소모됩니다. 다른 AI 모드는 마디 이미지와 음표 정보를 전송합니다.';
    }
    if(words.pdf && ['보컬','베이스'].includes(part)){
      for(const [mode,label,sub] of [
        ['duet','AI 한 번에 · 보컬 + 베이스','원본 PDF 한 번으로 보컬·베이스·공용 GP를 만듭니다. 원본과 공용 GP를 비공개 학습 보관함에 전달합니다.'],
        ['duetLocal','기기에서 · 보컬 + 베이스','멜로디 오선, 베이스 오선, 4줄 TAB을 함께 읽습니다.']]){
        const option=d.querySelector('[data-mode=once]').cloneNode(true);
        option.dataset.mode=mode;option.querySelector('strong').textContent=label;option.querySelector('.sub').textContent=sub;
        d.querySelector('[data-mode=once]').before(option);
      }
    }
    d.querySelector('[data-mode=device]').hidden=!words.device;
    if(words.pdf&&/기타/.test(part)){
      const device=d.querySelector('.device');
      device.onclick=()=>d.close('device');
      d.querySelector('.choose').append(device);
    }
    for(const x of d.querySelectorAll('.choose details'))x.hidden=!words.pdf||!/기타/.test(part);
    for(const b of d.querySelectorAll('[data-mode]')){if(words[b.dataset.mode])b.querySelector('.sub').textContent=words[b.dataset.mode];b.onclick=()=>{keep.fresh=!again.checked;d.close(b.dataset.mode);};}
    d.querySelector('.top button').onclick=()=>d.close('');
    d.onkeydown=e=>e.stopPropagation();d.onclose=()=>{d.remove();resolve(d.returnValue);};
    document.body.append(d);d.showModal();
  });
}
/* 「AI 한 번에」: 악보 쪽을 자르지 않고 통째로 AI 에게 주고, AI 가 적은 악보 전체를 받는다. 모든 악기가 이것 하나를 쓴다.
   (2026-12-24 수호: 「pdf파일을 그냥 ai한테 주라는거야」 「그 gp파일을 받아와서 다운받을수 있게 저장하라는거야」) */
const PAGE_MAX=2576;
function pageImage(c){
  const k=Math.min(1,PAGE_MAX/Math.max(c.width,c.height)),out=document.createElement('canvas');
  out.width=Math.round(c.width*k);out.height=Math.round(c.height*k);
  const x=out.getContext('2d');x.fillStyle='white';x.fillRect(0,0,out.width,out.height);x.imageSmoothingQuality='high';x.drawImage(c,0,0,out.width,out.height);
  let url='';for(const q of [.94,.88,.8,.7,.55])if((url=out.toDataURL('image/jpeg',q)).length<1390000)break;
  out.width=out.height=1;return url;
}
async function askPages(send,session,part,images,strings){
  const r=await send({whole:'pages',part,images,...(part==='bass'?{strings:strings||4}:{})},session);
  if(!Array.isArray(r?.bars)||!r.bars.length)throw Error('AI가 보낸 악보를 읽을 수 없습니다. 다시 받아 주세요');
  return r;
}
const oldHelper='새 PC 도우미가 필요합니다. 도우미 창을 닫고 start-astra 를 다시 실행한 뒤 「다시 연결」을 눌러 주세요.';
// AI 가 적은 글만으로 GP 를 쓴다. 옮길 수 없는 마디는 다른 것으로 채우지 않고 쉼표로 비워 두고 알린다.
function pagesGp(a,original,reply,kind){
  const cfg=new a.Settings(),loader=a.importer.ScoreLoader,old=loader.loadScoreFromBytes(original,cfg),from=old.tracks[0],staff=from.staves[0],n=reply.bars.length;
  const meter=i=>{let m=[4,4];for(const [at,p,q] of reply.meters||[])if(at<=i+1)m=[p,q];return m;};
  const quiet=i=>{const [p,q]=meter(i);return ':'+q+' '+Array(p).fill('r').join(' ');};
  const names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],tunes=staff.stringTuning?.tunings||[];
  let base=old;
  const words=staff.bars.some(b=>b.voices.some(v=>v.beats.some(x=>x.lyrics?.some(t=>t))))&&old.masterBars.length!==n;
  if(old.masterBars.length!==n){
    base=loader.loadAlphaTex('\\tempo '+(reply.tempo||old.tempo||120)+' '+(tunes.length?'\\tuning '+tunes.map(t=>names[t%12]+(Math.floor(t/12)-1)).join(' ')+' ':'')+'. '+Array.from({length:n},(_,i)=>'\\ts '+meter(i).join(' ')+' '+quiet(i)).join(' | '),cfg);
    const to=base.tracks[0],s=to.staves[0];
    for(const k of ['title','subTitle','artist','album','words','music','tab'])base[k]=old[k];
    for(const k of ['name','shortName','color','playbackInfo'])to[k]=from[k];
    for(const k of ['stringTuning','capo','transpositionPitch','displayTranspositionPitch','showTablature','showStandardNotation','showSlash','showNumbered'])if(k in staff)s[k]=staff[k];
    for(const b of s.bars){b.clef=staff.bars[0].clef;b.keySignature=staff.bars[0].keySignature;}
  }else{
    from.staves.length=1;
    base.masterBars.forEach((m,i)=>{if(reply.meters?.length)[m.timeSignatureNumerator,m.timeSignatureDenominator]=meter(i);});
  }
  const auto=base.masterBars[0].tempoAutomations?.[0];if(reply.tempo&&auto)auto.value=reply.tempo;
  const blank=new a.exporter.Gp7Exporter().export(base,cfg),empty=[],text=reply.bars.map((t,i)=>t==='?'||!t?(empty.push(i),quiet(i)):t);
  for(;;){
    const made=wholeGp(a,blank,text,false,null,null,null,true,kind),bad=made.issues.map(([id])=>id-1).filter(i=>!empty.includes(i));
    if(made.bytes&&!bad.length)return {bytes:made.bytes,empty:empty.sort((p,q)=>p-q),count:n,words};
    if(!bad.length)throw Error('AI가 보낸 악보를 악보 파일로 옮기지 못했습니다');
    for(const i of bad){empty.push(i);text[i]=quiet(i);}
  }
}
function saveGP(bytes,name){
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
  link.download=String(name||'AI 악보').replace(/\.(pdf|png|jpe?g|gp)$/i,'').replace(/[\\/:*?"<>|]/g,'_')+'.gp';
  link.href=url;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function partRun(part,mode,count,current,unit='마디'){
  const d=document.createElement('dialog'),ctl=new AbortController(),panel=guitarPanel(d,part,count);
  const read=new Set(),done=new Set(),held=new Set();let active=[],size=1;
  if(unit!=='마디')d.querySelector('.part').textContent=part+' · 원본 '+count+unit;
  const paint=()=>panel.paint(read,done,active,held,'');
  const api={
    signal:ctl.signal,done,held,
    alive:()=>d.open&&!ctl.signal.aborted&&(!current||current()),
    say:(text,state='running')=>panel.status(text,state,active.length?active[0]+1+(active.length>1?'~'+(active.at(-1)+1):'')+unit:'준비'),
    log:panel.log,waiting:panel.wait,
    pause:ms=>new Promise(res=>{const end=()=>{clearTimeout(t);ctl.signal.removeEventListener('abort',end);res();},t=setTimeout(end,ms);ctl.signal.addEventListener('abort',end,{once:true});}),
    mark(ids,state){
      for(const i of ids){
        if(state==='read')read.add(i);
        if(state==='done'){done.add(i);held.delete(i);}
        if(state==='fix'){held.add(i);done.delete(i);}
      }
      if(state==='now'){active=[...ids];size=ids.length||1;}else active=active.filter(i=>!ids.includes(i));
      panel.bars({total:count,unit,done:done.size,left:count-done.size,size,key:unit==='쪽'?'page':mode==='step'?'bar':'once',base:unit==='쪽'?150:mode==='step'?14:3});paint();
    },
    run(work){
      const go=async()=>{
        panel.retry.hidden=true;
        try{await work(api);if(api.alive()){panel.wait(false);api.say('완료 · '+count+unit,'done');d.close('ok');}}
        catch(e){if(!api.alive())return;console.warn(part,e);active=[];paint();panel.wait(false);api.say(String(e.message),'error');panel.retry.hidden=false;panel.retry.disabled=false;}
      };
      panel.stop.onclick=()=>{ctl.abort();d.close('');};d.oncancel=e=>{e.preventDefault();panel.stop.click();};d.onkeydown=e=>e.stopPropagation();
      panel.retry.onclick=go;document.body.append(d);panel.start(true,mode);if(!d.open)d.showModal();d.classList.add('byBar');api.mark([],'now');
      const watch=setInterval(()=>{if(current&&!current()&&d.open)panel.stop.click();},500);
      return new Promise(resolve=>{d.onclose=()=>{clearInterval(watch);ctl.abort();d.remove();resolve(d.returnValue==='ok');};go();});
    }
  };
  return api;
}
// Store the last interrupted guitar review on this browser only. Never sync source pages.
const reminderKey=app=>'sooho.guitar.pending.v1.'+app;
// Keep synchronous progress reads while serializing overflow writes in IndexedDB.
const overflow=new Map(),writes=new Map(),loadedApps=new Set();
const progressStorageKey='sooho.guitar.progress.v1';
async function loadOverflow(app){
  const keys=[reminderKey(app),silenceKey(app),progressStorageKey];
  if(app==='viewer')keys.push(reminderKey(originalSlot));
  await Promise.all(keys.map(async key=>{
    if(overflow.has(key))return;
    try{
      const row=await reviewStore(key,'get');
      if(row&&!overflow.has(key))overflow.set(key,row.text);
    }catch(_){} // Existing localStorage records still work without IndexedDB.
  }));
  loadedApps.add(app);
}
function readReviewValue(key){
  return overflow.has(key)?overflow.get(key):localStorage.getItem(key);
}
async function writeReviewValue(key,text){
  if(!overflow.has(key)){
    try{
      if(text===null)localStorage.removeItem(key);
      else localStorage.setItem(key,text);
      return;
    }catch(e){if(e.name!=='QuotaExceededError')throw e;}
  }
  const previous=overflow.get(key);
  overflow.set(key,text);
  const task=(writes.get(key)||Promise.resolve()).catch(()=>{}).then(()=>reviewStore(key,'put',{text}));
  writes.set(key,task);
  try{
    await task;
    localStorage.removeItem(key);
  }catch(e){
    if(writes.get(key)===task){
      if(previous===undefined)overflow.delete(key);
      else overflow.set(key,previous);
    }
    throw e;
  }finally{if(writes.get(key)===task)writes.delete(key);}
}
function pendingReview(app){
  try{return JSON.parse(readReviewValue(reminderKey(app))||'null');}catch(_){return null;}
}
function reviewStore(app,op,value){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open('sooho-local-guitar-review',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('jobs');
    r.onerror=r.onblocked=()=>reject(Error('검수 저장소를 열 수 없습니다.'));
    r.onsuccess=()=>{
      const db=r.result;
      try{
        const tx=db.transaction('jobs',op==='get'?'readonly':'readwrite'),store=tx.objectStore('jobs');
        const req=op==='put'?store.put(value,app):store.get(app);
        req.onsuccess=()=>{if(op==='delete'&&req.result?.id===value)store.delete(app);};
        tx.oncomplete=()=>{db.close();resolve(req.result);};
        tx.onabort=()=>{db.close();reject(tx.error);};
      }catch(e){db.close();reject(e);}
    };
  });
}
async function fileIdentity(file){
  if(!file?.arrayBuffer)return '';
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).join('-');
}
async function saveReview(source,meta,layout={}){
  const {tab,part,bytes,multi,models,canvases}=source,pages=[];
  for(const n of new Set(tab.bars.map(b=>b.at.page))){
    const c=canvases[n],m=models?.[n];
    const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('원본 저장 실패')),'image/png'));
    pages.push({n,blob,model:{staves:m?.staves?.map(({top,bot,gap})=>({top,bot,gap})),
      noteBeat:{systems:m?.noteBeat?.systems?.map(({top,bot,g})=>({top,bot,g}))}}});
  }
  const data={timeSig:tab.timeSig,tuning:tab.tuning,title:tab.title,
    bars:tab.bars.map(({at:{page,top,left,edge,gap,raw,timed,n,printed,simileOf,review}})=>({at:{page,top,left,edge,gap,raw,timed,n,printed,simileOf,review:review?{reasons:review.reasons}:undefined}}))};
  const target=await fileIdentity(source.targetFile);
  await reviewStore(meta.app,'put',{id:meta.id,part,bytes,multi,pages,tab:data,target,extra:source.extra,numberedLayout:!!tab.report?.scrollMeasures,...layout});
}
async function openReview(job){
  const canvases=[],models=[];
  for(const {n,blob,model} of job.pages){
    const img=await createImageBitmap(blob),c=document.createElement('canvas');
    c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);img.close();
    canvases[n]=c;models[n]=model;
  }
  return {tab:job.tab,part:job.part,bytes:job.bytes,multi:job.multi,canvases,models};
}
function reviewQuestion(title,lines,actions){
  return new Promise(resolve=>{
    const d=document.createElement('dialog');d.dataset.npSkip='';d.className='guitarContinue';
    d.style.cssText='box-sizing:border-box;width:min(465px,93vw);max-height:90dvh;overflow:auto;border:1px solid #b7d896;border-radius:18px;box-shadow:0 12px 52px #142d2d44;background:#fff;color:#183529;padding:22px;text-align:left;font:14px/1.55 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere';
    const heading=document.createElement('strong'),box=document.createElement('div'),row=document.createElement('div');
    heading.style.fontSize='19px';heading.textContent=title;d.setAttribute('aria-label',title);
    box.style.cssText='margin:14px 0;padding:14px;background:#f2fbe6;border-radius:12px;white-space:pre-line';
    box.textContent=lines.join('\n');
    row.style.cssText='display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end';
    for(const [key,label,main] of actions){
      const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.action=key;
      b.style.cssText='padding:10px 14px;border-radius:9px;border:1px solid #b6cda7;color:#183529;font-weight:600;height:auto;width:auto;background:'+(main?'#bcf379':'white');
      b.onclick=()=>d.close(key);row.append(b);
    }
    d.onkeydown=e=>e.stopPropagation();d.append(heading,box,row);d.onclose=()=>{d.remove();resolve(d.returnValue);};
    document.body.append(d);d.showModal();
  });
}
const reviewHooks=new Map();
const silenceKey=app=>'sooho.guitar.declined.v2.'+app;
const originalSlot='viewer.original';
async function readOriginal(id){
  const row=await reviewStore(originalSlot,'get');
  if(!id||row?.id!==id||!row.files?.length)return null;
  return row.files.map(({data,name,type,lastModified})=>new File([data],name,{type,lastModified}));
}
async function keepOriginal(files,part){
  await loadOverflow('viewer');
  const id=crypto.randomUUID(),items=[];
  for(const f of files){
    if(!f.size||!f.arrayBuffer)throw Error('원본 파일을 읽을 수 없습니다.');
    items.push({name:f.name,type:f.type,lastModified:f.lastModified,data:await f.arrayBuffer()});
  }
  if(!items.length)throw Error('저장할 원본이 없습니다.');
  await reviewStore(originalSlot,'put',{id,files:items});
  const saved=await readOriginal(id);
  if(!saved||saved.length!==items.length||saved.some((f,i)=>f.size!==items[i].data.byteLength))throw Error('원본 저장 확인 실패');
  const meta={app:'viewer',id,originalId:id,draft:true,title:items[0].name,part,at:Date.now(),files:items.length};
  await writeReviewValue(reminderKey(originalSlot),JSON.stringify(meta));
  reviewHooks.get('viewer')?.();
  return id;
}
async function recoverOriginal(app,meta,pick){
  if(app==='viewer'&&meta.originalId){
    const files=await readOriginal(meta.originalId);
    if(files)return await pick(files,meta.part,meta.originalId);
  }
  return requestOriginal(app,meta,pick);
}
function reminder(app){
  // 원본 보관과 과거 버전의 마디 캐시는 검수 중지 기록이 아니다.
  const meta=pendingReview(app);
  if(meta?.app===app && !meta.draft && (meta.ready || meta.stopped || meta.done || meta.draftReady))return meta;
  return null;
}
function reviewButton(app,load,finish,pick){
  let btn=document.getElementById('guitarResumeButton');
  const meta=reminder(app);
  if(!meta||readReviewValue(silenceKey(app))===meta.id){btn?.remove();return;}
  if(!btn){
    btn=document.createElement('button');btn.type='button';btn.id='guitarResumeButton';
    btn.style.cssText='position:fixed;right:12px;bottom:calc(86px + env(safe-area-inset-bottom));z-index:10010;background:#e0f7b0;color:#1c4327;border:1px solid #91bd55;border-radius:22px;padding:10px 15px;box-shadow:0 3px 13px #1738292b;font:600 14px system-ui;cursor:pointer;width:auto;height:auto';
    document.body.append(btn);
  }
  btn.textContent=meta.done?'검수 결과 열기':meta.draftReady?'GP 초안 · 미해결 '+(meta.count-meta.final)+'마디':'▶ '+(meta.part||'악보')+' 검수 이어하기';
  btn.onclick=()=>offerReview(app,load,finish,pick,true);
}
function requestOriginal(app,meta,pick){
  return new Promise(resolve=>{
    const d=document.createElement('dialog');
    d.className='guitarRecover';d.dataset.npSkip='';
    d.style.cssText='width:min(410px,85vw);border:1px solid #91bd55;border-radius:16px;padding:20px;background:#fff;color:#193d29;font:15px/1.6 system-ui;word-break:keep-all';
    let originalId=null;
    const capture=app==='capture7';
    d.innerHTML='<strong>이전 작업의 원본이 필요합니다</strong><p></p><div></div><footer style="display:flex;gap:8px;margin-top:16px;justify-content:end"><button type="button">나중에</button><button type="button" style="background:#bcf379;color:#173620;border-radius:8px;padding:10px"></button></footer>';
    d.querySelector('p').textContent=capture?'저장된 영상이나 캡처가 있으면 그 작업을 엽니다. 없으면 같은 영상을 다시 선택하세요.':
      '마디 기록은 남아 있지만 자동으로 열 원본이 없습니다. 이전과 같은 PDF나 사진을 선택하면 악보를 읽고 저장된 마디와 대조합니다.';
    const [later,go]=d.querySelectorAll('button');
    const part=document.createElement('select'),file=document.createElement('input');
    if(!capture){
      for(const name of new Set([meta.part||'일렉기타 1','일렉기타 1','일렉기타 2','통기타','기타']))part.add(new Option(name,name));
      part.setAttribute('aria-label','검수할 파트');part.style.cssText='padding:8px;width:100%;margin-bottom:10px';
      file.type='file';file.accept='application/pdf,image/*';file.multiple=true;file.style.maxWidth='100%';
      const info=document.createElement('div');
      info.setAttribute('role','status');info.style.marginTop='8px';
      info.textContent='파일을 고르면 이 브라우저에 원본을 자동 저장합니다.';
      d.querySelector('div').append(part,file,info);
      file.onchange=part.onchange=async()=>{
        if(!file.files.length)return;
        originalId=null;
        file.disabled=part.disabled=go.disabled=later.disabled=true;
        info.textContent='원본 저장 중…';
        try{
          originalId=await keepOriginal(file.files,part.value);
          info.textContent='원본 '+file.files.length+'개 저장 확인 · 다음부터 파일 선택 없이 이어갈 수 있습니다.';
        }catch(e){info.textContent='원본 저장 실패 · 브라우저 저장 공간을 확인하세요. '+e.message;}
        finally{file.disabled=part.disabled=go.disabled=later.disabled=false;}
      };
    }
    go.textContent=capture?'캡처 작업 열기':'원본으로 계속하기';
    later.onclick=()=>d.close();
    go.onclick=()=>{
      if(!capture&&!file.files.length){file.click();return;}
      d.close('open');
    };
    d.onclose=async()=>{
      d.remove();
      try{if(d.returnValue==='open')await pick(Array.from(file.files||[]),part.value,originalId);}
      catch(e){await reviewQuestion('원본을 열지 못했습니다.',[String(e.message||e),'이어하기 버튼에서 다시 시도할 수 있습니다.'],[['ok','확인']]);}
      finally{resolve();}
    };
    document.body.append(d);d.showModal();
  });
}
async function markFinished(meta,out){
  if(!meta||pendingReview(meta.app)?.id!==meta.id)return;
  const job=await reviewStore(meta.app,'get');
  if(!job||job.id!==meta.id)return;
  job.result=out;delete job.lastValidGP;delete job.triedAudit;delete job.unchanged;delete job.wholeCandidate;delete job.wholeDraft;delete job.wholeFix;delete job.wholeBase;delete job.wholeAudit;delete job.step;
  await reviewStore(meta.app,'put',job);
  if(pendingReview(meta.app)?.id===meta.id)await writeReviewValue(reminderKey(meta.app),JSON.stringify({...meta,done:true,first:meta.count,final:meta.count,remaining:'',at:Date.now()}));
}
function saveGuitarDraft(bytes,title,part){
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
  link.download=String(title||part).replace(/[\\/:*?"<>|]/g,'_')+' - '+part+' (검수 전 초안).gp';
  link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const reloadKey=app=>'sooho.guitar.reload.'+app;
async function offerReview(app,load,finish,pick,manual=false){
  if(!loadedApps.has(app))await loadOverflow(app);
  reviewHooks.set(app,()=>reviewButton(app,load,finish,pick));
  const meta=reminder(app);
  if(!meta||document.querySelector('dialog.gpBrief[open],dialog.guitarContinue[open],dialog.guitarRecover[open]'))return;
  reviewButton(app,load,finish,pick);
  if(readReviewValue(silenceKey(app))===meta.id)return;
  // Older builds left a completed correction queue at the retry prompt.
  if(!manual&&!meta.continuous&&!meta.done&&!meta.draftReady&&meta.ready&&meta.mode==='smart'&&meta.first===meta.count&&meta.final<meta.count){
    try{
      const job=await reviewStore(app,'get');
      if(pendingReview(app)?.id!==meta.id||document.querySelector('dialog.gpBrief[open],dialog.guitarContinue[open]'))return;
      const unresolved=new Set((job?.unchanged||[]).map(([i])=>i));
      if(job?.id===meta.id&&job.wholeCandidate?.byteLength&&job.wholeFix?.audit&&
         unresolved.size===meta.count-meta.final&&job.wholeFix.issues.length&&
         job.wholeFix.issues.every(([id])=>unresolved.has(id-1))&&
         job.wholeAudit?.length===meta.count&&Array.from({length:meta.count},(_,i)=>i).every(i=>unresolved.has(i)===!job.wholeAudit[i])){
        meta.draftReady=[...unresolved].sort((a,b)=>a-b).map(i=>i+1).join(', ');
        await writeReviewValue(reminderKey(app),JSON.stringify(meta));
        reviewButton(app,load,finish,pick);
      }
    }catch(_){}
  }
  if(meta.draftReady&&!manual)return;
  let auto=false;
  try{
    const key=reloadKey(app),last=JSON.parse(sessionStorage.getItem(key)||'null');
    sessionStorage.removeItem(key);
    auto=!manual&&!meta.done&&meta.ready&&['smart','step','once'].includes(meta.mode)&&last?.id===meta.id&&
      Date.now()-last.at<120000&&performance.getEntriesByType('navigation')[0]?.type==='reload';
  }catch(_){}
  if (!manual && !auto && (!meta.stopped || meta.done)) return;
  const lines=[
    meta.title,meta.part+' · '+(meta.mode==='step'?'AI 단계 모드':meta.mode==='once'?'AI 한 번에 모드':meta.mode==='smart'?'정밀 제작':meta.direct?'AI 직접 제작':'엔진 제작 + AI 교정'),
    meta.mode==='once'?(meta.done?'받은 악보 '+meta.count+'마디':'아직 받지 못함 · 계속하면 처음부터 한 번에 다시 받습니다'):meta.mode==='step'?'초록불 '+meta.final+'/'+meta.count+'마디':'1차 확인 '+meta.first+'/'+meta.count+'마디  ·  최종 통과 '+meta.final+'/'+meta.count+'마디',
    meta.draftReady?'미해결 · '+meta.draftReady:meta.mode==='once'?'':meta.remaining?(meta.mode==='step'?'다음 마디 · ':'다음 검사 · ')+meta.remaining:'',
    '마지막 저장 '+new Date(meta.at).toLocaleString('ko-KR'),
    meta.done?'검수한 GP 파일을 다시 저장할 수 있습니다.':meta.ready?'계속하면 원본과 GP 마디를 OpenAI에 전송합니다. 캡처 순서가 틀리면 원본 번호로 다시 구성합니다. PC 정밀 검사는 통과 또는 중지까지 구독 사용량을 소모합니다.':meta.originalId?'저장한 원본을 다시 읽어 검수를 준비합니다.':'계속하려면 원본을 다시 선택해 주세요.'].filter(Boolean);
  lines.push('‘아니요’를 누를 때만 이 작업의 안내와 버튼을 숨깁니다.');
  try{
    const reply=auto?'resume':await reviewQuestion(meta.draftReady?'저장한 GP 초안과 미해결 마디':meta.done?'완료한 검수 결과를 여시겠습니까?':meta.stopped?'중지한 검수를 계속하시겠습니까?':'저장한 검수를 계속하시겠습니까?',lines,[
      ['later','나중에'],['no','아니요'],...(meta.direct&&meta.ready&&!meta.done?[['takeDraft','AI 없이 GP 초안 저장']]:[]),['resume',meta.done?'GP 저장':meta.draftReady?'미해결 마디만 다시 시도':'계속하기',true]]);
    if(reply==='no'){await writeReviewValue(silenceKey(app),meta.id);return;}
    if(reply==='takeDraft'){
      const job=await reviewStore(app,'get');
      const gp=job?.id===meta.id&&((meta.draftReady&&job.reviewDraft)||job.wholeCandidate||job.wholeFix?.reference||job.lastValidGP);
      if(gp?.byteLength)return saveGuitarDraft(gp,meta.title,meta.part);
      await reviewQuestion('저장할 GP 초안이 없습니다.',['기기에서 다시 열 수 있는 GP가 생성되기 전입니다. 검수 기록은 유지됩니다.'],[['ok','확인']]);
      return;
    }
    if(reply!=='resume')return;
    if(!meta.ready&&!meta.done)return await recoverOriginal(app,meta,pick);
    const busy=document.createElement('dialog');
    busy.oncancel=e=>e.preventDefault();
    busy.dataset.npSkip='';busy.style.cssText='padding:20px;border:1px solid #91bd55;border-radius:14px;color:#173620;background:white';
    busy.textContent='저장한 악보와 마디 기록을 불러옵니다…';
    document.body.append(busy);busy.showModal();
    let job,restored,a;
    try{
      job=await reviewStore(app,'get');
      if(job?.id===meta.id&&!meta.done){
        restored=await openReview(job);a=await load(meta);
        if(app==='viewer'&&meta.mode==='smart'&&!job.numberedLayout&&root.TabScan?.scrollPages&&
           restored.canvases.length&&restored.canvases.every(Boolean)){
          const pages=root.TabScan.scrollPages(restored.canvases);
          if(pages){
            const expected=pages.reduce((n,c)=>n+c._guitarRows.reduce((k,r)=>k+r.bars.length+1,0),0);
            if(expected!==meta.count){
              busy.textContent='겹친 캡처 정리 · 인쇄된 '+expected+'마디로 다시 구성합니다.';
              const result=await root.TabScan.recognize(pages,{title:meta.title,ai:false,chords:false,lyrics:false});
              const tab=result.tab;
              if(tab.report.scrollMeasures!==expected||pendingReview(app)?.id!==meta.id)throw Error('마디 순서 복원 실패');
              tab.instrument=/일렉/.test(meta.part)?'electric':'acoustic';
              const bytes=root.TabGP.writeGp(tab);
              if(a.importer.ScoreLoader.loadScoreFromBytes(bytes,new a.Settings()).masterBars.length!==expected)throw Error('복원한 GP 마디 수 확인 실패');
              const next={...meta,count:expected,first:0,final:0,remaining:'',at:Date.now()};
              delete next.draftReady;
              restored={...result,bytes,part:meta.part};
              await saveReview({...restored,extra:job.extra},next,{target:job.target,numberedLayout:true});
              Object.assign(meta,next);delete meta.draftReady;
              await writeReviewValue(reminderKey(app),JSON.stringify(meta));
              job=await reviewStore(app,'get');
            }
          }
        }
      }
    }finally{busy.close();busy.remove();}
    if(!job||job.id!==meta.id||meta.done&&!job.result)return await recoverOriginal(app,meta,pick);
    if(pendingReview(app)?.id!==meta.id)throw Error('저장된 작업이 바뀌었습니다. 이어하기 버튼에서 다시 확인해 주세요.');
    let manualDraft=false;
    const out=meta.done?job.result:await verify({...restored,a,app,resuming:meta,onDraft:()=>{manualDraft=true;},savedAudit:job.wholeAudit,savedDraft:job.wholeCandidate?null:job.wholeDraft,savedIssues:job.wholeFix?.audit?job.wholeFix.issues:null,current:()=>pendingReview(app)?.id===meta.id});
    if(!out)return;
    const name=meta.title.replace(/[\\/:*?"<>|]/g,'_')+' - '+meta.part+(manualDraft?' (검수 전 초안)':'')+'.gp';
    const ready=await finish(out,job,manualDraft?{...meta,manualDraft}:meta,name);
    if(ready){
      const url=URL.createObjectURL(new Blob([ready],{type:'application/octet-stream'})),link=document.createElement('a');
      link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    if(!meta.done&&!manualDraft)await markFinished(meta,out);
  }catch(e){
    const action=await reviewQuestion('검수 기록을 유지했습니다.',[String(e.message||e)], [['later','나중에'],['file','원본 다시 선택',true]]);
    if(action==='file')await requestOriginal(app,meta,pick);
  }finally{reviewButton(app,load,finish,pick);}
}

function events(bar){
  return bar.voices.map(v=>v.beats.map(b=>[b.duration,b.dots,b.graceType,b.tupletNumerator,b.tupletDenominator,b.brushType,b.fermata?.type,
    b.notes.map(n=>[n.string>0?n.string:0,n.string>0?n.fret:n.realValue,n.isTieDestination,n.isHammerPullOrigin,n.isDead,n.isPalmMute,n.slideOutType,
      (n.bendPoints||[]).map(p=>[p.offset,p.value])]).sort((a,b)=>a[0]-b[0])]));
}
  function plain(bar,firstPass=false){
    return bar.voices.length===1&&bar.voices[0].beats.length>0&&bar.voices[0].beats.every(b=>
      (firstPass
        ? (b.isRest ? !b.notes.length : b.notes.length>0&&new Set(b.notes.map(n=>n.string)).size===b.notes.length)
        : !b.isRest&&b.notes.length===1)&&
      !b.graceType&&(firstPass ? [0,1].includes(b.dots) : !b.dots)&&b.tupletNumerator<=1&&
      !b.brushType&&!b.fermata&&!b.pickStroke&&!b.vibrato&&!b.whammyBarPoints?.length&&
      [1,2,4,8,16].includes(b.duration)&&b.notes.every(n=>
        Number.isInteger(n.string)&&n.string>=1&&n.string<=6&&Number.isInteger(n.fret)&&n.fret>=0&&n.fret<=24&&
        !n.isTieDestination&&!n.isTieOrigin&&!n.isDead&&!n.isGhost&&!n.isPalmMute&&!n.isStaccato&&
        !n.isHammerPullOrigin&&!n.isHammerPullDestination&&!n.slideInType&&!n.slideOutType&&
        !n.bendPoints?.length&&!n.harmonicType&&!n.vibrato&&!n.accentuated));
  }
// 프로그램이 읽은 마디를 AI 에게 참고로 줄 AlphaTex 로 적는다. 옮길 수 없으면 '?'.
function hintTex(bar,strings=6){
  if(!bar||bar.voices.slice(1).some(v=>v.beats.some(b=>b.notes.length)))return '?';
  const out=[];
  for(const b of bar.voices[0].beats){
    if(b.graceType||![1,2,4,8,16,32].includes(b.duration))return '?';
    const fx=(b.dots===1?'d ':b.dots===2?'dd ':'')+(b.tupletNumerator>1?'tu '+b.tupletNumerator:'');
    const notes=b.notes.map(n=>{
      const f=[n.isHammerPullOrigin&&'h',n.slideOutType===2&&'sl',n.isPalmMute&&'pm'].filter(Boolean).join(' ');
      return (n.isTieDestination?'-':n.isDead?'x':n.fret)+'.'+(strings+1-n.string)+(f?'{'+f+'}':'');
    });
    if(b.notes.some(n=>!(n.string>=1&&n.string<=strings)))return '?';
    out.push(':'+b.duration+' '+(!notes.length?'r':'('+notes.join(' ')+')')+(fx.trim()?'{'+fx.trim()+'}':''));
  }
  const t=out.join(' ');
  return t&&t.length<4000?t:'?';
}
// AI에게는 음표만 묻는다. 프로그램이 읽은 가사와 코드 이름은 같은 때(가장 가까운 음)로 옮긴다.
function keepWords(from,to){
  const beats=to.voices[0].beats,starts=list=>{let t=0;return list.map(b=>{const at=t;t+=b.graceType?0:3840/b.duration*(2-2**(-b.dots))*(b.tupletNumerator>1?b.tupletDenominator/b.tupletNumerator:1);return at;});};
  const old=from.voices[0].beats,was=starts(old),now=starts(beats),used=new Set();
  old.forEach((b,i)=>{
    const words=b.lyrics?.some(t=>t),chord=b.chordId!=null;
    if(!words&&!chord&&!b.text)return;
    const order=beats.map((x,k)=>k).sort((p,q)=>Math.abs(now[p]-was[i])-Math.abs(now[q]-was[i]));
    const sung=words?order.find(k=>!used.has(k)&&beats[k].notes.length&&!beats[k].notes.every(n=>n.isTieDestination)):order[0];
    const k=sung??order[0];
    if(k==null)return;
    if(words){used.add(k);beats[k].lyrics=b.lyrics.slice();}
    if(chord)beats[order[0]].chordId=b.chordId;
    if(b.text)beats[order[0]].text=b.text;
  });
}
// asIs: 길이가 박자표와 달라도 고치라고 하지 않고 받은 그대로 둔다.
function wholeGp(a,original,bars,retain=false,meter=null,rests=null,kept=null,asIs=false,kind=''){
  const cfg=new a.Settings(),loader=a.importer.ScoreLoader;
  const base=loader.loadScoreFromBytes(original,cfg);
  const staff=base.tracks[0].staves[0];
  if(!Array.isArray(bars)||bars.length!==staff.bars.length||base.tracks.length!==1)throw Error('곡 전체 마디 수 불일치');
  const issues=[],tunings=staff.stringTuning?.tunings||[],pitch=kind==='vocal'||kind==='keys';
  const head=kind==='bass'?'\\tuning '+tunings.map(n=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][n%12]+(Math.floor(n/12)-1)).join(' ')+' ':'';
  if(meter)for(const m of base.masterBars)[m.timeSignatureNumerator,m.timeSignatureDenominator]=meter;
  const lengths=[];
  if(rests?.size)bars=bars.map((t,i)=>rests.has(i)?(meter?':'+meter[1]+' '+Array(meter[0]).fill('r').join(' '):null):t);
  const keeps=i=>bars[i]===null&&(retain||!!rests?.has(i)||!!kept?.has(i));
  const tex=bars.map((t,i)=>{
    // TAB-3.2 saved only GP bytes after conversion. Keep untouched voices from that GP.
    if(keeps(i))return kept?.get(i)||':1 r';
    const m=staff.bars[i].masterBar;
    if(typeof t!=='string'||!/^[a-zA-Z0-9 .:(){}+~<>_#-]+$/.test(t)||!t.trim().startsWith(':')){
      issues.push([i+1,'detail']);return '';
    }
    return '\\ts '+m.timeSignatureNumerator+' '+m.timeSignatureDenominator+' '+t;
  });
  if(issues.length)return {issues};
  function parse(parts){
    const score=loader.loadAlphaTex(head+'. '+parts.join(' | '),cfg);
    const result=score.tracks[0].staves[0].bars;
    if(result.length!==parts.length||score.tracks.length!==1)throw Error('GP 마디 수 불일치');
    return result;
  }
  let parsed;
  try{parsed=parse(tex);}
  catch(_){
    // Never export the isolated parses. Ties and effects must resolve in the full score.
    const invalid=[];
    for(let i=0;i<tex.length;i++){
      try{parse([tex[i]]);}catch(_){invalid.push(i+1);}
    }
    if(!invalid.length){
      for(let n=2;n<=tex.length;n++){
        try{parse(tex.slice(0,n));}catch(_){invalid.push(n);break;}
      }
    }
    if(!invalid.length)throw Error('전체 악보 문법을 확인할 수 없습니다. 초안을 유지합니다.');
    return {issues:invalid.map(id=>[id,'detail']),syntax:invalid};
  }
  parsed.forEach((bar,i)=>{
    const target=staff.bars[i];
    if(keeps(i)){parsed[i]=target;return;}
    const ticks=bar.voices[0].beats.reduce((sum,b)=>sum+(b.graceType?0:3840/b.duration*(2-2**(-b.dots))*
      (b.tupletNumerator>1?b.tupletDenominator/b.tupletNumerator:1)),0);
    const expected=target.masterBar.calculateDuration();
    if(!asIs&&(!Number.isFinite(ticks)||Math.abs(ticks-expected)>.1)){
      issues.push([i+1,'rhythm']);
      lengths.push([i+1,Number.isFinite(ticks)?+(ticks/960).toFixed(3):'?',expected/960]);
    }
    if(bar.voices.some(v=>v.beats.some(b=>b.notes.some(n=>pitch?!(n.realValue>=12&&n.realValue<=119):n.string<1||n.string>(kind?tunings.length:6)||n.fret>36))))issues.push([i+1,'fret']);
    // Fermatas are exported from the master bar, not the copied voice.
    target.masterBar.fermata=bar.masterBar.fermata?new Map(bar.masterBar.fermata):null;
    if(pitch)for(const v of bar.voices)for(const b of v.beats)for(const n of b.notes)n.string=n.fret=-1;
    if(kind)keepWords(target,bar);
    target.voices=bar.voices;
    for(const v of target.voices)v.bar=target;
  });
  if(issues.length)return {issues:[...new Map(issues)],lengths};
  // 프로그램이 만든 GP 는 마디마다 성부가 4개(3개는 빈 것), AI 가 쓴 마디는 1개다. 섞이면 alphaTab 이 저장하다 멈추므로 수를 맞춘다.
  for(const b of staff.bars)b.voices=b.voices.filter((v,k)=>!k||v.beats.some(x=>x.notes.length));
  const depth=Math.max(...staff.bars.map(b=>b.voices.length));
  for(const b of staff.bars)while(b.voices.length<depth){
    const v=new a.model.Voice(),x=new a.model.Beat();
    x.isEmpty=true;v.addBeat(x);b.addVoice(v);
  }
  // 유지한 마디와 AI 마디의 경계에 걸린 붙임줄: 앞 마디 끝에 같은 줄 음이 있으면 잇고, 없으면 붙임줄을 푼다(음은 그대로).
  staff.bars.forEach((b,i)=>{
    if(!(keeps(i)||i&&keeps(i-1)))return;
    const first=b.voices[0].beats[0],last=i?staff.bars[i-1].voices[0].beats.at(-1):null;
    for(const n of first?.notes||[]){
      if(!n.isTieDestination)continue;
      const from=last?.notes.find(x=>x.string===n.string&&!x.isDead&&(!keeps(i)||x.fret===n.fret));
      if(n.tieOrigin&&n.tieOrigin!==from)n.tieOrigin.tieDestination=null;
      n.tieOrigin=from||null;
      if(from){n.fret=from.fret;from.tieDestination=n;}else n.isTieDestination=false;
    }
  });
  // 두 악보에서 온 마디는 번호(id)가 겹친다. GP 는 번호로 내용을 찾으므로 겹치면 다른 마디의 음표가 들어간다. 모두 새로 매긴다.
  let voiceId=0,beatId=0,noteId=0;
  // 건반처럼 두 단인 악보는 아랫단까지 이어서 매긴다.
  let barId=0;
  for(const row of base.tracks[0].staves)for(const b of row.bars){
    b.id=barId++;
    b.voices.forEach((v,k)=>{
      v.index=k;v.bar=b;v.id=voiceId++;
      for(const x of v.beats){x.id=beatId++;for(const n of x.notes)n.id=noteId++;}
    });
  }
  const heard=b=>events(b).filter((v,k)=>!k||v.some(x=>x[7].length));
  const bytes=new a.exporter.Gp7Exporter().export(base,cfg);
  const reopened=loader.loadScoreFromBytes(bytes,cfg).tracks[0].staves[0].bars;
  if(reopened.length!==bars.length)throw Error('저장 후 마디 누락');
  if(meter&&reopened.some(({masterBar:b})=>!equal([b.timeSignatureNumerator,b.timeSignatureDenominator],meter)))
    throw Error('GP 박자표 저장 확인 실패');
  for(let i=0;i<bars.length;i++)if(!equal(heard(parsed[i]),heard(reopened[i]))){
    // 유지한 마디는 AI 에게 고치게 하지 않는다. 내용이 바뀌었다면 저장 오류이므로 이 파일을 쓰지 않는다.
    if(keeps(i))throw Error((i+1)+'마디 저장 확인 실패 · 읽은 악보는 그대로 있습니다');
    issues.push([i+1,'effect']);
  }
  return {bytes,issues};
}
/* 네 가지 제작 방식은 모든 악기가 기타의 창과 엔진(verify)을 그대로 쓴다 (2026-12-23 수호: 「모든악기에 4가지 옵션을 다 넣어줘''」
   「왜 만들어놓은걸 활용해야지 자꾸 악기마다 따로 만들어 통일성이 중요해''」). 악기마다 다른 것은 아래 kind 뿐이다. */
const onceKind=part=>/베이스/.test(part)?'bass':/보컬/.test(part)?'vocal':/건반/.test(part)?'keys':'';
const pitchName=n=>['c','c#','d','d#','e','f','f#','g','g#','a','a#','b'][n%12]+(Math.floor(n/12)-1);
// 프로그램 판독을 AI에게 힌트로 보낼 때 쓰는 글
function partTex(bar,kind,strings){
  if(kind==='bass')return hintTex(bar,strings);
  if(!bar||bar.voices.slice(1).some(v=>v.beats.some(b=>b.notes.length)))return '?';
  const out=[];
  for(const b of bar.voices[0].beats){
    if(b.graceType||![1,2,4,8,16,32].includes(b.duration))return '?';
    const fx=[b.dots===1?'d':b.dots===2?'dd':'',b.tupletNumerator>1?'tu '+b.tupletNumerator:''].filter(Boolean).join(' ');
    out.push(':'+b.duration+' '+(b.notes.length?'('+b.notes.map(n=>pitchName(n.realValue)+(n.isTieDestination?'{t}':'')).join(' ')+')':'r')+(fx?'{'+fx+'}':''));
  }
  const t=out.join(' ');return t&&t.length<4000?t:'?';
}
async function verify(source){
  const {a,part,tab,current}=source;
  const isGuitar=/기타/.test(part) || tab.tuning?.length===6,kind=isGuitar?'':onceKind(part);
  const guitar=isGuitar||!!kind;   // 아래의 guitar 는 「기타에서 만든 제작 창과 엔진을 쓰는 악기」
  const strung=tab.tuning?.length||4;
  const makeGp=(...args)=>{while(args.length<8)args.push([false,null,null,null,false][args.length-3]);return wholeGp(...args,kind);};
  const programTex=(bar,strings)=>kind?partTex(bar,kind,strings):hintTex(bar,strings);
  // Only exact, previously rejected original/GP pairs are remembered. No images, notes or titles.
  const rejected=new Set(),accepted=new Map(),pendingHashes=new Map();
  const memory='sooho.guitar.reject.v1';
  if(guitar)try{
    const list=JSON.parse(localStorage.getItem(memory)||'[]');
    for(const id of list)if(typeof id==='string'&&id.length===64)rejected.add(id);
  }catch(_){}
  const lessons=new Map(),keys=new Map(),failed=new Map(),learned=new Map();
  const storeKey='sooho.guitar.focus.v1';
  if(guitar)try{
    for(const [id,f] of JSON.parse(localStorage.getItem(storeKey)||'[]')){
      if(/^[a-f0-9]{64}$/.test(id)&&Object.hasOwn(focusNames,f))learned.set(id,f);
    }
  }catch(_){}
  let used=0,trained=0,history=strategyData();
  const tried=new Map(),observations=new Map();
  const proofMethods=new Map(),firstAI=new Map(),proofSaved=new Map(),proofIssues=new Map();
  function proofMethod(i,m,outcome){
    if(!proofMethods.has(i))proofMethods.set(i,new Map());
    const map=proofMethods.get(i),counts=map.get(m)||[0,0,0];
    counts[outcome]++;map.set(m,counts);
  }
  const sampleCount=()=>Object.values(history.stats).flat(2).reduce((n,v)=>n+v,0);
  function learn(i,confirmed){
    const data=strategyData();
    for(const o of observations.get(i)||[]){
      if(data.ids.includes(o.id))continue;
      const table=data.stats[o.topic]??=Array.from({length:6},()=>[0,0]);
      table[o.method][equal(o.result,confirmed)?0:1]++;
       proofMethod(i,o.method,equal(o.result,confirmed)?0:1);
      data.ids.push(o.id);
    }
    data.ids=data.ids.slice(-3000);
    try{localStorage.setItem('sooho.guitar.strategies.v1',JSON.stringify(data));history=data;}catch(_){}
    observations.delete(i);showLearning();
  }
  const blank=document.createElement('canvas');
  const originals=new Map();
  async function fingerprint(i,draft,cache=false){
    // A neighbour's spacing can change after export. Key only this crop and its proposed events.
    const off=offBars.has(i),crop=off?'no-staff':pair(source,i,blank,0);
    if(cache&&!off)originals.set(i,crop);
    const data=crop+JSON.stringify([tab.timeSig,tab.tuning,draft]);
    const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
    return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('');
  }
  const pause=ms=>new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);ctl.signal.removeEventListener('abort',done);resolve();};
    timer=setTimeout(done,ms);ctl.signal.addEventListener('abort',done,{once:true});
    if(ctl.signal.aborted)done();
  });
  const d=document.createElement('dialog'),ctl=new AbortController();
  // 원본에 찍힌 마디 번호. 읽지 못했으면 앞의 번호에서 센다.
  const numbers=[];
  tab.bars.forEach((b,i)=>numbers.push(b.at?.printed??(i?numbers[i-1]+1:1)));
  const barNo=i=>numbers[i];
  const panel=guitar?guitarPanel(d,part,tab.bars.length,barNo):null;
  const transport=(body,session,signal)=>call(kind&&['write','check'].includes(body.whole)?{...body,part:kind,...(kind==='bass'?{strings:strung}:{})}:body,session,signal);
  if(kind)d.querySelector('[data-mode=engine]').closest('details').hidden=true;
  let stop,start,apply,label;
  if(panel){
    stop=panel.stop;start=panel.retry;
  }else{
  d.style.cssText='width:min(530px,85vw);border:1px solid #92b5a3;border-radius:16px;padding:20px';
  d.innerHTML='<b></b><p role="status"></p><small>시작하면 원본과 GP의 마디 이미지 및 음표 정보를 PC 아스트라를 통해 OpenAI에 전송합니다. 중지 또는 전체 일치까지 구독 사용량이 소모됩니다. 기존 악보는 적용 전까지 유지됩니다.</small><p><button>중지</button> <button>AI 반복 검수 시작</button> <button disabled>검수 후 적용</button></p>';
  d.querySelector('b').textContent=part+' 원본 ↔ GP 반복 검수';
  [stop,start,apply]=d.querySelectorAll('button');label=d.querySelector('p');
  for(const b of [stop,start,apply])b.style.cssText='padding:10px;border:1px solid #89ad9a;border-radius:8px';
  }
  const resume=panel?.resume;
  let direct=false,mode='engine';
  const localPass=new Set(),disputed=new Set(),suspectKey='sooho.guitar.suspect.v1';
  let suspects=new Map();
  try{suspects=new Map(JSON.parse(localStorage.getItem(suspectKey)||'[]').filter(([key,value])=>
    /^[a-f0-9]{64}$/.test(key)&&Object.hasOwn(focusNames,value)));}catch(_){}
  function saveSuspects(){
    try{localStorage.setItem(suspectKey,JSON.stringify([...suspects].slice(-2400)));}catch(_){saveError=true;}
  }
  const originalRows=new Map(),studyKey='sooho.guitar.study.v1';
  function study(){
    try{
      const rows=JSON.parse(localStorage.getItem(studyKey)||'[]');
      return new Map(rows.filter(([id,f])=>/^[a-f0-9]{64}[01]{6}$/.test(id)&&
        (f==='same'||Object.hasOwn(focusNames,f))));
    }catch(_){return new Map();}
  }
  let examples=study();
  const guided=new Set();
  // Only coarse notation features, never the actual pitches or their sequence.
  function shape(rows){
    return [rows.length>4,rows.some(b=>b[1]||b[2]),rows.some(b=>!b[3].length),
      rows.some(b=>b[3].length>1),rows.some(b=>b[3].some(n=>n[2])),
      rows.some(b=>b[3].some(n=>n[1]>=10))].map(Number).join('');
  }
  const groups=new Map();
  function regroup(){
    groups.clear();
    for(const [key,topic] of examples){
      const group=key.slice(64);
      if(!groups.has(group))groups.set(group,{});
      const totals=groups.get(group);
      totals[topic]=(totals[topic]||0)+1;
    }
  }
  regroup();
  function studyFocus(key,rows){
    const group=shape(rows),known=examples.get(key+group);
    if(known)return known;
    const totals=groups.get(group)||{},best=Object.entries(totals).sort((a,b)=>b[1]-a[1])[0];
    return best&&best[1]>=3&&best[1]*2>Object.values(totals).reduce((a,b)=>a+b,0)?best[0]:null;
  }
  function studyVerified(staff=null){
    // Use only final, source-verified bars. A learned preference never approves a bar.
    const results=study();
    for(const [i,before] of originalRows){
      const after=staff?(verifiedBars[i]?row(staff.bars[i]):null):accepted.get(i);
      if(!after||!keys.has(i)||localPass.has(i)||decided.has(i)||engineKept.has(i))continue;
      const focus=equal(before,after)?'same':diagnosis({same:false,sure:true,beats:after},before).focus;
      results.set(keys.get(i)+shape(before),focus);
    }
    try{
      const saved=[...results].slice(-2400);
      localStorage.setItem(studyKey,JSON.stringify(saved));
      examples=new Map(saved);regroup();showLearning();
    }catch(_){saveError=true;}
  }
  // AI-verified is not human-confirmed. Shared records contain only coarse features and numeric evidence.
  function proofSave(staff=null,whole=false,selectedMode=mode){
    if(!root.ProofLearning||originalRows.size!==count||keys.size!==count)return;
    try{
      if(!staff)staff=load(bytes).tracks[0].staves[0];
      if(staff.bars.length!==count)return;
      const records=[],marks=[];
      for(let i=0;i<count;i++){
        if(offBars.has(i))continue;
        const before=originalRows.get(i),after=row(staff.bars[i]);
        const quality=decided.has(i)||engineKept.has(i)?'candidate':localPass.has(i)?'local-agreement':(whole?!!verifiedBars[i]:passed.has(i))?'ai-verified':'candidate';
        const focus=equal(before,after)?'same':diagnosis({same:false,sure:true,beats:after},before).focus;
        const aiFirst=firstAI.get(i);
        const aiFocus=!aiFirst?'same':equal(aiFirst,after)?'same':diagnosis({same:false,sure:true,beats:after},aiFirst).focus;
        const error=proofIssues.get(i)||lessons.get(i)?.focus||suspects.get(keys.get(i))||'same';
        const record=root.ProofLearning.bar(i,before,after,firstAI.get(i),quality,focus,proofMethods.get(i),error,aiFocus);
        const id=selectedMode+':'+i,stamp=JSON.stringify(record);
        if(proofSaved.get(id)===stamp)continue;
        records.push(record);marks.push([id,stamp]);
      }
      if(!records.length)return;
      root.ProofLearning.capture(selectedMode,Array.from({length:count},(_,i)=>keys.get(i)),records)
        .then(ok=>{if(ok)for(const [id,stamp] of marks)proofSaved.set(id,stamp);}).catch(console.warn);
    }catch(e){console.warn('공용 악보 학습 기록 보류',e);}
  }
  const report=document.createElement('details'),head=document.createElement('summary'),items=new Map();
  if(guitar){
    head.textContent='AI 지적 사항 · 아직 없음';
    report.style.cssText='margin:8px 0;font-size:13px;color:#254328';
    report.append(head);
    panel.work.append(report);
  }
  function issue(i,msg,stage){
    if(!guitar)return;
    let item=items.get(i);
    if(!item&&!msg)return;
    if(!item){
      item=document.createElement('div');
      item.style.cssText='border-top:1px solid #cde0c2;padding:6px 0;white-space:pre-wrap;overflow-wrap:anywhere';
      items.set(i,item);
    }
    if(msg)item.dataset.msg=msg;
    panel.log((i+1)+'마디 · '+stage+' · '+item.dataset.msg.split('\n')[0].slice(0,100));
    item.textContent=(i+1)+'마디 · '+stage+' · '+item.dataset.msg;
    head.textContent='AI 지적 '+items.size+'마디 ▸ '+item.textContent.split('\n')[0].slice(0,95);
    report.insertBefore(item,head.nextSibling);
    report.style.maxHeight='28vh';report.style.overflow='auto';
  }
  const alive=()=>d.open&&current()&&!ctl.signal.aborted;
  const count=tab.bars.length,passed=new Set(),seen=new Map(),matches=new Set(),changed=new Set(),blocked=new Set();
  let bytes=source.bytes,round=0,timer;
  // Only remember the display settings which led to two confirmed reads, never the notes.
  const profile='sooho.upload.proof.v1.'+part;
  let preferred=0;
  try{preferred=Number(localStorage.getItem(profile))||0;}catch(_){}
  if(![0,1,2,3].includes(preferred))preferred=0;
  const votes=[0,0,0,0],styles=new Map();
  const load=b=>a.importer.ScoreLoader.loadScoreFromBytes(b,new a.Settings());
  const offBars=new Set();
  if(tab.bars.some(b=>b.at&&b.at.top===undefined&&b.at.left===undefined))try{
    const list=load(source.bytes).tracks[0].staves[0].bars;
    if(list.length===count)tab.bars.forEach((b,i)=>{if(noStaff(b.at,list[i]))offBars.add(i);});
  }catch(_){}
  function passOff(rows){
    for(const i of offBars){matches.delete(i);passed.add(i);localPass.add(i);if(rows)accepted.set(i,row(rows[i]));}
  }
  const deviceKey='sooho.guitar.device.v1';
  function deviceData(){
    try{
      const data=JSON.parse(localStorage.getItem(deviceKey));
      if(Array.isArray(data?.scores)&&Array.isArray(data?.fixes))return data;
    }catch(_){}
    return {scores:[],fixes:[]};
  }
  function deviceSummary(){
    const {scores,fixes,drafts=[]}=deviceData(),recent=scores.slice(-30);
    const total=recent.reduce((n,r)=>n+r[2],0),hits=recent.reduce((n,r)=>n+r[1],0);
    return '기기 학습 · 초안 비교 '+drafts.length+'곡 · 검수 완료 '+scores.length+'곡 / 첫 목표 30곡 · 교정 예시 '+fixes.filter(r=>r[1]).length+'건'+
      (total?' · 최근 '+recent.length+'곡에서 기기 초안과 AI 대조 결과의 음표·박자 일치 '+hits+'/'+total+'마디 ('+Math.floor(100*hits/total)+'%)':' · 아직 비교 기록이 없습니다.');
  }
  const meterOf=b=>[b.masterBar.timeSignatureNumerator,b.masterBar.timeSignatureDenominator];
  async function pattern(key,bar){
    const value=JSON.stringify([key,meterOf(bar),bar.staff.stringTuning?.tunings,row(bar)]);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function scoreId(){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(Array.from({length:count},(_,i)=>keys.get(i)))));
    return Array.from(new Uint8Array(digest)).join('.');
  }
  async function noteDraft(diff){
    try{
      const id=await scoreId(),data=deviceData();
      if(!Array.isArray(data.drafts))data.drafts=[];
      if(data.drafts.some(r=>r[0]===id))return;
      data.drafts.push([id,count,diff]);
      localStorage.setItem(deviceKey,JSON.stringify(data));
    }catch(_){saveError=true;}
  }
  async function recordDevice(finalStaff){
    try{
      if(!count||keys.size!==count)return;
      const id=await scoreId();
      const data=deviceData(),fixes=new Map(data.fixes);
      const initial=load(source.bytes).tracks[0].staves[0];
      let same=0,checked=0;
      for(let i=0;i<count;i++){
        if(localPass.has(i)||decided.has(i)||engineKept.has(i))continue;
        const b=initial.bars[i],out=finalStaff.bars[i];
        checked++;
        if(!equal(meterOf(b),meterOf(out))||!equal(initial.stringTuning?.tunings,finalStaff.stringTuning?.tunings))continue;
        if(equal(events(b),events(out)))same++;
        if(!plain(b)||!alive())continue;
        const k=await pattern(keys.get(i),b),after=row(out),before=row(b);
        // Store only unambiguous pitch edits. Never train on our own local passes.
        const valid=plain(out)&&equal(before.map(x=>x[0]),after.map(x=>x[0]));
        if(fixes.has(k)&&(!valid||!equal(fixes.get(k),after)))fixes.set(k,null);
        else if(!fixes.has(k))fixes.set(k,valid&&!equal(before,after)?after:null);
      }
      if(!alive())return;
      if(checked&&!data.scores.some(r=>r[0]===id))data.scores.push([id,same,checked]);
      // Keep conflict markers separate so unchanged bars cannot evict every correction.
      data.fixes=[...[...fixes].filter(r=>!r[1]).slice(-800),...[...fixes].filter(r=>r[1]).slice(-800)];
      localStorage.setItem(deviceKey,JSON.stringify(data));
    }catch(_){saveError=true;}
  }
  if(panel){
    const btn=d.querySelector('.device'),info=d.querySelector('.deviceInfo'),save=d.querySelector('.deviceSave');
    d.querySelector('.deviceStats').textContent=deviceSummary();
    btn.onclick=async()=>{
      btn.disabled=true;save.hidden=true;
      try{
        const score=load(source.bytes),staff=score.tracks[0].staves[0],fixes=new Map(deviceData().fixes),deviceKeys=[],deviceBefore=staff.bars.map(row);
        if(!count||staff.bars.length!==count)throw Error('기기 초안 마디 수 확인 필요');
        let edits=0,risky=0;
        for(let i=0;i<count;i++){
          if(!alive()||d.querySelector('.choose').hidden)return;
          info.textContent='기기 판독 확인 중 '+(i+1)+' / '+count;
          const b=staff.bars[i],at=tab.bars[i].at,key=await fingerprint(i,null);
           deviceKeys.push(key);
          const beats=b.voices[0].beats,after=plain(b)&&fixes.get(await pattern(key,b));
          if(after&&Array.isArray(after)&&after.length===beats.length&&after.every((x,j)=>
            x[0]===beats[j].duration&&!x[1]&&!x[2]&&x[3]?.length===1&&x[3][0][2]===''&&
            Number.isInteger(x[3][0][0])&&x[3][0][0]>=1&&x[3][0][0]<=6&&
            Number.isInteger(x[3][0][1])&&x[3][0][1]>=0&&x[3][0][1]<=24)){
            beats.forEach((beat,j)=>{[beat.notes[0].string,beat.notes[0].fret]=after[j][3][0];});
            edits++;
          }
          const ticks=beats.reduce((n,x)=>n+(x.graceType?0:3840/x.duration*(2-2**(-x.dots))*(x.tupletNumerator>1?x.tupletDenominator/x.tupletNumerator:1)),0);
          if(!at||at.review||!at.n||at.n!==at.timed||!Number.isFinite(ticks)||Math.abs(ticks-b.masterBar.calculateDuration())>.1||
             ![null,'same'].includes(studyFocus(key,row(b)))||suspects.has(key))risky++;
        }
        const out=edits?new a.exporter.Gp7Exporter().export(score,new a.Settings()):source.bytes;
        const check=load(out).tracks[0].staves[0];
        if(check.bars.length!==count||staff.bars.some((b,i)=>!equal(events(b),events(check.bars[i]))))throw Error('GP 저장 결과를 확인할 수 없습니다.');
        root.ProofLearning?.capture('device',deviceKeys,check.bars.map((b,i)=>root.ProofLearning.bar(i,deviceBefore[i],row(b),null,'candidate',equal(deviceBefore[i],row(b))?'same':diagnosis({same:false,sure:true,beats:row(b)},deviceBefore[i]).focus,new Map(),'same'))).catch(console.warn);
         info.textContent=count+'마디 · 교정 예시 반영 '+edits+'마디 · 주의 신호 '+risky+'마디 · 원본 대조 전';
        save.hidden=false;
        save.onclick=()=>{
          const link=document.createElement('a'),url=URL.createObjectURL(new Blob([out]));
          link.href=url;link.download=part+' (기기 초안).gp';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
        };
      }catch(e){info.textContent='기기 초안 보류 · '+e.message;}
      finally{btn.disabled=false;}
    };
  }
  const reads=new Map(),methods=['원본 독립 판독','줄별 GP 대조','리듬 우선 판독','선과 프렛 분리','오류 구간 독립 판독','오류 구간 정밀 대조'];
  const run=guitar?crypto.randomUUID():null;
  const ranking=document.createElement('details'),summary=document.createElement('summary'),table=document.createElement('div');
  if(guitar){
    ranking.style.cssText='margin:8px 0;font-size:13px;color:#254328';
    table.style.cssText='white-space:pre-line;max-height:20vh;overflow:auto';
    ranking.append(summary,table);
    report.after(ranking);
  }
  function showLearning(){
    summary.textContent='판독법별 학습 기록 · 누적 '+sampleCount()+'건';
    const errors=Object.entries(focusNames).map(([topic,name])=>name+' '+[...examples.values()].filter(v=>v===topic).length+'건');
    table.textContent=(examples.size?'직접 제작 후 초안과 달랐던 항목 · '+errors.join(' / ')+'\n':'')+'검증된 후보와 일치한 횟수 / 전체 판독 횟수입니다.\n'+
      Object.entries({general:'기본',...focusNames}).flatMap(([topic,name])=>{
        const stats=history.stats[topic];
        if(!stats)return [];
        const first=selectMethod(history.stats,topic,new Set());
        const next=selectMethod(history.stats,topic,new Set([first]));
        return [name+' 우선 순서 · '+methods[first]+' → '+methods[next],
          ...stats.flatMap(([ok,miss],m)=>ok+miss?[methods[m]+' '+ok+'/'+(ok+miss)]:[])];
      }).join('\n');
  }
  if(guitar)showLearning();
  const progressKey=progressStorageKey,base=new Map(),restored=new Set();
  let step=0,readBars=0;   // 화면에 보일 단계(1 읽기 · 2 만들기 · 3 견주기 · 4 고치기)와 AI 가 읽은 마디 수
  let initialized=false,saveError=false,restarts=0,phase='1차 검사',lastError='';
  let contextReady=false,resumedFirst=0;
  const extended=['마디 경계와 앞뒤 문맥','마디 경계 GP 대조','오선·TAB 고대비 확대','고대비 확대 GP 대조'];
  function methodName(m){return methods[m]||extended[m-6];}
  function restartAll(i){
    // 다른 마디의 통과는 그대로 두고 어긋난 마디만 다시 본다.
    restarts++;
    lastError=(i+1)+'마디 최종 불일치 · 이 마디만 재검사';
    phase='1차 검사';
    for(const x of [passed,restored,matches])x.delete(i);
    for(const x of [accepted,seen,observations,reads,tried])x.delete(i);
    checkpoint(i,0,0,row(load(bytes).tracks[0].staves[0].bars[i]));
  }
  function checkpoints(){
    const records=JSON.parse(readReviewValue(progressKey)||'[]');
    return new Map(records);
  }
  function checkpoint(i,n,method,draft){
    if(!guitar||!base.has(i))return;
    try{
      const records=checkpoints(),key=base.get(i);
      records.delete(key);
      if(n||changed.has(i))records.set(key,{n,method,hash:pendingHashes.get(i),patch:changed.has(i)?draft:null});
      writeReviewValue(progressKey,JSON.stringify([...records].slice(-2400))).catch(()=>{saveError=true;});
    }catch(_){saveError=true;}
  }
  async function restore(st,proof){
    let records=new Map();
    try{records=checkpoints();}catch(_){saveError=true;}
    const before=st.bars.map(row),expected=before.slice(),valid=[];
    const trial=load(bytes),staff=trial.tracks[0].staves[0];
    for(let i=0;i<count&&alive();i++){
      const bar=st.bars[i].masterBar;
      originalRows.set(i,before[i]);
      keys.set(i,await fingerprint(i,null));
      const id=await fingerprint(i,[...(direct?['direct']:[]),part,i,count,bar.timeSignatureNumerator,bar.timeSignatureDenominator,
        st.stringTuning?.tunings,before[i],proof[i].toDataURL()]);
      base.set(i,id);
      const rec=records.get(id);
      if(!resume.checked){records.delete(id);continue;}
      if(![0,1,2].includes(rec?.n)||!Number.isInteger(rec.method)||!methodName(rec.method))continue;
      const candidate=rec.patch||before[i];
      if(rejected.has(rec.hash)||await fingerprint(i,candidate)!==rec.hash)continue;
      if(rec.patch&&!replacement(a,staff,i,candidate))continue;
      expected[i]=candidate;
      valid.push([i,rec]);
    }
    if(!alive())return;
    if(!resume.checked)try{writeReviewValue(progressKey,JSON.stringify([...records])).catch(()=>{saveError=true;});}catch(_){saveError=true;}
    if(valid.some(([,r])=>r.patch)){
      const out=new a.exporter.Gp7Exporter().export(trial,new a.Settings());
      if(!equal(load(out).tracks[0].staves[0].bars.map(row),expected))return;
      bytes=out;
    }
    for(const [i,r] of valid){
      pendingHashes.set(i,r.hash);
      if(r.patch)changed.add(i);
      if(!r.n)continue;
      if(r.n===2){
        passed.add(i);accepted.set(i,expected[i]);restored.add(i);
      }else{
        matches.add(i);resumedFirst++;
        tried.set(i,new Set([r.method]));reads.set(i,1);
        styles.set(i,(preferred+1)%4);
      }
    }
  }
  let engine='';
  const style=document.createElement('style');
  style.textContent=`
    @keyframes soohoProofPulse {
      0%,100% { background-color:#e5fac7; box-shadow:0 0 0 0 transparent }
      50% { background-color:#adeb58; box-shadow:0 0 8px 1px #87c93480 }
    }
    button[data-proof-state]:disabled { opacity:1; color:#39463d; -webkit-text-fill-color:currentColor }
    button[data-proof-state="running"]:disabled {
      color:#1d3b0b; background:#c7f385; border-color:#72ab2a!important;
      animation:soohoProofPulse 2.8s ease-in-out infinite
    }
    @media (prefers-reduced-motion:reduce) {
      button[data-proof-state="running"]:disabled { animation:none }
    }`;
  d.append(style);
  function indicator(state){
    if(panel||!d.open||start.dataset.proofState===state)return;
    start.dataset.proofState=state;
    start.setAttribute('aria-busy',String(state==='running'||state==='connect'));
    start.textContent=({running:part+' AI 검수 중',connect:'연결 중',wait:'검수 대기',done:'검수 완료',draft:'GP 초안 완료',error:'다시 연결'})[state];
  }
  function status(t,state='running'){
    if(state!=='idle')indicator(state);
    let brief=(engine?engine+' · ':'')+round+'차 · '+passed.size+'/'+count+'마디 일치 · '+t;
    if(panel){
      if(state==='idle')return;
      panel.status(t,state,phase);
      updateProgress();
      brief=phase+' · 1차 '+(matches.size+passed.size)+'/'+count+' · 최종 '+passed.size+'/'+count+' · '+t;
    }else label.textContent=brief;
    source.onStatus?.(brief,state);
  }
  const activeIds=[],needsReview=new Set();
  let pending=source.resuming||null;
  if(pending?.stopped && pendingReview(pending.app)?.id===pending.id){
    pending.stopped=false;
    writeReviewValue(reminderKey(pending.app),JSON.stringify(pending)).catch(()=>{saveError=true;});
  }
  // Display the saved audit before the PC handshake. Never authorize a pass from this preview.
  const savedPass=new Set(),savedFirst=new Set(),savedQueue=new Set();
  let preview=!!(pending?.direct&&Array.isArray(source.savedAudit)&&source.savedAudit.length===count&&
    source.savedAudit.some(key=>typeof key==='string'&&/^[0-9a-f]{64}$/.test(key)));
  if(preview){
    source.savedAudit.forEach((key,i)=>{
      if(typeof key==='string'&&/^[0-9a-f]{64}$/.test(key))savedPass.add(i);
      else if(source.savedDraft?.[i]!=='')savedFirst.add(i);   // 빈 글 = 아직 받지 못한 마디
    });
    for(const [id] of source.savedIssues||[])if(savedFirst.has(id-1))savedQueue.add(id-1);
  }
  function remember(){
    if(preview||!pending||!initialized)return;
    try{
      if(pendingReview(pending.app)?.id!==pending.id)return;
      const first=matches.size+passed.size;
      const remaining=tab.bars.map((_,i)=>i).filter(i=>!passed.has(i)&&(first===count||!matches.has(i)));
      Object.assign(pending,{at:Date.now(),first,final:passed.size,
        remaining:remaining.length?remaining.slice(0,6).map(i=>i+1).join(', ')+(remaining.length>6?' 외 '+(remaining.length-6)+'마디':'마디'):''});
      return writeReviewValue(reminderKey(pending.app),JSON.stringify(pending)).catch(()=>{saveError=true;});
    }catch(_){saveError=true;}
  }
  function updateProgress(){
    if(!panel)return;
    if(preview){
      panel.paint(savedFirst,savedPass,[],savedQueue,'저장 기록 · 1차 '+(savedFirst.size+savedPass.size)+'마디 · 최종 '+savedPass.size+'마디 · 도우미 연결 후 이어서 검사');
      return;
    }
    remember();
    if(step){
      const total=count-offBars.size;
      panel.progress({step,read:Math.min(readBars,total),total,done:[...passed].filter(i=>!offBars.has(i)).length,fix:needsReview.size||activeIds.length});
    }
    // 이미 읽은 마디는 어느 단계에서든 읽은 것으로 보인다.
    const seenBars=step>1?new Set(tab.bars.map((_,i)=>i).filter(i=>!passed.has(i))):matches;
    panel.paint(seenBars,passed,activeIds,needsReview,
      [engine,round?round+'차':'',!initialized?'':saveError?'저장 오류! 창을 닫지 마세요':'자동 저장 '+(matches.size+passed.size)+'마디',
      '복원 1차 '+resumedFirst+'마디 · 최종 '+restored.size+'마디','후보 교정 '+changed.size+'마디',
      ['smart','fast'].includes(mode)?'기기 일치 '+localPass.size+'마디 · AI 통과 '+Math.max(0,passed.size-localPass.size)+'마디 · 판독 차이 기록 '+suspects.size+'건':'',
      decided.size?'AI 최종 결정 '+decided.size+'마디':'',engineKept.size?'프로그램 판독 유지 '+engineKept.size+'마디':'',
      '피드백 반영 '+used+'회',direct?'직접 제작 학습 '+examples.size+'건 · 학습 반영 '+guided.size+'마디':'학습 저장 '+trained+'마디',
      restarts?'다시 검사 '+restarts+'회 ('+lastError+')':''].filter(Boolean).join(' · '));
  }
  status('미통과 마디만 다시 판독합니다.','idle');
  function markReload(){
    if(!['smart','step','once'].includes(mode)||!pending?.ready||pending.draftReady||!alive())return;
    try{sessionStorage.setItem(reloadKey(pending.app),JSON.stringify({id:pending.id,at:Date.now()}));}catch(_){}
  }
  root.addEventListener('pagehide',markReload,{signal:ctl.signal});
  const watch=setInterval(()=>{if(!current()&&d.open)stop.click();},500);
  let chosenDraft=null,pageNote=null,pageReply=null,pagesOK=false;
  const finish=new Promise(resolve=>{d.onclose=()=>{clearInterval(watch);clearTimeout(timer);ctl.abort();d.remove();
    const done=d.returnValue==='ok'&&current()&&passed.size===count;
    if(initialized&&(!direct||!guitar))proofSave();
     if(done&&pending&&!source.resuming)markFinished(pending,bytes).catch(console.warn).finally(()=>reviewHooks.get(pending.app)?.());
    else remember();
    if(pending)reviewHooks.get(pending.app)?.();
    if(d.returnValue==='draft'&&chosenDraft&&current()){
      source.onDraft?.();
      if(keepKey)keep.put(keepKey,{part,mode,title:source.jobTitle||tab.title||'',count:pageNote?.count||count,proof:pageNote?.proof||aiNote(),bytes:new Uint8Array(chosenDraft)});
      resolve(chosenDraft);
    }else if(d.returnValue==='kept'&&current()){source.onKept?.();resolve(keptBytes);}
    else{if(done&&keepKey&&panel)keep.put(keepKey,{part,mode,title:source.jobTitle||tab.title||'',count,proof:aiNote(),bytes:new Uint8Array(bytes)});resolve(done?bytes:null);}};});
  // 같은 원본·악기·방식으로 이미 만든 악보가 있으면 AI 를 부르지 않고 그것을 돌려준다
  let keptBytes=null,keepKey='';
  async function fromKeep(){
    try{
      const files=source.originalId?await readOriginal(source.originalId).catch(()=>null):null;
      const id=files?await keep.files(files):await keep.pages([...new Set(tab.bars.map(b=>b.at?.page))].map(n=>canvases[n]));
      keepKey=await keep.key(id,part,mode==='once'?'once-pages':mode);keep.fresh=!resume.checked;
      if(source.resuming)return null;
      const fits=x=>{try{const s=load(x);const o=load(bytes);return s.tracks.length===o.tracks.length&&(mode==='once'||s.masterBars.length===count)&&s.tracks[0].name===o.tracks[0].name&&!s.tracks[0].staves[0].isPercussion;}catch(_){return false;}};
      let hit=await keep.get(keepKey);
      if(!(hit?.bytes&&fits(hit.bytes)))return null;
      const go=await keep.ask(part+' '+count+'마디',hit,mode);
      return go==='use'?new Uint8Array(hit.bytes):go==='new'?null:'stop';
    }catch(e){console.warn('저장해 둔 AI 결과',e);return null;}
  }
  stop.onclick=()=>{
    if(pending && pendingReview(pending.app)?.id===pending.id){
      pending.stopped=true;
      writeReviewValue(reminderKey(pending.app),JSON.stringify(pending)).catch(()=>{saveError=true;});
    }
    indicator('wait');ctl.abort();d.close('stop');
  };
  d.oncancel=e=>{e.preventDefault();stop.click();};
  if(apply)apply.onclick=()=>{if(alive()&&passed.size===count)d.close('ok');};
  if(panel)for(const btn of d.querySelectorAll('[data-mode]'))btn.onclick=()=>{
    if(resume.disabled)return;
    mode=btn.dataset.mode;direct=mode!=='engine';resume.disabled=true;
    fromKeep().then(saved=>{
      if(!d.open||ctl.signal.aborted)return;
      if(saved==='stop'){d.close('stop');return;}
      if(saved){keptBytes=saved;d.close('kept');return;}
      panel.start(direct,mode);begin();
    });
  };
  let lastValidGP=null,lastAI='';
  function transient(e){
    // 프로그램 안의 오류도 TypeError 다. 통신 실패일 때만 연결 문제로 본다.
    return ['TimeoutError','NetworkError'].includes(e.name)||(e.name==='TypeError'&&/fetch|network|load failed|offline|connection/i.test(e.message))||[409,502,503,504].includes(e.http);
  }
  let lastProgress=-1,stalled=0;
  const triedAudit=new Set(),unchanged=new Map();
  let retryCandidate=null,retryDraft=null,retryFix=null,retryBase=null;
  let verifiedBars=[],feedback=[],cycles=0;
  let meterOverride=null,meterChecked=false;
  // 2026-12-23 수호: 「완성한 마디는 믿고 더이상 손대지 않도록, AI에게 권한을 더」
  // decided = 의견이 갈려 AI 의 마지막 판독으로 확정, engineKept = AI 도 악보로 옮기지 못해 프로그램 판독 유지
  const decided=new Set(),engineKept=new Set(),judged=new Map();
  const batch=source.batch||24;   // 한 번에 AI 로 보내는 마디 수 (source.batch 는 시험용)
  let writeMax=batch,badEnd=-1,fixSize=12,stuck=0,stuckAt='';
  const badBars=new Set(),badForm=m=>/음표 형식|응답 형식|마디 번호|마디 누락|마디별 오류|최종 확인 누락/.test(m||'');
  const runs=list=>{
    const out=[];
    for(const n of list)if(out.length&&out.at(-1)[1]===n-1)out.at(-1)[1]=n;else out.push([n,n]);
    return out.map(([p,q])=>p===q?p:p+'~'+q).join(', ');
  };
  const barList=ids=>runs([...ids].sort((p,q)=>p-q).map(barNo))+'마디';
  function sayNumbers(){
    const seenNo=tab.bars.filter(b=>b.at?.printed!=null).length;
    panel.log('마디 번호 먼저 확인 · '+barNo(0)+'~'+barNo(count-1)+'마디 · 모두 '+count+'마디'+(seenNo?' · 찍힌 번호로 자리를 정한 마디 '+seenNo:' · 찍힌 번호가 없어 마디선으로 셈')+
      (offBars.size?' · 원본에 악보가 없어 비워 둔 '+barList(offBars):''));
  }
  // 단계·한 번에 모드의 물음 하나. 연결이 끊기면 같은 자리에서 기다렸다 다시 묻고, 답의 형식이 틀리면 null.
  const link={session:null,version:''};
  // AI 가 보낸 글을 그대로 남긴다. 마지막에 받은 답이 그 마디의 답이다.
  const said=new Map();let saidBy='';
  const saidAI=(ids,list)=>{if(Array.isArray(list))ids.forEach((i,j)=>said.set(i,typeof list[j]==='string'&&list[j]!=='?'?list[j]:null));};
  const aiNote=()=>said.size?{mode,model:saidBy,at:Date.now(),answers:[...said].sort((p,q)=>p[0]-q[0]),kept:[...engineKept].map(i=>i+1)}:undefined;
  async function askBars(body,ids,what,limit=600000){
    let bad=0;
    for(let n=0;alive();n++){
      activeIds.splice(0,activeIds.length,...ids);phase=barList(ids);
      status(barList(ids)+' · '+what);
      panel.wait(true);
      try{
        const got=await transport(body,link.session,AbortSignal.any([ctl.signal,AbortSignal.timeout(limit)]));
        if(body.whole==='write'){saidBy=got?.model||saidBy;saidAI(ids,got?.bars);}
        return got;
      }catch(e){
        if(!alive())return null;
        if(e.http===403||transient(e)||e.http===503){
          panel.wait(false);
          const sec=Math.min(60,3*2**Math.min(5,n));
          status(barList(ids)+' · '+(e.http===409?'도우미 사용 중':'도우미 연결 대기')+' · '+sec+'초 뒤 여기부터 다시','wait');
          if(e.http===403&&n>2)throw e;
          await pause(sec*1000);
          if(!alive())return null;
          try{const next=await transport({},null,ctl.signal);if(next.session&&next.guitarWhole===link.version)link.session=next.session;}catch(_){}
          continue;
        }
        if(!(e.invalid||badForm(e.message)))throw e;
        if(++bad>1)return null;
      }finally{panel.wait(false);}
    }
    return null;
  }
  /* AI 단계 모드 (2026-12-23 수호: 「마디 숫자를 먼저 인식해 놓고 그 한마디씩 AI가 확인을 하는 거지 … 완료되면 초록불이 들어오는 거야」, 「12마디씩 한꺼번에」)
     마디 수와 자리는 앞에서 센 번호를 그대로 쓰고 바꾸지 않는다. 12마디씩 보내되 합격은 마디마다 따로 정한다. 끝낸 마디는 다시 보내지 않는다. */
  let stepState=null;
  async function stepReview(version,session){
    const all=tab.bars.map((_,i)=>i),engineStaff=load(source.bytes).tracks[0].staves[0],SIZE=12;
    const strings=engineStaff.stringTuning?.tunings?.length||6,early=d.querySelector('.finishEarly');
    const meters=engineStaff.bars.map(meterOf);
    link.session=session;link.version=version;preview=false;
    if(!stepState){
      stepState={draft:Array(count).fill(null),held:[],gp:source.bytes};
      if(source.resuming&&pending?.ready){
        const job=await reviewStore(pending.app,'get');
        if(job?.id===pending.id&&job.step?.draft?.length===count){
          stepState=job.step;
          for(const i of job.decided||[])decided.add(i);
          for(const i of job.engineKept||[])engineKept.add(i);
          verifiedBars=all.map(i=>job.wholeAudit?.[i]?keys.get(i):null);
        }
      }
    }
    const {draft}=stepState,held=new Set(stepState.held);
    for(const i of offBars)verifiedBars[i]=keys.get(i);
    passOff(engineStaff.bars);matches.clear();
    for(const i of all)if(verifiedBars[i])passed.add(i);
    restored.clear();for(const i of passed)if(!offBars.has(i))restored.add(i);
    const show=(size=SIZE)=>{
      needsReview.clear();for(const i of held)needsReview.add(i);
      panel.bars({total:count,done:passed.size,left:count-passed.size,size});
      updateProgress();
    };
    sayNumbers();
    if(restored.size)panel.log('저장한 초록불 '+restored.size+'마디는 그대로 두고 이어 합니다.');
    show();
    async function keep(){
      stepState.held=[...held];
      early.hidden=stepState.gp===source.bytes;
      if(!pending?.ready)return;
      try{
        const job=await reviewStore(pending.app,'get');
        if(job?.id!==pending.id)return;
        Object.assign(job,{step:stepState,lastValidGP:stepState.gp,wholeAudit:verifiedBars,decided:[...decided],engineKept:[...engineKept]});
        await reviewStore(pending.app,'put',job);
      }catch(_){saveError=true;}
    }
    early.hidden=stepState.gp===source.bytes;
    early.onclick=()=>{if(alive()){saveGuitarDraft(stepState.gp,source.jobTitle||tab.title,part);stop.click();}};
    const good=t=>Object.hasOwn(focusNames,t)?t:'detail';
    // 답을 못 쓰면 반씩 나눠 다시 물어, 한 마디 때문에 묶음 전체를 버리지 않는다.
    async function halves(ids,ask){
      if(!ids.length||!alive())return;
      if(await ask(ids)||ids.length===1||!alive())return;
      const n=ids.length>>1;
      await halves(ids.slice(0,n),ask);await halves(ids.slice(n),ask);
    }
    let offMeter=0;
    async function group(ids,again){
      const open=new Set(ids),text=new Map(),note=new Map(),shown=new Map(),short=new Set();
      const silent=i=>row(engineStaff.bars[i]).every(x=>!x[3].length);
      if(again)for(const i of ids)if(draft[i])text.set(i,draft[i]);
      for(let n=0;n<4&&open.size&&alive();n++){
        const list=[...open].sort((p,q)=>p-q);
        const take=(k,reply,at)=>{
          const t=reply.bars[at];
          if(typeof t==='string'&&t&&t!=='?')text.set(k,t);
          if(reply.reasons?.[at])note.get(k).why=reply.reasons[at];
        };
        if(!n){
          // 쉬는 마디로 센 곳은 쓰지 않고 바로 원본과 대조한다.
          await halves(list.filter(i=>!again&&!silent(i)),async group=>{
            const lead=group[0]&&draft[group[0]-1]?[group[0]-1]:[],sent=[...lead,...group];
            const reply=await askBars({whole:'write',perBar:false,issues:[],images:sent.map(k=>pair(source,k,blank,0)),meters:sent.map(k=>meters[k]),
              repair:sent.map((k,j)=>[j+1,j<lead.length?draft[k]:programTex(engineStaff.bars[k],strings)])},group,'읽는 중');
            if(reply?.bars?.length!==sent.length)return false;
            group.forEach((k,j)=>take(k,reply,lead.length+j));
            return true;
          });
        }else{
          // 악보로 옮겨진 마디는 원본과 나란히, 옮기지 못한 마디는 원본만 보여 준다.
          for(const paired of [true,false])await halves(list.filter(i=>shown.has(i)===paired),async group=>{
            const reply=await askBars({whole:'write',images:group.map(k=>pair(source,k,shown.get(k)||blank,[1,3,2,0][n%4],true)),meters:group.map(k=>meters[k]),
              issues:group.map((k,j)=>[j+1,note.get(k)?.topic||'detail']),repair:group.map((k,j)=>[j+1,text.get(k)||'?']),syntax:false,
              ...(paired?{refine:group.map(k=>(note.get(k)?.why||'').slice(-280))}:{})},group,'틀린 마디 고치는 중 · '+n+'번째');
            if(reply?.bars?.length!==group.length)return false;
            group.forEach((k,j)=>take(k,reply,j));
            return true;
          });
        }
        if(!alive())return;
        // 묶어서 악보로 옮기고, 옮길 수 없는 마디만 빼낸다. 길이가 안 맞아도 줄여 맞추지 않는다.
        const trial=draft.slice(),ready=new Set();
        for(const i of list){
          if(text.has(i)||silent(i)){trial[i]=text.get(i)||null;ready.add(i);}
          else{trial[i]=null;note.set(i,{topic:'detail',why:''});}
        }
        let made;
        for(;;){
          made=makeGp(a,source.bytes,trial,true,null,offBars);
          const bad=new Map(made.issues.map(([id,t])=>[id-1,t]));
          if(!bad.size&&made.bytes)break;
          if(![...bad.keys()].some(i=>ready.has(i)))throw Error('악보로 옮기기 실패');
          for(const [i,t] of bad){
            if(!ready.delete(i))continue;
            const len=made.lengths?.find(([id])=>id===i+1);
            note.set(i,{topic:good(t),why:''});shown.delete(i);trial[i]=null;
            if(len)short.add(i);
            panel.log(barNo(i)+'마디 · '+(len?'길이 '+len[1]+'박 / '+len[2]+'박 · 억지로 맞추지 않고 다시 읽습니다':'악보로 옮길 수 없어 다시 읽습니다'));
          }
        }
        if(!ready.size)continue;
        const look=[...ready].sort((p,q)=>p-q),proof=await root.SoohoDrums.renderPartProof(made.bytes,a,[look[0],look.at(-1)]);
        if(!alive())return;
        stepState.gp=made.bytes;
        for(const i of look){draft[i]=trial[i];short.delete(i);shown.set(i,proof[i]);if(!note.has(i))note.set(i,{topic:'detail',why:''});}
        const staff=load(made.bytes).tracks[0].staves[0];
        for(const i of look)if(!firstAI.has(i))firstAI.set(i,row(staff.bars[i]));
        await halves(look,async group=>{
          const reply=await askBars({whole:'check',perBar:true,issues:[],images:group.map(k=>pair(source,k,proof[k],again||n>1?2:0,n>0||again)),meters:group.map(k=>meters[k])},group,'원본과 대조 중');
          if(!reply||!equal(reply.checked,group.map((_,j)=>j+1))||!Array.isArray(reply.issues))return false;
          const wrong=new Map(reply.issues.map(([id,t])=>[group[id-1],t]));
          for(const k of group){
            if(wrong.has(k)){
              const topic=good(wrong.get(k));
              note.set(k,{topic,why:note.get(k)?.why||''});proofIssues.set(k,topic);issue(k,focusNames[topic],'원본과 다름');
              continue;
            }
            open.delete(k);held.delete(k);matches.delete(k);passed.add(k);verifiedBars[k]=keys.get(k);
          }
          verifiedBars=all.map(k=>verifiedBars[k]||null);
          panel.log(barList(group.filter(k=>!wrong.has(k)).length?group.filter(k=>!wrong.has(k)):group)+(wrong.size<group.length?' 초록불 · 원본과 일치':' · 원본과 다름')+(wrong.size&&wrong.size<group.length?' · 다시 볼 '+barList(wrong.keys()):''));
          return true;
        });
        if(!alive())return;
        show(open.size||SIZE);
        proofSave(staff,true,'smart');
        await keep();
      }
      if(!alive())return;
      for(const i of open)held.add(i);
      offMeter=open.size&&[...open].every(i=>short.has(i))&&open.size>=Math.min(4,ids.filter(i=>!silent(i)).length)?offMeter+open.size:0;
    }
    for(const again of [false,true]){
      // 두 번째는 앞에서 통과하지 못한 마디만 확대해서 다시 본다.
      while(alive()){
        const rest=again?[...held].sort((p,q)=>p-q):all.filter(i=>!passed.has(i)&&!held.has(i)),ids=rest.slice(0,SIZE);
        if(!ids.length)break;
        const at=Date.now();
        show(ids.length);
        await group(ids,again);
        if(!alive())return;
        activeIds.length=0;
        panel.barTook((Date.now()-at)/1000/ids.length);
        const left=ids.filter(i=>held.has(i));
        if(again)for(const i of left){
          // 끝까지 의견이 갈리면 AI 의 마지막 판독, 그것도 없으면 프로그램 판독으로 둔다. 끝난 뒤 목록으로 알린다.
          (draft[i]?decided:engineKept).add(i);
          held.delete(i);passed.add(i);verifiedBars[i]=keys.get(i);
        }
        if(left.length)panel.log(barList(left)+(again?' · 확인 필요로 남김':' · 보류 · 끝까지 간 뒤 다시 봅니다'));
        show();
        await keep();
        if(offMeter>=4)throw Error('여러 마디의 길이가 연속으로 박자표와 다릅니다. 원본 박자표를 확인해 주세요');
      }
    }
    if(!alive())return;
    const staff=load(stepState.gp).tracks[0].staves[0];
    if(staff.bars.length!==count||passed.size!==count)throw Error('마디 수 확인 실패');
    for(const i of all)accepted.set(i,row(staff.bars[i]));
    bytes=stepState.gp;studyVerified();
    await recordDevice(staff);
    if(!alive())return;
    status('모든 마디 확인 완료 · '+count+'마디','done');d.close('ok');
    if(decided.size||engineKept.size)reviewQuestion('악보를 완성했습니다. 이 마디는 한번 봐 주세요',[
      decided.size?'AI가 원본과 다르다고 본 채 남은 마디 · '+barList(decided):'',
      engineKept.size?'AI가 옮기지 못해 프로그램이 읽은 대로 둔 마디 · '+barList(engineKept):''].filter(Boolean),[['ok','확인',true]]);
  }
  /* AI 한 번에 모드 (2026-12-23 수호: 「한 번에 AI한테 악보를 넘겨줘 … 한 번에 받은 GP 파일을 그대로 붙여넣는 거야. 그리고 그 악보 2개를 학습 데이터에 그대로 올려버려」)
     대조도 교정도 하지 않는다. 자리만 앞에서 센 마디 번호를 쓴다. */
  // 원본 쪽을 그대로 보내고, 받은 악보를 그대로 GP 로 만든다. 마디를 자르거나 프로그램 판독을 섞지 않는다.
  async function onceReview(version,session){
    const pages=source.canvases.filter(c=>c?.width);
    panel.bars({total:pages.length,unit:'쪽',done:0,left:pages.length,size:pages.length,key:'page',base:150});
    activeIds.length=0;phase='원본 '+pages.length+'쪽';status('원본 '+pages.length+'쪽을 통째로 AI에게 보냈습니다 · 악보 전체를 읽는 중','running');panel.wait(true);
    const at=Date.now();let reply=pageReply;   // 받은 뒤에 난 오류로 다시 할 때는 AI 를 또 부르지 않는다
    try{reply??=pageReply=await askPages((body,key)=>call(body,key,ctl.signal),session,kind||'guitar',pages.map(pageImage),strung);}finally{panel.wait(false);}
    if(!alive())return;
    panel.barTook((Date.now()-at)/1000/pages.length,'page');
    const made=pagesGp(a,source.bytes,reply,kind),name=(source.jobTitle||tab.title||part);
    pageNote={count:made.count,proof:{mode,pages:pages.length,model:reply.model,at:Date.now(),kept:[],answers:reply.bars.map((t,i)=>[i,t==='?'?null:t]),raw:[reply]}};
    let files=null;
    try{files=source.originalId?await readOriginal(source.originalId):null;}catch(_){}
    if(!files?.length)files=(await Promise.all(pages.map((c,k)=>new Promise(ok=>c.toBlob(b=>ok(b&&new File([b],'page'+(k+1)+'.png',{type:'image/png'})),'image/png'))))).filter(Boolean);
    if(!alive())return;
    if(pending)await markFinished(pending,made.bytes).catch(console.warn);
    pending=null;chosenDraft=made.bytes;
    status('AI가 적은 악보 '+made.count+'마디 · GP로 만들었습니다','done');d.close('draft');
    const saved=await (root.ProofLearning?.pair?.(source.jobTitle||tab.title,files,made.bytes)||Promise.resolve({ok:false,why:'학습 기능을 불러오지 못했습니다'}));
    const pick=await reviewQuestion('AI가 만든 악보입니다',[
      SoohoAstra.name(reply.model)+'이 원본 '+pages.length+'쪽을 통째로 보고 적은 '+made.count+'마디입니다. 프로그램이 읽은 음표는 섞지 않았습니다.',
      made.words?'프로그램과 AI가 센 마디 수가 달라 가사는 옮기지 못했습니다.':'',
      made.empty.length?'AI가 읽지 못해 비워 둔 마디 · '+made.empty.map(i=>i+1).join(', '):'',
      saved.ok?'':'학습 데이터를 올리지 못했습니다 · '+saved.why].filter(Boolean),[['ok','닫기'],['gp','GP 파일 받기',true]]);
    if(pick==='gp')saveGP(made.bytes,name+' '+part+' (AI)');
  }
  async function wholeReview(version,session,canReadMeter){
    const all=tab.bars.map((_,i)=>i),live=all.filter(i=>!offBars.has(i));
    const clipped=i=>(feedback[i]||[]).some(t=>/잘[려린림렸]|잘라|경계|가려|가림|끝부분|일부만|cut off|cropp/i.test(t));
    const meters=load(source.bytes).masterBars.map(b=>[b.timeSignatureNumerator,b.timeSignatureDenominator]);
    const early=d.querySelector('.finishEarly');
    // 24마디 묶음의 답을 기다리는 시간. 짧으면 같은 일을 다시 보내게 된다.
    const waitMs=600000;
    let deadline=0;
    function expose(gp){
      if(!gp||mode!=='smart')return;
      lastValidGP=gp;
      if(!deadline)deadline=Date.now()+waitMs;
      early.hidden=false;
      early.onclick=()=>{
        if(!alive())return;
        saveGuitarDraft(lastValidGP,source.jobTitle||tab.title,part);
        stop.click();
      };
    }
    let draft=retryDraft,candidate=retryCandidate,fix=retryFix,legacyBase=retryBase;
    if(!draft&&!candidate&&source.resuming&&pending.ready){
      const job=await reviewStore(pending.app,'get');
      if(job?.id===pending.id){
        candidate=job.wholeCandidate;
        lastValidGP=job.lastValidGP||null;
        for(const i of job.triedAudit||[])triedAudit.add(i);
        for(const [i,t] of job.unchanged||[])unchanged.set(i,t);
        if(pending.draftReady){
          if(mode!=='smart'){triedAudit.clear();unchanged.clear();}
          delete pending.draftReady;
        }
        draft=job.wholeDraft;
        fix=job.wholeFix;
        legacyBase=job.wholeBase;
        feedback=job.wholeFeedback||[];
        cycles=job.wholeCycles||0;
        for(const i of job.localPass||[])localPass.add(i);
        for(const i of job.disputed||[])disputed.add(i);
        meterOverride=job.meterOverride||null;
        meterChecked=!!job.meterChecked;
        for(const i of job.decided||[])decided.add(i);
        for(const i of job.engineKept||[])engineKept.add(i);
        for(const [i,n] of job.judged||[])judged.set(i,n);
        if((candidate||draft)&&Array.isArray(job.wholeAudit)&&job.wholeAudit.length===count){
          verifiedBars=job.wholeAudit.map(key=>typeof key==='string'&&/^[0-9a-f]{64}$/.test(key)?key:null);
          for(const i of all)if(verifiedBars[i]){matches.delete(i);passed.add(i);}
        }
      }
    }
    async function checkpoint(){
      retryCandidate=candidate;retryDraft=draft;retryFix=fix;retryBase=legacyBase;
       if(!candidate&&!fix?.reference&&!live.some(i=>verifiedBars[i])&&draft)proofSave(load(source.bytes).tracks[0].staves[0],true);
      if(!pending?.ready)return;
      try{
        const job=await reviewStore(pending.app,'get');
        if(job?.id!==pending.id)return;
        Object.assign(job,{lastValidGP:candidate||fix?.reference||lastValidGP,triedAudit:[...triedAudit],unchanged:[...unchanged],wholeCandidate:candidate,wholeDraft:draft,wholeFix:fix,wholeBase:legacyBase,wholeAudit:verifiedBars,wholeFeedback:feedback,wholeCycles:cycles,localPass:[...localPass],disputed:[...disputed],meterOverride,meterChecked,decided:[...decided],engineKept:[...engineKept],judged:[...judged]});
        await reviewStore(pending.app,'put',job);
      }catch(_){saveError=true;}
    }
    if(pending&&mode==='smart')pending.continuous=true;
    if(preview){
      preview=false;
      if(verifiedBars.length===count){
        for(const i of all)if(verifiedBars[i])restored.add(i);else if(candidate||draft?.[i]!=='')matches.add(i);
        resumedFirst=restored.size+matches.size;
      }
      updateProgress();
    }
    if(meterOverride)meters.fill(meterOverride);
    const restoredGP=candidate||fix?.reference;
     if(restoredGP){const staff=load(restoredGP).tracks[0].staves[0];for(const i of all)if(!firstAI.has(i))firstAI.set(i,row(staff.bars[i]));proofSave(staff,true);}
    expose(restoredGP||lastValidGP);
    if(mode==='smart'&&fix?.audit){
      for(const [id,topic] of fix.issues){
        const i=id-1;
        if(fix.tries?.[i]>0){
          triedAudit.add(i);
          unchanged.set(i,topic);
        }
      }
    }
    if(restoredGP&&verifiedBars.some(Boolean)){
      studyVerified(load(restoredGP).tracks[0].staves[0]);
      panel.log('저장한 최종 통과 '+verifiedBars.filter(Boolean).length+'마디 복원 · 다음 판독에 학습 기록 반영');
    }
    const locked=i=>offBars.has(i)||engineKept.has(i);
    if(offBars.size||engineKept.size){
      verifiedBars=all.map(i=>locked(i)?keys.get(i):verifiedBars[i]||null);
      passOff();
      for(const i of engineKept){passed.add(i);matches.delete(i);if(draft)draft[i]=null;}
      // 전에 저장한 고칠 목록에 확정한 마디가 섞여 있으면 뺀다.
      if(fix?.issues){
        const issues=fix.issues.filter(([id])=>!locked(id-1));
        fix=issues.length?{...fix,issues}:null;
      }
      updateProgress();
    }
    // Recalculate a legacy all-rhythm queue locally before sending any measure again.
    if(!candidate&&draft&&!fix?.audit&&fix?.issues?.length===live.length&&fix.issues.every(x=>x[1]==='rhythm'))fix=null;
    // Retry the exact in-flight payload without starting a new correction round.
    async function send(body){
      // A slow previous batch must not consume the next batch's time.
      if(deadline)deadline=Date.now()+waitMs;
      let refresh=false,renewed=false;
      const stage=phase,previous=d.querySelector('.current').textContent;
      for(let attempt=0;alive();attempt++){
        try{
          if(refresh){
            const info=await transport({},null,ctl.signal);
            ctl.signal.throwIfAborted();
            if(!info.session||info.guitarWhole!==version||!info.uploadProof||!info.guitarDirect||
               (body.whole==='meter'&&!info.meterRead))throw Error('도우미 버전이 바뀌었습니다. 검수 다시 시도를 눌러 주세요.');
            session=info.session;refresh=false;renewed=true;
          }
          const budget=deadline?deadline-Date.now():Infinity;
          if(budget<=0)throw new DOMException('검수 응답 지연','TimeoutError');
          const signal=deadline?AbortSignal.any([ctl.signal,AbortSignal.timeout(Math.min(waitMs,budget))]):ctl.signal;
          panel.ask(body.repair&&(body.issues?.length||body.refine)?'fix':body.whole==='check'?'check':'write',body.images.length);
          const reply=await transport(body,session,signal);
          panel.learn();
          if(attempt)panel.log('응답 복구 · 중단된 구간에서 검수를 계속합니다.');
          return reply;
        }catch(e){
          if(!alive())throw e;
          if(deadline&&Date.now()>=deadline)throw new DOMException('검수 응답 지연','TimeoutError');
          const reason=e.message||'';
          const busy=e.http===409,renew=e.http===403&&!refresh&&!renewed;
          const offline=e.name==='TypeError'||e.name==='TimeoutError';
          const format=/^(전체 검수 마디 누락|마디별 오류 표시 확인 실패|곡 전체 응답 형식 오류)$/.test(reason);
          if(['fast','smart'].includes(mode)&&attempt>=2)throw e;
          if(!(busy||renew||offline||[502,503,504].includes(e.http)||
              (e.invalid&&e.http===200)||(body.perBar&&format)))throw e;
          if(renew||offline||e.http===503)refresh=true;
          if(!attempt)await checkpoint();
          if(!alive())throw e;
          panel.wait(false);
          const delay=Math.min(60,3*2**Math.min(5,attempt));
          const problem=busy?'도우미 사용 중':renew?'도우미 재연결':offline?'PC 응답 지연':format?'판정 형식 오류':'아스트라 응답 오류';
          const range=activeIds.length&&activeIds.length<=12?activeIds.map(i=>i+1).join(', ')+'마디':stage;
          status(problem+' · '+range+' · 최종 '+passed.size+'/'+count+' 유지 · '+delay+'초 후 자동 재시도 '+(attempt+1)+'회','wait');
          await pause(deadline?Math.max(0,Math.min(delay*1000,deadline-Date.now())):delay*1000);
          if(!alive())throw e;
          if(attempt>=1&&body.whole==='check'&&body.perBar&&body.images.length>1&&
             (format||e.http===503||e.invalid)&&body.images.length===activeIds.length){
            // Re-index single-cell responses into the original group. Never infer a pass.
            const group=activeIds.slice(),issues=[];
            phase='한 마디씩 독립 대조';
            try{
              for(const [i,id] of group.entries()){
                if(!alive())throw e;
                activeIds.splice(0,activeIds.length,id);
                status((id+1)+'마디 · 개별 대조 '+(i+1)+'/'+group.length+' · 최종 통과 '+passed.size+'마디 유지');
                panel.wait(true);
                const single=await send({whole:'check',perBar:true,issues:[],images:[body.images[i]],meters:[body.meters[i]]});
                issues.push(...auditIssues(single,[i]));
              }
              return {checked:group.map((_,i)=>i+1),issues};
            }finally{
              phase=stage;activeIds.splice(0,activeIds.length,...group);
            }
          }
          status(previous+' · 재시도 '+(attempt+1)+'회');
          panel.wait(true);
        }
      }
      throw new DOMException('중지','AbortError');
    }
    async function checkPrintedMeter(lengths){
      if(meterChecked||meterOverride||legacyBase||live.some(i=>verifiedBars[i])||live.length<8||
        !lengths||lengths.length<live.length*.9||!meters.every(m=>equal(m,meters[0])))return false;
      const sums=new Map();
      for(const [,len] of lengths)if(typeof len==='number'&&len>0)sums.set(len,1+(sums.get(len)||0));
      const [beats,n]=[...sums].sort((a,b)=>b[1]-a[1])[0]||[];
      if(!n||n<live.length*.9)return false;
      const info='GP '+meters[0].join('/')+' · 초안 '+n+'마디가 4분음표 기준 '+beats+'박';
      panel.log(info);
      if(!canReadMeter){panel.log('원본 박자표 재판독은 PC 도우미 업데이트 후 사용할 수 있습니다.');return false;}
      const at=tab.bars[live[0]]?.at,canvas=source.canvases[at?.page];
      if(!canvas||!(at.gap>0)||!Number.isFinite(at.top))return false;
      const gap=at.gap,answers=[];
      phase='원본 박자표 독립 판독';
      for(const pass of [0,1]){
        const c=document.createElement('canvas');c.width=1500;c.height=540;
        const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1500,540);
        const left=Math.max(0,at.left-(pass?17:12)*gap),top=Math.max(0,at.top-(pass?24:19)*gap);
        const width=Math.min(canvas.width-left,Math.max(at.edge-left,32*gap)),height=Math.min(canvas.height-top,at.top+9*gap-top);
        if(!(width>0&&height>0))return false;
        const scale=Math.min(1500/width,540/height);
        if(pass)g.filter='grayscale(1) contrast(155%)';
        g.drawImage(canvas,left,top,width,height,0,0,width*scale,height*scale);
        status(info+' · 첫 줄 박자표 확인 '+(pass+1)+'/2');
        panel.wait(true);
        try{
          const r=await send({whole:'meter',meters:[meters[0]],images:[c.toDataURL('image/jpeg',.96)],issues:[]});
          if(!alive())return false;
          answers.push(r.meter);
        }finally{panel.wait(false);}
      }
      const m=answers[0];
      meterChecked=true;
      if(!Array.isArray(m)||!equal(m,answers[1])||m.length!==2||!Number.isInteger(m[0])||m[0]<1||m[0]>32||
        ![1,2,4,8,16,32].includes(m[1])||4*m[0]/m[1]!==beats){
        panel.log('박자표 두 판독과 초안 길이가 일치하지 않아 기존 박자를 유지합니다.');
        return false;
      }
      meterOverride=m;meters.fill(m);
      panel.log('원본 박자표 두 번 일치 · '+m.join('/')+' 초안으로 길이 재계산 · 최종 대조 전에는 적용하지 않습니다.');
      return true;
    }
    // Only cache the current immutable GP. A new export must render again.
    let lastGP,lastProof;
    async function proofOf(gp){
      if(lastGP!==gp){
        lastGP=null;lastProof=null;
        lastProof=await root.SoohoDrums.renderPartProof(gp,a);
        lastGP=gp;
      }
      return lastProof;
    }
    function auditIssues(audit,ids){
      if(!equal(audit.checked,ids.map((_,i)=>i+1))||!Array.isArray(audit.issues)||
        !audit.issues.every(p=>Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&p[0]>=1&&p[0]<=ids.length&&
          typeof p[1]==='string'&&Object.hasOwn(focusNames,p[1])))throw Error('곡 전체 최종 확인 누락');
      return audit.issues.map(([id,topic])=>[ids[id-1]+1,topic]);
    }
    async function nextMethod(label,hasMore){
      cycles++;
      round++;
      await checkpoint();
      if(!alive())return;
      const delay=hasMore?0:3;
      phase='미통과 마디 자동 재교정';
      status(label+' · 초안 유지 · '+(hasMore?'다음 구간 진행':delay+'초 후 다른 판독 방식으로 재시도')+' · 중지 가능');
      await pause(delay*1000);
    }
    const attempts=new Map();
    const engineBars=load(source.bytes).tracks[0].staves[0],strings=engineBars.stringTuning?.tunings?.length||6;
    const placeholders=()=>new Map([...engineKept].map(i=>[i,plain(engineBars.bars[i],true)?programTex(engineBars.bars[i],strings):':1 r']));
    function settle(i){
      verifiedBars[i]=keys.get(i);
      unchanged.delete(i);needsReview.delete(i);matches.delete(i);passed.add(i);
    }
    async function alternate(){
      step=4;
      const ids=fix.recheck.slice(0,8);
      const proof=await proofOf(candidate);
      if(!alive())return;
      const images=ids.map(i=>pair(source,i,proof[i],[3,2,1,0][(cycles-1)%4],true));
      phase='미해결 마디 확대 대조';
      activeIds.splice(0,activeIds.length,...ids);
      status('최종 통과 '+passed.size+'/'+count+' 유지 · '+ids.map(i=>i+1).join(', ')+'마디 독립 판정 · 남은 대조 '+fix.recheck.length+'마디');
      panel.wait(true);
      try{
        const reply=await send({whole:'check',images,perBar:true,meters:ids.map(i=>meters[i]),issues:[]});
        if(!alive())return;
        const flags=new Map(auditIssues(reply,ids).map(([id,t])=>[id-1,t]));
        for(const i of ids){
          if(flags.has(i))unchanged.set(i,flags.get(i));
          else settle(i); // 고친 뒤의 확대 독립 판정까지 통과하면 그 마디는 끝낸다.
        }
      }catch(e){
        if(!alive())return;
        if(!(transient(e)||e.invalid||/누락|응답 형식|마디별 오류/.test(e.message)))throw e;
        panel.log('확대 판정 미수신 · 통과 처리 없이 다음 구간 진행');
      }finally{panel.wait(false);activeIds.length=0;}
      const rest=fix.recheck.slice(ids.length);
      fix=rest.length?{...fix,recheck:rest}:null;
      await checkpoint();
    }
    async function correct(queue,syntax){
      step=4;
      queue=queue.filter(([id])=>!locked(id-1));
      if(!queue.length){fix=null;await checkpoint();return;}
      // Keep every finding for a measure together. Persist the remaining queue after each response.
      const reference=candidate||fix.reference;
      if(mode==='smart'&&fix.audit){
        for(const [id,t] of queue)if(triedAudit.has(id-1))unchanged.set(id-1,t);
        const fresh=queue.filter(([id])=>!triedAudit.has(id-1));
        if(!fresh.length){
          if(!candidate){
            // Rebuild changed bars once before checking their new values.
            fix=null;
            await checkpoint();
            return;
          }
          queue=[...unchanged].map(([i,t])=>[i+1,t]);
          fix={issues:queue,audit:true};
          for(const [id] of queue)needsReview.add(id-1);
          await checkpoint();
          if(!alive())return;
          const unresolved=[...unchanged.keys()].sort((a,b)=>a-b).map(i=>i+1);
          panel.log('미해결 마디 · '+unresolved.join(', '));
          for(const id of unresolved)judged.set(id-1,(judged.get(id-1)||0)+1);
          const final=unresolved.filter(id=>judged.get(id-1)>=2);
          if(final.length){
            for(const id of final){decided.add(id-1);settle(id-1);}
            panel.log('AI 최종 결정 · '+final.join(', ')+'마디 · AI의 마지막 판독으로 확정');
            triedAudit.clear();attempts.clear();
            fix=null;
            await checkpoint();
            return;
          }
          stalled=passed.size>lastProgress?0:stalled+1;
          lastProgress=passed.size;
          const delay=stalled?Math.min(300,10*2**Math.min(stalled-1,5)):0;
          if(delay){
            status('미해결 '+unresolved.length+'마디 · 초안 유지 · '+delay+'초 뒤 다른 배율로 자동 대조 · 중지 가능','wait');
            await pause(delay*1000);
            if(!alive())return;
          }
          cycles++;round++;attempts.clear();triedAudit.clear();
          fix={issues:queue,audit:true,recheck:unresolved.map(id=>id-1)};
          await checkpoint();
          return;
        }
        queue=fresh;
      }
      const pendingIds=[...new Set(queue.map(([id])=>id-1))];
      // Group only measures at the same stage. Rotation must not reset attempts.
      const tries=fix.tries||{};
      const attempt=mode==='smart'&&fix.audit?0:fix.independent!=null?2:(tries[pendingIds[0]]||0);
      const ids=fix.independent!=null?pendingIds.slice(0,fix.groupSize||12):
        pendingIds.filter(i=>(tries[i]||0)===attempt).slice(0,fixSize);
      if(baseline){
        const exhausted=i=>(attempts.get(i)||0)>=2;
        if(pendingIds.every(exhausted)){
          await checkpoint();
          if(!alive())return;
          const note='반복 교정 종료 · 미해결 '+pendingIds.length+'마디 · 기존 파트 유지';
          if(mode==='smart'){
            attempts.clear();
            for(const i of pendingIds)judged.set(i,(judged.get(i)||0)+1);
            if(pendingIds.every(i=>judged.get(i)>=2)){
              // 고른 답이 없을 때 끝없이 되풀이하지 않는다. AI 악보가 있으면 그것, 없으면 프로그램 판독을 쓴다.
              const ai=!!(candidate&&fix.audit);
              for(const i of pendingIds){
                if(ai)decided.add(i);else{engineKept.add(i);draft[i]=null;}
                settle(i);
              }
              panel.log((ai?'AI 최종 결정 · ':'AI가 옮기지 못해 프로그램 판독 유지 · ')+pendingIds.map(i=>i+1).join(', ')+'마디');
              fix=null;if(!ai)candidate=null;
              await checkpoint();
              return;
            }
            fix={...fix,tries:{},independent:null};
            status('박자·기호 미해결 '+pendingIds.length+'마디 · 3초 후 재판독','wait');
            await pause(3000);
            if(alive())await nextMethod('원본 확대 판독',true);
            return;
          }
          if(!reference)throw Error(note+' · 저장 가능한 GP 생성 전');
          await draftReady(note,reference);
          attempts.clear();
          return;
        }
        if(ids.every(exhausted)){
          fix={...fix,independent:null,issues:[...queue.filter(([id])=>!exhausted(id-1)),...queue.filter(([id])=>exhausted(id-1))]};
          return;
        }
        ids.splice(0,ids.length,...ids.filter(i=>!exhausted(i)));
        for(const i of ids)attempts.set(i,(attempts.get(i)||0)+1);
      }
      ids.sort((a,b)=>a-b);
      const selected=new Set(ids);
      const issues=queue.filter(([id])=>selected.has(id-1));
      const rest=queue.filter(([id])=>!selected.has(id-1));
      const local=new Map(ids.map((id,i)=>[id+1,i+1]));
      needsReview.clear();
      for(const i of pendingIds){
        verifiedBars[i]=null;localPass.delete(i);disputed.add(i);
        if(fix.audit)matches.add(i);
        if(!fix.audit&&matches.has(i)||selected.has(i))needsReview.add(i);
        passed.delete(i);accepted.delete(i);
      }
      for(const i of unchanged.keys())needsReview.add(i);
      const example=fix.lengths?.find(([id])=>selected.has(id-1));
      const detail=example?' · '+example[0]+'마디 4분음표 기준 '+example[1]+'박 / 필요 '+example[2]+'박':'';
      const label=ids.length<=3?issues.map(([id,topic])=>id+'마디 '+(syntax?'악보 문법':focusNames[topic])).join(' · '):
        ids.map(i=>i+1).join(', ')+'마디 · '+(syntax?'악보 문법':[...new Set(issues.map(([,topic])=>focusNames[topic]))].join(', '));
      if(attempt>=2||(mode==='smart'&&attempt===1&&reference&&fix.audit)){
        const name=label+' · 최종 '+passed.size+'/'+count+'마디 통과';
        if(!reference||!fix.audit){
          for(const i of ids)tries[i]=0;
          fix={...fix,tries,issues:[...rest,...issues]};
          return nextMethod(name,rest.length);
        }
        panel.log(label+' · 같은 교정 반복 · 원본과 GP 독립 재대조');
        const proof=await proofOf(reference);
        if(!alive())return;
        const group=ids;
        const checks=mode==='smart'?1:2;
        for(let index=fix.independent===1?1:0;index<checks;index++){
          fix={...fix,issues:[...issues,...rest],groupSize:ids.length,independent:index};
          await checkpoint();
          if(!alive())return;
          phase=index?'주법 세부 재확인':'미통과 마디 원본 대조';
          activeIds.splice(0,activeIds.length,...group);
          status(name+' · 독립 대조 '+(index+1)+'/'+checks);
          const images=group.map(i=>pair(source,i,proof[i],index?2:1,clipped(i)||index===1));
          panel.wait(true);
          let result;
          try{
            result=await send({whole:'check',perBar:true,issues:[],images,meters:group.map(i=>meters[i])});
          }finally{panel.wait(false);activeIds.length=0;}
          if(!alive())return;
          const flagged=auditIssues(result,group);
           for(const [id,topic] of flagged)proofIssues.set(id-1,topic);
           for(const i of group){proofMethod(i,26+index,2);proofMethod(i,26+index,flagged.some(([id])=>id===i+1)?1:0);}
          if(flagged.length){
            for(const [id] of flagged){
              verifiedBars[id-1]=null;passed.delete(id-1);needsReview.add(id-1);
            }
            for(const i of ids)tries[i]=0;
            fix={...fix,tries,independent:null,audit:true,issues:[...new Map([...rest,...issues,...flagged])]};
            return nextMethod(fix.issues.map(([id,t])=>id+'마디 '+focusNames[t]).join(', ')+' · 독립 대조 미통과',rest.length);
          }
        }
        // A disputed bar must still pass the normal unmodified comparison.
        panel.log(label+' · 독립 판정 '+checks+'회 일치 · 원본 최종 확인');
        fix=rest.length?{...fix,independent:null,issues:rest}:null;
        await checkpoint();
        return;
      }
      phase='틀린 마디를 고치는 중';
      activeIds.splice(0,activeIds.length,...ids);
      status(label+detail+' · 이번 교정 '+ids.length+'마디 · 다음 대기 '+(pendingIds.length-ids.length)+'마디');
      const compare=!!(reference&&fix.audit&&version==='TAB-3.3');
      const rendered=compare?await proofOf(reference):null;
      if(!alive())return;
      const view=[1,3,2,0][(attempt+cycles)%4];
      const images=ids.map(i=>{
        const known=originalRows.has(i)&&keys.has(i)?studyFocus(keys.get(i),originalRows.get(i)):null;
        const prior=known||suspects.get(keys.get(i));
        const pref=({rhythm:3,rest:0,effect:3,detail:2,fret:1})[prior];
        if(pref!==undefined)guided.add(i);
        const style=pref===undefined?view:[pref,...[1,3,2,0].filter(x=>x!==pref)][(attempt+cycles)%4];
        proofMethod(i,21+style,2);
         const wide=attempt>0||cycles>0||clipped(i)||prior==='rhythm'||prior==='effect';
        return pair(source,i,rendered?.[i]||blank,style,wide);
      });
      const refine=compare?{refine:ids.map(i=>(feedback[i]||[]).join(' / ').slice(-280))}:{};
      panel.wait(true);
      let repair;
      try{
        repair=await send({whole:'write',images,meters:ids.map(i=>meters[i]),
          issues:issues.map(([id,topic])=>[local.get(id),topic]),
          repair:ids.map((i,j)=>[j+1,draft[i]??'?']),syntax:!!syntax,...refine});
        if(!Array.isArray(repair?.bars)||repair.bars.length!==ids.length||!repair.bars.every(t=>typeof t==='string'&&t.length))
          throw Error('부분 교정 마디 누락 · 초안 유지');
        saidBy=repair.model||saidBy;saidAI(ids,repair.bars);
      }catch(e){
        if(alive()&&mode==='smart'&&(e.invalid||badForm(e.message))){
          // 한 마디의 형식 오류가 묶음 전체를 막지 않도록 나눠서 다시 보낸다.
          if(ids.length>1){
            fixSize=Math.max(1,Math.min(fixSize,ids.length)>>1);
            for(const i of ids)attempts.set(i,(attempts.get(i)||1)-1);
            panel.log('교정 답을 쓸 수 없음 · '+fixSize+'마디씩 다시 요청');
            return;
          }
          if(!fix.audit||!reference){
            for(const i of ids)tries[i]=attempt+1;
            fix={...fix,tries,issues:[...rest,...issues]};
            panel.log((ids[0]+1)+'마디 교정 답을 쓸 수 없음 · 다음 구간 진행');
            await checkpoint();
            return;
          }
        }
        if(!alive()||mode!=='smart'||!fix.audit||!reference||
           !(transient(e)||e.invalid||/부분 교정 마디 누락/.test(e.message)||badForm(e.message)))throw e;
        for(const id of ids){
          triedAudit.add(id);unchanged.set(id,issues.find(x=>x[0]===id+1)[1]);
        }
        fix={...fix,issues:rest.length?rest:[...unchanged].map(([i,t])=>[i+1,t])};
        panel.log('응답 불확실 · '+ids.length+'마디 미해결 보존 · 다음 구간 진행');
        await checkpoint();
        return;
      }finally{panel.wait(false);activeIds.length=0;}
      if(!alive())return;
      fixSize=Math.min(12,fixSize*2);
      if(compare)ids.forEach((id,i)=>{
        if(refine.refine[i])used++;
        const reason=repair.reasons?.[i]||'주법 및 음표 재판독';
        feedback[id]=[...(feedback[id]||[]),String(draft[id]??'?').slice(0,90)+' → '+reason].slice(-3);
        issue(id,reason,'원본과 GP 차이');
        if(repair.bars[i]==='?')repair.bars[i]=draft[id];
      });
      if(mode==='smart'&&fix.audit){
        // Ignore formatting-only edits without merging distinct AlphaTex tokens.
        const normalized=t=>typeof t==='string'?t.trim().replace(/\s+/g,' '):t;
        for(const [j,id] of ids.entries()){
          triedAudit.add(id);
          if(normalized(draft[id])===normalized(repair.bars[j])){
            repair.bars[j]=draft[id];
            unchanged.set(id,issues.find(x=>x[0]===id+1)[1]);
            needsReview.add(id);
          }
        }
        if(ids.every((id,j)=>draft[id]===repair.bars[j])){
          fix={...fix,issues:rest.length?rest:[...unchanged].map(([i,t])=>[i+1,t])};
          panel.log('변경 없음 · '+ids.length+'마디 자동 재대조 생략 · 미해결로 보존');
          await checkpoint();
          return;
        }
      }
      if(ids.every((id,i)=>draft[id]===repair.bars[i])){
        for(const i of ids)tries[i]=attempt+1;
        fix={...fix,tries,issues:[...rest,...issues]};
        await checkpoint();
        panel.log(rest.length?'동일한 교정 · 미해결 마디는 뒤로 보내고 다음 구간 진행':'교정 결과가 이전과 동일 · 전체 대조 생략');
        return;
      }
      const next=draft.slice();
      ids.forEach((id,i)=>{next[id]=repair.bars[i];});
      draft=next;
      fix=rest.length?{...fix,issues:rest,reference:fix.audit?reference:null}:null;
      candidate=null;
      await checkpoint();
      panel.log(ids.map(id=>id+1).join(', ')+'마디 교정 수신 · '+(fix?'다음 구간으로 이동':'전체 GP 다시 확인'));
    }
    async function request(kind,proof,perBar=false,ids=all,rest=0,shown=ids){
      const checking=kind==='check';
      step=checking?3:1;
      phase=checking?'원본과 견주는 중':'AI가 악보를 읽는 중';
      activeIds.splice(0,activeIds.length,...shown);
      const span=(shown[0]+1)+(shown.length>1?'~'+(shown.at(-1)+1):'')+'마디';
      status(checking?span+' 가운데 '+shown.length+'마디를 원본과 견주는 중 · 완성 '+passed.size+'마디':
        span+' 읽는 중 · 이번 '+shown.length+'마디 · 그 뒤 남은 '+Math.max(0,rest-shown.length)+'마디');
      const images=ids.map(i=>checking?proof[i]:originals.get(i)||pair(source,i,blank,0));
      if(checking)originals.clear();else for(const i of ids)originals.delete(i);
      panel.wait(true);
      // 프로그램 판독을 함께 준다. 원본 그림이 우선이고 결정은 AI 가 한다. (AI 직접 제작 방식에는 주지 않음)
      const hint=!checking&&baseline?{repair:ids.map((i,j)=>[j+1,draft[i]||programTex(engineBars.bars[i],strings)])}:{};
      try{
        const got=await send({whole:kind,images,meters:ids.map(i=>meters[i]),issues:[],perBar,...hint});
        saidBy=got?.model||saidBy;
        if(!checking&&Array.isArray(got?.bars))ids.forEach((i,j)=>{if(shown.includes(i))saidAI([i],[got.bars[j]]);});   // 앞 마디는 참고로 보인 것이라 답을 쓰지 않는다
        return got;
      }
      finally{panel.wait(false);activeIds.length=0;}
    }
    // Only independent, unambiguous readings can take the local route.
    const baseline=['fast','smart'].includes(mode)?load(source.bytes).tracks[0].staves[0]:null;
    function localMatch(i,staff){
      const at=tab.bars[i]?.at,b=staff.bars[i],orig=baseline.bars[i];
      if(!at||at.review||at.simileOf||disputed.has(i)||meterOverride||i===0||i===count-1||
         at.raw!==16*meters[i][0]/meters[i][1]||!at.n||at.n!==at.timed||
         at.n!==b.voices[0].beats.length||!plain(b,true)||!plain(orig,true)||
         !equal(originalRows.get(i),row(b))||!equal(staff.stringTuning?.tunings,baseline.stringTuning?.tunings))return false;
      const key=keys.get(i);
      return !suspects.has(key)&&!learned.has(key)&&[null,'same'].includes(studyFocus(key,originalRows.get(i)));
    }
    async function draftReady(note='',output=candidate,draftDiff=0){
      if(!alive())return;
      phase=note?'자동 교정 종료':'빠른 제작 완료';
      status(note||'AI 재검사 생략 · 원본 대조 전 · 기기 판독과 음표 차이 '+draftDiff+'마디','draft');
      const box=d.querySelector('.draftActions'),save=box.querySelector('.draftSave'),go=box.querySelector('.continueSmart');
      const use=box.querySelector('.applyDraft');
      use.hidden=!!note||mode!=='fast'||source.app!=='viewer'&&(source.app!=='capture7'||!!source.resuming);
      use.textContent=source.resuming?'초안으로 계속하기':source.app==='capture7'?'이 초안으로 GP 완성':'초안을 파트에 적용';
      use.onclick=async()=>{
        if(use.hidden||box.hidden||!alive()||mode!=='fast')return;
        const choice=await reviewQuestion('검수 전 GP 초안을 사용할까요?',[
          part+' · '+count+'마디 · 기기 판독과 음표 차이 '+draftDiff+'마디',
          '원본과 대조하지 않아 음표나 주법이 다를 수 있습니다. 같은 파트가 있으면 교체될 수 있습니다.',
          '최종 통과로 기록하지 않으며 정밀 검수 기록은 유지합니다.'
        ],[['cancel','취소'],['useDraft','초안 사용',true]]);
        if(choice==='useDraft'&&alive()&&!box.hidden&&mode==='fast'){
          chosenDraft=output;
          d.close('draft');
        }
      };
      go.textContent=note?'미해결 마디만 다시 시도':'정밀 검수 이어서 →';
      box.hidden=false;stop.textContent='닫기';
      save.onclick=()=>saveGuitarDraft(output,source.jobTitle||tab.title,part);
      early.hidden=true;
      await new Promise(resolve=>{
        go.onclick=resolve;ctl.signal.addEventListener('abort',resolve,{once:true});
      });
      if(!alive())return;
      box.hidden=true;stop.textContent='중지';
      if(note)return;
      mode='smart';
      d.querySelector('.title').textContent='정밀 제작';
      if(pending)pending.mode=mode;
      remember();
    }
    if(!candidate&&!draft){
      draft=Array(count).fill(null);
      for(const i of live)draft[i]='';
    }
    // 빈 문자열 = 아직 받지 못한 마디. 묶음마다 저장하므로 끊겨도 받은 데까지 남는다.
    while(!candidate&&alive()){
      const rest=live.filter(i=>draft[i]==='');
      for(const i of live)if(draft[i]&&!passed.has(i))matches.add(i);
      step=1;readBars=live.length-rest.length;
      if(!rest.length){matches.clear();break;}   // GP 로 옮긴 뒤 다시 센다
      // 형식이 어긋난 묶음은 반씩 좁혀 그 마디만 가려내고, 지나가면 원래 크기로 보낸다.
      const near=rest.filter(i=>i<=badEnd).length;
      const ids=rest.slice(0,near?Math.max(1,near>>1):writeMax),before=ids[0]-1;
      // 묶음 경계의 붙임줄을 읽도록 바로 앞 마디도 보여 준다. 그 마디의 답은 쓰지 않는다.
      const lead=draft[before]&&draft[before]!=='?'&&!badBars.has(before)?[before]:[];
      let music;
      try{music=await request('write',null,false,[...lead,...ids],rest.length,ids);}
      catch(e){
        if(!alive())return;
        if(!(e.name==='TimeoutError'||e.invalid||e.http===503||badForm(e.message)))throw e;
        if(ids.length===1){
          if(!badForm(e.message)&&!e.invalid)throw e;   // 연결 문제는 저장한 곳부터 자동 재시도
          // 한 마디만 보내도 답을 쓸 수 없으면 프로그램 판독을 넣고 넘어간다. 뒤의 원본 대조에서 AI 가 다시 본다.
          badBars.add(ids[0]);
          draft[ids[0]]=programTex(engineBars.bars[ids[0]],strings);
          panel.log((ids[0]+1)+'마디 · AI 답의 형식이 맞지 않아 프로그램 판독을 넣고 다음으로');
          await checkpoint();
          continue;
        }
        // 양이 많아 못 받은 것이면 크기를 줄이고, 형식 문제면 이 묶음 안에서만 좁힌다.
        if(badForm(e.message))badEnd=ids.at(-1);else writeMax=Math.max(1,ids.length>>1);
        panel.log('답을 쓸 수 없음 · '+(ids.length>>1)+'마디씩 다시 요청 · 받은 마디는 유지');
        continue;
      }
      if(!alive())return;
      if(!Array.isArray(music.bars)||music.bars.length!==lead.length+ids.length)throw Error('곡 전체 마디 수 불일치');
      ids.forEach((id,i)=>{draft[id]=music.bars[lead.length+i]||'?';proofMethod(id,20,2);});
      panel.log(SoohoAstra.names[SoohoAstra.used()]+' 직접 응답 · '+ids.length+'마디 수신 · 남은 '+(rest.length-ids.length)+'마디');
      await checkpoint();
      updateProgress();
    }
    if(!alive())return;
    readBars=live.length;
    while(alive()){
      if(fix){
        const failed=new Set(fix.issues.map(([id])=>id-1));
        if(fix.audit)for(const i of all)if(!failed.has(i)&&!passed.has(i)){
          if(verifiedBars[i]){matches.delete(i);passed.add(i);}else matches.add(i);
        }
        if(fix.recheck?.length)await alternate();
        else await correct(fix.issues,fix.syntax);
        continue;
      }
      needsReview.clear();
      if(!candidate){
        step=2;
        const result=makeGp(a,legacyBase||source.bytes,draft,!!legacyBase,meterOverride,offBars,placeholders());
        if(await checkPrintedMeter(result.lengths)){await checkpoint();continue;}
        if(!alive())return;
        if(result.issues.length){
          fix={issues:result.issues,syntax:!!result.syntax,lengths:result.lengths};
           for(const [id,topic] of result.issues)proofIssues.set(id-1,Object.hasOwn(focusNames,topic)?topic:'detail');
          if(result.lengths?.length===live.length)panel.log('모든 마디의 박자 합계 불일치 · 원본 박자표와 초안 음가를 확인해야 합니다.');
          await checkpoint();
          continue;
        }
        candidate=result.bytes;
        await checkpoint();
      }
      let issues=[];
      if(candidate&&alive()){
        const staff=load(candidate).tracks[0].staves[0];
         for(const i of all)if(!firstAI.has(i))firstAI.set(i,row(staff.bars[i]));
         proofSave(staff,true);
        if(baseline){
          let diff=0;
          for(const i of all){
            if(verifiedBars[i])continue;
            matches.add(i);
            const before=originalRows.get(i),after=row(staff.bars[i]);
            if(!equal(before,after)){
              diff++;
              suspects.set(keys.get(i),diagnosis({same:false,sure:true,beats:after},before).focus);
            }
          }
          saveSuspects();
          panel.log('GP 재개방 및 박자 검사 완료 · 기기 판독과 음표 차이 '+diff+'마디');
          if(mode==='fast'){
            await noteDraft(diff);
            if(!alive())return;
            await draftReady('',candidate,diff);
            if(!alive())return;
          }
          expose(candidate);
          for(const i of all)if(!verifiedBars[i]&&localMatch(i,staff)){
            verifiedBars[i]=keys.get(i);localPass.add(i);
          }
          if(localPass.size){proofSave(staff,true);await checkpoint();}
          if(!alive())return;
        }
        // Passes belong to this job's immutable source. Page spacing and adjacent
        // glyphs may change on GP export, so never invalidate a pass by layout.
        const ids=all.filter(i=>!verifiedBars[i]&&!unchanged.has(i));
        passed.clear();matches.clear();
        for(const i of all)(verifiedBars[i]?passed:matches).add(i);
        if(baseline){
          for(const i of unchanged.keys())needsReview.add(i);
          status('1차 통과 '+localPass.size+'마디 · 의심 마디 정밀 대조 '+ids.length+'마디 · 미해결 '+unchanged.size+'마디');
        }
        const proof=ids.length?await proofOf(candidate):null;
        if(!alive())return;
        const pairs=[],auditKeys=verifiedBars.slice();
        for(const i of ids){
          pairs[i]=pair(source,i,proof[i],0,clipped(i));
          auditKeys[i]=await fingerprint(i,['whole-v1',version,part,i,count,meters[i],
            staff.stringTuning?.tunings,draft?.[i],row(staff.bars[i]),pairs[i]]);
          if(!alive())return;
        }
        panel.log('최종 통과 유지 '+passed.size+'마디 · AI 대조 '+ids.length+'마디'+(unchanged.size?' · 미해결 보존 '+unchanged.size+'마디':'')+
          (ids.length&&ids.length<=12?' ('+ids.map(i=>i+1).join(', ')+')':''));
        for(let from=0;from<ids.length&&alive();from+=batch){
        const group=ids.slice(from,from+batch);
        for(let retry=0;alive();retry++){
          try{
            const audit=await request('check',pairs,retry>0,group);
            if(!alive())return;
            const found=auditIssues(audit,group);issues.push(...found);
             for(const [id,topic] of found)proofIssues.set(id-1,topic);
            const rejectedIds=new Set(found.map(([id])=>id-1));
             for(const i of group){proofMethod(i,25,2);proofMethod(i,25,rejectedIds.has(i)?1:0);}
            verifiedBars=Array.from({length:count},(_,i)=>verifiedBars[i]||null);
            for(const i of group)verifiedBars[i]=rejectedIds.has(i)?null:auditKeys[i];
            if(baseline){
              for(const i of group)if(rejectedIds.has(i))disputed.add(i);else suspects.delete(keys.get(i));
              saveSuspects();
            }
            for(const i of group)if(rejectedIds.has(i))needsReview.add(i);else{needsReview.delete(i);matches.delete(i);passed.add(i);}
             proofSave(staff,true);
            if(ids.length>batch)await checkpoint();
            break;
          }catch(e){
            if(!alive())return;
            if(retry||!/마디별 오류 표시 확인 실패|전체 검수 마디 누락|곡 전체 (응답 형식 오류|최종 확인 누락)/.test(e.message))throw e;
            status(e.message+' · GP 초안 유지 · 마디별 판정 방식으로 최종 대조 재시도','wait');
            await pause(1500);
          }
        }
        }
        if(!alive())return;
        for(const [i,t] of unchanged)issues.push([i+1,t]);
        if(mode==='smart'&&!triedAudit.size)unchanged.clear();
         proofSave(staff,true);
        if(!issues.length){
          if(!all.every(i=>verifiedBars[i]))throw Error('최종 확인 누락 · 통과 보류');
          for(const i of all){passed.add(i);accepted.set(i,row(staff.bars[i]));}
          matches.clear();bytes=candidate;studyVerified();
          await recordDevice(staff);
          if(!alive())return;
          status(baseline?'정밀 검수 완료 · 기기 일치 '+localPass.size+'마디 · AI 대조 '+(count-localPass.size)+'마디':'곡 전체 검수 완료','done');d.close('ok');
          if(decided.size||engineKept.size){
            const list=x=>[...x].sort((p,q)=>p-q).map(i=>i+1).join(', ');
            reviewQuestion('악보를 완성했습니다. 이 마디는 한번 봐 주세요',[
              decided.size?'AI가 최종 결정한 마디 · '+list(decided):'',
              engineKept.size?'AI가 옮기지 못해 프로그램이 읽은 대로 둔 마디 · '+list(engineKept):''].filter(Boolean),[['ok','확인',true]]);
          }
          return;
        }
        if(!draft){
          legacyBase=candidate;
          draft=Array(count).fill(null);
        }
        studyVerified(staff);
        fix={issues,audit:true};
        await checkpoint();
        if(!alive())return;
        round++;
        for(const [id,topic] of issues)issue(id-1,focusNames[topic]||'판독 불확실','부분 교정');
      }
    }
  }
  start.onclick=begin;
  async function begin(){
    if(!panel){
      const rect=start.getBoundingClientRect();
      Object.assign(start.style,{boxSizing:'border-box',width:rect.width+'px',height:rect.height+'px',whiteSpace:'nowrap'});
    }else start.hidden=true;
    start.disabled=true;
    if(!count){status('원본 마디가 없습니다. 적용 보류','wait');return;}
    if(panel&&source.app&&!pending){
      await loadOverflow(source.app);
      pending={id:run,app:source.app,title:String(source.jobTitle||tab.title||'제목 없는 악보').slice(0,180),
        part,direct,mode,count,first:0,final:0,at:Date.now(),ready:false,originalId:source.originalId};
      status('이어서 검사할 악보를 이 브라우저에 저장합니다.','connect');
      try{
        await saveReview(source,pending);
        pending.ready=true;
      }catch(_){panel.log(pending.originalId?'검수 화면 저장 실패 · 원본 파일에서 복원합니다.':'재개용 원본 저장 실패 · 다음에 같은 원본을 다시 선택해 주세요.');}
      try{
        await writeReviewValue(reminderKey(source.app),JSON.stringify(pending));
        if(pending.originalId&&pendingReview(originalSlot)?.id===pending.originalId)await writeReviewValue(reminderKey(originalSlot),null);
        if(pending.ready)panel.log('검수 화면 저장 완료'+(pending.originalId?' · 원본 파일 보관 중':''));
      }catch(_){saveError=true;}
      if(!alive())return;
    }
    while(alive())try{
      if(!engine)status('PC 아스트라 도우미와 검수 엔진을 확인합니다.','connect');
      const info=await transport({},null,ctl.signal);
      if(!alive())return;
      if(info.model!==lastAI){lastAI=info.model;panel?.log('쓰는 AI · '+SoohoAstra.name(info.model));}
      if(!info.session||!info.uploadProof)throw Error('새 PC 도우미를 실행해 주세요.');
      if(!info.guitarWhole)preview=false;
      pagesOK=!!info.wholePages;
      if(mode==='once'&&!pagesOK){status(oldHelper,'error');start.disabled=false;start.hidden=false;return;}
      if(guitar){
        if(kind&&!info.wholeParts?.includes(kind)){
          status('지금 켜져 있는 PC 도우미는 '+part+' 악보를 읽지 못하는 옛 판입니다. 새 도우미로 바꿔 켠 뒤 「다시 연결」을 눌러 주세요. 기존 악보는 그대로입니다.','error');
          if(!d.querySelector('.newHelper')){
            const link=document.createElement('a');link.className='newHelper';link.textContent='새 도우미(astra-review.py) 받기';
            link.href='https://hotuni-cpu.github.io/sooho-program-list/pc-helper/astra-review.py';link.download='astra-review.py';link.target='_blank';link.rel='noopener';
            start.after(' ',link);
          }
          start.disabled=false;start.hidden=false;return;
        }
        if(['smart','fast','step','once'].includes(mode)&&!info.guitarWhole)throw Error('전곡 제작을 할 수 있는 새 도우미가 필요합니다.');
        if(direct&&!info.guitarDirect){
          status('직접 제작에는 TAB-2.3 이상 PC 도우미가 필요합니다.','error');
          start.disabled=false;start.hidden=false;return;
        }
        if(!info.guitarFeedback){
          status('새 기타 엔진 설치 대기 · 기존 엔진 검사 중단','wait');await pause(30000);continue;
        }
        const version=info.guitarContextEngine||info.guitarEngine;
        contextReady=!!info.guitarContextEngine;
        if(engine!==version){
          engine=version;observations.clear();seen.clear();
          for(const i of reads.keys())if(!passed.has(i)){
            if(!matches.has(i)){reads.delete(i);tried.delete(i);}
            else if(reads.get(i)>=methods.length)reads.set(i,1);
          }
        }
        const held=tab.bars.map((_,i)=>i).filter(i=>!passed.has(i)&&(matches.size+passed.size===count||!matches.has(i)));
        if(held.length && held.every(i=>reads.get(i)>=methods.length)){
          status(held.map(i=>i+1).join(', ')+'마디 판독 근거 부족 · '+(contextReady?'확대 대조까지 마쳤습니다.':'PC 도우미 업데이트가 필요합니다.')+' 통과 기록 유지 · AI 호출 중단','wait');
          await pause(60000);continue;
        }
      }
      while(alive()){
        round++;
        indicator('running');
        const score=load(bytes),st=score.tracks[0].staves[0];
        if(st.bars.length!==count||score.tracks.length!==1)throw Error('원본과 GP 마디 수가 달라 적용하지 않았습니다.');
        const simplified=guitar&&direct&&info.guitarWhole&&['smart','fast','step','once'].includes(mode);
        const proof=simplified?null:await root.SoohoDrums.renderPartProof(bytes,a);
        if(!alive())break;
        const firstInspection=!initialized;
        if(firstInspection){
          status('저장한 마디와 원본·GP 확인 중');
          if(simplified||!guitar){
            for(let i=0;i<count&&alive();i++){
              originalRows.set(i,row(st.bars[i]));
              try{keys.set(i,await fingerprint(i,null,!source.resuming));}catch(e){if(guitar)throw e;console.warn('학습 마디 식별 보류',e);}
            }
          }else await restore(st,proof);
          if(!alive())break;
          passOff(st.bars);
          initialized=true;
          if(offBars.size)panel?.log('이 파트의 타브가 없는 줄 '+offBars.size+'마디 · 쉬는 마디로 정하고 AI 대조에서 제외');
          if(panel&&(resumedFirst||restored.size)){
            panel.log('저장 기록 복원 · 1차 '+resumedFirst+'마디 · 최종 '+restored.size+'마디 · '+(direct&&info.guitarWhole?'주법을 보존하기 위해 원본 전체를 함께 확인합니다.':'나머지만 검사합니다.'));
            updateProgress();
          }
        }
        if(guitar&&direct&&info.guitarWhole){
            engine=info.guitarWhole+(mode==='step'?' · 단계':mode==='once'?' · 한 번에':' · 마디별 교정');
            try{await ({step:stepReview,once:onceReview}[mode]||wholeReview)(info.guitarWhole,info.session,info.meterRead);}
            catch(e){if(alive()){
              activeIds.length=0;panel.wait(false);
              // 계정·모델·버전·원본 문제가 아니면 멈추지 않고 저장한 곳부터 잇는다. 같은 자리에서 다섯 번이면 멈춘다.
              const at=passed.size+'/'+(retryDraft||[]).filter(Boolean).length+'/'+decided.size+'/'+engineKept.size;
              stuck=at===stuckAt?stuck+1:0;stuckAt=at;
              const blockedBy=/6\.3|모델|구독|크레딧|버전|로그인|권한|용량|한도|좌표|원본|도우미가 필요|마디 수/.test(e.message);
              if(['smart','step','once'].includes(mode)&&(transient(e)||(!blockedBy&&stuck<5))){
                status((transient(e)?'도우미 연결 문제':'오류 · '+String(e.message).slice(0,90))+' · 10초 후 저장한 곳부터 다시 시도'+(stuck?' ('+stuck+'번째)':''),'wait');
                await pause(10000);
                if(alive())break;
                return;
              }
              // Preserve the GP and report non-retryable input or account errors in place.
              if(!alive())return;
              status('검수 중단 · '+e.message+' · 기존 악보 유지','error');
              start.textContent='검수 다시 시도';start.disabled=false;start.hidden=false;
            }}
            return;
        }
        if(firstInspection){
          if(passed.size===count){proofSave();phase='최종 전체 대조';status('저장한 마디 전체 일치','done');d.close('ok');return;}
          if(changed.size){round--;continue;}
        }
        if(guitar){
          for(const i of passed)if(!equal(accepted.get(i),row(st.bars[i]))){
            restored.delete(i);checkpoint(i,0);tried.delete(i);reads.delete(i);
            passed.delete(i);matches.delete(i);pendingHashes.delete(i);
          }
        }
        const finalPass=guitar&&matches.size+passed.size===count;
        const transcribe=direct&&!finalPass;
        phase=finalPass?'최종 전체 대조':transcribe?'AI 원본 직접 판독':'엔진 초안 검사';
        const pending=tab.bars.map((_,i)=>i).filter(i=>!passed.has(i) &&
          (!guitar || (finalPass||!matches.has(i))&&(reads.get(i)||0)<methods.length));
        if(!pending.length && guitar)break;
        const plan=new Map();
        for(const i of pending){
          if(guitar&&!keys.has(i)){
            const key=await fingerprint(i,null);
            if(!alive())break;
            keys.set(i,key);
            const focus=learned.get(key)||studyFocus(key,row(st.bars[i]));
            if(Object.hasOwn(focusNames,focus))lessons.set(i,{focus,events:[],proposed:[]});
          }
          if(guitar&&!lessons.has(i)&&keys.has(i)){
             const focus=learned.get(keys.get(i))||studyFocus(keys.get(i),row(st.bars[i]));
             if(Object.hasOwn(focusNames,focus))lessons.set(i,{focus,events:[],proposed:[]});
           }
           const topic=lessons.get(i)?.focus||'general';
          if(direct){
            const standard=transcribe?[0,2,4]:[1,3,5];
            const more=contextReady?(transcribe?[6,8]:[7,9]):[];
            const order=(transcribe&&resumedFirst||i===count-1&&contextReady&&info.guitarContextEngine!=='TAB-2.4')?
              [...more,...standard]:[...standard,...more];
            const choices=order.filter(m=>!tried.get(i)?.has(m));
            if(!choices.length){reads.set(i,methods.length);continue;}
            plan.set(i,choices[0]);
          }else plan.set(i,guitar?selectMethod(history.stats,topic,tried.get(i)||new Set()):0);
        }
        if(!guitar)pending.sort((a,b)=>plan.get(a)-plan.get(b));
        let reason='';
        batches: for(let k=0;k<pending.length&&alive();){
          const method=plan.get(pending[k]);
          if(method===undefined){k++;continue;}
          const ids=[];
          while(ids.length<(method>=6?1:4)&&k+ids.length<pending.length&&plan.get(pending[k+ids.length])===method)ids.push(pending[k+ids.length]);
          k+=ids.length;
          const feedback=ids.map(i=>{
            const f=lessons.get(i);
            if(!f)return null;
            return method%2?f:{focus:f.focus,events:f.events,proposed:[]};
          });
          const targets=feedback.map((f,j)=>f?(ids[j]+1)+'마디 '+focusNames[f.focus]+(f.events.length?' ('+f.events.slice(0,4).join(',')+'번째)':''):'').filter(Boolean);
          if(!alive())break;
          activeIds.splice(0,activeIds.length,...ids);
          status((guitar?methodName(method)+' · ':'')+ids.map(i=>i+1).join(', ')+'마디 대조'+(targets.length?' · 집중 검사 '+targets.join(' / '):''));
          const images=ids.map(i=>pair(source,i,transcribe?blank:proof[i],styles.get(i)??preferred));
          const draft=ids.map(i=>row(st.bars[i]));
          if(guitar)for(const [j,i] of ids.entries()){
            if(!pendingHashes.has(i))pendingHashes.set(i,await fingerprint(i,draft[j]));
            if(rejected.has(pendingHashes.get(i)))blocked.add(i);
          }
          if(!alive())break;
          const retry=guitar?ids.map(i=>blocked.has(i)?2:seen.has(i)?1:0):null;
          const master=st.bars[ids[0]].masterBar;
          const extra=method>=6?{context:{image:contextImage(source,ids[0],method>=8),
            terminal:ids[0]===count-1,meter:[master.timeSignatureNumerator,master.timeSignatureDenominator]}}:{};
          panel?.wait(true);
          const response=await call({part,images,...(transcribe?{transcribe:true,draft:ids.map(()=>[])}:{draft}),...(retry?{retry,feedback,run,ids:ids.map(i=>i+1),method:method>=6?method-6:method,...extra}:{})},info.session,ctl.signal);
          if(!alive())break;
          panel?.wait(false);
          activeIds.length=0;
          if(guitar&&response.waiting){ids.forEach(i=>reads.set(i,methods.length));panel.log('새 판독 방법을 기다립니다.');updateProgress();continue;}
          if(response.pages?.length!==ids.length)throw Error('검수 응답 누락');
          for(const [j,i] of ids.entries()){
            const r=response.pages[j],style=styles.get(i)??preferred;
            if(guitar){
              if(SoohoAstra.good(r.reviewedBy)&&!r.held){
                panel.log((i+1)+'마디 · '+(r.cached?'이전 AI 응답 재사용':'AI 직접 응답')+
                  (r.sure?(r.transcribed?' · 원본 판독':r.same?' · 일치':' · 불일치'):' · 판단 보류')+
                  (r.reason?' · '+String(r.reason).slice(0,110):''));
              }
              if(!tried.has(i))tried.set(i,new Set());
              tried.get(i).add(method);
              reads.set(i,direct?1:tried.get(i).size);
              if(!r.held&&!r.cached)proofMethod(i,method,2);
               if(!direct&&!r.held&&!r.cached){
                if(!observations.has(i))observations.set(i,[]);
                const topic=feedback[j]?.focus||'general';
                const result=r.sure?(r.same?draft[j]:r.beats):null;
                observations.get(i).push({topic,method,result,id:pendingHashes.get(i)+'.'+topic+'.'+method});
              }
              if(!r.held&&!r.cached&&feedback[j]&&r.focus===feedback[j].focus)used++;
              if(r.held){seen.delete(i);needsReview.add(i);continue;}
            }
            styles.set(i,(style+1)%4);
            if(!guitar&&!r.held&&!r.cached)proofMethod(i,0,2);
            if(transcribe){
              if(!r.transcribed||!r.sure||!Array.isArray(r.beats)||!r.beats.length){
                lessons.set(i,diagnosis(r,draft[j]));
                issue(i,String(r.reason||'원본 판독 근거 부족'),'제작 보류');
                continue;
              }
              const hash=await fingerprint(i,r.beats);
              if(!alive())return;
              if(rejected.has(hash)||failed.get(i)?.has(hash)){
                issue(i,'이전에 확인한 오답과 동일합니다.','제작 보류');continue;
              }
              if(!equal(r.beats,draft[j])){
                const trial=load(bytes),staff=trial.tracks[0].staves[0],expected=staff.bars.map(row);
                if(!replacement(a,staff,i,r.beats)){
                  issue(i,'박자 합계 또는 주법을 안전하게 변환할 수 없습니다.','제작 보류');continue;
                }
                expected[i]=r.beats;
                const out=new a.exporter.Gp7Exporter().export(trial,new a.Settings());
                if(!equal(load(out).tracks[0].staves[0].bars.map(row),expected)){
                  issue(i,'GP로 다시 연 결과와 차이가 있습니다.','제작 보류');continue;
                }
                bytes=out;changed.add(i);
              }
              if(!firstAI.has(i))firstAI.set(i,r.beats);
               pendingHashes.set(i,hash);blocked.delete(i);matches.add(i);
              checkpoint(i,1,method,r.beats);
              issue(i,null,'원본 판독 완료');
              continue;
            }
            if(!blocked.has(i)&&r.same===true&&r.sure===true&&r.beats?.length===0){
              seen.delete(i);
              if(matches.has(i)){
                if(guitar&&!direct&&lessons.has(i)&&r.focus===lessons.get(i).focus){
                  learned.set(keys.get(i),r.focus);
                  for(const hash of failed.get(i)||[])rejected.add(hash);
                  try{
                    localStorage.setItem(memory,JSON.stringify([...rejected].slice(-600)));
                    localStorage.setItem(storeKey,JSON.stringify([...learned].slice(-600)));
                    trained++;
                  }catch(_){}
                }
                if(guitar&&!direct)learn(i,draft[j]);
                 else proofMethod(i,method,0);
                issue(i,null,'두 번 일치');
                passed.add(i);accepted.set(i,draft[j]);votes[style]++;votes[(style+3)%4]++;
                matches.delete(i);checkpoint(i,2,method,draft[j]);
              }else{
                matches.add(i);checkpoint(i,1,method,draft[j]);
              }
              continue;
            }
            const failedFinal=finalPass&&r.sure===true&&r.same===false;
            if(!finalPass)matches.delete(i);
            if(guitar){
              const f=diagnosis(r,draft[j]);
              if(f.focus==='detail'&&lessons.has(i))f.focus=lessons.get(i).focus;
              if(blocked.has(i)&&r.same)f.proposed=[];
              lessons.set(i,f);
              const diff=f.events.map(k=>k+'번째 '+describeEvent(draft[j][k-1])+' → '+describeEvent(f.proposed[k-1]));
              const why=blocked.has(i)&&r.same?'이전 오답과 충돌':String(r.reason||'근거 부족').slice(0,160);
              issue(i,[...diff,why].join('\n'),diff.length?'수정 제안':'판독 보류');
            }
            reason=(i+1)+'마디 '+String(r.reason||'판독 보류').slice(0,70);
            if(failedFinal){
              if(direct){
                if(!failed.has(i))failed.set(i,new Set());
                failed.get(i).add(pendingHashes.get(i));
              }
              restartAll(i);needsReview.add(i);panel.log(lastError);
              if(r.beats?.length&&!equal(r.beats,draft[j]))seen.set(i,r.beats);
              reason=lastError;
              break batches;
            }
            if(r.sure!==true||r.same!==false||!r.beats?.length||equal(r.beats,draft[j])){seen.delete(i);continue;}
            if(!equal(seen.get(i),r.beats)){seen.set(i,r.beats);continue;}
            seen.delete(i);
            blocked.add(i);
            const trial=load(bytes),staff=trial.tracks[0].staves[0],before=staff.bars.map(row);
            if(!replacement(a,staff,i,r.beats))continue;
            const tmp=new a.exporter.Gp7Exporter().export(trial,new a.Settings());
            const test=load(tmp).tracks[0].staves[0].bars;
            if(test.length!==count||!equal(row(test[i]),r.beats)||test.some((bar,n)=>n!==i&&!equal(row(bar),before[n])))continue;
            if(guitar){
              // Re-export, reopen and reject cycles A→B→A before the candidate becomes current.
              const hash=await fingerprint(i,row(test[i]));
              if(!alive())return;
              if(rejected.has(hash)||failed.get(i)?.has(hash)){reason=(i+1)+'마디 이전 오답 재발 방지 · 다른 판독 시도';continue;}
              if(!failed.has(i))failed.set(i,new Set());
              failed.get(i).add(pendingHashes.get(i));
              issue(i,null,'후보 교정 후 재확인');
              lessons.get(i).previous=draft[j];
              lessons.get(i).proposed=[];
              pendingHashes.set(i,hash);
            }
            bytes=tmp;reads.delete(i);tried.delete(i);blocked.delete(i);changed.add(i);
            checkpoint(i,0,method,r.beats);
          }
          proofSave();
          if(panel){
            const ok=ids.filter(i=>finalPass?passed.has(i):matches.has(i));
            const repeats=response.pages.filter(r=>r.held||r.cached).length;
            if(repeats)panel.log('동일한 판독 요청 '+repeats+'건은 새 AI 호출 없이 처리했습니다.');
            for(const i of ids)if(ok.includes(i))needsReview.delete(i);else needsReview.add(i);
            panel.log(ids.map(i=>i+1).join(', ')+'마디 · '+(finalPass?'최종 통과 ':'1차 확인 ')+ok.length+'개'+
              (ids.length>ok.length?' · 재검사 '+(ids.length-ok.length)+'개':''));
            updateProgress();
          }
        }
        if(!alive())break;
        if(passed.size===count){
          if(direct)studyVerified();
          proofSave();
          status('두 차례 일치 · 교정 '+([...changed].map(n=>n+1).join(', ')||'없음'),'done');
          const winner=votes.indexOf(Math.max(...votes));
          try{localStorage.setItem(profile,String(winner));}catch(_){}
          if(guitar){d.close('ok');return;}
          apply.disabled=false;apply.textContent='검수한 '+part+' 적용';return;
        }
        status(guitar&&matches.size+passed.size===count&&!finalPass?'1차 확인 완료 · 최종 대조 준비 중':
          (reason||'다른 판독법 준비 중')+' · 미통과 마디 재판독');
        await pause(guitar && round>5?5000:2000);
      }
      if(alive() && guitar)continue;
      if(d.open)d.close('stop');
      return;
    }catch(e){
      activeIds.length=0;panel?.wait(false);
      if(alive()&&/6\.3|모델|구독|크레딧/.test(e.message)){
        status(e.message,'error');start.disabled=false;start.hidden=false;return;
      }
      if(!alive()){if(d.open)d.close('stop');return;}
      if(guitar&&e.http===409){
        status('PC 도우미가 이전 요청을 처리 중입니다. 3초 후 자동으로 다시 연결합니다.','wait');
        await pause(3000);continue;
      }
      if(guitar && !/원본 좌표 누락|마디 수가 달라|원본 마디 영역/.test(e.message)){
        status('자동 재시도 30초 후 · '+(e.name==='TypeError'?'PC 아스트라 도우미 연결 확인':e.message),'wait');
        await pause(30000);continue;
      }
      status('적용 보류 · '+(e.name==='TypeError'?'PC 아스트라 도우미 연결과 원본 이미지를 확인하세요.':e.message),'error');start.disabled=false;start.hidden=false;return;
    }
  };
  document.body.append(d);d.showModal();
  if(panel&&source.pdfMode){
    const btn=source.pdfMode==='device'?d.querySelector('.device'):d.querySelector('[data-mode='+source.pdfMode+']');
    btn?.click();
  }else if(panel&&source.resuming){
    const prior=source.resuming.mode;
    const route=['fast','smart','step','once'].includes(prior)?prior:source.resuming.direct?'direct':'engine';
    d.querySelector('[data-mode='+route+']').click();
  }
  return finish;
}
root.UploadProof={pdfOnce,askPages,pageImage,pagesGp,saveGP,oldHelper,keep,aiFiles,choosePart,partRun,keepOriginal,wholeGp,offerReview,reviewQuestion,fileIdentity,selectMethod,verify,row,replacement,pair,upperStaff};
})(window);
