/* Upload only. No audio, playback state, access keys or full scores are persisted here. Only verified candidate deltas stay local. */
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
function pair(source,index,gp,round){
  const at=source.tab.bars[index]?.at,c=source.canvases[at?.page],m=source.models?.[at?.page];
  if(!c||!Number.isFinite(at.top)||!(at.edge>at.left))throw Error((index+1)+'마디 원본 좌표 누락 · 적용 보류');
  const staff=m?.staves?.find(t=>Math.abs(t.top-at.top)<2);
  const sys=m?.noteBeat?.systems?.filter(t=>t.top<=at.top+2).sort((a,b)=>b.top-a.top)[0];
  const gap=at.gap||staff?.gap||sys?.g||12;
  const guitar=!source.multi && (/기타/.test(source.part)||source.tab.tuning?.length===6);
  const fallback=guitar?upperStaff(c,at,gap):null;
  const upper=fallback??(sys&&at.top-sys.bot<gap*16&&!source.multi?sys.top:at.top);
  const margin=[3,4,2.5,5][round%4];
  const x=Math.max(0,at.left-gap*.45),y=Math.max(0,upper-margin*gap);
  const w=Math.min(c.width,at.edge+gap*.45)-x,h=Math.min(c.height,(staff?.bot||at.top+5*gap)+gap*margin)-y;
  if(!(w>0&&h>0))throw Error('원본 마디 영역 오류');
  const out=document.createElement('canvas');out.width=1500;out.height=540;
  const g=out.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1500,540);
  const put=(img,l,t,width,height,offset)=>{
    const r=Math.min(730/width,530/height);
    g.drawImage(img,l,t,width,height,offset+5,5,width*r,height*r);
  };
  g.filter=['none','contrast(125%)','grayscale(1) contrast(110%)','contrast(145%)'][round%4];
  put(c,x,y,w,h,0);g.filter='none';put(gp,0,0,gp.width,gp.height,750);
  return out.toDataURL('image/jpeg',.94);
}
async function call(body,session,signal){
  const r=await fetch('http://127.0.0.1:47863/'+(session?'score-review':'status'),{
    method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Sooho-Drum':session||'connect'},
    signal:AbortSignal.any([signal,AbortSignal.timeout(session?280000:35000)]),body:JSON.stringify(body)});
  const j=await r.json();
  if(!r.ok||!j.ok||j.model!=='gpt-6.3-astra')throw Error(j.error||'아스트라 답변 확인 실패');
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
async function verify(source){
  const {a,part,tab,current}=source;
  const guitar=/기타/.test(part) || tab.tuning?.length===6;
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
  const sampleCount=()=>Object.values(history.stats).flat(2).reduce((n,v)=>n+v,0);
  function learn(i,confirmed){
    const data=strategyData();
    for(const o of observations.get(i)||[]){
      if(data.ids.includes(o.id))continue;
      const table=data.stats[o.topic]??=Array.from({length:6},()=>[0,0]);
      table[o.method][equal(o.result,confirmed)?0:1]++;
      data.ids.push(o.id);
    }
    data.ids=data.ids.slice(-3000);
    try{localStorage.setItem('sooho.guitar.strategies.v1',JSON.stringify(data));history=data;}catch(_){}
    observations.delete(i);showLearning();
  }
  const blank=document.createElement('canvas');
  async function fingerprint(i,draft){
    // A neighbour's spacing can change after export. Key only this crop and its proposed events.
    const data=pair(source,i,blank,0)+JSON.stringify([tab.timeSig,tab.tuning,draft]);
    const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
    return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('');
  }
  const pause=ms=>new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);ctl.signal.removeEventListener('abort',done);resolve();};
    timer=setTimeout(done,ms);ctl.signal.addEventListener('abort',done,{once:true});
    if(ctl.signal.aborted)done();
  });
  const d=document.createElement('dialog'),ctl=new AbortController();
  d.style.cssText='width:min(530px,85vw);border:1px solid #92b5a3;border-radius:16px;padding:20px';
  d.innerHTML='<b></b><p role="status"></p><small>시작하면 원본과 GP의 마디 이미지 및 음표 정보를 PC 아스트라를 통해 OpenAI에 전송합니다. 중지 또는 전체 일치까지 구독 사용량이 소모됩니다. 기존 악보는 적용 전까지 유지됩니다.</small><p><button>중지</button> <button>AI 반복 검수 시작</button> <button disabled>검수 후 적용</button></p>';
  d.querySelector('b').textContent=part+' 원본 ↔ GP 반복 검수';
  const [stop,start,apply]=d.querySelectorAll('button'),label=d.querySelector('p');
  for(const b of [stop,start,apply])b.style.cssText='padding:10px;border:1px solid #89ad9a;border-radius:8px';
  if(guitar){
    apply.hidden=true;
    start.textContent='기타 AI 검수 시작';
    d.querySelector('small').append(' 1차 검사 후 전체를 최종 대조합니다. 최종 불일치 시 교정과 학습은 보존하고 1마디부터 다시 검사합니다. 새 판독 방법이 없으면 엔진 업데이트를 기다립니다. 이 기기에 식별값과 검증된 검사 항목, 방법별 성공·실패 통계를 저장해 다음 곡의 검사 순서에 반영합니다.');
  }
  const mode=document.createElement('select'),modeHelp=document.createElement('div');
  let direct=false;
  const originalRows=new Map(),studyKey='sooho.guitar.study.v1';
  function study(){
    try{
      const rows=JSON.parse(localStorage.getItem(studyKey)||'[]');
      return new Map(rows.filter(([id,f])=>/^[a-f0-9]{64}[01]{6}$/.test(id)&&
        (f==='same'||Object.hasOwn(focusNames,f))));
    }catch(_){return new Map();}
  }
  const examples=study();
  // Only coarse notation features, never the actual pitches or their sequence.
  function shape(rows){
    return [rows.length>4,rows.some(b=>b[1]||b[2]),rows.some(b=>!b[3].length),
      rows.some(b=>b[3].length>1),rows.some(b=>b[3].some(n=>n[2])),
      rows.some(b=>b[3].some(n=>n[1]>=10))].map(Number).join('');
  }
  const groups=new Map();
  for(const [key,topic] of examples){
    const group=key.slice(64);
    if(!groups.has(group))groups.set(group,{});
    const totals=groups.get(group);
    totals[topic]=(totals[topic]||0)+1;
  }
  function studyFocus(key,rows){
    const group=shape(rows),known=examples.get(key+group);
    if(known)return known;
    const totals=groups.get(group)||{},best=Object.entries(totals).sort((a,b)=>b[1]-a[1])[0];
    return best&&best[1]>=3&&best[1]*2>Object.values(totals).reduce((a,b)=>a+b,0)?best[0]:null;
  }
  function studyVerified(){
    // Compare the independent engine baseline only after the complete GP passes.
    const results=study();
    for(const [i,before] of originalRows){
      const after=accepted.get(i);
      if(!after||!keys.has(i))continue;
      const focus=equal(before,after)?'same':diagnosis({same:false,sure:true,beats:after},before).focus;
      results.set(keys.get(i)+shape(before),focus);
    }
    try{localStorage.setItem(studyKey,JSON.stringify([...results].slice(-2400)));}catch(_){saveError=true;}
  }
  if(guitar){
    const box=document.createElement('div'),caption=document.createElement('label');
    box.style.cssText='margin:12px 0;padding:12px;background:#f2fce6;border:1px solid #c1dfa1;border-radius:10px;color:#213b20';
    caption.textContent='기타 GP 제작 방식';
    mode.style.cssText='display:block;width:100%;font:inherit;font-weight:bold;margin:6px 0;padding:8px;border:1px solid #8bb571;border-radius:7px;background:white;color:#193619';
    mode.add(new Option('기존 엔진으로 제작 · AI 교정 및 학습','engine'));
    mode.add(new Option('AI 직접 제작 · 완성 후 별도 학습','direct'));
    modeHelp.style.cssText='font-size:13px;line-height:1.55';
    mode.onchange=()=>{
      direct=mode.value==='direct';
      modeHelp.textContent=(direct?'AI가 원본에서 음표를 읽어 GP를 만듭니다. 최종 통과 후 기존 엔진의 초안과 비교해 오류 유형을 학습합니다.':
        '기존 엔진이 만든 GP를 AI가 교정합니다. 누적된 판독 성적과 이전 오류를 다음 검사에 반영합니다.')+
        ' · 직접 제작 학습 기록 '+examples.size+'개';
      start.textContent=direct?'AI 직접 제작 시작':'기타 AI 검수 시작';
    };
    caption.append(mode);box.append(caption,modeHelp);d.insertBefore(box,label);mode.onchange();
  }
  const resume=document.createElement('input');
  resume.type='checkbox';resume.checked=true;
  if(guitar){
    const option=document.createElement('label');
    option.style.cssText='display:block;margin:10px 0;color:#254328';
    option.append(resume,' 저장한 마디부터 이어서 검사');
    d.insertBefore(option,d.querySelector('small'));
    d.querySelector('small').append(' 마디별 확인 횟수와 교정된 음표만 이 브라우저에 자동 저장합니다. 이어서 검사를 끄면 처음부터 재확인합니다.');
  }
  const report=document.createElement('details'),head=document.createElement('summary'),items=new Map();
  if(guitar){
    head.textContent='AI 지적 사항 · 아직 없음';
    report.style.cssText='margin:8px 0;font-size:13px;color:#254328';
    report.append(head);
    d.insertBefore(report,d.querySelector('small'));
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
  const progressKey='sooho.guitar.progress.v1',base=new Map(),restored=new Set();
  let initialized=false,saveError=false,restarts=0,phase='1차 검사',lastError='';
  function restartAll(i){
    restarts++;
    lastError=(i+1)+'마디 최종 불일치 · 1마디부터 전체 재검사';
    phase='1차 검사';
    passed.clear();restored.clear();accepted.clear();matches.clear();seen.clear();
    observations.clear();votes.fill(0);
    try{
      const records=checkpoints();
      for(const key of base.values()){
        const rec=records.get(key);
        if(rec?.patch)records.set(key,{...rec,n:0});
        else records.delete(key);
      }
      localStorage.setItem(progressKey,JSON.stringify([...records]));
    }catch(_){saveError=true;}
  }
  function checkpoints(){
    const records=JSON.parse(localStorage.getItem(progressKey)||'[]');
    return new Map(records);
  }
  function checkpoint(i,n,method,draft){
    if(!guitar||!base.has(i))return;
    try{
      const records=checkpoints(),key=base.get(i);
      records.delete(key);
      if(n||changed.has(i))records.set(key,{n,method,hash:pendingHashes.get(i),patch:changed.has(i)?draft:null});
      localStorage.setItem(progressKey,JSON.stringify([...records].slice(-2400)));
    }catch(_){saveError=true;}
  }
  async function restore(st,proof){
    let records=new Map();
    try{records=checkpoints();}catch(_){saveError=true;}
    const before=st.bars.map(row),expected=before.slice(),valid=[];
    const trial=load(bytes),staff=trial.tracks[0].staves[0];
    for(let i=0;i<count&&alive();i++){
      const bar=st.bars[i].masterBar;
      if(direct){
        originalRows.set(i,before[i]);
        keys.set(i,await fingerprint(i,null));
      }
      const id=await fingerprint(i,[...(direct?['direct']:[]),part,i,count,bar.timeSignatureNumerator,bar.timeSignatureDenominator,
        st.stringTuning?.tunings,before[i],proof[i].toDataURL()]);
      base.set(i,id);
      const rec=records.get(id);
      if(!resume.checked){records.delete(id);continue;}
      if(![0,1,2].includes(rec?.n)||!Number.isInteger(rec.method)||!methods[rec.method])continue;
      const candidate=rec.patch||before[i];
      if(rejected.has(rec.hash)||await fingerprint(i,candidate)!==rec.hash)continue;
      if(rec.patch&&!replacement(a,staff,i,candidate))continue;
      expected[i]=candidate;
      valid.push([i,rec]);
    }
    if(!alive())return;
    if(!resume.checked)try{localStorage.setItem(progressKey,JSON.stringify([...records]));}catch(_){saveError=true;}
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
        matches.add(i);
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
    if(!d.open||start.dataset.proofState===state)return;
    start.dataset.proofState=state;
    start.setAttribute('aria-busy',String(state==='running'||state==='connect'));
    start.textContent=({running:guitar?'기타 AI 검수 중':'AI 반복 검수 중',connect:'연결 중',wait:'검수 대기',done:'검수 완료',error:'다시 연결'})[state];
  }
  function status(t,state='running'){
    if(state!=='idle')indicator(state);
    label.textContent=(engine?engine+' · ':'')+round+'차 · '+passed.size+'/'+count+'마디 일치 · '+t;
    if(guitar&&initialized){
      const first=passed.size+matches.size;
      label.textContent=engine+' · '+phase+' · 1차 '+first+'/'+count+' · 최종 '+passed.size+'/'+count+
        ' · 이전 최종 통과 '+restored.size+' · 이번 통과 '+(passed.size-restored.size)+
        (saveError?' · 저장 오류! 창을 닫지 마세요':' · 자동 저장 '+first+'마디')+
        (restarts?' · 전체 재시작 '+restarts+'회 ('+lastError+')':'')+' · '+t+
        ' · 피드백 반영 '+used+'회 · 학습 저장 '+trained+'마디';
    }
    source.onStatus?.(label.textContent,state);
  }
  status('미통과 마디만 다시 판독합니다.','idle');
  const watch=setInterval(()=>{if(!current()&&d.open)stop.click();},500);
  const finish=new Promise(resolve=>{d.onclose=()=>{clearInterval(watch);clearTimeout(timer);ctl.abort();d.remove();resolve(d.returnValue==='ok'&&current()&&passed.size===count?bytes:null);};});
  stop.onclick=()=>{indicator('wait');ctl.abort();d.close('stop');};
  d.oncancel=e=>{e.preventDefault();stop.click();};
  apply.onclick=()=>{if(alive()&&passed.size===count)d.close('ok');};
  start.onclick=async()=>{
    const rect=start.getBoundingClientRect();
    Object.assign(start.style,{boxSizing:'border-box',width:rect.width+'px',height:rect.height+'px',whiteSpace:'nowrap'});
    start.disabled=true;resume.disabled=true;mode.disabled=true;
    if(!count){status('원본 마디가 없습니다. 적용 보류','wait');return;}
    while(alive())try{
      if(!engine)status('PC 아스트라 연결 중','connect');
      const info=await call({},null,ctl.signal);
      if(!info.session||!info.uploadProof)throw Error('새 PC 도우미를 실행해 주세요.');
      if(guitar){
        if(direct&&!info.guitarDirect){
          status('직접 제작에는 TAB-2.3 이상 PC 도우미가 필요합니다.','error');
          start.disabled=false;mode.disabled=false;resume.disabled=false;return;
        }
        if(!info.guitarFeedback){
          status('새 기타 엔진 설치 대기 · 기존 엔진 검사 중단','wait');await pause(30000);continue;
        }
        if(engine!==info.guitarEngine){
          engine=info.guitarEngine;reads.clear();tried.clear();observations.clear();matches.clear();seen.clear();
        }
        const held=tab.bars.map((_,i)=>i).filter(i=>!passed.has(i)&&(matches.size+passed.size===count||!matches.has(i)));
        if(held.length && held.every(i=>reads.get(i)>=methods.length)){
          status('엔진 업데이트 대기 · AI 호출 중단 · 미통과 '+held.map(i=>i+1).join(', ')+'마디','wait');
          await pause(60000);continue;
        }
      }
      while(alive()){
        round++;
        indicator('running');
        const score=load(bytes),st=score.tracks[0].staves[0];
        if(st.bars.length!==count||score.tracks.length!==1)throw Error('원본과 GP 마디 수가 달라 적용하지 않았습니다.');
        const proof=await root.SoohoDrums.renderPartProof(bytes,a);
        if(!alive())break;
        if(guitar&&!initialized){
          status('저장한 마디와 원본·GP 확인 중');
          await restore(st,proof);
          if(!alive())break;
          initialized=true;
          if(passed.size===count){phase='최종 전체 대조';status('저장한 마디 전체 일치','done');d.close('ok');return;}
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
          const topic=lessons.get(i)?.focus||'general';
          if(direct){
            const choices=(transcribe?[0,2,4]:[1,3,5]).filter(m=>!tried.get(i)?.has(m));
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
          while(ids.length<4&&k+ids.length<pending.length&&plan.get(pending[k+ids.length])===method)ids.push(pending[k+ids.length]);
          k+=ids.length;
          const feedback=ids.map(i=>{
            const f=lessons.get(i);
            if(!f)return null;
            return method%2?f:{focus:f.focus,events:f.events,proposed:[]};
          });
          const targets=feedback.map((f,j)=>f?(ids[j]+1)+'마디 '+focusNames[f.focus]+(f.events.length?' ('+f.events.slice(0,4).join(',')+'번째)':''):'').filter(Boolean);
          if(!alive())break;
          status((guitar?methods[method]+' · ':'')+ids.map(i=>i+1).join(', ')+'마디 대조'+(targets.length?' · 집중 검사 '+targets.join(' / '):'')+' · 후보 교정 '+changed.size+'마디'+(blocked.size?' · 교정 보류 '+[...blocked].slice(0,8).map(n=>n+1).join(', '):''));
          const images=ids.map(i=>pair(source,i,transcribe?blank:proof[i],styles.get(i)??preferred));
          const draft=ids.map(i=>row(st.bars[i]));
          if(guitar)for(const [j,i] of ids.entries()){
            if(!pendingHashes.has(i))pendingHashes.set(i,await fingerprint(i,draft[j]));
            if(rejected.has(pendingHashes.get(i)))blocked.add(i);
          }
          if(!alive())break;
          const retry=guitar?ids.map(i=>blocked.has(i)?2:seen.has(i)?1:0):null;
          const response=await call({part,images,...(transcribe?{transcribe:true,draft:ids.map(()=>[])}:{draft}),...(retry?{retry,feedback,run,ids:ids.map(i=>i+1),method}:{})},info.session,ctl.signal);
          if(!alive())break;
          if(guitar&&response.waiting){ids.forEach(i=>reads.set(i,methods.length));continue;}
          if(response.pages?.length!==ids.length)throw Error('검수 응답 누락');
          for(const [j,i] of ids.entries()){
            const r=response.pages[j],style=styles.get(i)??preferred;
            if(guitar){
              if(!tried.has(i))tried.set(i,new Set());
              tried.get(i).add(method);
              reads.set(i,tried.get(i).size);
              if(!direct&&!r.held&&!r.cached){
                if(!observations.has(i))observations.set(i,[]);
                const topic=feedback[j]?.focus||'general';
                const result=r.sure?(r.same?draft[j]:r.beats):null;
                observations.get(i).push({topic,method,result,id:pendingHashes.get(i)+'.'+topic+'.'+method});
              }
              if(!r.held&&!r.cached&&feedback[j]&&r.focus===feedback[j].focus)used++;
              if(r.held){seen.delete(i);continue;}
            }
            styles.set(i,(style+1)%4);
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
              restartAll(i);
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
        }
        if(!alive())break;
        if(passed.size===count){
          if(direct)studyVerified();
          status('두 차례 일치 · 교정 '+([...changed].map(n=>n+1).join(', ')||'없음'),'done');
          const winner=votes.indexOf(Math.max(...votes));
          try{localStorage.setItem(profile,String(winner));}catch(_){}
          if(guitar){d.close('ok');return;}
          apply.disabled=false;apply.textContent='검수한 '+part+' 적용';return;
        }
        status((reason||'다른 배율로 교차 검사')+' · 미통과 마디 재판독');
        await pause(guitar && round>5?5000:2000);
      }
      if(alive() && guitar)continue;
      if(d.open)d.close('stop');
      return;
    }catch(e){
      if(!alive()){if(d.open)d.close('stop');return;}
      if(guitar && !/원본 좌표 누락|마디 수가 달라|원본 마디 영역/.test(e.message)){
        status('자동 재시도 30초 후 · '+(e.name==='TypeError'?'PC 아스트라 도우미 연결 확인':e.message),'wait');
        await pause(30000);continue;
      }
      status('적용 보류 · '+(e.name==='TypeError'?'PC 아스트라 도우미 연결과 원본 이미지를 확인하세요.':e.message),'error');start.disabled=false;return;
    }
  };
  document.body.append(d);d.showModal();return finish;
}
root.UploadProof={selectMethod,verify,row,replacement,pair,upperStaff};
})(window);
