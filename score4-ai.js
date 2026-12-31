// Original file stays on this PC. No relay, screenshots or fallback model.
(function(){
'use strict';
const base='http://127.0.0.1:47863/score4-';
async function request(path,key,body,signal){
  let r;
  try{
    r=await fetch(base+path,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal,
      headers:{'X-Sooho-Drum':key,'Content-Type':body instanceof Blob?'application/octet-stream':'application/json'},
      body:body instanceof Blob?body:JSON.stringify(body)});
  }catch(e){
    if(signal.aborted)throw e;
    throw Object.assign(Error('이 PC의 AI 도우미에 연결할 수 없습니다. 도우미 실행과 로컬 네트워크 권한을 확인하세요.'),{offline:true});
  }
  const data=await r.json().catch(()=>({}));
  if(!r.ok||data.error)throw Object.assign(Error(data.error||'4번을 지원하는 PC AI 도우미가 필요합니다.'),{status:r.status});
  return data;
}
const decode=(s,type)=>new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],{type});

function pause(ms,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal.addEventListener('abort',cancel,{once:true});
  });
}
async function send(file,{outputs=['pdf','gp'],models,signal,say,receive,hint,registered}){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['mp4','webm','mkv','m4v','mov'].includes(ext))throw Error('MP4, WebM, MKV, M4V, MOV 영상을 선택하세요.');
  const {key,version,jobs}=await request('open','connect',{},signal);
  signal.throwIfAborted();
  if(!file.resume&&version===2&&jobs?.some(j=>j.running?.length))throw Error('이전 PC 도우미가 작업 중입니다. 완료 후 다시 실행하세요.');

  if(!key)throw Error('AI 도우미를 업데이트하세요.');
  const fields=[key,models.join(','),ext,encodeURIComponent(file.name.replace(/\.[^.]+$/,''))];
  if(version>=2)fields.push(encodeURIComponent(hint||''));
  if(!file.resume&&outputs.length===1){
    if(!(version>=4))throw Error('한 가지 형식만 받으려면 PC AI 도우미를 업데이트해 주세요.');
    fields.push(outputs[0]);
  }
  let id=file.resume?file.id:null;
  if(!id){
    const result=await request('run',fields.join(':'),file,signal);
    id=result.id;
    if(!id)throw Error('영상 작업을 시작하지 못했습니다.');
  }

  const startedAt=file.resume?file.startedAt:Date.now();
  await registered?.(id);
  const names={astra:'아스트라 6.3',claude:'클로드 오푸스 5.6'};
  const states=new Map(models.map(m=>[m,'응답 대기 중']));
  const update=()=>say([...states].map(([m,s])=>names[m]+' · '+s).join(' / '));
  update();
  const results=await Promise.allSettled(models.map(async ai=>{
    try{
      let revision=0,token=key,retries=0,count=0;
      for(;;){
        signal.throwIfAborted();
        let data;
        try{
          const limit=AbortSignal.any([signal,AbortSignal.timeout(45000)]);
          if(!token)token=(await request('open','connect',{},limit)).key;
          data=await request('result',token,{id,ai,revision},limit);
          if(!data.wait&&!Array.isArray(data.parts))throw new TypeError('결과 응답이 비어 있습니다.');
          retries=0;
        }catch(e){
          signal.throwIfAborted();
          if(!(e.offline||e.status===403||[502,503,504].includes(e.status)||['TimeoutError','TypeError'].includes(e.name)))throw e;
          token=null;
          states.set(ai,'연결 재시도 중 · '+(++retries)+'회');update();
          await pause(Math.min(30000,3000*retries),signal);
          continue;
        }
        if(!data.wait){
          const parts=partsOf(data);
          const total=parts.reduce((n,p)=>n+!!p.gp+!!p.pdf,0);
          if(total&&(total!==count||data.revision>revision))await receive(parts,{ai,label:names[ai],folder:data.folder,id,startedAt});
          count=Math.max(count,total);
          revision=data.revision??count;
          if(!data.pending){
            if(!count)throw Error(data.note||'완료된 작업에 악보 파일이 없습니다.');
            states.set(ai,count+'개 파일 저장 완료'+(data.note?' · '+data.note:''));update();
            break;
          }
        }
        states.set(ai,(count?count+'개 저장 · 추가 결과 대기':data.queued?'순서 대기 중':'PC 도우미 연결됨 · AI 파일 대기')+' · '+new Date().toLocaleTimeString('ko-KR')+' 확인');update();
        await pause(5000,signal);
      }
    }catch(e){states.set(ai,e.message);update();throw e;}
  }));
  signal.throwIfAborted();
  if(results.some(r=>r.status==='rejected'))throw Error([...states].map(([m,s])=>names[m]+' · '+s).join(' / '));
}
async function discover(){
  const {jobs=[]}=await request('open','connect',{},AbortSignal.timeout(7000));
  const rows=await CoverFiles.recent();
  const pending=[];
  for(const job of jobs){
    const models=job.models.filter(ai=>{
      const count=rows.filter(i=>i.request===job.id&&i.ai===ai).reduce((n,i)=>n+!!i.gp+!!i.pdf,0);
      return job.running.includes(ai)||count<job.counts[ai];
    });
    if(models.length)pending.push({...job,models,resume:true});
  }
  return pending;
}
const partsOf=data=>data.parts.map(p=>({part:p.part,title:p.title,gpAt:p.gpAt,pdfAt:p.pdfAt,
          gp:p.gp?decode(p.gp,'application/octet-stream'):null,pdf:p.pdf?decode(p.pdf,'application/pdf'):null}));
async function lookup(video,signal){
  const {jobs=[],key}=await request('open','connect',{},signal);
  const matches=jobs.filter(j=>j.name.replace(/\.[^.]+$/,'').endsWith('['+video+']'));
  return {matches,async read(job,ai){
    const data=await request('result',key,{id:job.id,ai,revision:0},signal);
    return {parts:data.parts?partsOf(data):[],folder:data.folder};
  }};
}
async function snapshots(id){
  const signal=AbortSignal.timeout(45000);
  const {key,version}=await request('open','connect',{},signal);
  if(!(version>=5))throw Object.assign(Error('PC 도우미 v5 연결 대기 중 · 연결되면 사진을 다시 불러옵니다.'),{retrySnapshots:true});
  const {frames}=await request('result',key,{id,snapshots:true},signal);
  if(!frames?.length)throw Error('원본 영상에서 장면을 찾지 못했습니다.');
  return frames;
}
async function openVideo(id){
  const signal=AbortSignal.timeout(12000);
  const {key,version}=await request('open','connect',{},signal);
  if(!(version>=6))throw Error('동영상 보기는 PC 도우미 v6부터 지원합니다.');
  const result=await request('result',key,{id,openVideo:true},signal);
  if(!result.opened)throw Error('원본 영상을 열지 못했습니다.');
}
window.Score4AI={send,discover,lookup,snapshots,openVideo};
})();
