import assert from 'node:assert/strict';
import {adminRoom} from '../worker/admin-room.js';
let rev=0;
const objects=new Map();
const MODELS={
 async get(path){return objects.get(path)},
 async put(path,next,{onlyIf}){
   assert.ok(['owner-room/v1/messages','owner-room/v1/scores'].includes(path));
   const old=objects.get(path);
   if(old?onlyIf.etagMatches!==old.etag:onlyIf.etagDoesNotMatch!=='*')return null;
   const entry={etag:String(++rev),json:async()=>JSON.parse(next)};
   objects.set(path,entry);return entry;
 }
};
const env={ADMIN_KEY:'test-admin',VIEW_KEY:'member',MODELS};
const run=(args,origin='https://hotuni-cpu.github.io')=>adminRoom(new Request('https://example.invalid/admin-room',{
 method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({key:'test-admin',...args})
}),env,{});
const add={action:'add',who:'owner',parent:null,text:'first',id:crypto.randomUUID()};
for(const action of ['access','read','add','score','claude-file']){
 assert.equal((await run({...add,action,key:'member'})).status,403);
 assert.equal((await run({...add,action},'https://claude.ai')).status,403);
}
assert.equal((await run(add)).status,200);
assert.equal((await run(add)).status,200);
assert.equal(rev,1);
assert.equal((await run({...add,who:'gpt',parent:crypto.randomUUID()})).status,400);
for(const who of ['claude','gpt']){
 const r=await run({...add,who,parent:add.id,id:crypto.randomUUID(),text:who});
 assert.equal(r.status,200);
}
assert.deepEqual((await (await run({action:'read'})).json()).rows.map(r=>r.text),['first','claude','gpt']);
const inc={action:'score',who:'claude',delta:1,id:crypto.randomUUID()};
const read=async()=>await (await run({action:'read'})).json();
assert.deepEqual((await read()).scores,{claude:0,gpt:0});
assert.equal((await run({...inc,delta:5})).status,400);
assert.equal((await run({...inc,who:'owner'})).status,400);
await Promise.all([run(inc),run({...inc,who:'gpt',delta:-1,id:crypto.randomUUID()})]);
await run(inc);
assert.deepEqual((await read()).scores,{claude:1,gpt:-1});
assert.equal((await read()).rows.length,3);
const file={action:'claude-file',who:'claude',parent:add.id,text:'from PC',id:crypto.randomUUID()};
assert.equal((await run({...file,who:'gpt'})).status,400);
assert.equal((await run({...file,parent:crypto.randomUUID()})).status,400);
assert.equal((await run(file)).status,200);
assert.equal((await run({...file,id:crypto.randomUUID()})).status,200);
const saved=(await read()).rows;
assert.equal(saved.length,4);
assert.equal(saved.at(-1).source,'claude-file');
assert.equal(saved.at(-1).parent,add.id);
const gpt={...file,action:'gpt-file',who:'gpt',id:crypto.randomUUID()};
assert.equal((await run(gpt)).status,200);
assert.equal((await run({...gpt,id:crypto.randomUUID()})).status,200);
assert.equal((await read()).rows.length,5);
assert.equal((await read()).rows.at(-1).source,'gpt-file');
assert.equal((await run({...gpt,who:'owner'})).status,400);
env.SOOHO_FROZEN='1';
assert.equal((await run(add)).status,503);
console.log('PASS: origin, role, deduplication, feedback, freeze');
