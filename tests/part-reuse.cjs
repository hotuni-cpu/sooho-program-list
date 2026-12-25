/* 모든 파트로 볼 때: 바뀐 것이 있는지 목록만 확인하고, 바뀐 파트만 받는다. 나머지는 이 기기에 받아 둔 것을 쓴다 (2026-12-25 10:54 수호). 가짜 공유 서버. node tests/part-reuse.cjs */
process.chdir(require('path').resolve(__dirname,'..'));
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),A=require(dist+'/alphaTab.js'),st=new A.Settings();
const primary='https://sooho-sound.hotuni.workers.dev',iso=s=>s.replaceAll(primary,'https://primary.invalid');
const html=iso(fs.readFileSync(process.argv[2]||'viewer.html','utf8').replace('    createApi();','    createApi();\n    window.T={S,get AUX(){return AUX;},auto(f){return shAutoUpdate(f);},soon(){shAutoSoon();},NE,neMode,neBarApplyOf,neBarRec,edit(bi,f){neEdit(bi,()=>{S.score.tracks[0].staves[0].bars[bi].voices[0].beats[0].notes[0].fret=f;},1);neSave(null,true);},rm(i){rememberMix(i);},panel(){auxPanel(true);stemPanel();}};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>'));
const H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
const wav=(sec,f)=>{const n=44100*sec,b=Buffer.alloc(44+n*4);b.write('RIFF',0);b.writeUInt32LE(36+n*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(44100,24);b.writeUInt32LE(176400,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);for(let i=0;i<n;i++){const v=Math.round(Math.sin(i*f*6.28318/44100)*6000*(i%22050<9000?1:.2));b.writeInt16LE(v,44+i*4);b.writeInt16LE(v,46+i*4);}return b;};

const files={},rows=[],folder='f'.repeat(24);rows.push({id:folder,title:'시험',kind:'folder',folder:'',files:{}});
const song=(id,aid,name,hz,fret)=>{const a=wav(40,hz),h=crypto.createHash('sha256').update(a).digest('hex'),stm='stm1-'+h.slice(0,24);
 files[aid+'.audio']=a;files[stm+'.json']=Buffer.from(JSON.stringify({v:1,stems:['vocals','bass','drums','other'],at:1}));for(const [k,f] of [['vocal',110],['bass',55],['drums',330],['other',hz]])files[stm+'.s-'+k+'.mp3']=wav(40,f);
 const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+Array(20).fill(':4 '+fret+'.4 2.3 0.3 1.2').join(' | '),st);sc.title=name;files[id+'.gp']=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
 const d={v:2,title:name+'(베이스)',part:'베이스',folder,gpName:name+'(베이스).gp',gp:true,hasAudio:true,audioId:aid,audioHash:h,key:'aud:'+name+'(베이스)|20|1',name:name+'.wav',type:'audio/wav',sync:{bpm:120,off:hz/1000,keep:true},stems:[],at:1000};
 files[id+'.json']=Buffer.from(JSON.stringify(d));const row={id,title:d.title,at:d.at,kind:'score',folder,gpName:d.gpName,sound:false,files:{gp:true,stems:[]}};rows.push(row);return {row,h,d,id};};
const X=song('1'.repeat(24),'e'.repeat(24),'첫곡',220,3);
// 같은 곡의 다른 파트 세 개
const part=(id,nm,fret,at)=>{const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "'+nm+'" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+Array(20).fill(':4 '+fret+'.4 2.3 0.3 1.2').join(' | '),st);sc.title='첫곡';files[id+'.gp']=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
 const d={...X.d,title:'첫곡('+nm+')',part:nm,gpName:'첫곡('+nm+').gp',at};files[id+'.json']=Buffer.from(JSON.stringify(d));const row={id,title:d.title,at,kind:'score',folder,gpName:d.gpName,sound:false,files:{gp:true,stems:[]}},i=rows.findIndex(x=>x.id===id);if(i<0)rows.push(row);else rows[i]=row;};
const P=[['3'.repeat(24),'일렉기타 1',5],['4'.repeat(24),'일렉기타 2',7],['5'.repeat(24),'통기타',8]];for(const x of P)part(...x,1000);
const frets=id=>A.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(files[id+'.gp']),st).tracks[0].staves[0].bars.slice(0,3).map(b=>b.voices[0].beats[0].notes[0].fret);
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio']}),c=await b.newContext({viewport:{width:1160,height:900},serviceWorkers:'block'});let puts=[],slow=0,gets=[];
 await c.addInitScript(()=>{window.confirm=()=>true;window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';if(!localStorage.getItem('gpv.phone'))Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.phoneHere':'1','gpv.phone':'pc','gpv.myInst':'모든 파트'});});
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',async r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv&&q.method()==='GET'&&/^\/s\/[1345]{24}\./.test(p))gets.push(p.slice(3,4)+p.slice(27));if(srv&&p==='/list')gets.push('list');if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});
   if(q.method()==='PUT'){const n=p.slice(3);if(!/fix-/.test(n)){const body=q.postDataBuffer();if(slow)await new Promise(z=>setTimeout(z,slow));files[n]=body;puts.push(n);if(n.endsWith('.json')&&!n.startsWith('stm1')){const d=JSON.parse(body),i=rows.findIndex(x=>x.id===n.slice(0,-5)),row={id:n.slice(0,-5),title:d.title,at:d.at,kind:d.kind,folder:d.folder,gpName:d.gpName,files:{gp:true,stems:[]}};if(i<0)rows.push(row);else rows[i]=row;}}return json({ok:true});}return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});
 const errs=[],warn=[],p=await c.newPage();p.setDefaultTimeout(40000);p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>/자동 수정|공유 올리기/.test(m.text())&&warn.push(m.text()));
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared&&window.StemEngine);await p.waitForTimeout(1200);
 const ready=()=>p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared&&window.StemEngine);
 const open=async()=>{gets.length=0;await p.evaluate(()=>{window.LOG=[];window.MSG=[];{let v='';Object.defineProperty(T.S,'partReadMsg',{configurable:true,get:()=>v,set:x=>{v=x;if(MSG.at(-1)!==x)MSG.push(x);}});}const w=document.querySelector('#gpvGaugeRow .g-what');window.MO?.disconnect();MO=new MutationObserver(()=>{const x=w.textContent;if(x&&LOG.at(-1)!==x)LOG.push(x);});MO.observe(w,{childList:true,characterData:true,subtree:true});});
  await p.evaluate(x=>{__gpvShared.open(x);},X.row);await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.bytes&&!T.AUX.busy,X.d.gpName);await p.waitForTimeout(500);
  await p.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');T.S.readParts(true);});await p.waitForFunction(()=>T.S.partSheet?.extra?.size===3&&!T.S.partsReading()&&T.S.layoutReady);await p.waitForTimeout(1500);console.log('  화면:',(await p.evaluate(()=>LOG)).join(' → '),'\n  단계:',(await p.evaluate(()=>MSG)).join(' → '));
  return {gets:[...gets].sort(),frets:await p.evaluate(()=>Object.fromEntries(T.S.partSheet.score.tracks.map(t=>[t.name,t.staves[0].bars[0].voices[0].beats[0].notes[0]?.fret])))};};
 const msg=()=>p.evaluate(()=>MSG);
 const other=g=>g.filter(x=>/^[345]/.test(x));
 const reload=async()=>{await p.reload({waitUntil:'domcontentloaded'});await ready();await p.waitForTimeout(1200);};
 let r=await open();console.log('처음',JSON.stringify(r));assert.equal(other(r.gets).filter(x=>x.endsWith('.gp')).length,3);
 await reload();r=await open();console.log('바뀐 것 없음',JSON.stringify(r));assert(r.gets.includes('list'));assert((await msg()).some(x=>x.startsWith('새로 받을 악보 없음')));assert.deepEqual(other(r.gets),[]);
 part(P[1][0],P[1][1],9,2000);await reload();r=await open();console.log('하나만 바뀜',JSON.stringify(r));assert.deepEqual(other(r.gets),['4.gp','4.json']);assert.equal(r.frets['일렉기타 2'],9);
 await reload();r=await open();console.log('다시 엶',JSON.stringify(r));assert.deepEqual(other(r.gets),[]);assert.equal(r.frets['일렉기타 2'],9);
 // 열어 둔 채 한 파트가 바뀌면 그 파트만 받고, 무엇을 받는지 적는다
 part(P[0][0],P[0][1],6,3000);gets.length=0;await p.evaluate(()=>{MSG.length=0;return T.S.readParts(true);});await p.waitForTimeout(500);console.log((await msg()).join(' → '),gets.join(' '));
 assert.deepEqual(other(gets).sort(),['3.gp','3.json']);assert((await msg()).some(x=>x.includes('새로 받을 악보 1개 · 일렉기타 1 받는 중')));
 // 이름만 바꾼 것(판 날짜는 그대로)도 목록이 달라지면 정보를 다시 받는다
 {const y=rows.find(x=>x.id===P[2][0]),d=JSON.parse(files[y.id+'.json']);d.title=y.title='첫곡 (통기타)';files[y.id+'.json']=Buffer.from(JSON.stringify(d));}
 await reload();r=await open();console.log('이름만 바뀜',JSON.stringify(r));assert.deepEqual(other(r.gets),['5.json']);
 assert.deepEqual(errs,[]);console.log('통과');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
