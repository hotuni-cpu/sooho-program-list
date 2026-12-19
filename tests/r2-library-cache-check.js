// 내 악보함: 다시 열 때 바뀐 악보만 받는지. 가짜 서버만 쓰고 바깥 통신 없음.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../r2db.js'),'utf8'),P='data/users/u/library/items',pre='data__users__u__library__items__';
const files=new Map();let at=1000;const put=(id,d)=>files.set(pre+id+'.json',{at:++at,body:JSON.stringify(d)});
for(let i=0;i<75;i++)put('s'+i,{name:'곡'+i,at:i,parts:[{id:'lib__'+i}]});
const store={'sooho.shKey':'fixture'};let log=[],fail=false;
const ls={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];},key:i=>Object.keys(store)[i],get length(){return Object.keys(store).length;}};
const server=async(u,o={})=>{const x=new URL(u),n=decodeURIComponent(x.pathname.split('/')[3]||''),m=o.method||'GET';if(fail)return new Response('',{status:503});
  if(!n){log.push('list');return Response.json({items:[...files].filter(f=>f[0].startsWith(x.searchParams.get('p'))).map(([name,f])=>({name,at:f.at,size:f.body.length}))});}
  log.push(m);if(m==='PUT'){files.set(n,{at:++at,body:o.body});return Response.json({ok:true});}
  return files.has(n)?new Response(files.get(n).body):new Response('',{status:404});};
async function open(p=P){log=[];const w={document:{hidden:false,addEventListener(){},removeEventListener(){}}};
  vm.runInNewContext(src,{window:w,localStorage:ls,fetch:server,URL,Response,TextEncoder,setTimeout,clearTimeout,Map,Set,Promise,console});
  let un;const snap=await new Promise((r,j)=>{un=w.SoohoR2.raw.collection(p).orderBy('at','desc').onSnapshot(r,j);});return {w,un,ids:snap.docs.map(d=>d.id),data:snap.docs.map(d=>d.data()),gets:log.filter(x=>x==='GET').length,lists:log.filter(x=>x==='list').length};}
(async()=>{
  let a=await open();a.un();assert.equal(a.gets,75);const first=JSON.stringify(a.data);console.log('처음 열 때 악보 받기',a.gets);
  let b=await open();b.un();console.log('다시 열 때 악보 받기',b.gets,'목록',b.lists);assert.equal(b.gets,0);assert.equal(b.lists,1);assert.equal(JSON.stringify(b.data),first);
  put('s3',{name:'바꾼 곡',at:500,parts:[{id:'lib__3'}]});put('new',{name:'새 곡',at:600,parts:[]});files.delete(pre+'s4.json');
  b=await open();b.un();assert.equal(b.gets,2);assert.deepEqual([...b.ids.slice(0,2)],['new','s3']);assert(!b.ids.includes('s4'));assert.equal(b.data[1].name,'바꾼 곡');console.log('하나 바꾸고 하나 더하고 하나 지움 → 받기',b.gets);
  store['sooho.r2lib.v1']='{깨짐';b=await open();b.un();assert.equal(b.gets,75);
  b=await open();await b.w.SoohoR2.raw.doc(P+'/s5').set({name:'여기서 고침',at:700,parts:[]});await new Promise(r=>setTimeout(r,1700));b.un();b=await open();b.un();assert.equal(b.gets,0);assert.equal(b.data[0].name,'여기서 고침');
  b=await open('data/users/other/library/items');b.un();assert.equal(b.ids.length,0);b=await open();b.un();assert.equal(b.ids.length,75);
  delete store['sooho.shKey'];vm.runInNewContext(src,{window:{},localStorage:ls,fetch:server,setTimeout,clearTimeout});assert(!store['sooho.r2lib.v1']);
  console.log('통과: 같은 내용, 바뀐 것·지운 것 반영, 깨진 복사본, 다른 계정, 암호 없는 기기에서 지움');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
