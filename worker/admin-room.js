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
