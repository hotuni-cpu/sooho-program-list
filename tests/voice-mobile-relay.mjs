import assert from 'node:assert/strict';
import {adminRoom} from '../worker/admin-room.js';
const objects=new Map();let rev=0;let now=Date.now();
const realNow=Date.now;Date.now=()=>now;
const MODELS={
 async get(key){return objects.get(key)},
 async put(key,value,{onlyIf,customMetadata}={}){
   assert.ok(key.startsWith('owner-room/v1/'));
   const old=objects.get(key);
   if(old?onlyIf.etagMatches!==old.etag:onlyIf.etagDoesNotMatch!=='*')return null;
   const entry={key,etag:String(++rev),json:async()=>JSON.parse(value),customMetadata,uploaded:new Date(now)};
   objects.set(key,entry);return entry;
 },
 async list({prefix}){return {objects:[...objects.values()].filter(o=>o.key.startsWith(prefix)),truncated:false}}
};
const env={ADMIN_KEY:'test-admin',VIEW_KEY:'member',MODELS};
const run=(body,origin='https://hotuni-cpu.github.io')=>adminRoom(new Request('https://example.invalid/admin-room',{
 method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({key:'test-admin',...body})
}),env,{});
const json=async body=>{const r=await run(body);assert.equal(r.status,200);return r.json()};
const room='voice-0000000001';
await json({action:'voice-append',id:room,offset:0,rows:[{who:'user',text:'기존 대화'}],at:now});
const send={action:'voice-job-send',id:crypto.randomUUID(),room,text:'휴대폰 질문',confirmed:true};
assert.equal((await run({...send,key:'member'})).status,403);
assert.equal((await run(send,'https://not-owner.example')).status,403);
assert.equal((await run({...send,confirmed:false})).status,400);
assert.equal((await run({...send,room:'voice-0000000002'})).status,404);
assert.equal((await json(send)).job.state,'waiting');
assert.equal((await json(send)).job.state,'waiting');
assert.equal((await run({...send,text:'다른 질문'})).status,409);
assert.equal((await run({...send,id:crypto.randomUUID()})).status,409);
const claims=await Promise.all([crypto.randomUUID(),crypto.randomUUID()].map(async claim=>({...await json({action:'voice-job-claim',claim}),claim})));
const winner=claims.find(x=>x.job);
assert.equal(claims.filter(x=>x.job).length,1);
assert.equal(winner.job.text,send.text);
assert.equal((await json({action:'voice-job-status',id:send.id})).job.text,undefined);
assert.equal((await json({action:'voice-job-cancel',id:send.id})).job.state,'claimed');
assert.equal((await run({action:'voice-job-finish',id:send.id,claim:crypto.randomUUID(),state:'done'})).status,400);
await json({action:'voice-append',id:room,offset:1,rows:[{who:'user',text:send.text},{who:'claude',text:'응답1'},{who:'gpt',text:'응답2'}],at:now});
assert.equal((await json({action:'voice-job-finish',id:send.id,claim:winner.claim,state:'done',resultRoom:room})).job.state,'done');
assert.equal((await json(send)).job.state,'done');
assert.equal((await json({action:'voice-read',id:room})).lines.length,4);
assert.equal((await json({action:'voice-list'})).rooms.length,1);
const cancelled={...send,room:'',id:crypto.randomUUID()};
await json(cancelled);
assert.equal((await json({action:'voice-job-cancel',id:cancelled.id})).job.state,'cancelled');
assert.equal((await json({action:'voice-job-claim',claim:crypto.randomUUID()})).job,null);
const expired={...send,id:crypto.randomUUID()};await json(expired);now+=16*60e3;
assert.equal((await json({action:'voice-job-status',id:expired.id})).job.state,'expired');
assert.equal((await json({action:'voice-job-claim',claim:crypto.randomUUID()})).job,null);
const uncertain={...send,id:crypto.randomUUID()};await json(uncertain);
await json({action:'voice-job-claim',claim:crypto.randomUUID()});now+=31*60e3;
assert.equal((await json({action:'voice-job-status',id:uncertain.id})).job.state,'uncertain');
assert.equal((await json({action:'voice-job-claim',claim:crypto.randomUUID()})).job,null);
env.SOOHO_MAINTENANCE='1';
assert.equal((await run(send)).status,503);
Date.now=realNow;
console.log('PASS mobile relay auth, consent, idempotency, atomic claim, sync, cancel, expiry, maintenance');
