/* BS RoFormer SW. 모델이 배운 길이(13.35초)씩 PC에서 나누고 1.3초씩 겹쳐 잇는다. 음원은 이 PC 밖으로 나가지 않는다. */
(()=>{
'use strict';
const N=588800, rate=44100, fade=N/10, step=N-fade;
const order=['bass','drums','other','vocals','guitar','piano'];
const pause=(ms,signal)=>new Promise((ok,no)=>{
  const t=setTimeout(ok,ms);signal.addEventListener('abort',()=>{clearTimeout(t);no(signal.reason);},{once:true});
});
async function block(left,right,at,signal,waiting=()=>{}){
  const input=new Float32Array(N*2);
  input.set(left.subarray(at,at+N));input.set(right.subarray(at,at+N),N);
  let res;
  for(;;){
    res=await fetch('http://127.0.0.1:47863/guitar-stems',{
      method:'POST',headers:{'Content-Type':'application/octet-stream','X-Sooho-Drum':'guitar-v2'},
      credentials:'omit',cache:'no-store',redirect:'error',body:input,
      signal:AbortSignal.any([signal,AbortSignal.timeout(600000)])
    });
    if(res.status!==202)break;
    waiting((await res.json()).wait);   // PC가 모델을 처음 받는 동안
    await pause(2000,signal);
  }
  if(!res.ok)throw Error((await res.json().catch(()=>({}))).error||'새 PC 도우미를 실행해 주세요.');
  const data=new Float32Array(await res.arrayBuffer());
  if(data.length!==12*N||!data.every(Number.isFinite))throw Error('분리 결과를 확인하지 못했습니다.');
  return data;
}
async function split(audio,signal,progress){
  const {left,right}=audio,n=left.length;
  if(!n||n!==right.length||audio.sr!==rate)throw Error('44.1kHz 스테레오 원곡이 필요합니다.');
  const total=1+Math.ceil(Math.max(0,n-N)/step);
  const out=Array.from({length:12},()=>new Float32Array(n));
  const start=performance.now();
  for(let i=0;i<total;i++){
    signal.throwIfAborted();
    const at=i*step;
    progress(i,total,(performance.now()-start)/1000);
    const data=await block(left,right,at,signal,text=>progress(i,total,0,text));
    signal.throwIfAborted();
    const end=Math.min(N,n-at);
    for(let c=0;c<12;c++){
      const dst=out[c],src=data.subarray(c*N,c*N+end);
      const overlap=i?fade:0;
      for(let j=0;j<overlap;j++)dst[at+j]+=(src[j]-dst[at+j])*j/fade;
      dst.set(src.subarray(overlap),at+overlap);
    }
  }
  if(!out[8].some(v=>Math.abs(v)>.0001)&&!out[9].some(v=>Math.abs(v)>.0001))
    throw Error('기타 신호가 너무 작아 기존 음원을 유지했습니다.');
  return Object.fromEntries(order.map((name,i)=>[name,[out[i*2],out[i*2+1]]]));
}
async function open({engine:E,bytes,name,current,existing,select,position}){
  if(document.querySelector('dialog.soohoGuitar'))return;
  const d=document.createElement('dialog');d.className='soohoGuitar';d.dataset.npSkip='';
  d.innerHTML=`<style>
  dialog.soohoGuitar{color:#173a2d;background:white;border:1px solid #acd6a5;border-radius:18px;padding:19px;width:min(460px,88vw);max-height:85dvh;font:14px/1.55 system-ui;word-break:keep-all}
  .soohoGuitar::backdrop{background:#112d2559}
  .soohoGuitar section{display:flex;align-items:center;justify-content:space-between;gap:7px;flex-wrap:wrap;margin:10px 0}
  .soohoGuitar button{flex:1;white-space:nowrap;min-height:39px;height:auto;width:auto;border-radius:10px;padding:8px;background:#fff;border:1px solid #b9cfbd;color:#183929;font-weight:600}
  .soohoGuitar button:disabled{opacity:.42}
  .soohoGuitar .go{background:#d9f99d;border-color:#9cca50}
  .soohoGuitar button[aria-pressed=true]{background:#166534;color:white}
  .soohoGuitar aside{border-radius:12px;background:#f2f9e7;padding:12px}
  .soohoGuitar small{display:block;color:#49634d}
  .soohoGuitar progress{width:100%;accent-color:#65a30d}
  </style><section><strong style="font-size:18px">기타 분리 비교</strong><button style="flex:none" data-id="close">닫기</button></section>
  <small>BS RoFormer SW · 이 PC에서만 처리합니다. 클린기타와 디스토션은 한 채널에 함께 담깁니다.</small>
  <section><label>시작 <input data-id="sec" type="number" min="0" step="1" style="width:68px;padding:6px"> 초</label><button class="go" data-id="test">약 13초 시험 분리</button></section>
  <section><button data-id="song">원곡</button><button data-id="old">기존 기타</button><button data-id="new" disabled>새 기타</button></section>
  <aside><div role="status"></div><progress hidden></progress></aside>
  <section><button class="go" data-id="full">전체 곡 새로 분리</button><button data-id="stop" disabled>중지</button></section>
  <small>전체 곡은 수십 분이 걸릴 수 있습니다. 완료 후 아래에서 사용할 음원을 선택하세요. 악보와 싱크는 유지합니다.</small>
  <section><button data-id="useOld">기존 분리 사용</button><button data-id="useNew" disabled>새 분리 사용</button></section>`;
  const q=id=>d.querySelector('[data-id="'+id+'"]'),note=d.querySelector('[role=status]'),bar=d.querySelector('progress');
  let job,ctx,playing,audio,base,alt,sample,key,closed=false,saving=false;
  const linked=()=>!closed&&current();
  function stop(){if(playing){playing.onended=null;playing.stop();playing=null;}
    for(const id of ['old','new','song'])q(id).setAttribute('aria-pressed','false');}
  function sync(){
    for(const id of ['test','full','sec','useOld','useNew','song','old','new'])q(id).disabled=!!job||!key;
    if(!base)q('old').disabled=q('useOld').disabled=true;
    if(!sample&&!alt)q('new').disabled=true;
    if(!alt)q('useNew').disabled=true;
    q('full').disabled=!!job||!key||!!alt;
    q('stop').disabled=(!job&&!playing)||saving;
    q('close').disabled=saving;
  }
  function close(){if(saving||closed)return;closed=true;window.removeEventListener('sooho-score-ready',validate);job?.abort();stop();ctx?.close();d.close();d.remove();}
  const validate=()=>{if(!current())close();};window.addEventListener('sooho-score-ready',validate);
  d.oncancel=e=>{e.preventDefault();close();};d.onkeydown=e=>e.stopPropagation();
  q('close').onclick=close;q('stop').onclick=()=>{stop();job?.abort();sync();};
  q('sec').oninput=()=>{stop();sample=null;sync();};
  document.body.append(d);d.showModal();sync();
  const offset=()=>Math.max(0,Math.min(Math.floor(+q('sec').value||0)*rate,Math.max(0,audio.left.length-N)));
  async function run(fn){
    if(job||!linked())return;
    stop();job=new AbortController();sync();
    try{await fn(job.signal);}
    catch(e){note.textContent=job.signal.aborted?'중지했습니다. 기존 음원을 유지합니다.':
      e instanceof TypeError?'PC 도우미에 연결하지 못했습니다. 열려 있는 도우미 창을 닫고 이 화면을 새로고침한 뒤 다시 누르세요. 그래도 안 되면 브라우저의 로컬 네트워크 권한을 확인하세요.':e.message;}
    finally{job=null;saving=false;bar.hidden=true;sync();if(!current())close();}
  }
  await run(async signal=>{
    note.textContent='원곡과 저장한 분리 음원 확인 중…';
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    const k='roformer-v2|'+hash;
    alt=await E.get(k);
    base=existing?.key===k?await E.get(existing.originalKey||E.keyOf({name,size:bytes.byteLength})):existing;
    audio=await E.decode(bytes instanceof ArrayBuffer?bytes.slice(0):bytes);signal.throwIfAborted();
    q('sec').max=Math.max(0,Math.floor((audio.left.length-N)/rate));
    q('sec').value=Math.min(+q('sec').max,Math.max(0,Math.floor(position||0)));
    key=k;
    note.textContent=alt?'새 분리 음원이 저장돼 있습니다. 같은 구간을 비교하세요.':'기타가 들리는 곳의 시작 초를 고른 뒤 시험 분리를 누르세요.';
  });
  q('test').onclick=()=>run(async signal=>{
    const at=offset();note.textContent='시험 분리 중 · 첫 실행은 모델을 불러옵니다.';bar.hidden=false;bar.removeAttribute('value');
    const data=await block(audio.left,audio.right,at,signal,text=>{note.textContent=text;});signal.throwIfAborted();
    sample=[data.slice(N*8,N*9),data.slice(N*9,N*10)];
    note.textContent='시험 분리 완료 · 기존 기타와 새 기타를 번갈아 들어보세요.';
  });
  for(const id of ['song','old','new'])q(id).onclick=()=>run(async signal=>{
    ctx??=new AudioContext({sampleRate:rate});await ctx.resume();
    const test=id==='new'&&sample;
    const channels=id==='song'?[audio.left,audio.right]:test||await E.stemFloat((id==='new'?alt:base).key,'guitar');
    signal.throwIfAborted();
    if(!channels)throw Error('기타 채널이 없습니다.');
    const start=test?0:offset(),len=Math.min(N,channels[0].length-start);
    if(len<=0)throw Error('비교 구간을 확인하세요.');
    const buf=ctx.createBuffer(2,len,rate);
    channels.forEach((ch,i)=>buf.copyToChannel(ch.subarray(start,start+len),i));
    playing=ctx.createBufferSource();playing.buffer=buf;playing.connect(ctx.destination);
    playing.onended=()=>{playing=null;q(id).setAttribute('aria-pressed','false');sync();};
    q(id).setAttribute('aria-pressed','true');playing.start();
  });
  q('full').onclick=()=>run(async signal=>{
    bar.hidden=false;
    const data=await split(audio,signal,(i,n,t,text)=>{
      note.textContent=text||('전체 분리 '+(i+1)+' / '+n+(i?' · 남은 시간 약 '+Math.ceil(t*(n-i)/i/60)+'분':' · 처리 속도 계산 중'));
      bar.max=n;bar.value=i;
    });
    if(!linked())return;
    saving=true;sync();bar.value=bar.max;note.textContent='새 분리 음원 저장 중…';
    const meta=await E.save({key,name:name+' · BS RoFormer SW',size:bytes.byteLength,dur:audio.dur,backend:'bs-roformer-sw',overlap:0.25},data);
    alt=await E.updateMeta(meta.key,{originalKey:base?.key||''})||meta;
    sample=null;note.textContent='저장 완료 · 새 분리 사용을 누르면 믹서에 적용됩니다.';
  });
  for(const [id,get] of [['useOld',()=>base],['useNew',()=>alt]])q(id).onclick=()=>{
    if(linked()&&get()){select(get());close();}
  };
}
window.SoohoStemCompare={open,split};
})();
