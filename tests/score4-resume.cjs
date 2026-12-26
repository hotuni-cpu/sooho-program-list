'use strict';
// Synthetic silence and mock inference only. No network or model downloads.
const assert=require('node:assert/strict');
const stems=require('../stems-core.js'),voice=require('../whisper-core.js');
function cache(){
 const rows=new Map();
 return {read:async i=>structuredClone(rows.get(i)),save:async(i,x)=>rows.set(i,structuredClone(x))};
}
(async()=>{
 const a=new Float32Array(stems.TRAIN+24),progress4=cache();
 let calls=0,stop=false;
 const mock=async()=>{calls++;return {outXt:new Float32Array(stems.TRAIN*12).fill(0.125),outX:new Float32Array(stems.FR*stems.LE*24)};};
 await assert.rejects(stems.separate(a,a,mock,{progress4,cancelled:()=>stop,onProgress:n=>{if(n===1)stop=true;}}),/cancelled/);
 assert.equal(calls,1);
 const restored=await stems.separate(a,a,mock,{progress4});
 assert.equal(calls,2);
 assert.equal(restored.vocals[0][0],.125);
 assert.equal(restored.drums[1][a.length-1],.125);
 const x=new Float32Array(voice.SR*31),saved=cache();
 let runs=0;
 const options={progress4:saved,tok:{decode:()=>''},enc:async()=>{runs++;},dec:async ids=>{
   const logits=new Float32Array(ids.length*51866);
   logits[(ids.length-1)*51866+(ids.length===3?voice.TS0:voice.EOT)]=100;
   return {logits};
 }};
 await voice.transcribe(x,{...options,cancelled:()=>runs===1});
 assert.equal(runs,1);
 assert.equal((await saved.read(0)).seek,30);
 await voice.transcribe(x,options);
 assert.equal(runs,2);
 await voice.transcribe(x,options);
 assert.equal(runs,2);
 console.log('PASS: interrupted stem and transcription windows resume without re-running completed inference.');
})().catch(e=>{console.error(e);process.exitCode=1;});
