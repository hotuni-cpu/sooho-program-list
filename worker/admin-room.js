// Private R2 object. No public model filename, device access or client-supplied storage path.
const path = 'owner-room/v1/messages';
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
    const old = await env.MODELS.get(path);
    const rows = old ? await old.json() : [];
    if (body.action === 'read') return reply({rows});
    const {id,who,parent,text} = body;
    if (body.action !== 'add' || !/^[a-f0-9-]{36}$/.test(id) ||
        !['owner','claude','gpt'].includes(who) || typeof text !== 'string' || !text.trim() || text.length > 20000 ||
        (who === 'owner' ? parent !== null : !rows.some(r=>r.id===parent && r.who==='owner'))) return reply({},400);
    const previous = rows.find(r=>r.id===id);
    if (previous) return previous.who===who && previous.parent===parent && previous.text===text ? reply({rows}) : reply({},409);
    rows.push({id,who,parent,text,at:Date.now(),source:'manual'});
    const data = JSON.stringify(rows);
    if (new TextEncoder().encode(data).length > 4*1024*1024) return reply({},413);
    const saved = await env.MODELS.put(path,data,{onlyIf:old ? {etagMatches:old.etag} : {etagDoesNotMatch:'*'}});
    return saved ? reply({rows}) : reply({},409);
  } catch (_) { return reply({},503); }
}
