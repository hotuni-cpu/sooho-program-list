/* 핸드폰 저장 폴더: 「📁 저장 폴더 고르기」로 고른 폴더에 쓰고, 브라우저 저장이 지워져도 같은 폴더를 다시 고르면 받지 않는지. 폴더는 크롬의 진짜 폴더 손잡이(OPFS)로 흉내. (2026-12-19 수호: 「두 번째 여는데 자기 기기에서 꺼내는 건데 왜 이렇게 오래 걸려? 왜 매번 다운을 받냐?」)
   가짜 공유 서버. 바깥 통신 없음. node tests/open-from-device-check.cjs [viewer.html]  · DATA=<폴더> 면 그 폴더의 진짜 곡으로 시간만 잰다 */
process.chdir(require('path').resolve(__dirname,'..'));
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),A=require(dist+'/alphaTab.js'),st=new A.Settings(),DATA=process.env.DATA;
const primary='https://sooho-sound.hotuni.workers.dev',iso=s=>s.replaceAll(primary,'https://primary.invalid');
const html=iso(fs.readFileSync(process.argv[2]||'viewer.html','utf8').replace('    createApi();','    createApi();\n    window.T={S,get AUX(){return AUX;},mix(){setSound("mix");}};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>'));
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
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio']});const errs=[];let log=[];const D=new Map([['D:/AI/재이의 게임리스트/.keep',Buffer.from('')]]),has=p=>[...D.keys()].some(k=>k.startsWith(p+'/'));let home=true;
 const c=await b.newContext({viewport:{width:412,height:900},serviceWorkers:'block',hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36'});
 await c.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.phoneHere':'1','gpv.phone':'pc'});if(!localStorage.getItem('gpv.myInst'))localStorage.setItem('gpv.myInst','베이스');});
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);log.push(n);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});if(q.method()==='PUT')return json({ok:true});return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});

 await c.addInitScript(()=>{window.showDirectoryPicker=async()=>{window.picks=(window.picks||0)+1;return (await navigator.storage.getDirectory()).getDirectoryHandle(window.pickName||'녹음',{create:true});};});
 const start=async()=>{const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared);await p.waitForTimeout(1200);return p;};
 const open=async(p,name,all)=>{log=[];await p.evaluate(x=>{__gpvShared.open(x);},{...rows.find(x=>x.id===ids[0]),folderTitle:'시험곡',allParts:!!all});await p.waitForFunction(()=>T.S.score&&T.S.layoutReady&&T.AUX.name&&T.AUX.bytes);await p.waitForTimeout(9000);
  const big=log.filter(n=>/\.(audio|gp|mp3|pdf)$/.test(n)),r=await p.evaluate(async()=>{const out=[],w=async(d,p)=>{for await(const [n,h] of d)h.kind==='file'?out.push(p+n+'|'+(await h.getFile()).size):await w(h,p+n+'/');};await w(await navigator.storage.getDirectory(),'');return {files:out,picks:window.picks||0,btn:document.getElementById('shDirBtn').textContent,stem:!!T.AUX.stem};});console.log('\n## '+name+' 받은 파일 '+big.length+' · 폴더 파일 '+r.files.length+' · 단추 '+r.btn+' · 나눈 음원 '+r.stem);return {...r,big};};
 const pick=async p=>{await p.evaluate(()=>document.getElementById('shDirBtn').click());await p.waitForTimeout(400);};
 let p=await start();assert.equal(await p.evaluate(()=>document.getElementById('shDirBtn').hidden),false);let r=await open(p,'폴더를 안 고름');assert.equal(r.picks,0,'저절로 묻지 않음');assert.equal(r.files.length,0);
 await pick(p);await p.close();p=await start();r=await open(p,'고른 뒤 같은 곡(받아 둔 것을 채움)',true);console.log(r.files.join('\n'));assert.match(r.btn,/녹음\/sooho-program/);assert.equal(r.picks,0,'다시 묻지 않음');assert(!r.big.some(n=>n.endsWith('.audio')));
 for(const f of ['시험곡/시험곡(베이스).gp','시험곡/시험곡(일렉기타 1).gp','시험곡/시험곡.wav','목록.json'])assert(r.files.some(x=>x.startsWith('녹음/sooho-program/'+f+'|')),f);
 const wipe=async()=>{await p.goto('https://test.invalid/none');for(const n of ['gpv-last','sooho-stems'])await p.evaluate(n=>new Promise(ok=>{const q=indexedDB.deleteDatabase(n);q.onsuccess=q.onerror=q.onblocked=ok;}),n);await p.close();p=await start();await pick(p);};
 await wipe();r=await open(p,'브라우저 저장을 지운 뒤',true);assert.deepEqual(r.big.filter(n=>!n.endsWith('.mp3')),[],'악보·음원은 폴더에서');assert(r.stem);assert.equal(r.files.filter(x=>x.includes('나눈 음원/')).length,4);
 await wipe();r=await open(p,'한 번 더 지운 뒤',true);assert.deepEqual(r.big,[]);assert(r.stem);
 console.log(await p.evaluate(async()=>{window.pickName='sooho-program';const D=__gpvShared.songDir,n=await D.pick();return [n,(await D.root()).name];}).then(x=>{assert.deepEqual(x,['sooho-program','sooho-program']);return 'sooho-program 을 바로 고르면 한 번 더 만들지 않음';}));
 if(errs.length)console.log('오류',[...new Set(errs)]);console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
