// Private R2 object. No public model filename, device access or client-supplied storage path.
const path = 'owner-room/v1/messages';
const scorePath = 'owner-room/v1/scores';
async function scoreboard(store) {
  const old = await store.get(scorePath);
  const board = old ? await old.json() : {scores:{claude:0,gpt:0},recent:[]};
  return {old,board};
}
async function changeScore(store,{who,delta,id},reply) {
  if(!['claude','gpt'].includes(who)||![1,-1].includes(delta)||
     typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return reply({},400);
  for(let retry=0;retry<4;retry++){
    const {old,board}=await scoreboard(store);
    const prior=board.recent.find(item=>item.id===id);
    if(prior)return prior.who===who&&prior.delta===delta?reply({scores:board.scores}):reply({},409);
    board.scores[who]+=delta;
    board.recent=[{id,who,delta},...board.recent.slice(0,255)];
    const saved=await store.put(scorePath,JSON.stringify(board),{
      onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}
    });
    if(saved)return reply({scores:board.scores});
  }
  return reply({},409);
}
const voicePrefix='owner-room/v1/voice/';
async function voiceRoom(store,body,reply){
  if(body.action==='voice-list'){
    const result=await store.list({prefix:voicePrefix,limit:500,include:['customMetadata'],
      ...(typeof body.cursor==='string'&&body.cursor?{cursor:body.cursor}:{})});
    return reply({rooms:result.objects.map(o=>({id:o.key.slice(voicePrefix.length),
      at:Number(o.customMetadata?.at)||Date.parse(o.uploaded),count:Number(o.customMetadata?.count)||0,
      title:decodeURIComponent(o.customMetadata?.title||'')})),cursor:result.truncated?result.cursor:null});
  }
  const {id,action}=body;
  if(typeof id!=='string'||!/^voice-[a-f0-9]{10}$/.test(id))return reply({},400);
  const key=voicePrefix+id;
  const old=await store.get(key);
  const lines=old?await old.json():[];
  if(action==='voice-read')return old?reply({id,lines}):reply({},404);
  const {offset,rows,at}=body;
  if(action!=='voice-append'||!Number.isSafeInteger(offset)||offset<0||
     !Array.isArray(rows)||!rows.length||rows.length>40||!Number.isSafeInteger(at)||at<1)return reply({},400);
  if(offset>lines.length)return reply({},409);
  const previous=lines.length;
  for(let i=0;i<rows.length;i++){
    const {who,text}=rows[i]||{};
    if(!['user','gpt','claude'].includes(who)||typeof text!=='string'||!text.trim()||text.length>20000||
       (offset+i===0&&who!=='user'))return reply({},400);
    const prior=lines[offset+i];
    if(prior){
      if(prior.who!==who||prior.text!==text)return reply({},409);
    }else lines.push({who,text});
  }
  if(lines.length===previous)return reply({count:previous});
  const json=JSON.stringify(lines);
  if(new TextEncoder().encode(json).length>4*1024*1024)return reply({},413);
  const saved=await store.put(key,json,{
    onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'},
    customMetadata:{count:String(lines.length),at:String(at),
      title:encodeURIComponent(Array.from(lines[0].text.replace(/\s+/g,' ')).slice(0,44).join(''))}
  });
  return saved?reply({count:lines.length}):reply({},409);
}
// One administrator-only mobile request at a time. The PC claims it atomically;
// a disconnected PC is never retried automatically (it might already have called an AI).
const voiceJobKey='owner-room/v1/voice-mobile-queue';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const pendingJob=j=>j&&['waiting','claimed'].includes(j.state)&&j.expires>Date.now();
const jobState=j=>pendingJob(j)?j.state:j.state==='waiting'?'expired':j.state==='claimed'?'uncertain':j.state;
const publicJob=j=>j?{id:j.id,room:j.room,state:jobState(j),resultRoom:j.resultRoom||'',problem:j.problem||''}:null;
async function voiceJobs(store,body,reply){
  const {action,id,claim}=body;
  const isClaim=action==='voice-job-claim';
  if(isClaim?!uuid.test(claim||''):!uuid.test(id||''))return reply({},400);
  let digest='';
  if(action==='voice-job-send'){
    const {room,text,confirmed}=body;
    if(typeof room!=='string'||(room&&!/^voice-[a-f0-9]{10}$/.test(room))||
      typeof text!=='string'||!text.trim()||text.length>20000||confirmed!==true)return reply({},400);
    if(room&&!await store.get(voicePrefix+room))return reply({},404);
    digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
  }
  for(let attempt=0;attempt<5;attempt++){
    const old=await store.get(voiceJobKey),jobs=old?await old.json():[];
    const job=jobs.find(j=>j.id===id);
    let result;
    if(action==='voice-job-status')return reply({job:publicJob(job)});
    if(action==='voice-job-send'){
      if(job)return job.room===body.room&&job.digest===digest?reply({job:publicJob(job)}):reply({},409);
      if(jobs.some(pendingJob))return reply({},409);
      const fresh={id,room:body.room,text:body.text,digest,state:'waiting',expires:Date.now()+15*60e3};
      jobs.unshift(fresh);result={job:publicJob(fresh)};
    }else if(isClaim){
      const previous=jobs.find(j=>j.claim===claim&&pendingJob(j)&&j.state==='claimed');
      if(previous)return reply({job:{...publicJob(previous),text:previous.text}});
      const next=jobs.find(j=>pendingJob(j)&&j.state==='waiting');
      if(!next)return reply({job:null});
      next.state='claimed';next.claim=claim;next.expires=Date.now()+30*60e3;
      result={job:{...publicJob(next),text:next.text}};
    }else if(action==='voice-job-finish'){
      if(!job||job.claim!==claim||!uuid.test(claim||'')||!['done','failed','partial'].includes(body.state)||
        !['','not-local','engine','sync','interrupted'].includes(body.problem||'')||
        (body.resultRoom&&!/^voice-[a-f0-9]{10}$/.test(body.resultRoom)))return reply({},400);
      if(job.state!=='claimed')return reply({job:publicJob(job)});
      job.state=body.state;job.resultRoom=body.resultRoom||'';job.problem=body.problem||'';delete job.text;
      result={job:publicJob(job)};
    }else if(action==='voice-job-cancel'){
      if(!job)return reply({job:null});
      if(job.state!=='waiting')return reply({job:publicJob(job)});
      job.state='cancelled';delete job.text;result={job:publicJob(job)};
    }else return reply({},400);
    // Expired requests are kept as small receipts, not message bodies.
    for(const j of jobs)if(!pendingJob(j))delete j.text;
    const saved=await store.put(voiceJobKey,JSON.stringify(jobs.slice(0,32)),{
      onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}
    });
    if(saved)return reply(result);
  }
  return reply({},409);
}

// Only administrator download metadata. Never store a file, device path, raw URL or error log.
const downloadsPath='owner-room/v1/downloads';
async function syncDownloads(store,items,reply){
  if(!Array.isArray(items)||items.length>200)return reply({},400);
  const incoming=[];
  for(const item of items){
    if(!item||typeof item!=='object')return reply({},400);
    const {id,time,kind,state,q,title,source=11}=item;
    if(![1,7,11].includes(source)||typeof id!=='string'||(!(source!==11 && id==='')&&!/^[A-Za-z0-9_-]{11}$/.test(id))||
       !Number.isSafeInteger(time)||time<1||time>Date.now()+86400000||
       !['mp4','audio','m4a','app','file'].includes(kind)||
       !['app','done','failed','unknown','loaded','deleted'].includes(state)||
       !['','360','480','720','1080','128K','192K','256K','320K'].includes(q)||
       typeof title!=='string'||title.length>120||/[\\/\x00-\x1f]/.test(title))return reply({},400);
    incoming.push({id,time,kind,state,q,title:state==="deleted"?"":title,source});
  }
  for(let n=0;n<4;n++){
    const old=await store.get(downloadsPath);
    const existing=old?await old.json():[];
    const map=new Map();
    for(const row of [...existing,...incoming]){
      const k=row.time+'-'+row.id+'-'+row.kind;
      if(map.get(k)?.state!=='deleted' && (!map.has(k)||map.get(k).state==='unknown'||row.state==='done'||row.state==='deleted'))map.set(k,row);
    }
    const rows=Array.from(map.values()).sort((a,b)=>b.time-a.time).slice(0,200);
    const data=JSON.stringify(rows);
    if(JSON.stringify(existing)===data)return reply({rows});
    if(await store.put(downloadsPath,data,{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}}))return reply({rows});
  }
  return reply({},409);
}

export async function adminRoom(request, env, cors) {
  const reply = (data,status=200) => Response.json(data,{status,headers:{...cors,'Cache-Control':'no-store'}});
  if(request.headers.get('origin')!=='https://hotuni-cpu.github.io')return reply({},403);
  if (request.method !== 'POST') return reply({},405);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({},415);
  if (Number(request.headers.get('content-length')) > 160000) return reply({},413);
  const body = await request.json().catch(()=>null);
  if (!env.ADMIN_KEY || env.ADMIN_KEY === env.VIEW_KEY || body?.key !== env.ADMIN_KEY) {
    await new Promise(resolve=>setTimeout(resolve,800));
    return reply({},403);
  }
  if (!env.MODELS || env.SOOHO_FROZEN === '1' || env.SOOHO_MAINTENANCE === '1' || env.SOOHO_STORAGE === 'supabase') return reply({},503);
  if (body.action === 'access') return reply({admin:true});
  try {
    if(body.action==='downloads-sync')return await syncDownloads(env.MODELS,body.items,reply);
    if(['voice-job-send','voice-job-status','voice-job-claim','voice-job-finish','voice-job-cancel'].includes(body.action))return await voiceJobs(env.MODELS,body,reply);
    if(['voice-list','voice-read','voice-append'].includes(body.action))return await voiceRoom(env.MODELS,body,reply);
    if(body.action==='score')return await changeScore(env.MODELS,body,reply);
    const old = await env.MODELS.get(path);
    const rows = old ? await old.json() : [];
    if (body.action === 'read') return reply({rows,scores:(await scoreboard(env.MODELS)).board.scores});
    const {id,who,parent,text} = body;
    const imported=['claude-file','gpt-file'].includes(body.action);
    if ((imported ? body.action!==who+'-file' : body.action!=='add') || typeof id!=='string' || !/^[a-f0-9-]{36}$/.test(id) ||
        !['owner','claude','gpt'].includes(who) || typeof text !== 'string' || !text.trim() || text.length > 20000 ||
        (who === 'owner' ? parent !== null : !rows.some(r=>r.id===parent && r.who==='owner'))) return reply({},400);
    const previous = rows.find(r=>r.id===id);
    if (previous) return previous.who===who && previous.parent===parent && previous.text===text ? reply({rows}) : reply({},409);
    if(imported&&rows.some(r=>r.who===who&&r.parent===parent&&r.text===text))return reply({rows});
    rows.push({id,who,parent,text,at:Date.now(),source:imported?body.action:'manual'});
    const data = JSON.stringify(rows);
    if (new TextEncoder().encode(data).length > 4*1024*1024) return reply({},413);
    const saved = await env.MODELS.put(path,data,{onlyIf:old ? {etagMatches:old.etag} : {etagDoesNotMatch:'*'}});
    return saved ? reply({rows}) : reply({},409);
  } catch (_) { return reply({},503); }
}
