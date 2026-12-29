import assert from 'node:assert/strict';
import {archiveFile,restoreOriginal,PREFIX} from '../admin/hermes-memory.mjs';
import {continueSession} from '../handoff.mjs';
import {adminRoom} from '../worker/admin-room.js';
class MockR2 {
 constructor(){this.objects=new Map();this.seq=0;this.writes=0}
 async get(k){const o=this.objects.get(k);return o?{etag:o.etag,json:async()=>JSON.parse(o.value)}:null}
 async put(k,value,options){
  const old=this.objects.get(k),cond=options.onlyIf;
  if((cond.etagMatches&&old?.etag!==cond.etagMatches)||(cond.etagDoesNotMatch==='*'&&old))return null;
  this.writes++;const etag=String(++this.seq);this.objects.set(k,{value,etag,customMetadata:options.customMetadata});return {etag};
 }
}
const store=new MockR2(),env={ADMIN_KEY:'only-a-synthetic-test-key',VIEW_KEY:'another-test-key',MODELS:store};
const call=async(action,params={})=>{
 const r=await adminRoom(new Request('https://example.invalid/admin-room',{method:'POST',headers:{'Origin':'https://hotuni-cpu.github.io','Content-Type':'application/json'},body:JSON.stringify({action,...params,key:env.ADMIN_KEY})}),env,{});
 if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e}
 return r.json();
};
const original=new TextEncoder().encode('\ufeff1\r\n00:00:01,000 --> 00:00:02,000\r\n  한국어 원문  \r\n'+('기억 보존 X\n'.repeat(11000)));
const f=new File([original],'memory.srt',{type:'text/plain'});
const real=await archiveFile(f,call);
assert.ok(real.id.startsWith('voice-'));assert.equal(real.duplicate,false);
let writes=store.writes;
const copy=await archiveFile(f,call);
assert.equal(copy.duplicate,true);assert.equal(store.writes,writes);
const raw=await call('voice-read',{id:real.id});
assert.ok(raw.lines[0].text.startsWith(PREFIX));
const restored=await restoreOriginal(raw.lines,real.id);
assert.deepEqual(restored.bytes,original);
assert.deepEqual(new TextEncoder().encode(restored.text),original);
const transfer=continueSession(null,restored.text,'Verify handoff');
assert.equal(JSON.parse(transfer).sessions[0].transcript,restored.text);
assert.throws(()=>continueSession(transfer,restored.text,'Repeat'),/Duplicate/);
assert.equal((await archiveFile(new File([original],'renamed.txt'),call)).duplicate,true);
assert.equal(store.writes,writes);
await assert.rejects(archiveFile(new File([new Uint8Array([255,254])],'bad.txt'),call),/UTF-8/);
await assert.rejects(restoreOriginal(raw.lines.slice(0,-1)));
const f2=new File([original, '\nnew'],'another.srt');
let failed=false;
await assert.rejects(archiveFile(f2,async(action,params)=>{
 if(action==='voice-append'&&params.offset>0&&!failed){failed=true;throw Error('interrupted')}
 return call(action,params)
}));
assert.ok(failed);
const resumed=await archiveFile(f2,call);
assert.deepEqual((await restoreOriginal((await call('voice-read',{id:resumed.id})).lines)).bytes,new Uint8Array(await f2.arrayBuffer()));
const unauthenticated=await adminRoom(new Request('https://example.invalid/admin-room',{method:'POST',headers:{'Origin':'https://hotuni-cpu.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'voice-read',id:real.id,key:'wrong'})}),env,{});
assert.equal(unauthenticated.status,403);
assert.equal(store.objects.size,2);
console.log('PASS existing admin-room R2 protocol: exact UTF-8 including BOM/CRLF, dedup, interrupted upload resume, integrity failure, wrong-key denial');
