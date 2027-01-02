import assert from 'node:assert/strict';
import {study4Private} from '../worker/study4-private.js';
import {createHash} from 'node:crypto';
const rows=new Map();
const bucket={
 async put(k,v,opts){assert.equal(opts.onlyIf.etagDoesNotMatch,'*');if(rows.has(k))return null;rows.set(k,v);return {}},
 async head(k){return rows.has(k)},
 async get(k){const b=rows.get(k);return b&&{size:b.byteLength,body:b,arrayBuffer:async()=>b}},
 async list({prefix}){return {objects:[...rows.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}}
};
const env={STUDY4_PRIVATE:bucket};
const hash=s=>createHash('sha256').update(s).digest('hex');
const request=(path,body,e=env)=>study4Private(new Request('https://test.invalid/study4/'+path,body?{method:'PUT',headers:{'Content-Length':String(Buffer.byteLength(body))},body}:{}),e);
const put=(k,b)=>request(k+'/'+hash(b),b);
const pair=JSON.stringify({schema:1,kind:'pair',pdf_sha:hash('pdf'),gp_sha:hash('gp')});
assert.equal((await request('list?kind=pair',null,{})).status,503);
assert.equal((await request('list?kind=pair',null,{...env,MODELS:bucket})).status,503);
assert.equal((await put('pair',pair)).status,409);
assert.equal((await request('gp/'+hash('gp'),'wrong')).status,422);
for(const k of ['pdf','gp'])assert.equal((await (await put(k,k)).json()).verified,true);
assert.equal((await (await put('pair',pair)).json()).created,true);
assert.equal((await (await put('pair',pair)).json()).created,false);
assert.equal((await (await request('list?kind=pair')).json()).keys.length,1);
assert.equal(await (await request('pair/'+hash(pair))).text(),pair);
rows.set('music-learn/study4/gp/'+hash('gp'),new TextEncoder().encode('xx').buffer);
assert.equal((await put('gp','gp')).status,409);
console.log('private exchange mock passed');
