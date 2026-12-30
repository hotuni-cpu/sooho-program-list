// 합성 표본만 사용한다. 첫 재생과 임시 저장본 교체 뒤의 재생을 비교한다.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const v=read('viewer.html'), w=read('sstretch.js');
function section(src,a,b){let i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i,a);return src.slice(i,j)}
const S={score:{},origAudio:{}}, AUX={sync:{skips:[[1,3]]}}, WARP={bytes:S.origAudio,sig:'cut'},STP={};
const plan={sig:'cut',inT:[0,1,2],outT:[0,1,2],skips:AUX.sync.skips};
const api=new Function('S','AUX','WARP','STP','auxWarpPlan',
 section(v,'  const skipsOf =','  async function syncStem')+
 section(v,'  const playbackPlans = ', '  const stpAe =')+
 ';return {stpMap,skipCut,skipAdd}')(S,AUX,WARP,STP,()=>plan);
assert.equal(api.stpMap(1)[0],3);
WARP.bytes={};WARP.sig='other';
assert.equal(api.stpMap(1)[0],3,'cache change must not restore removed sound');
assert.equal(api.stpMap(1,true)[0],1);
const Proc=new Function('sampleRate','function Proc(){};'+section(w,'    Proc.prototype.msg =','    Proc.prototype.process =')+'return Proc;')(4);
const samples=Int16Array.from({length:28},(_,i)=>i+1);
for(const chunked of [false,true]){
 const p=Object.assign(new Proc(),{g:{a:1},gNow:{},st:{},port:{postMessage(){}}});
 if(chunked){
   p.msg({stem:'a',frames:28,chunk:5,serial:1});
   p.msg({part:'a',serial:1,i:0,buf:Int16Array.from(Array.from(samples).flatMap(x=>[x,x])).buffer});
 }else p.msg({stem:'a',L:samples});
 const play=(start,n)=>{
   const L=new Float32Array(n),R=new Float32Array(n);
   p.mix(start,n,L,R,0,true);assert.deepEqual(L,R);
   return Array.from(L,x=>x*32768);
 };
 const cuts=api.skipAdd(AUX.sync,2,3);
 assert.deepEqual(cuts,[[1,3],[4,5]]);
 const expected=[1,2,3,4,13,14,15,16,21,22,23,24,25,26,27,28];
 for(const copy of [cuts,JSON.parse(JSON.stringify(cuts))]){
   p.msg({cuts:copy});
   for(let i=0;i<3;i++)assert.deepEqual(play(0,16),expected);
   assert.deepEqual(play(3,8),expected.slice(3,11));
   assert.equal(p.sourceFrame(4),12);
   assert.deepEqual(Array.from(api.skipCut(Float32Array.from(samples),4,{skips:copy})),expected);
 }
 p.msg({cuts:[]});assert.deepEqual(play(0,28),Array.from(samples));
 p.msg({cuts:[[0,1],[5,1e9]]});assert.deepEqual(play(15,3),[20,0,0]);
}
console.log('audio-edit-replay OK');
