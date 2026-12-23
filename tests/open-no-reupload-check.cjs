/* 공유 곡을 열기만 했는데 다시 올리지 않는지 (2026-12-19 21:17 수호: 「뭘올리는데 파일여는데 3분이야」). 가짜 공유 서버, 바깥 통신 없음.
   상황: 내가 올린 곡 + 이 기기에 나눈 음원 없음 + 서버에 stm1- 있음 → 열면 받기만. node tests/open-no-reupload-check.cjs [viewer.html] */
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
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio']}),c=await b.newContext({viewport:{width:1160,height:900},serviceWorkers:'block'});let puts=[];
 await c.addInitScript(id=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.phoneHere':'1','gpv.phone':'pc','gpv.myInst':'베이스','gpv.shMine':JSON.stringify({})});window.__id=id;},id);
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});if(q.method()==='PUT'){if(!/fix-/.test(p))puts.push(p.slice(3));return json({ok:true});}return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});
 const errs=[],p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared&&window.StemEngine);await p.waitForTimeout(1500);
 await p.evaluate(()=>{window.__g=[];const G=window.__gpvGauge,o=G.set;G.set=function(k){if(!__g.includes(k))__g.push(k);return o.apply(this,arguments);};new MutationObserver(()=>{if(document.body.innerText.includes('공유 악보에 올리는 중')&&!__g.includes('글자'))__g.push('글자');}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});});
 await p.evaluate(x=>{__gpvShared.open(x);},row);await p.waitForFunction(()=>T.S.score&&T.S.layoutReady&&T.AUX.bytes,null,{timeout:30000});
 // 내가 올린 곡으로 (이름 열쇠는 프로그램 것을 그대로)
 await p.evaluate(id=>{localStorage.setItem('gpv.shMine',JSON.stringify({[__gpvShared.nameKey(__gpvShared.gpName())]:{id,title:'시험곡(베이스)',at:1}}));},id);
 if(process.env.RESPLIT!=='0')await p.evaluate(async()=>{for(const m of await StemEngine.list())await (StemEngine.remove||StemEngine.del)(m.key);});
 await p.evaluate(()=>{T.AUX.stem=null;T.AUX.stemKey='';});
 await p.evaluate(x=>{__gpvShared.open(x);},row);await p.waitForFunction(()=>T.AUX.stem,null,{timeout:40000});
 await p.waitForTimeout(16000);let g=await p.evaluate(()=>__g);console.log('열기만:',puts,g);assert.deepEqual(puts,[],'열기만 했는데 올림');assert(!g.includes('글자')&&!g.includes('shUp'));
 // 고치기만 했을 때: 아무것도 올리지 않는다 (12-24 06:36). 「수정 완료」(auto(true))일 때만 악보와 정보
 await p.evaluate(()=>T.soon());await p.waitForTimeout(12000);console.log('고친 뒤:',puts);assert.deepEqual(puts,[],'고치기만 했는데 올림');
 await p.evaluate(()=>T.auto(true));console.log('수정 완료:',puts);assert.deepEqual([...new Set(puts)].sort(),[id+'.gp',id+'.json']);
 if(errs.length)console.log('오류',errs);console.log('통과');await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
