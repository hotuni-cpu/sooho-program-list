const {chromium,viewerPage,localMix,stageMix}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch();try{
const page=await viewerPage(b,false,async p=>{
p.on('pageerror',e=>console.log(e.message.slice(0,120)));
await localMix(p);
await p.addInitScript(()=>{window.counts=[0,0,0];document.addEventListener('DOMContentLoaded',()=>{
const {SNDC,VParts}=viewerTest;
const init=VParts.init;
VParts.init=function(...args){window.started=performance.now();return init.apply(this,args)};
window.addEventListener('sooho-score-ready',()=>window.loaded=performance.now());
const get=SNDC.get;SNDC.get=async function(...args){const v=await get.apply(this,args);if(args[0]==='part')counts[v?0:1]++;return v};
window.addEventListener('sooho-mix-ready',()=>{counts[2]++;window.ms=performance.now()});
})})});
await stageMix(page);
const times=[];
for(let i=0;i<=10;i++){
await page.reload();
await page.waitForFunction(()=>window.ms&&viewerTest.S.mixReady,null,{timeout:12000}).catch(async e=>{console.log(await page.evaluate(()=>[viewerTest.S.fileName,viewerTest.S.sound,viewerTest.S.hasAudio,counts,viewerTest.VParts.ready]));throw e});
await page.waitForTimeout(250);
const row=await page.evaluate(()=>[Math.round(ms),...counts,viewerTest.VParts.slots.size]);const delay=await page.evaluate(()=>Math.round(started-loaded));
console.log(i,row,delay);
assert.deepEqual(row.slice(1),i?[5,0,1,5]:[0,5,1,5]);
assert.ok(Number.isFinite(delay)&&delay<600,'first layout delayed mix '+delay);
if(i)times.push(row[0]);
}
console.log('median',(times.sort((a,b)=>a-b)[4]+times[5])/2);
}finally{await b.close()}})();