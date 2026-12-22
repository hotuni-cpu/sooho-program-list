import assert from 'node:assert/strict';
import {adminRoom} from '../worker/admin-room.js';
let stored,revision=0;
const env={ADMIN_KEY:'unit-admin',VIEW_KEY:'unit-guest',MODELS:{
  get:async path=>{assert.equal(path,'owner-room/v1/downloads');return stored;},
  put:async (path,data,{onlyIf})=>{
    assert.equal(path,'owner-room/v1/downloads');
    if(stored?onlyIf.etagMatches!==stored.etag:onlyIf.etagDoesNotMatch!=='*')return null;
    return stored={etag:String(++revision),json:async()=>JSON.parse(data)};
  }
}};
const post=(items,key='unit-admin')=>adminRoom(new Request('https://example.invalid/admin-room',{
  method:'POST',headers:{'Content-Type':'application/json',Origin:'https://hotuni-cpu.github.io'},
  body:JSON.stringify({action:'downloads-sync',key,items})
}),env,{});
const row={time:Date.now(),id:'ABCDEFGHIJK',kind:'audio',q:'256K',state:'done',source:11,title:'test.mp3',local:'secret',bytes:[1,2,3]};
assert.equal((await post([row],'unit-guest')).status,403);
assert.equal(stored,undefined);
assert.equal((await post([{...row,title:'../test'}])).status,400);
assert.equal((await post([{...row,q:'invalid'}])).status,400);
const source={...row,source:1,id:'',title:'song.mp3'};
await Promise.all([post([row]),post([source]),post([{...row,source:7,time:row.time-100,kind:'mp4',q:'1080'}])]);
let result=await (await post([])).json();
assert.equal(result.rows.length,3);
assert.ok(result.rows.every(r=>!('local' in r)&&!('bytes' in r)));
await post([{...row,state:'deleted'}]);
result=await (await post([row])).json();
assert.equal(result.rows.find(r=>r.source===11).state,'deleted');
assert.equal((await post(Array(201).fill(row))).status,400);
console.log('Admin checks, metadata only, concurrent updates and deletion OK');
