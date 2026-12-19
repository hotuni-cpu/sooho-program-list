// 공유 곡의 옛 판이 악보함에 여러 개 있어도 곡마다 가장 새 판만 확인하는지. 바깥 통신 없음.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../viewer.html'),'utf8');
const a=src.indexOf('async function sharedRefresh0(force) {'),b=src.indexOf('setTimeout(async () => { await waitDeviceIdle(); sharedRefresh(true)',a);assert(a>0&&b>a);
async function run(items,server){
  const n={json:0,gp:0,add:[]};const L={ready:Promise.resolve(true),loaded:Promise.resolve(),queue:Promise.resolve(),items,local:false};
  const SHR={get:async f=>{const id=f.split('.')[0];if(f.endsWith('.json')){n.json++;return {gp:true,at:server[id],gpName:id+'.gp'};}n.gp++;return new Uint8Array(3);}};
  const c={L,SHR,window:{__gpvShared:SHR},navigator:{onLine:true},shCheckAt:0,watch(){},SOUND_HOST:'x',fetch:async()=>{throw Error('blocked');},waitDeviceIdle:async()=>{},BOX:{get:async()=>null},LAST:{getKey:async()=>null,putKey:async()=>{}},fetchItem:async()=>{},prepareDeviceAudio:async()=>{},File,Uint8Array,console,setTimeout,
    addFiles:async(f,sh)=>{n.add.push(sh.id+'@'+sh.at);const same=L.items.find(x=>x.shared?.id===sh.id&&x.shared.at===sh.at);L.items=same?L.items.map(x=>x===same?{...x,at:1e6}:x):[{kind:'score',name:f[0].name,at:1e6,parts:[{}],shared:sh},...L.items];}};
  vm.runInNewContext(src.slice(a,b)+';globalThis.go=sharedRefresh0',c);await c.go(false);return {...n,L};
}
const it=(id,at)=>({kind:'score',name:id,at,parts:[{}],shared:{id,at}});
(async()=>{
  const list=()=>[it('a',50),...[40,30,20,10,10].map(x=>it('a',x)),it('b',7),it('b',7),{kind:'score',name:'내 것',parts:[{}]}];
  let r=await run(list(),{a:50,b:7});console.log('바뀐 것 없음: 확인',r.json,'악보 받기',r.gp,'쓰기',r.add.length);
  assert.equal(r.json,2);assert.equal(r.gp,0);assert.equal(r.add.length,0);
  r=await run(list(),{a:60,b:7});console.log('새 판 하나: 확인',r.json,'악보 받기',r.gp,'쓰기',r.add.join());
  assert.equal(r.json,2);assert.deepEqual(r.add,['a@60']);assert.equal(r.L.items.length,10);
  console.log('통과: 새 판은 한 번만 받고 옛 판은 그대로 남음');
})().catch(e=>{console.error(e.message);process.exit(1);});
