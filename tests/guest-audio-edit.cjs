// 연결 파트만 편집. 마디 수, 원본 ID, 템포는 동일. 합성한 실제 PCM을 비교한다.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);
  const results=await page.evaluate(async()=>{
   const {AT,S,SR,SNDC,VParts,PCMS,renderGuests}=viewerTest;
   const cache=new Map();
   SNDC.get=async(_,key)=>cache.get(key);
   SNDC.put=async(_,key,value)=>cache.set(key,value);
   let installed;
   VParts.install=async(id,key,hit)=>{VParts.slots.set(id,key);installed=hit;return true};
   const run=async (line,separate=false)=>{
    const sheet=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "Guitar" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+line,S.api.settings);
    const x={t:sheet.tracks[0],ver:'same-file',volume:1,mute:false,eq:Array(10).fill(0),fx:{}};
    let L=new Float32Array((separate?11:7)*SR),R=new Float32Array(L.length);
    if(!await renderGuests([x],sheet,{tickToAudio:t=>t*500/960},null,L,R,()=>true,separate))throw Error('render');
    if(separate)L=(await PCMS.toLR(installed)).L;
    return (separate?[0,2,4,6,8]:[0,2,4]).map(i=>L.subarray(i*SR,(i+1)*SR).reduce((sum,v)=>sum+v*v,0));
   };
   const original=':1 3.2 | r | 5.2', edited=':1 3.2 | 5.2 | r';
   const out=[];
   for(const s of [original,':1 r | r | 5.2',edited,edited,original])out.push(await run(s));
   const a=':1 6.3 | r | 7.3 | r | 2.3',b=':1 6.3 | r | r | r | 2.3';
   for(const s of [a,b,b,a])out.push(await run(s,true));
   return out;
  });
  console.log(results);
  const [before,front,late,repeat,undo]=results;
  assert(before[0]>0&&before[2]>0&&front[0]===0);
  assert(late[1]>before[1]*3&&late[2]<before[2]/3,'later edit replayed old audio');
  assert.deepEqual(late,repeat);assert.deepEqual(before,undo);
  const [a,b,again,restored]=results.slice(5);
  assert(a[2]>0&&b[2]<a[2]/3&&b[4]>0);
  assert.deepEqual(b,again);assert.deepEqual(a,restored);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
