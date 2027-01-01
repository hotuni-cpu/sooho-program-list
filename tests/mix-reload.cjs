const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch();try{
const page=await viewerPage(b,false,async p=>{
p.on('pageerror',e=>console.log(e.message.slice(0,120)));
await p.route('**/bass-real/*',r=>r.fulfill({path:'bass-real/'+r.request().url().split('/').pop()}));
await p.addInitScript(src=>{AudioWorklet.prototype.addModule=function(){return Worklet.prototype.addModule.call(this,URL.createObjectURL(new Blob([src],{type:'application/javascript'}))) }},require('fs').readFileSync('sstretch.js','utf8'));
await p.addInitScript(()=>{window.counts=[0,0,0];document.addEventListener('DOMContentLoaded',()=>{
const {SNDC,VParts}=viewerTest;
const init=VParts.init;
VParts.init=function(...args){window.started=performance.now();return init.apply(this,args)};
window.addEventListener('sooho-score-ready',()=>window.loaded=performance.now());
const get=SNDC.get;SNDC.get=async function(...args){const v=await get.apply(this,args);if(args[0]==='part')counts[v?0:1]++;return v};
window.addEventListener('sooho-mix-ready',()=>{counts[2]++;window.ms=performance.now()});
})})});
await page.evaluate(async()=>{
const {AT,S,LAST}=viewerTest;
const sc=AT.importer.ScoreLoader.loadAlphaTex(' . '+Array.from({length:5},(_,i)=>'\\track "test'+i+'" \\instrument 27 '+Array(8).fill(':4 1.3 r r r').join(' | ')).join(' '),S.api.settings);
const a=new Uint8Array(44+16000*16),d=new DataView(a.buffer);
for(const [i,t] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])a.set(new TextEncoder().encode(t),i);
for(const [i,v] of [[4,a.length-8],[16,16],[24,8000],[28,16000],[40,a.length-44]])d.setUint32(i,v,true);
for(const [i,v] of [[20,1],[22,1],[32,2],[34,16]])d.setUint16(i,v,true);
sc.backingTrack=new AT.model.BackingTrack();sc.backingTrack.rawAudioFile=a;
await LAST.put({at:Date.now(),files:[{name:'speed.gp',blob:new Blob([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)])}]});
});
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