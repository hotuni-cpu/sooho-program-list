import assert from 'node:assert/strict';
import worker from '../worker/sound-worker.js';
import fs from 'node:fs';
import vm from 'node:vm';
const original=Date.now;
let now=Date.parse("2026-12-20T14:59:55Z");
Date.now=()=>now;
const day=()=>Math.floor((Date.now()+32400000)/86400000);
let data, version=0;
const env={ADMIN_KEY:'admin',VIEW_KEY:'member',MODELS:{
 async get(){return data?{etag:String(version),json:async()=>JSON.parse(data)}:null},
 async put(k,v,opt){if(version&&opt.onlyIf.etagMatches!==String(version))return null;data=v;return {etag:String(++version)}}
}};
const fetch=async(url,opt)=>worker.fetch(new Request(url,opt),env);
async function event(key,event,token='a',id='1'){
 const r=await fetch('https://fake.invalid/check',{method:'POST',body:JSON.stringify({key,activity:{event,token:token.repeat(24),id:id.repeat(24),title:'song'+id,day:day()}})});
 return (await r.json()).activity;
}
assert.deepEqual(await event('member','open'),{ok:true});
await event('member','play');
await event('member','play');
await event('member','play','b');
await event('member','upload','b','2');
await event('admin','play','c');
assert.equal((await event('member','seen')),null);
const result=await event('admin','open');
assert.equal(result.today.devices,2);
assert.deepEqual(result.today.songs,[{title:'song1',plays:2,upload:0},{title:'song2',plays:0,upload:2}]);
assert(!data.includes('a'.repeat(24)));
await event('admin','seen');
assert.deepEqual(await event('admin','open'),{ok:true});
now+=6000;
const next=await event('admin','open');
assert.deepEqual(next.yesterday,result.today);
assert.equal(next.today.devices,0);
const src=fs.readFileSync('viewer.html','utf8');
const code=src.slice(src.indexOf('  const dailyMusic='),src.indexOf('  })();',src.indexOf('  const dailyMusic='))+7);
function browser(role){
 const map=new Map([['sooho.shKey',role]]), timers=[],panels=[],calls=[];
 const ctx={navigator:{onLine:true},localStorage:{getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},document:{body:{append:p=>panels.push(p)},createElement:()=>({style:{},prepend(){}}),addEventListener(){},dispatchEvent(){}},window:{addEventListener(){}},setTimeout:f=>timers.push(f),S:{fileName:'a',shItem:{fileName:'a',title:'song3',id:'3'.repeat(24)}},ENS:{},BAND:{},Event,AbortSignal,Date,SOUND_HOST:'https://fake.invalid',shNewId:()=>'e'.repeat(24),fetch:(url,opt)=>{calls.push(JSON.parse(opt.body).activity.event);return fetch(url,opt)}};
 const api=vm.runInNewContext(code.replace('return {play,upload:', 'return {wait:()=>chain,play,upload:')+';dailyMusic',ctx);
 return {api,panels,calls,flush:async()=>{while(timers.length)timers.shift()();await api.wait()}};
}
const m=browser('member');
await m.flush();m.api.play();m.api.play();await m.flush();
assert.deepEqual(m.calls,['open','play']);
assert.equal(m.panels.length,0);
const admin=browser('admin');await admin.flush();
assert.equal(admin.panels.length,1);
assert.match(admin.panels[0].textContent,/song3  ·  1대/);
admin.api.play();await admin.flush();
assert.deepEqual(admin.calls,['open','seen']);
const other=browser('admin');await other.flush();
assert.equal(other.panels.length,0);
now+=86400000;
await event('member','open');
assert.equal(Object.keys(JSON.parse(data)).length,2);
Date.now=original;
console.log('OK: unique member plays, uploads, private admin daily panel, midnight and retention');
