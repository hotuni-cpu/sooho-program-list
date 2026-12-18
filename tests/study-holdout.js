/* Offline independent synthetic TAB holdout. Existing @napi-rs/canvas required; no network.
   node tests/study-holdout.js (two pages, one pass, no training) */
const assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm'),path=require('path'),{createCanvas,Path2D}=require('@napi-rs/canvas');
const storage=new Map(),context=vm.createContext({console,Math,Date,performance,URL,Blob,Path2D,btoa,atob,Uint8Array,Uint8ClampedArray,Float32Array,Int32Array,setTimeout:()=>0,clearTimeout:()=>{},document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/tests/engine-host.html',href:'file://tests/engine-host.html'},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},fetch:async()=>({ok:false,json:async()=>null}),navigator:{}});
context.window=context;context.globalThis=context;
for(const f of ['learn.js','aihelp.js','score-v3.js','score-v4.js','tabgp.js','tabscan.js','tests/synth.js']){
 const source=fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
 vm.runInContext(source,context,{filename:f});
}
const results=vm.runInContext(`(()=>{
 ScoreV3.templates();
 const ret=[];
 for(const [seed,gap] of [[47291,14],[95317,15]]){
   const {canvas,truth}=SynthTab.makeTab(seed,{gap,twoDigit:.55});
   const start=performance.now(),m=ScoreV4.analyze(canvas,{first:true}),ms=Math.round(performance.now()-start);
   const {truth:n,ok,wrong,miss,extra}=SynthTab.score(m,truth);
   const examples=truth.digits.filter(q=>q.v==='13').map(q=>m.digits.filter(d=>!d.ignored&&!d.reject&&Math.abs(q.x-d.x)<gap*.8&&Math.abs(q.y-d.y)<gap*.45).map(d=>[d.label,d.score?.toFixed(2),!!d.guessed]));
   ret.push({seed,gap,n,ok,wrong,miss,extra,ms,examples});
 }
 return ret;
})()`,context);
console.log(JSON.stringify(results));
for(const [i,min] of [47,58].entries()){
 const r=results[i];
 assert.equal(r.n,[64,58][i]);
 assert(r.ok>=min&&r.extra<=[10,0][i]&&r.miss<=[1,0][i]);
 assert(r.examples.filter(group=>group.length===1&&group[0][0]==='13').length>=[3,5][i]);
}
