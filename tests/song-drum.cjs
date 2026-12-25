/* 드럼 세트: 처음은 09(29), 곡마다 하나를 기억 — 베이스 파일에서 골라도 드럼 파일에서 같은 드럼, 다른 곡은 그대로 09 (2026-12-25 18:41 수호). 준비(가짜 공유 서버)는 part-reuse 와 같다 */
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'part-reuse.cjs');let s=fs.readFileSync(file,'utf8');const cut=s.indexOf(' const open=async()=>');if(cut<0)throw Error('part-reuse 모양이 바뀜');
s=s.slice(0,cut).replace("panel(){auxPanel(true);stemPanel();}","panel(){auxPanel(true);stemPanel();},guestParts,mixer(){renderMixer();},instPopOpen,songDrums,scoreSound").replace("if(/^\\/[\\w./-]+$/.test(p)","if(p.startsWith('/drum-sets/'))sets.push(p.slice(11,13));if(/^\\/[\\w./-]+$/.test(p)").replace('gets=[];','gets=[],sets=[];')+`
 const drumFile=(id,nm,at)=>{const sc=A.importer.ScoreLoader.loadAlphaTex('\\\\tempo 120 . \\\\track "드럼" \\\\instrument percussion '+Array(20).fill(':4 36 38 36 38').join(' | '),st);sc.title=nm;files[id+'.gp']=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
  const d={...X.d,title:nm+'(드럼)',part:'드럼',gpName:nm+'(드럼).gp',at};files[id+'.json']=Buffer.from(JSON.stringify(d));const row={id,title:d.title,at,kind:'score',folder,gpName:d.gpName,sound:false,files:{gp:true,stems:[]}};rows.push(row);return row;};
 const D=drumFile('6'.repeat(24),'첫곡',1000),D2=drumFile('7'.repeat(24),'둘째곡',1000);
 await p.evaluate(()=>localStorage.setItem('gpv.myInst','드럼'));
 const open=async row=>{await p.evaluate(n=>localStorage.setItem('gpv.myInst',n),row===X.row?'베이스':'드럼');await p.evaluate(x=>{__gpvShared.open(x);},row);await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&!T.AUX.busy,row.gpName);await p.waitForTimeout(700);};
 const own=()=>p.evaluate(()=>T.S.tracks[0].drumTones),reload=async()=>{await p.reload({waitUntil:'domcontentloaded'});await ready();await p.waitForTimeout(1200);};
 const guest=async()=>{await p.evaluate(()=>{T.panel();T.S.readSolo();});await p.waitForFunction(()=>T.guestParts().some(g=>g.part==='드럼'));return p.evaluate(()=>T.guestParts().find(g=>g.part==='드럼').drumTones);};
 await open(D);assert.deepEqual(await own(),{kit:29},'처음은 09');await p.waitForTimeout(1500);console.log('받은 세트',sets.join());assert(sets.every(x=>x==='09'));
 // 드럼 파일에서 12 로
 await p.evaluate(()=>T.instPopOpen(0));await p.click('#instPop button[data-kit="32"]');await p.waitForFunction(()=>T.S.tracks[0].drumTones.kit===32);await p.evaluate(()=>{document.getElementById('instPop').hidden=true;});
 await open(D2);assert.deepEqual(await own(),{kit:29},'다른 곡은 그대로 09');
 await reload();await open(D);assert.deepEqual(await own(),{kit:32},'껐다 켜도 기억');
 await open(X.row);assert.deepEqual(await guest(),{kit:32},'같은 곡의 베이스 파일에서도 같은 드럼');
 // 베이스 파일에서 5 로 → 드럼 파일도
 await p.evaluate(()=>{T.S.sound='mix';T.mixer();});await p.waitForTimeout(400);await p.evaluate(()=>document.getElementById('inst-g-드럼').click());await p.click('#instPop button[data-kit="25"]');await p.waitForFunction(()=>T.guestParts().find(g=>g.part==='드럼').drumTones.kit===25);
 await reload();await open(D);assert.deepEqual(await own(),{kit:25});assert.equal(await p.evaluate(()=>T.scoreSound().tracks[0].drumTones.kit),25,'악보 옵션에도 담긴다');
 await open(D2);assert.deepEqual(await own(),{kit:29});
 assert.deepEqual(errs,[]);console.log('PASS 드럼 기본 09, 곡마다 기억');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});`;
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(__dirname);m._compile(s,file);
