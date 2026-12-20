const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('viewer.html','utf8');
const src=html.slice(html.indexOf('  function stpPost('),html.indexOf('  STP.timer = setInterval'));
const names=['drums','bass','other','vocal','guitar','piano'];
const STP={key:'',failed:'',loading:'',sticky:'',ready:false,ctx:{sampleRate:44100,currentTime:1}};
const reads=[],posts=[],help={en:true,all:1,g:{},on:{piano:true}},ENS={on:true},AUX={stem:{key:'one'},mix:{}};
let bytes=0,first=null,start=performance.now();
STP.node={port:{postMessage(d){if(d.stem){bytes+=d.L.byteLength+d.R.byteLength;posts.push(d.stem)}if(d.play&&first===null)first=performance.now()-start}}};
const E={SOURCES:names,SR:44100,isPlainMix:()=>false,effGains:()=>({}),stemInt16:async(k,n)=>{
 reads.push(k+'/'+n);await new Promise(r=>setTimeout(r,10));return new Int16Array(2*44100*12).fill(900);
}};
const env={STP,ENS,AUX,STEM:()=>E,stpNode:async()=>STP.node,metCtx:()=>STP.ctx,window:{},setTimeout,performance,console,
 CLK:{silent:true,wall0:0},helpCfg:()=>help,helpTickSec:()=>0,clockNowTick:()=>0,ensSpeed:()=>1, S:{},WARP:{},JANK:{mark(){}},stemNote(){}};
vm.runInNewContext(src,env);
const tick=env.stpTick;
async function drain(){for(let i=0;STP.loading&&i<500;i++)await new Promise(r=>setTimeout(r,3));assert(!STP.loading);assert(!STP.failed)}
(async()=>{
 tick();await drain();
 console.log(JSON.stringify({reads:reads.length,bytes,firstPlayCommandMs:Math.round(first),stems:posts}));
 if(process.argv.includes('--before'))return;
 assert.deepEqual(posts,['piano']);assert(first!==null);
 help.on.bass=true;tick();assert.equal(STP.mode,'help');await drain();assert.deepEqual(posts,['piano','bass']);
 help.on.piano=false;tick();help.on.piano=true;tick();await drain();assert.equal(reads.length,2);
 ENS.on=false;tick();await drain();assert.equal(STP.ready,true);assert.equal(new Set(posts).size,6);assert.equal(reads.length,6);
 ENS.on=true;AUX.stem.key='two';tick();await new Promise(r=>setTimeout(r,3));AUX.stem.key='three';tick();await drain();
 assert.equal(STP.key,'three');assert.equal(posts.length,8);
 help.en=false;tick();AUX.stem=null;tick();assert.equal(STP.key,'');
 const pending=new Map(), S={mixToken:0,sound:'mix',hasAudio:true}, MET={counting:true},CLK={silent:false};
 let builds=0,seq=0;
 const test={S,MET,CLK,ENS,GPV_BOOST:{level:'normal'},prepStart(){},prepEnd(){},
   setTimeout(f){pending.set(++seq,f);return seq},clearTimeout(i){pending.delete(i)},
   async buildMixRun(){builds++}};
 vm.runInNewContext(html.slice(html.indexOf('  function scheduleMix('),html.indexOf('  function synthKeyNow('))+
   html.slice(html.indexOf('  async function buildMix('),html.indexOf('  async function buildMixRun(')),test);
 const step=async()=>{const [i,f]=pending.entries().next().value;pending.delete(i);await f()};
 test.scheduleMix(0);await step();assert.equal(builds,0);
 MET.counting=false;CLK.silent=true;await step();assert.equal(builds,0);
 ENS.on=false;await step();await step();assert.equal(builds,1);
 ENS.on=true;test.scheduleMix(0,true);await step();assert.equal(builds,2);
 console.log('PASS add, mute, restore, switch during load, release');
})().catch(e=>{console.error(e);process.exitCode=1});
