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

async function send(file,{models,signal,say,receive,hint,registered}){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['mp4','webm','mkv','m4v','mov'].includes(ext))throw Error('MP4, WebM, MKV, M4V, MOV 영상을 선택하세요.');
  const {key,version,jobs}=await request('open','connect',{},signal);
  if(!file.resume&&version===2&&jobs?.some(j=>j.running?.length))throw Error('이전 PC 도우미가 작업 중입니다. 완료 후 다시 실행하세요.');

  if(!key)throw Error('AI 도우미를 업데이트하세요.');
  const fields=[key,models.join(','),ext,encodeURIComponent(file.name.replace(/\.[^.]+$/,''))];
  if(version>=2)fields.push(encodeURIComponent(hint||''));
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
      const data=await request('result',key,{id,ai,revision:0,finish:true},signal);
      if(data.wait)throw Error('작업 중 · 완료 후 4번을 다시 열어 결과를 확인하세요.');
      const parts=partsOf(data);
      const count=parts.reduce((n,p)=>n+!!p.gp+!!p.pdf,0);
      if(count)await receive(parts,{ai,label:names[ai],folder:data.folder,id,startedAt});
      if(data.pending)throw Error(count+'개 파일 도착 · 나머지는 4번을 다시 열어 확인하세요.');
      states.set(ai,count+'개 파일 저장 완료'+(data.note?' · '+data.note:''));
      update();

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
window.Score4AI={send,discover,lookup};
})();
