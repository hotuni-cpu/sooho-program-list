// Offline tests: no real API or user device traffic.
import assert from 'node:assert/strict';
import {gptRoute,GptQuota,parseOutput,validInput} from '../worker/gpt-review.js';
const image='data:image/png;base64,AAAA';
const prompt='Read this sheet music digit and return JSON.';
assert(validInput({prompt,images:[image]}));
assert(!validInput({prompt,images:['https://example.com/a.png']}));
assert(!validInput({prompt,images:['data:image/svg+xml;base64,AAAA']}));
assert.deepEqual(parseOutput({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'[{"n":1,"fret":7,"sure":true}]'}]}]}),[{n:1,fret:7,sure:true}]);
assert.throws(()=>parseOutput({status:'incomplete',output:[]}));
const data=new Map();let chain=Promise.resolve();
const storage={transaction(fn){const p=chain.then(()=>fn({get:async k=>data.get(k),put:async(k,v)=>data.set(k,v)}));chain=p.catch(()=>{});return p;}};
const quota=new GptQuota({storage}), env={GPT_REVIEW_ENABLED:'1',OPENAI_API_KEY:'not-a-real-key',GPT_REVIEW_KEY:'mock-only-123456789012345678901234',GPT_MODEL:'mock-vision',GPT_MAX_DAILY_CALLS:'2',GPT_QUOTA:{idFromName:n=>n,get:()=>({fetch:(u,o)=>quota.fetch(new Request(u,o))})}};
const headers={Authorization:'Bearer '+env.GPT_REVIEW_KEY,'Content-Type':'application/json'};
const status=()=>new Request('https://mock/gpt/status',{headers});
const review=(body={prompt,images:[image]},h=headers)=>new Request('https://mock/gpt/review',{method:'POST',headers:h,body:JSON.stringify(body)});
let calls=0;const realFetch=globalThis.fetch;globalThis.fetch=async(u,o)=>{
 assert.equal(u,'https://api.openai.com/v1/responses');calls++;const b=JSON.parse(o.body);assert.equal(b.model,'mock-vision');assert.equal(b.store,false);assert.equal(b.input[0].content[1].image_url,image);
 return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'[{"n":1,"fret":7,"sure":true}]'}]}]}),{status:200});
};
try{
 assert.equal((await gptRoute(status(),{...env,GPT_REVIEW_ENABLED:'0'})).status,503);
 assert.equal((await gptRoute(review(undefined,{}),env)).status,403);
 assert.equal((await gptRoute(review({prompt,images:['https://example.com']}),env)).status,400);
 assert.equal((await (await gptRoute(status(),env)).json()).used,0);
 const rs=await Promise.all([gptRoute(review(),env),gptRoute(review(),env),gptRoute(review(),env)]);
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,200,429]);assert.equal(calls,2);
 assert.equal((await (await gptRoute(status(),env)).json()).used,2);
 console.log('GPT worker mock: auth, disabled, image validation, output validation, daily quota OK');
}finally{globalThis.fetch=realFetch;}
