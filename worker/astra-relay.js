// Only this Worker authenticates members. The processor has a separate, outbound-only credential.
const MODEL='gpt-6.3-astra', TTL=30*60_000, LEASE=22*60_000;
const origin='https://hotuni-cpu.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Job-Key',
  'Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(obj,status=200)=>Response.json(obj,{status,headers});
const error=status=>reply({error:'request unavailable'},status);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
const runner=new Set(['pull','finish']);
export async function relay(request,env,roleOf,bearer){
  const op=new URL(request.url).pathname.slice('/astra/'.length);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST'||!['ready','submit','status','pull','finish'].includes(op))return error(405);
  if(env.SOOHO_FROZEN==='1'||env.ASTRA_ENABLED!=='1'||!env.ASTRA_QUEUE||!env.ASTRA_PROCESSOR_KEY||env.ASTRA_PROCESSOR_KEY.length<40||
    [env.ADMIN_KEY,env.VIEW_KEY].includes(env.ASTRA_PROCESSOR_KEY)||!/^[1-9]\d{0,2}$/.test(env.ASTRA_DAILY||''))return error(503);
  const key=bearer(request);
  let owner='';
  if(runner.has(op)){
    if(request.headers.has('Origin')||!key||key.length>256||await hash(key)!==await hash(env.ASTRA_PROCESSOR_KEY))return error(403);
  }else{
    const role=roleOf(env,key);
    if(request.headers.get('Origin')!==origin||!role||role==='member'&&env.ASTRA_MEMBERS!=='1'){
      await new Promise(r=>setTimeout(r,800));return error(403);
    }
    const secret=request.headers.get('X-Job-Key')||'';
    if(!/^[a-f0-9]{64}$/.test(secret))return error(403);
    owner=await hash(role+':'+secret);
  }
  const limit=op==='submit'?24*1024*1024:op==='finish'?1500000:64;
  if((request.body&&!/^\d+$/.test(request.headers.get('Content-Length')||''))||Number(request.headers.get('Content-Length'))>limit)return error(413);
  const room=env.ASTRA_QUEUE.get(env.ASTRA_QUEUE.idFromName('score-v1'));
  // Never forward the user's password, cookies, or processor credential.
  try{return await room.fetch('https://internal/'+op,{method:'POST',headers:{'X-Owner':owner},body:request.body,duplex:'half'});}
  catch{return error(503);}
}
export class AstraQueue{
  constructor(ctx,env){
    this.ctx=ctx;this.env=env;
    this.query=(q,...args)=>Array.from(ctx.storage.sql.exec(q,...args));
    this.query('CREATE TABLE IF NOT EXISTS jobs(owner TEXT PRIMARY KEY, created INTEGER, state TEXT, lease TEXT, result TEXT)');
    this.query('CREATE TABLE IF NOT EXISTS chunks(owner TEXT, n INTEGER, data BLOB, PRIMARY KEY(owner,n))');
    this.query('CREATE TABLE IF NOT EXISTS quota(day INTEGER PRIMARY KEY, used INTEGER)');
    this.lastPoll=0;
  }
  clean(now){
    this.query("UPDATE jobs SET state='failed',lease=NULL WHERE state='running' AND created<?",now-LEASE);
    this.query('DELETE FROM jobs WHERE created<?',now-TTL);
    this.query('DELETE FROM chunks WHERE owner NOT IN (SELECT owner FROM jobs)');
    this.query('DELETE FROM quota WHERE day<?',Math.floor((now+32400000)/86400000));
  }
  async alarm(){
    this.clean(Date.now());
    const next=this.query('SELECT MIN(created) AS oldest FROM jobs')[0]?.oldest;
    if(next!=null)await this.ctx.storage.setAlarm(next+TTL+1);
  }
  async fetch(req){
    const op=new URL(req.url).pathname.slice(1),owner=req.headers.get('X-Owner');
    const data=op==='submit'?new Uint8Array(await req.arrayBuffer()):null;
    const answer=op==='finish'?await req.json():null;
    const now=Date.now(),day=Math.floor((now+32400000)/86400000);
    this.clean(now);
    if(op==='pull'){
      this.lastPoll=now;
      const job=this.query("SELECT owner FROM jobs WHERE state='queued' ORDER BY created LIMIT 1")[0];
      if(!job)return reply({idle:true});
      const lease=crypto.randomUUID();
      const payload=new Blob(this.query('SELECT data FROM chunks WHERE owner=? ORDER BY n',job.owner).map(x=>x.data));
      this.query("UPDATE jobs SET state='running',lease=? WHERE owner=?",lease,job.owner);
      this.query('DELETE FROM chunks WHERE owner=?',job.owner);
      return new Response(payload,{headers:{'Content-Type':'application/json','X-Lease':lease,'Cache-Control':'no-store'}});
    }
    if(op==='finish'){
      if(typeof answer?.lease!=='string'||!this.query("SELECT 1 FROM jobs WHERE state='running' AND lease=?",answer.lease).length)return error(409);
      const ok=answer.result?.ok===true&&answer.result.model===MODEL;
      this.query('UPDATE jobs SET state=?,result=?,lease=NULL WHERE lease=?',ok?'done':'failed',ok?JSON.stringify(answer.result):null,answer.lease);
      return reply({ok:true});
    }
    const prior=this.query('SELECT state,result FROM jobs WHERE owner=?',owner)[0];
    if(op==='status'||prior){
      if(!prior)return error(404);
      return reply({state:prior.state,result:prior.result?JSON.parse(prior.result):undefined});
    }
    if(now-this.lastPoll>35000&&!this.query("SELECT 1 FROM jobs WHERE state='running' LIMIT 1").length)return error(503);
    if(op==='ready')return reply({model:MODEL});
    if(!data?.length||data.length>24*1024*1024)return error(413);
    if((this.query('SELECT used FROM quota WHERE day=?',day)[0]?.used||0)>=Number(this.env.ASTRA_DAILY)||
      this.query("SELECT count(*) AS n FROM jobs WHERE state IN ('queued','running')")[0].n>=8)return error(429);
    this.ctx.storage.transactionSync(()=>{
      this.query('INSERT INTO quota VALUES(?,1) ON CONFLICT(day) DO UPDATE SET used=used+1',day);
      this.query("INSERT INTO jobs VALUES(?,?,'queued',NULL,NULL)",owner,now);
      for(let i=0;i<data.length;i+=524288)this.query('INSERT INTO chunks VALUES(?,?,?)',owner,i,data.slice(i,i+524288).buffer);
    });
    if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(now+TTL+1);
    return reply({state:'queued'},202);
  }
}
