const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
(async()=>{
let runs=0,opens=0,received=[],revisions=[];
const ctx={window:{},Blob,atob,AbortSignal,clearTimeout,setTimeout:f=>setTimeout(f,1),fetch:async(url,opt)=>{
 let data;
 if(url.endsWith('open'))data={key:'k'+ ++opens,version:3};
 else if(url.endsWith('run')){runs++;data={id:'test'};}
 else{
 const body=JSON.parse(opt.body);
 assert.equal(body.id,'test');assert(!body.finish);
 revisions.push(body.revision);
 switch(revisions.length){
 case 1:data={wait:true};break;
 case 2:data={parts:[{gp:'YQ=='}],pending:true,revision:1};break;
 case 3:throw Error('offline');
 default:data={parts:[{gp:'YQ==',pdf:'Yg=='}],revision:2};
 }
 }
 return {ok:true,json:async()=>data};
}};
vm.runInNewContext(fs.readFileSync('score4-ai.js','utf8'),ctx);
const send=ctx.window.Score4AI.send;
await send({name:'test.mp4'},{models:['astra'],signal:new AbortController().signal,say(){},receive:p=>received.push(!!p[0].pdf)});
assert.deepEqual(received,[false,true]);assert.deepEqual(revisions,[0,0,1,1]);assert.equal(runs,1);assert.equal(opens,2);
const ctl=new AbortController();revisions=[];
await assert.rejects(send({name:'test.mp4',resume:true,id:'test'},{models:['astra'],signal:ctl.signal,say:t=>{if(t.includes('AI 파일 대기'))ctl.abort();}}),{name:'AbortError'});
assert.equal(runs,1);assert.equal(revisions.length,1);
ctx.fetch=async url=>url.endsWith('open')?{ok:true,json:async()=>({key:'k'})}:{ok:false,status:500,json:async()=>({error:'악보 저장 실패'})};
await assert.rejects(send({name:'test.mp4',resume:true,id:'test'},{models:['astra'],signal:new AbortController().signal,say(){}}),/악보 저장 실패/);
console.log('partial, reconnect, cancel OK');
})();
