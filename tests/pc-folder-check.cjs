/* PC 곡 폴더(D:/AI/수호의 프로그램/수호 악보함): 저장한 뒤 브라우저 저장이 비어 있어도 서버에서 받지 않는지. 실제 PC 도우미(pc-helper)의 파일 부분을 임시 폴더로 흉내. (2026-12-19 수호: 「두 번째 여는데 자기 기기에서 꺼내는 건데 왜 이렇게 오래 걸려? 왜 매번 다운을 받냐?」)
   가짜 공유 서버. 바깥 통신 없음. node tests/open-from-device-check.cjs [viewer.html]  · DATA=<폴더> 면 그 폴더의 진짜 곡으로 시간만 잰다 */
process.chdir(require('path').resolve(__dirname,'..'));
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),A=require(dist+'/alphaTab.js'),st=new A.Settings(),DATA=process.env.DATA;
const primary='https://sooho-sound.hotuni.workers.dev',iso=s=>s.replaceAll(primary,'https://primary.invalid');
const html=iso(fs.readFileSync(process.argv[2]||'viewer.html','utf8').replace('    createApi();','    createApi();\n    window.T={S,LAST,get AUX(){return AUX;},mix(){setSound("mix");}};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
const wav=(sec,f)=>{const n=44100*sec,b=Buffer.alloc(44+n*4);b.write('RIFF',0);b.writeUInt32LE(36+n*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(44100,24);b.writeUInt32LE(176400,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);for(let i=0;i<n;i++){const v=Math.round(Math.sin(i*f*6.28318/44100)*6000*(i%22050<9000?1:.2));b.writeInt16LE(v,44+i*4);b.writeInt16LE(v,46+i*4);}return b;};
const files={},folder='f'.repeat(24);let rows=[{id:folder,title:'시험곡',kind:'folder',folder:'',files:{}}],ids=[];
if(DATA){const a=fs.readFileSync(DATA+'/a.mp3');for(const f of fs.readdirSync(DATA))if(/^[a-f0-9]{24}\.(gp|json)$/.test(f))files[f]=fs.readFileSync(DATA+'/'+f);
  rows=JSON.parse(fs.readFileSync(DATA+'/list.json')).items.filter(x=>files[x.id+'.json']);
  for(const k of Object.keys(files))if(k.endsWith('.json')){const d=JSON.parse(files[k]);if(d.hasAudio){d.audioHash=sha(a);d.type='audio/mpeg';d.name='시험.mp3';files[d.audioId+'.audio']=a;files[k]=Buffer.from(JSON.stringify(d));}}
  ids=['87a07ebd20cf192b96f59ba4','5ea3a069bfb84464690ffb26'];
}else{const a=wav(40,220),h=sha(a),aid='e'.repeat(24);files[aid+'.audio']=a;files['stm1-'+h.slice(0,24)+'.json']=Buffer.from(JSON.stringify({v:1,stems:['vocals','bass','drums','other'],at:1}));
  for(const [k,f] of [['vocal',110],['bass',55],['drums',330],['other',220]])files['stm1-'+h.slice(0,24)+'.s-'+k+'.mp3']=wav(40,f);
  [['베이스','\\tuning G2 D2 A1 E1 \\instrument 33'],['일렉기타 1','\\instrument 30'],['일렉기타 2','\\instrument 29']].forEach(([part,tu],i)=>{const id=String(i+1).repeat(24),name='시험곡('+part+').gp';
    const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "'+part+'" \\staff {tabs} '+tu+' '+Array(20).fill(':4 3.4 2.3 0.3 1.2').join(' | '),st);sc.title='시험곡';files[id+'.gp']=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
    const d={v:2,title:'시험곡('+part+')',folder,gpName:name,gp:true,hasAudio:true,audioId:aid,audioHash:h,key:'aud:시험곡('+part+')|20|1',name:'시험곡.wav',type:'audio/wav',sync:{bpm:120,off:0,keep:true},stems:[],at:1000+i};files[id+'.json']=Buffer.from(JSON.stringify(d));ids.push(id);
    rows.push({id,title:d.title,at:d.at,kind:'score',folder,gpName:name,sound:false,files:{gp:true,stems:[]}});});}
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio']});const errs=[];let log=[];const notes=[];const D=new Map([['D:/AI/수호의 프로그램/.keep',Buffer.from('')]]),has=p=>[...D.keys()].some(k=>k.startsWith(p+'/'));let home=true;
 const run=async(name,id,all,resume)=>{const c=await b.newContext({viewport:{width:1160,height:900},serviceWorkers:'block',userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'});
 await c.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.phoneHere':'1','gpv.phone':'pc'});if(!localStorage.getItem('gpv.myInst'))localStorage.setItem('gpv.myInst','베이스');});
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);log.push(n);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});if(q.method()==='PUT'){const t=q.postData()||'';if(t.includes('sooho-songdir'))notes.push(JSON.parse(t));return json({ok:true});}return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});
 await c.exposeFunction('__pc',(op,p,d)=>{p=p.replace(/\\/g,'/');if(op==='readdir'){if(!has(p))throw Error('없음');const s=new Set([...D.keys()].filter(k=>k.startsWith(p+'/')&&(home||!k.includes('수호의 프로그램'))).map(k=>k.slice(p.length+1).split('/')[0]));return [...s].map(name=>({name,isFile:D.has(p+'/'+name),isDirectory:!D.has(p+'/'+name)}));}
  if(op==='write'){D.set(p,Buffer.from(d,'base64'));return true;}if(op==='rename'){d=d.replace(/\\/g,'/');if(!D.has(p))throw Error('없음 '+p);D.set(d,D.get(p));D.delete(p);return true;}if(op==='rmdir'){if(has(p))throw Error('ENOTEMPTY');return true;}if(op==='mkdir')return true;if(!D.has(p))throw Error('없음 '+p);return op==='stat'?{size:D.get(p).length}:D.get(p).toString('base64');});
 await c.addInitScript(()=>{const u=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0)),e=b=>{let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s);};
  const fs={readdir:p=>__pc('readdir',p),mkdir:p=>__pc('mkdir',p),stat:p=>__pc('stat',p),readFile:async(p,enc)=>{const b=u(await __pc('read',p));return enc?new TextDecoder().decode(b):b;},writeFile:(p,d)=>__pc('write',p,e(typeof d==='string'?new TextEncoder().encode(d):d)),rename:(a,b)=>__pc('rename',a,b),rmdir:p=>__pc('rmdir',p)};
  Object.defineProperty(window,'SoohoPC',{get:()=>({desktop:async()=>({fs,permissions:{state:async()=>window.perm||'granted',request:async()=>{window.asks=(window.asks||0)+1;window.perm='granted';return {'full-access':'granted'};}}})}),set(){}});});
 const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));log=[];await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared);await p.waitForTimeout(1500);
 await p.evaluate(x=>{__gpvShared.open(x);},{...rows.find(x=>x.id===id),folderTitle:'시험곡',allParts:!!all});await p.waitForFunction(()=>T.S.score&&T.S.layoutReady&&T.AUX.name&&T.AUX.bytes);await p.waitForTimeout(9000);
 const big=log.filter(n=>/\.(audio|gp|mp3|pdf)$/.test(n)),r={big,stem:await p.evaluate(()=>!!T.AUX.stem)};
 if(resume){for(const k of [...D.keys()])if(k.includes('수호 악보함'))D.delete(k);log=[];notes.length=0;/* 싱크를 다시 저장한 곡은 음원 기록에 공유 표시(sharedHash)가 없다 — 그래도 원본 음원이 폴더에 들어가야 한다 (12-19 21:54 수호: 「원본 음원은 왜 없어?」) */
  await p.evaluate(async()=>{const db=await T.LAST.open(),keys=await new Promise(r=>{const q=db.transaction('kv').objectStore('kv').getAllKeys();q.onsuccess=()=>r(q.result);});for(const k of keys){if(String(k).startsWith('audix:'))await T.LAST.delKey(k);else if(String(k).startsWith('aud:')){const v=await T.LAST.getKey(k);if(v?.sharedHash){delete v.sharedHash;await T.LAST.putKey(k,v);}}}});
  await p.evaluate(()=>{window.perm='prompt';const D=__gpvShared.songDir;D.p=null;D.asked=false;T.S.partResumeLink={id:T.S.shItem.id};T.S.shItem=null;return D.keep();});assert.equal(D.size,1,'권한이 없으면 쓰지 않음');
  await p.mouse.click(5,300);await p.waitForTimeout(14000);r.asks=await p.evaluate(()=>window.asks);r.got=log.filter(n=>/\.(audio|gp|mp3)$/.test(n));r.notes=notes.at(-1);}
console.log('\n## '+name+' 받은 파일 '+big.length+' · 폴더 파일 '+(D.size-1)+' · 나눈 음원 '+r.stem);await c.close();return r;};
 home=false;const r0=await run('폴더가 없을 때',ids[0]);assert.equal(D.size,1,'폴더가 없으면 쓰지 않음');assert(r0.stem);home=true;
 const r1=await run('처음',ids[0],true),R='D:/AI/수호의 프로그램/수호 악보함/';console.log([...D.keys()].map(k=>k.replace(R,'')).join('\n'));assert(r1.big.length>=8);
 for(const f of ['시험곡/시험곡(베이스).gp','시험곡/시험곡(일렉기타 1).gp','시험곡/시험곡(일렉기타 2).gp','시험곡/시험곡.wav','목록.json'])assert(D.has(R+f),f);assert.equal([...D.keys()].filter(k=>k.includes('/나눈 음원/')).length,4);
 for(const [k,f] of Object.entries(JSON.parse(D.get(R+'목록.json')).files))assert.equal(D.get(R+f.p).length,f.size,k);
 /* 예전 판이 공유 폴더 이름으로 만든 폴더(곡 하나에 폴더 둘)는 곡 폴더 하나로 모은다 — 받지 않고, 지우지 않고 (2026-12-19 21:59 수호: 「뭐라할까는 왜 폴더가 2개야」) */
 {const ix=JSON.parse(D.get(R+'목록.json')),n0=D.size;for(const f of Object.values(ix.files))if(f.p.includes('나눈 음원')||f.p.includes('일렉기타 1')){const q=f.p.replace(/^시험곡\//,'옛 폴더/');D.set(R+q,D.get(R+f.p));D.delete(R+f.p);f.p=q;}D.set(R+'목록.json',Buffer.from(JSON.stringify(ix)));assert(has(R+'옛 폴더'));
  const rm=await run('폴더가 둘로 나뉜 곡',ids[0],true);assert.deepEqual(rm.big,[],'모을 때 받지 않음');assert(!has(R+'옛 폴더'),'옛 폴더가 남음: '+[...D.keys()].filter(k=>k.includes('옛 폴더')));assert.equal(D.size,n0);for(const [k,f] of Object.entries(JSON.parse(D.get(R+'목록.json')).files)){assert(f.p.startsWith('시험곡/'),f.p);assert.equal(D.get(R+f.p).length,f.size,k);}}
 const r2=await run('브라우저 저장이 빈 새 창(다른 버전)',ids[0],true);assert.deepEqual(r2.big,[],'폴더에 있는 것은 받지 않음');assert(r2.stem);
 const beforeResume=new Map(D); // 이어 열기 시험에서 지운 가상 폴더는 다음 시험 전에 복원한다.
 const rs=await run('켤 때 이어서 열린 곡',ids[0],false,true);console.log([...D.keys()].map(k=>k.replace(R,'')).join(' · '),JSON.stringify(rs.notes.rows.map(x=>x.s)));assert.equal(rs.asks,1);assert.deepEqual(rs.got,[],'받지 않고 채움');for(const f of ['시험곡/시험곡(베이스).gp','시험곡/시험곡.wav','시험곡/나눈 음원/보컬.mp3','목록.json'])assert(D.has(R+f),f);assert(rs.notes.rows.some(x=>x.s==='저장함'));
 D.clear();for(const [k,v] of beforeResume)D.set(k,v);
 const nm=ids[0]+'.json',d=JSON.parse(files[nm]);d.at+=99;files[nm]=Buffer.from(JSON.stringify(d));rows.find(x=>x.id===ids[0]).at=d.at;const r3=await run('새 판이 올라온 뒤',ids[0]);assert.deepEqual(r3.big,[ids[0]+'.gp'],'새 판 악보만 받음');
 const keys=Object.keys(JSON.parse(D.get(R+'목록.json')).files).filter(k=>k.startsWith('gp:'+ids[0]));assert.equal(keys.length,1);assert(keys[0].endsWith('|'+d.at));
 D.set(R+'시험곡/시험곡.wav',Buffer.from('broken'));const r4=await run('폴더 음원이 깨졌을 때',ids[0]);assert.deepEqual(r4.big,[ids[1].replace(/./g,'e')+'.audio'],'깨진 음원은 다시 받음');
 if(errs.length)console.log('오류',[...new Set(errs)]);console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
