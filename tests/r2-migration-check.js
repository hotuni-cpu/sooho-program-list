// 클로드 기록 → R2 옮기기는 클로드 안에서만 돈다. 깃허브 버전은 R2 가 곧 저장소라서 돌면 전체를 제자리에 다시 쓴다. 바깥 통신 없음.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../viewer.html'),'utf8');
const a=src.indexOf('(function learnHook() {'),b=src.indexOf("const SOUND_MAX = 95",a);assert(a>0&&b>a);
async function run(claude){
  const store={'sooho.shKey':'fixture'},jobs=[],calls={read:[],write:0,done:0};
  const H={docSet(){},state:()=>({owner:true,id:'u'}),colAll:async n=>{calls.read.push(n);return [{id:'x',data:{at:1}}];}};
  const R={put:async()=>{calls.write++;},music:{enabled:async()=>true,capture(){}}};
  const window={AIHelp:H,SoohoR2:R};if(claude)window.claude={use(){}};
  const c={window,SoohoR2:R,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}},SOUND_HOST:'https://test.invalid',LEARN_MAP:{'syncOk/':1},learnName:p=>p,learnPut:async()=>{calls.write++;return true;},learnQ:()=>({}),shInClaude:()=>claude,shMcpCall:async()=>({status:200}),shB64:()=>'',fetch:async()=>{throw Error('blocked');},console,URL,Blob,setTimeout:(f,ms)=>{if(ms>=60000)jobs.push(f);else if(ms>0)Promise.resolve().then(f);else Promise.resolve().then(f);return 1;},clearTimeout(){}};
  vm.runInNewContext(src.slice(a,b),c);
  for(const j of jobs)await j();
  return {...calls,jobs:jobs.length};
}
(async()=>{
  const git=await run(false),cl=await run(true);
  console.log('깃허브 버전 읽은 묶음',git.read.length,'쓰기',git.write,'/ 클로드 버전 읽은 묶음',cl.read.length,'쓰기',cl.write);
  assert.equal(git.jobs,3);assert.equal(git.read.length,0);assert.equal(git.write,0);
  assert(cl.read.length>30&&cl.write>30);
  console.log('통과');
})();
