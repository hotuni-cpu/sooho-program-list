/* 노란 앱이 연 탭: 폴더를 고르지 않고 앱(가짜, ws://127.0.0.1:47615/fs)이 내장 저장공간/sooho-program 에 쓰는지, 다시 열 때 받지 않는지, 허락이 없으면 조용히 예전대로인지.
   (2026-12-19 22:09 수호: 「사람들이 그걸 하겠어? 지금부터라도 거기로 받게 고치라고」) 가짜 공유 서버, 바깥 통신 없음. node tests/app-folder-check.cjs [viewer.html] */
process.chdir(require('path').resolve(__dirname,'..'));
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),A=require(dist+'/alphaTab.js'),st=new A.Settings();
const primary='https://sooho-sound.hotuni.workers.dev',iso=s=>s.replaceAll(primary,'https://primary.invalid');
const html=iso(fs.readFileSync(process.argv[2]||'viewer.html','utf8').replace('    createApi();','    createApi();\n    window.T={S,get AUX(){return AUX;},auto(f){return shAutoUpdate(f);},soon(){shAutoSoon();}};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>'));
const H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
const wav=(sec,f)=>{const n=44100*sec,b=Buffer.alloc(44+n*4);b.write('RIFF',0);b.writeUInt32LE(36+n*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(44100,24);b.writeUInt32LE(176400,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);for(let i=0;i<n;i++){const v=Math.round(Math.sin(i*f*6.28318/44100)*6000*(i%22050<9000?1:.2));b.writeInt16LE(v,44+i*4);b.writeInt16LE(v,46+i*4);}return b;};
const a=wav(40,220),h=crypto.createHash('sha256').update(a).digest('hex'),aid='e'.repeat(24),id='1'.repeat(24),folder='f'.repeat(24),stm='stm1-'+h.slice(0,24),files={};
files[aid+'.audio']=a;files[stm+'.json']=Buffer.from(JSON.stringify({v:1,stems:['vocals','bass','drums','other'],at:1}));
for(const [k,f] of [['vocal',110],['bass',55],['drums',330],['other',220]])files[stm+'.s-'+k+'.mp3']=wav(40,f);
const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(20).fill(':4 3.4 2.3 0.3 1.2').join(' | '),st);sc.title='시험곡';
files[id+'.gp']=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
const d={v:2,title:'시험곡(베이스)',part:'베이스',folder,gpName:'시험곡(베이스).gp',gp:true,hasAudio:true,audioId:aid,audioHash:h,key:'aud:시험곡(베이스)|20|1',name:'시험곡.wav',type:'audio/wav',sync:{bpm:120,off:0,keep:true},stems:[],at:1000};
files[id+'.json']=Buffer.from(JSON.stringify(d));
const row={id,title:d.title,at:d.at,kind:'score',folder,gpName:d.gpName,sound:false,files:{gp:true,stems:[]}},rows=[{id:folder,title:'시험곡',kind:'folder',folder:'',files:{}},row];

const disk=new Map();let perm=1,cmds=[],dead=false,wants=[];
const appFs=ws=>{if(dead)return ws.close();let wait=null;ws.onMessage(m=>{if(wait){const p=wait;wait=null;if(!perm)return ws.send('err 허락');disk.set(p,Buffer.from(m));return ws.send('ok');}
  const a=String(m).split('\t'),c=a[0],n=p=>p.split('/').filter(Boolean).join('/');cmds.push(c);
  if(c==='i')return ws.send('ok '+perm+' 99 36'+(process.env.OLDAPP?'':' files'));if(c==='write'){wait=n(a[1]);return;}if(!perm)return ws.send('err 허락');
  if(c==='stat')return ws.send(disk.has(n(a[1]))?'ok '+disk.get(n(a[1])).length:'no');if(c==='read')return ws.send(disk.has(n(a[1]))?disk.get(n(a[1])):'no');
  if(c==='mkdir')return ws.send('ok');if(c==='rename'){const f=n(a[1]),t=n(a[2]);if(!disk.has(f)||disk.has(t))return ws.send('err 옮기기');disk.set(t,disk.get(f));disk.delete(f);return ws.send('ok');}
  ws.send('err 모르는 말');});};
const run=async(b,app)=>{const c=await b.newContext({viewport:{width:412,height:900},serviceWorkers:'block'});const gets=[];
 await c.addInitScript(app=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.myInst':'베이스'});if(app){sessionStorage.setItem('sooho.appMic','1');sessionStorage.setItem('sooho.appId','0123456789abcdef');}},app);
 await c.routeWebSocket('**/*',w=>w.close());await c.routeWebSocket('ws://127.0.0.1:47615/fs',appFs);
 await c.route('**/*',r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);if(/\.(gp|audio|mp3)$/.test(n))gets.push(n);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});if(q.method()==='PUT'){try{const t=q.postData()||'';if(/sooho-want/.test(t))wants.push([p.slice(3),JSON.parse(t)]);}catch(e){}return json({ok:true});}return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});
 const errs=[],p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared&&window.StemEngine);await p.waitForTimeout(1500);
 await p.evaluate(x=>{__gpvShared.open(x);},row);await p.waitForFunction(()=>T.S.score&&T.S.layoutReady&&T.AUX.bytes&&T.AUX.stem,null,{timeout:40000});await p.waitForTimeout(14000);
 const btn=await p.evaluate(()=>{const b=document.getElementById('shDirBtn');return b.hidden?'':b.textContent;});const lf=await p.evaluate(()=>!document.getElementById('libFolder').hidden);
 assert.deepEqual(errs,[]);await c.close();return {gets,btn,lf};};
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio']});
 let r=await run(b,true);console.log('처음:',r.gets.length,'개 받음 ·',[...disk.keys()].sort(),'·',r.btn);
 assert(disk.has('목록.json')&&[...disk.keys()].some(k=>k.endsWith('.gp'))&&[...disk.keys()].some(k=>k.endsWith('.wav'))&&[...disk.keys()].filter(k=>k.includes('나눈 음원/')).length===4);
 assert(r.gets.length>0);assert.equal(r.btn,'📁 sooho-program 폴더');assert.equal(r.lf,true,'내 악보함 폴더 단추');
 r=await run(b,true);console.log('새 브라우저로 다시:',r.gets);assert.deepEqual(r.gets,[],'폴더에 있는데 또 받음');
 const n=disk.size;perm=0;disk.clear();r=await run(b,true);console.log('허락 없음:',r.gets.length,'개 받음 · 폴더',disk.size,'·',JSON.stringify(r.btn));assert.equal(disk.size,0);assert(r.gets.length>0);
 perm=1;cmds=[];r=await run(b,false);console.log('앱 탭 아님: 앱에 건 말',cmds.length,'폴더 단추',r.lf);assert.equal(cmds.length,0);assert.equal(r.lf,false);
 dead=true;disk.clear();wants=[];r=await run(b,true);const W=wants[wants.length-1];console.log('앱과 안 이어짐: 폴더',disk.size,'· 앱이 받을 목록',W&&W[0],W&&W[1].list.map(x=>x.u+' → '+x.p));
 assert(W&&/^fix-[0-9a-f]{24}\.json$/.test(W[0]));assert.equal(W[0],'fix-'+crypto.createHash('sha256').update('want|0123456789abcdef').digest('hex').slice(0,24)+'.json');
 const us=W[1].list.map(x=>x.u);assert(us.includes(id+'.gp')&&us.includes(aid+'.audio')&&us.filter(u=>u.startsWith(stm+'.s-')).length===4,'악보·음원·나눈 음원 4');for(const x of W[1].list)assert(files[x.u],'서버에 있는 이름 '+x.u);
 console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
