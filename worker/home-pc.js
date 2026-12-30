/* 폰에서 집 PC의 AI에 맡기기 (2026-12-30 08:35 수호: 「PC 도우미 혼자서 할 수 있는 방법은 없나?」 → 08:36 「그렇게 해. 느려지지 않는 방법이면 뭐든 괜찮아.」)
   PC 도우미가 연결 하나를 열어 두고 잠든다. 일이 올라온 순간 이 서버가 그 연결로 알리고, 끝난 순간 폰의 연결로 알린다. 어느 쪽도 되묻지 않는다.
   「연결을 계속 열어 두지 않는다」(2026-12-28)에서 이 연결 하나만 예외다(2026-12-30 08:37 수호: 「그렇게 해.」).
   연결은 쉬는 동안 Durable Object 가 잠들게(hibernation) 받아서 사용료가 들지 않는다. 연결로는 신호만 가고 악보와 결과는 POST 로만 오간다. */
const SITE='https://hotuni-cpu.github.io';
const TTL=30*60_000, LEASE=25*60_000, PICKUP=30_000, BACK=3*60_000, MAX=24*1024*1024, RESULT=1_500_000, CHUNK=1_000_000;
const headers={'Access-Control-Allow-Origin':SITE,'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Job-Key',
  'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Max-Age':'86400','Cache-Control':'no-store'};
const reply=(obj,status=200)=>Response.json(obj,{status,headers});
const no=(status,why)=>reply({error:'request unavailable',why},status);   // why: 폰 화면에 까닭을 알리는 짧은 말
const HEX=/^[a-f0-9]{64}$/;
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
const PHONE=new Set(['state','register','submit','status','cancel']),PC=new Set(['pull','finish']);

export async function homePc(request,env,roleOf,bearer){
  const op=new URL(request.url).pathname.slice('/home-pc/'.length);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(env.SOOHO_FROZEN==='1'||!env.HOME_PC||!env.ADMIN_KEY||env.ADMIN_KEY===env.VIEW_KEY)return no(503);
  const room=env.HOME_PC.get(env.HOME_PC.idFromName('home-v1')),origin=request.headers.get('Origin');
  const socket=(request.headers.get('Upgrade')||'').toLowerCase()==='websocket';
  if(op==='pc'||op==='wait'){
    if(!socket||request.method!=='GET')return no(405);
    // 브라우저 연결은 머리글을 붙일 수 없어 첫 말로 로그인과 일 열쇠를 받는다.
    const id=op==='pc'?await hash(bearer(request)||''):'';
    if(op==='pc'?origin!==null:origin!==SITE)return no(403);
    return room.fetch('https://internal/'+op,{headers:{Upgrade:'websocket','X-Id':id,'X-Working':(request.headers.get('X-Working')||'').slice(0,80)}});
  }
  if(request.method!=='POST'||!PHONE.has(op)&&!PC.has(op))return no(405);
  let id;
  if(PC.has(op)){
    if(origin!==null)return no(403);
    id=await hash(bearer(request)||'');
  }else{
    if(origin!==SITE||roleOf(env,bearer(request))!=='admin'){await new Promise(r=>setTimeout(r,800));return no(403);}   // 암호를 마구 넣어 보는 것을 늦춘다
    const key=request.headers.get('X-Job-Key')||'';
    if(!HEX.test(key))return no(403);
    id=await hash(key);
  }
  const size=Number(request.headers.get('Content-Length')||0);
  if(request.body&&!/^\d+$/.test(request.headers.get('Content-Length')||'')||size>(op==='submit'?MAX:op==='finish'?RESULT:200))return no(413);
  // 비밀번호와 PC 열쇠는 안쪽으로 넘기지 않는다.
  try{return await room.fetch('https://internal/'+op,{method:'POST',headers:{'X-Id':id},body:await request.arrayBuffer()});}
  catch(_){return no(503);}
}

export class HomePc{
  constructor(ctx,env){
    this.ctx=ctx;this.env=env;
    this.q=(sql,...a)=>Array.from(ctx.storage.sql.exec(sql,...a));
    this.q('CREATE TABLE IF NOT EXISTS pc(one INTEGER PRIMARY KEY, id TEXT)');
    this.q('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, created INTEGER, due INTEGER, state TEXT, lease TEXT, result TEXT)');
    this.q('CREATE TABLE IF NOT EXISTS chunks(id TEXT, n INTEGER, data BLOB, PRIMARY KEY(id,n))');
  }
  // 지금 열려 있는 PC 연결. 닫히는 중인 옛 연결은 세지 않는다
  pcs(not){return this.ctx.getWebSockets('pc').filter(ws=>ws!==not&&ws.readyState===1);}
  tell(tag,word){let n=0;for(const ws of this.ctx.getWebSockets(tag))try{ws.send(word);n++;}catch(_){}return n;}
  end(id,state,result=null){
    this.q('UPDATE jobs SET state=?,result=?,lease=NULL,due=created+? WHERE id=?',state,result,TTL,id);
    this.q('DELETE FROM chunks WHERE id=?',id);
    this.word(id,state);
    // 앞의 일이 끝났으니 줄 선 일은 이제부터 PC가 받아 갈 시간을 잰다
    if(!this.q("SELECT count(*) AS n FROM jobs WHERE state='running'")[0].n)this.q("UPDATE jobs SET due=? WHERE state='queued'",Date.now()+PICKUP);
  }
  word(id,state){for(const ws of this.ctx.getWebSockets('wait'))try{if(ws.deserializeAttachment()?.job===id)ws.send(state);}catch(_){}}
  // 되묻는 것이 아니다: PC가 받아 가지 않거나 끝내지 못한 일을 한 번 정리하는 제한 시간
  async plan(){
    const next=this.q('SELECT MIN(due) AS t FROM jobs')[0]?.t;
    if(next!=null)await this.ctx.storage.setAlarm(next+1);else await this.ctx.storage.deleteAlarm();
  }
  async alarm(){
    const now=Date.now();
    for(const j of this.q('SELECT id,state FROM jobs WHERE due<=?',now)){
      if(j.state==='queued'||j.state==='running')this.end(j.id,'failed',JSON.stringify({why:this.pcs().length?'slow':'offline'}));
      else this.q('DELETE FROM jobs WHERE id=?',j.id);
    }
    await this.plan();
  }
  async fetch(req){
    const op=new URL(req.url).pathname.slice(1),id=req.headers.get('X-Id')||'',now=Date.now();
    const pc=this.q('SELECT id FROM pc')[0]?.id;
    if(op==='pc'||op==='wait'){
      if(op==='pc'&&(!pc||id!==pc))return no(403);
      if(op==='wait'&&this.ctx.getWebSockets('wait').length>50)return no(429);
      if(op==='pc')for(const old of this.ctx.getWebSockets('pc'))try{old.close(4001,'replaced');}catch(_){}
      const pair=new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1],[op]);
      pair[1].serializeAttachment({pc:op==='pc'});
      if(op==='pc'){
        // PC가 지금 붙들고 있는 일만 살린다. 도우미가 꺼졌다 켜져 잃어버린 일은 폰이 바로 알게 끝낸다. (예전 도우미는 이 말을 하지 않는다)
        const held=req.headers.get('X-Working')||'';
        if(!held||held==='pull')this.q("UPDATE jobs SET due=? WHERE state='running'",now+LEASE);
        else for(const j of this.q("SELECT id,lease FROM jobs WHERE state='running'"))
          if(j.lease===held)this.q('UPDATE jobs SET due=? WHERE id=?',now+LEASE,j.id);else this.end(j.id,'failed','{"why":"restart"}');
        await this.plan();
      }
      if(op==='pc')for(const _ of this.q("SELECT id FROM jobs WHERE state='queued'"))pair[1].send('job');   // 끊긴 사이에 올라온 일
      return new Response(null,{status:101,webSocket:pair[0]});
    }
    if(PC.has(op)&&(!pc||id!==pc))return no(403);
    const raw=await req.arrayBuffer();
    if(op==='pull'){
      const j=this.q("SELECT id FROM jobs WHERE state='queued' ORDER BY created LIMIT 1")[0];
      if(!j)return reply({idle:true});
      const lease=crypto.randomUUID(),body=new Blob(this.q('SELECT data FROM chunks WHERE id=? ORDER BY n',j.id).map(x=>x.data));
      this.q("UPDATE jobs SET state='running',lease=?,due=? WHERE id=?",lease,now+LEASE,j.id);
      this.q('DELETE FROM chunks WHERE id=?',j.id);
      this.q("UPDATE jobs SET due=? WHERE state='queued'",now+LEASE);   // 줄 선 일은 이 일이 끝날 때까지 기다린다
      this.word(j.id,'running');
      await this.plan();
      return new Response(body,{headers:{'Content-Type':'application/json','X-Lease':lease,'Cache-Control':'no-store'}});
    }
    if(op==='finish'){
      let a;try{a=JSON.parse(new TextDecoder().decode(raw));}catch(_){return no(400);}
      const j=typeof a?.lease==='string'&&this.q("SELECT id FROM jobs WHERE state='running' AND lease=?",a.lease)[0];
      if(!j)return no(409);
      const ok=Number.isInteger(a.result?.status)&&a.result.data&&typeof a.result.data==='object';
      this.end(j.id,ok?'done':'failed',ok?JSON.stringify(a.result):null);
      await this.plan();
      return reply({ok:true});
    }
    if(op==='state')return reply({paired:!!pc,online:this.pcs().length>0});
    if(op==='register'){
      let a;try{a=JSON.parse(new TextDecoder().decode(raw));}catch(_){return no(400);}
      if(!HEX.test(a?.id||''))return no(400);
      if(a.id!==pc){
        this.q('INSERT INTO pc VALUES(1,?) ON CONFLICT(one) DO UPDATE SET id=excluded.id',a.id);
        for(const old of this.ctx.getWebSockets('pc'))try{old.close(4003,'other pc');}catch(_){}
      }
      return reply({ok:true});
    }
    const prior=this.q('SELECT state,result FROM jobs WHERE id=?',id)[0];
    if(op==='cancel'){if(prior&&prior.state!=='done')this.end(id,'failed');await this.plan();return reply({ok:true});}
    if(op==='status'||prior){
      if(!prior)return no(404);
      return reply({state:prior.state,result:prior.result?JSON.parse(prior.result):undefined});
    }
    if(!raw.byteLength)return no(400);
    if(this.q("SELECT count(*) AS n FROM jobs WHERE state IN ('queued','running')")[0].n>=8)return no(429);
    if(!pc)return no(503,'unpaired');
    if(!this.pcs().length)return no(503,'offline');
    this.ctx.storage.transactionSync(()=>{
      this.q("INSERT INTO jobs VALUES(?,?,?,'queued',NULL,NULL)",id,now,now+(this.q("SELECT count(*) AS n FROM jobs WHERE state='running'")[0].n?LEASE:PICKUP));   // 앞의 일을 하는 중이면 그 일이 끝날 때까지 줄을 선다
      for(let n=0,i=0;i<raw.byteLength;n++,i+=CHUNK)this.q('INSERT INTO chunks VALUES(?,?,?)',id,n,raw.slice(i,i+CHUNK));
    });
    if(!this.tell('pc','job')){this.q('DELETE FROM jobs WHERE id=?',id);this.q('DELETE FROM chunks WHERE id=?',id);return no(503,'offline');}
    await this.plan();
    return reply({state:'queued'});
  }
  async webSocketMessage(ws,msg){
    const at=ws.deserializeAttachment()||{};
    if(at.pc)return;
    let a;try{a=JSON.parse(msg);}catch(_){}
    const ok=!at.job&&typeof msg==='string'&&msg.length<1000&&typeof a?.key==='string'&&a.key&&a.key===String(this.env.ADMIN_KEY)&&HEX.test(a.job||'');
    if(!ok){ws.close(1008,'no');return;}
    const id=await hash(a.job);
    ws.serializeAttachment({job:id});
    ws.send(this.q('SELECT state FROM jobs WHERE id=?',id)[0]?.state||'gone');
  }
  async webSocketClose(ws,code){try{ws.close(code===1005||code===1006?1000:code);}catch(_){}await this.gone(ws);}
  async webSocketError(ws){await this.gone(ws);}
  // PC 연결이 끊겼다. 하던 일은 인터넷이 잠깐 끊긴 것일 수 있어 3분만 기다려 주고, 그 안에 돌아오지 않으면 폰에 알린다
  async gone(ws){
    if(!ws.deserializeAttachment()?.pc||this.pcs(ws).length)return;
    this.q("UPDATE jobs SET due=MIN(due,?) WHERE state='running'",Date.now()+BACK);
    await this.plan();
  }
}
