/* 빠진 가사 학습만 R2 로 올리는지: 있는 것은 덮어쓰지 않음·권한 없으면 안 올림·합주 중 쉼·실패하면 다음에 다시 */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'../viewer.html'),'utf8');
const a=src.indexOf('      async function lyricFill() {'),b=src.indexOf('      setTimeout(lyricFill',a);assert(a>0&&b>a);
async function run(o){
  const store=new Map(Object.entries(o.store||{key:1}).filter(([k])=>k!=='key'));if(o.key!==false)store.set('sooho.shKey','k');
  const put=[],state=[],have=o.have||[];
  const root={fetch:async u=>{const q=new URL(u);const p=q.searchParams.get('p');if(o.listFail)return{ok:false,status:403};
      const m=have.filter(n=>n.startsWith(p)),c=+(q.searchParams.get('c')||0);return{ok:true,json:async()=>({items:m.slice(c,c+1).map(name=>({name})),cursor:c+1<m.length?String(c+1):null})};},
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v)}};
  const ctx={window:{},setTimeout:(f)=>setImmediate(f),Date,Set,Promise,encodeURIComponent,URL,...root,
    shInClaude:()=>o.claude!==false,ENS:{on:!!o.ens},
    SoohoR2:{host:'https://x.test',nameOf:p=>p.split('/').join('__')+'.json',put:async(p,d)=>{if((o.fail||[]).includes(p))throw Error('x');put.push(p);}},
    H:{state:()=>({owner:o.owner!==false}),colAll:async c=>(o.db||{sttFix:['a','b'],vox:['lessons','song_1','done_2']})[c].map(id=>({id,data:{v:1}})),docSet:(p,d)=>state.push([p,d])}};
  ctx.window.SoohoR2=ctx.SoohoR2;vm.createContext(ctx);vm.runInContext(src.slice(a,b)+';globalThis.go=lyricFill',ctx);await ctx.go();
  return{put,state,done:store.get('sooho.r2Lyric1')};
}
(async()=>{
  let r=await run({have:['sttFix__a.json','vox__lessons.json','vox__zz.json']});
  assert.deepEqual(r.put,['sttFix/b','vox/song_1','vox/done_2']);assert.equal(r.done,'done');assert.equal(r.state[0][1].ok,3);
  r=await run({fail:['vox/song_1']});assert.equal(r.done,undefined);assert.equal(r.put.length,4);
  for(const o of [{listFail:true},{key:false},{owner:false},{ens:true},{claude:false},{store:{'sooho.r2Lyric1':'done'}}]){r=await run(o);assert.equal(r.put.length,0,JSON.stringify(o));}
  console.log('빠진 가사만 올리기 통과');
})().catch(e=>{console.error(e);process.exit(1);});
