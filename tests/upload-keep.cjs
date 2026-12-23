/* 수정 완료 때만 공유에 올리고, 올리는 중에 다른 곡을 열어도 끝까지 올린다 · 소리 설정은 곡이 바뀌어도 그대로 · 내 악보함은 곡마다 하나.
   (2026-12-24 06:36~06:38 수호) 가짜 공유 서버, 바깥 통신 없음. node tests/upload-keep.cjs */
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
const X=song('1'.repeat(24),'e'.repeat(24),'첫곡',220,3),Y=song('2'.repeat(24),'d'.repeat(24),'둘째곡',300,5);
const frets=id=>A.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(files[id+'.gp']),st).tracks[0].staves[0].bars.slice(0,3).map(b=>b.voices[0].beats[0].notes[0].fret);
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio']}),c=await b.newContext({viewport:{width:1160,height:900},serviceWorkers:'block'});let puts=[],slow=0;
 await c.addInitScript(()=>{window.confirm=()=>true;window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';if(!localStorage.getItem('gpv.phone'))Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.phoneHere':'1','gpv.phone':'pc','gpv.myInst':'베이스'});});
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',async r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});
   if(q.method()==='PUT'){const n=p.slice(3);if(!/fix-/.test(n)){const body=q.postDataBuffer();if(slow)await new Promise(z=>setTimeout(z,slow));files[n]=body;puts.push(n);if(n.endsWith('.json')&&!n.startsWith('stm1')){const d=JSON.parse(body),i=rows.findIndex(x=>x.id===n.slice(0,-5)),row={id:n.slice(0,-5),title:d.title,at:d.at,kind:d.kind,folder:d.folder,gpName:d.gpName,files:{gp:true,stems:[]}};if(i<0)rows.push(row);else rows[i]=row;}}return json({ok:true});}return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});
 const errs=[],warn=[],p=await c.newPage();p.setDefaultTimeout(40000);p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>/자동 수정|공유 올리기/.test(m.text())&&warn.push(m.text()));
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared&&window.StemEngine);await p.waitForTimeout(1200);
 const open=(s,wait=true)=>p.evaluate(x=>{__gpvShared.open(x);},s.row).then(()=>wait&&p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.bytes&&T.AUX.stem&&!T.AUX.busy&&!T.S.readingScore,s.d.gpName)).then(()=>wait&&p.waitForTimeout(800));
 const mine=s=>p.evaluate(s=>{const m=JSON.parse(localStorage.getItem('gpv.shMine')||'{}');m[__gpvShared.nameKey(__gpvShared.gpName())]={id:s.id,title:s.t,at:1};localStorage.setItem('gpv.shMine',JSON.stringify(m));},{id:s.id,t:s.d.title});
 const until=async(f,ms=40000)=>{for(const t=Date.now();!f();){if(Date.now()-t>ms)throw Error('기다려도 안 됨: '+f+' '+puts+' '+warn);await new Promise(r=>setTimeout(r,100));}};
 await open(Y);await mine(Y);await open(X);await mine(X);puts.length=0;
 // ① 고치기만, 「수정 그만」 → 올리지 않음
 await p.evaluate(()=>{T.neMode(true);T.edit(0,7);});await p.waitForTimeout(700);await p.evaluate(()=>T.neMode(false));await p.waitForTimeout(8000);assert.deepEqual(puts,[],'수정 완료 전에 올림');console.log('고치기만: 안 올림 OK');
 // ② 「수정 완료」 바로 뒤 다른 곡을 열어도 앞 곡이 그대로 올라감
 slow=1500;await p.evaluate(()=>T.neMode(true));await p.evaluate(()=>T.edit(1,8));await p.evaluate(()=>document.getElementById('btnEditOk').click());await open(Y,false);
 await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.stem&&!T.S.readingScore,Y.d.gpName);
 // ③ 앞 곡을 올리는 중에 둘째 곡도 고쳐 「수정 완료」 → 차례로 올라감
 await p.evaluate(()=>T.neMode(true));await p.evaluate(()=>T.edit(2,9));await p.evaluate(()=>document.getElementById('btnEditOk').click());
 await until(()=>puts.includes(X.id+'.json')&&puts.includes(Y.id+'.json'));
 assert.deepEqual(puts,[X.id+'.gp',X.id+'.json',Y.id+'.gp',Y.id+'.json']);assert.deepEqual(frets(X.id),[7,8,3]);assert.deepEqual(frets(Y.id),[5,5,9]);
 for(const s of [X,Y]){const m=JSON.parse(files[s.id+'.json']);assert.equal(m.title,s.d.title.replace('(베이스)',''));assert.equal(m.audioHash,s.h);assert.equal(m.gpName,s.d.gpName);assert.equal(m.sync.off,s.d.sync.off,'싱크도 그 곡 것');}
 assert.equal(await p.evaluate(()=>T.S.fileName),Y.d.gpName);await p.waitForTimeout(500);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('gpv.shDirty')||'{}')),{});console.log('수정 완료 뒤 다른 곡 열기 · 차례로 올리기 OK');
 // ④ 「올리기」로 새 음원까지 올리는 중에 다른 곡을 열어도 끝까지
 puts.length=0;delete files['e'.repeat(24)+'.audio'];const ix=rows.findIndex(x=>x.id===X.id);const kept=files[X.id+'.json'];await open(X);rows.splice(ix,1);delete files['stm1-'+X.h.slice(0,24)+'.json'];
 const res=p.evaluate(f=>__gpvShared.upload(f,'',null,'',{name:'새이름(베이스)',fromForm:true}).then(r=>r,e=>({err:e.message})),folder);await p.waitForTimeout(300);await open(Y,false);
 const r=await res;assert(!r.err,r.err);assert(puts.some(n=>n.endsWith('.audio')),puts.join());assert(puts.filter(n=>/\.s-/.test(n)).length>=4,puts.join());const m=JSON.parse(files[r.id+'.json']);assert.equal(m.audioHash,X.h);assert.equal(m.title,'새이름');assert.deepEqual(frets(r.id),[7,8,3]);
 await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady,Y.d.gpName);assert(!(await p.evaluate(()=>__gpvGauge?.has?.('shUp')||false)));console.log('올리기 도중 다른 곡 열기 OK');slow=0;
 rows.push(X.row);files[X.id+'.json']=kept;files['e'.repeat(24)+'.audio']=wav(40,220);
 // ⑤ 음원 재생 옵션은 곡이 바뀌어도 그대로
 await open(Y);await p.evaluate(()=>{T.panel();const q=s=>document.querySelector('#auxStem '+s),set=(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));};
  set(q('input[data-s="vocals"]'),40);set(q('input[data-i="bass"]'),65);set(document.getElementById('rngAudio'),35);set(document.getElementById('rngSynth'),80);q('[data-a="mute-drums"]')?.click();});await p.waitForTimeout(800);
 const mix=()=>p.evaluate(()=>{const e=StemEngine.effGains(T.AUX.mix);return {v:e.vocals,d:e.drums,b:T.S.tracks[0].volume,bm:T.S.tracks[0].mute,a:T.S.vol.audio,s:T.S.vol.synth,m:T.S.sound};});
 const want=await mix();console.log('바꾼 값',want);assert.equal(want.v,.4);assert.equal(want.b,.65);assert.equal(want.a,.35);assert.equal(want.s,.8);assert.equal(want.m,'mix');
 await open(X);assert.deepEqual(await mix(),want);await p.evaluate(()=>{T.panel();document.querySelector('#auxStem [data-a="inst-bass"]').click();});await p.waitForTimeout(500);assert.equal((await mix()).bm,true);
 await open(Y);assert.deepEqual(await mix(),{...want,bm:true});await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared&&window.StemEngine);await p.waitForTimeout(1200);await open(X);assert.deepEqual(await mix(),{...want,bm:true});console.log('소리 설정 유지 OK');
 // ⑥ 내 악보함: 같은 이름은 마지막 하나만, 이전 판은 남아 있고, 지우면 함께 지워짐
 await p.evaluate(async()=>{for(let i=1;i<4;i++){__gpvLibAdd([new File([new Uint8Array(50+i)],'겹친곡(베이스).gp')]);await T.S.libFlush();await new Promise(r=>setTimeout(r,30));}__gpvLibAdd([new File([new Uint8Array(9)],'겹친곡(드럼).gp')]);await T.S.libFlush();});
 await p.evaluate(()=>document.getElementById('btnLib').click());await p.waitForTimeout(800);if(await p.evaluate(()=>document.getElementById('libPanel').hidden))throw Error('악보함이 안 열림');
 const names=()=>p.evaluate(()=>[...document.querySelectorAll('#libPanel .lib-row')].map(r=>[r.querySelector('.gd-name').textContent,r.querySelector('.gd-meta').textContent]));
 let n=await names();console.log(n);assert.equal(new Set(n.map(x=>x[0])).size,n.length);assert.equal(n.filter(x=>/겹친곡/.test(x[0])).length,2);assert.equal((await p.evaluate(async()=>(await T.S.libVersions('겹친곡(베이스).gp')).map(x=>x.size))).join(),'53,52,51');
 await p.evaluate(()=>[...document.querySelectorAll('#libPanel .lib-row')].find(r=>r.textContent.includes('겹친곡(베이스)')).querySelector('.lib-del').click());await p.waitForTimeout(900);n=await names();assert(!n.some(x=>x[0]==='겹친곡(베이스).gp'));assert(n.some(x=>x[0]==='겹친곡(드럼).gp'));assert.equal(await p.evaluate(async()=>(await T.S.libVersions('겹친곡(베이스).gp')).length),0);console.log('내 악보함 OK');
 assert.deepEqual(errs,[]);console.log('모두 통과');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
