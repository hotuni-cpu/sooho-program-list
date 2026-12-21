/* Upload only. No audio, playback state, access keys or user scores are persisted here. */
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
    d.querySelector('small').append(' 모든 마디가 두 번 일치하면 자동으로 진행합니다. 새 판독 방법이 없으면 엔진 업데이트를 기다립니다. 불일치한 조합은 이 기기에 식별값만 기억합니다.');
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
  const reads=new Map(),methods=['원본 독립 판독','줄별 GP 대조','리듬 우선 판독','선과 프렛 분리'];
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
    start.disabled=true;
    if(!count){status('원본 마디가 없습니다. 적용 보류','wait');return;}
    while(alive())try{
      if(!engine)status('PC 아스트라 연결 중','connect');
      const info=await call({},null,ctl.signal);
      if(!info.session||!info.uploadProof)throw Error('새 PC 도우미를 실행해 주세요.');
      if(guitar){
        if(!info.guitarEngine){
          status('새 기타 엔진 설치 대기 · 기존 엔진 검사 중단','wait');await pause(30000);continue;
        }
        if(engine!==info.guitarEngine){
          engine=info.guitarEngine;reads.clear();matches.clear();seen.clear();
        }
        const held=tab.bars.map((_,i)=>i).filter(i=>!passed.has(i));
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
        if(guitar){
          for(const i of passed)if(!equal(accepted.get(i),row(st.bars[i]))){
            passed.delete(i);matches.delete(i);pendingHashes.delete(i);
          }
        }
        const pending=tab.bars.map((_,i)=>i).filter(i=>!passed.has(i) && (!guitar || (reads.get(i)||0)<methods.length));
        if(!pending.length && guitar)break;
        pending.sort((a,b)=>(reads.get(a)||0)-(reads.get(b)||0));
        let reason='';
        for(let k=0;k<pending.length&&alive();){
          const method=reads.get(pending[k])||0;
          const ids=pending.slice(k,k+4).filter(i=>(reads.get(i)||0)===method);
          k+=ids.length;
          status((guitar?methods[method]+' · ':'')+ids.map(i=>i+1).join(', ')+'마디 대조 · 후보 교정 '+changed.size+'마디'+(blocked.size?' · 교정 보류 '+[...blocked].slice(0,8).map(n=>n+1).join(', '):''));
          const images=ids.map(i=>pair(source,i,proof[i],styles.get(i)??preferred));
          const draft=ids.map(i=>row(st.bars[i]));
          if(guitar)for(const [j,i] of ids.entries()){
            if(!pendingHashes.has(i))pendingHashes.set(i,await fingerprint(i,draft[j]));
            if(rejected.has(pendingHashes.get(i)))blocked.add(i);
          }
          if(!alive())break;
          const retry=guitar?ids.map(i=>blocked.has(i)?2:seen.has(i)?1:0):null;
          const response=await call({part,images,draft,...(retry?{retry,ids:ids.map(i=>i+1),method}:{})},info.session,ctl.signal);
          if(!alive())break;
          if(guitar&&response.waiting){ids.forEach(i=>reads.set(i,methods.length));continue;}
          if(response.pages?.length!==ids.length)throw Error('검수 응답 누락');
          for(const [j,i] of ids.entries()){
            const r=response.pages[j],style=styles.get(i)??preferred;
            if(guitar){
              reads.set(i,method+1);
              if(r.held){seen.delete(i);matches.delete(i);continue;}
            }
            styles.set(i,(style+1)%4);
            if(!blocked.has(i)&&r.same===true&&r.sure===true&&r.beats?.length===0){
              seen.delete(i);
              if(matches.has(i)){passed.add(i);accepted.set(i,draft[j]);votes[style]++;votes[(style+3)%4]++;}else matches.add(i);
              continue;
            }
            matches.delete(i);
            reason=(i+1)+'마디 '+String(r.reason||'판독 보류').slice(0,70);
            if(r.sure!==true||r.same!==false||!r.beats?.length||equal(r.beats,draft[j])){seen.delete(i);continue;}
            if(!equal(seen.get(i),r.beats)){seen.set(i,r.beats);continue;}
            seen.delete(i);
            blocked.add(i);
            if(guitar){
              rejected.add(pendingHashes.get(i));
              try{localStorage.setItem(memory,JSON.stringify([...rejected].slice(-600)));}catch(_){}
            }
            const trial=load(bytes),staff=trial.tracks[0].staves[0],before=staff.bars.map(row);
            if(!replacement(a,staff,i,r.beats))continue;
            const tmp=new a.exporter.Gp7Exporter().export(trial,new a.Settings());
            const test=load(tmp).tracks[0].staves[0].bars;
            if(test.length!==count||!equal(row(test[i]),r.beats)||test.some((bar,n)=>n!==i&&!equal(row(bar),before[n])))continue;
            if(guitar){
              // Re-export, reopen and reject cycles A→B→A before the candidate becomes current.
              const hash=await fingerprint(i,row(test[i]));
              if(!alive())return;
              if(rejected.has(hash)){reason=(i+1)+'마디 이전 오답 재발 방지 · 다른 판독 시도';continue;}
              pendingHashes.set(i,hash);
            }
            bytes=tmp;reads.delete(i);blocked.delete(i);changed.add(i);
          }
        }
        if(!alive())break;
        if(passed.size===count){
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
root.UploadProof={verify,row,replacement,pair,upperStaff};
})(window);
