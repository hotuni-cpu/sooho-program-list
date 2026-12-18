// node tests/guitar-tones.cjs — 보컬과 기타 TAB가 나란히 있는 악보
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=f=>fs.readFileSync(require.resolve('../'+f),'utf8');
require('../score-v3.js');
const w=800,h=300,gray=new Uint8Array(w*h).fill(255);
for(let i=0;i<6;i++)for(let y=60+23*i;y<64+23*i;y++)gray.fill(0,y*w+40,y*w+760);
// 긴 빔이 6번 줄 바로 위에 붙고 중간은 끊긴 경우
for(let y=166;y<175;y++)gray.fill(0,y*w+80,y*w+510-(y-166)*10);
const staff=ScoreV3.staves(gray,w,h);
assert.equal(staff.length,1);
assert.equal(staff[0].lines.length,6);
assert.equal(staff[0].bot,176.5);
const scan=source('tabscan.js'), viewer=source('viewer.html'),ctx={root:{}};
vm.runInNewContext(scan.slice(scan.indexOf('  function guitarTone('),scan.indexOf('  function partEdgeList(')),ctx);
const start=viewer.indexOf('    S.partFiles = async');
const assign=vm.runInNewContext('(P)=>{'+viewer.slice(viewer.indexOf('const TG = window.TabGP, parts',start),viewer.indexOf('      // 단일 파트',start))+'return names}',{window:{}});
async function names(a,b,bass=false){
 const c={_partText:[{x:100,y:125,str:a},{x:100,y:325,str:b},{x:120,y:60,str:'Acoustic Gt.'}]};
 const tabs=[150,350].map((top,k)=>({top,x0:100,gap:20,lines:Array(k&&bass?4:6)}));
 const types=await ctx.partTones([c],{systems:[{mi:0,nb:{},tabs}],tabParts:2});
 const parts=[{kind:'melody'},...tabs.map((t,k)=>({kind:'tab',guitarType:types[k],tab:{instrument:t.lines.length===4?'bass4':'acoustic'}}))];
 return Array.from(assign({parts}));
}
(async()=>{
 assert.deepEqual(await names('Over Drive →','Acoustic Gt. →'),['보컬','일렉기타 1','통기타']);
 assert.deepEqual(await names('통기타','Electric Guitar'),['보컬','통기타','일렉기타 1']);
 assert.deepEqual(await names('Guitar 1','Guitar 2'),['보컬','일렉기타 1','일렉기타 2']);
 assert.deepEqual(await names('Distortion','Acoustic Bass',true),['보컬','일렉기타 1','베이스']);
 assert.equal(ctx.guitarTone('A.Gtr.'),'acoustic');
 assert.equal(ctx.guitarTone('Electric / Acoustic'),'');
 console.log('PASS guitar tones and staff next to beam');
})().catch(e=>{console.error(e);process.exitCode=1;});
