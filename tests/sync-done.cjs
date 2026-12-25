/* 싱크는 「싱크 완료」를 눌러야 저장, 「수정 완료」는 악보만 (2026-12-25 15:53 수호). 준비(가짜 공유 서버)는 part-reuse 와 같다 */
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'part-reuse.cjs');let s=fs.readFileSync(file,'utf8');const cut=s.indexOf(' const open=async()=>');if(cut<0)throw Error('part-reuse 모양이 바뀜');
s=s.slice(0,cut).replace("auto(f){return shAutoUpdate(f);}","auto(f){return shAutoUpdate(f);},tweak(d){auxTweak(\"nudge\",d);},done(){return confirmScope();},mine(n,r){shMineSet(n,r);},rec(){return LAST.getKey(auxKey(S.fileName,S.score));},box(id){return BOX.get(id);},busyUp(){return SHA.busy;},drafting(){return syncDrafting();},ins(bi){return neBarStruct(\"ins\",bi);}")+String.raw`
 const id=X.id,meta=()=>JSON.parse(files[id+'.json']),wait=ms=>p.waitForTimeout(ms);
 const open=async()=>{await p.evaluate(()=>localStorage.setItem('gpv.myInst','베이스'));await p.evaluate(x=>{__gpvShared.open(x);},rows.find(r=>r.id===id));await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.bytes&&!T.AUX.busy,X.d.gpName);await wait(700);};
 const at=()=>p.evaluate(()=>+((T.AUX.sync.pts?T.AUX.sync.pts[0]:T.AUX.sync.off)+(T.AUX.sync.nudge||0)).toFixed(3)),recAt=()=>p.evaluate(async()=>{const y=(await T.rec()).sync;return +((y.pts?y.pts[0]:y.off)+(y.nudge||0)).toFixed(3);});
 const reload=async()=>{await p.reload({waitUntil:'domcontentloaded'});await ready();await wait(1200);await open();};
 await open();await p.evaluate(({n,id})=>T.mine(n,{id,title:'첫곡(베이스)',at:1}),{n:X.d.gpName,id});
 const a0=await at();
 // 1) 싱크를 바꿔도 저장되지 않고, 다시 열면 돌아온다
 puts=[];await p.evaluate(()=>T.tweak(.3));await wait(1500);assert.equal(await at(),+(a0+.3).toFixed(3));assert.equal(await recAt(),a0,'기기 기록은 그대로');assert.deepEqual(puts,[]);
 // 같은 곡을 다시 골라도 돌아온다
 await p.evaluate(x=>__gpvShared.open(x),rows.find(r=>r.id===id));await wait(800);assert.equal(await at(),a0,'같은 곡을 다시 고르면 저장된 싱크');
 await p.evaluate(()=>T.tweak(.3));await wait(600);await reload();assert.equal(await at(),a0,'다시 열면 저장된 싱크');
 // 2) 수정 완료: 악보만 올라가고 싱크는 공유에 있던 그대로, 목록도 음원도 다시 보지 않는다
 await p.evaluate(()=>T.tweak(.2));await wait(300);const before=meta();puts=[];gets.length=0;
 await p.evaluate(()=>{T.neMode(true);T.edit(1,9);T.neMode(false);});await p.evaluate(()=>T.auto(true));await p.waitForFunction(()=>!T.busyUp());
 console.log('수정 완료',puts,gets);assert.deepEqual(puts,[id+'.gp',id+'.json']);assert(!gets.includes('list'),'목록을 받지 않는다');
 let m=meta();assert.deepEqual(m.sync,before.sync,'공유 싱크는 그대로');assert(m.at===m.gpAt&&m.at>before.at);assert.equal(m.syncAt,before.at);assert.equal(frets(id)[1],9);assert.equal(m.audioHash,X.h);
 assert.equal(await at(),+(a0+.2).toFixed(3),'듣던 싱크는 그대로');
 // 3) 싱크 완료: 기기에 저장되고 공유에는 정보만
 puts=[];const gp0=files[id+'.gp'];await p.evaluate(()=>T.done());for(let i=0;i<40&&!puts.length;i++)await wait(200);await wait(300);
 console.log('싱크 완료',puts);assert.deepEqual(puts,[id+'.json']);const m2=meta();assert.equal(files[id+'.gp'],gp0);assert.equal(m2.gpAt,m.gpAt,'악보 판은 그대로');assert(m2.syncAt>m.syncAt&&m2.at===m2.syncAt);
 assert.equal(+((m2.sync.pts?m2.sync.pts[0]:m2.sync.off)+(m2.sync.nudge||0)).toFixed(3),+(a0+.2).toFixed(3));assert.equal(await recAt(),+(a0+.2).toFixed(3));
 await reload();assert.equal(await at(),+(a0+.2).toFixed(3),'완료한 싱크로 열린다');
 // 4) 다른 기기에서 싱크만 바꿨으면 악보는 다시 받지 않는다
 const other=syncAdd=>{const d=meta();d.gpAt=d.gpAt||d.at;d.sync={...d.sync,nudge:+((d.sync.nudge||0)+syncAdd).toFixed(3)};delete d.sync.ok;delete d.sync.okSig;d.at=d.syncAt=Date.now()+5000;files[id+'.json']=Buffer.from(JSON.stringify(d));rows.find(r=>r.id===id).at=d.at;};
 other(.1);await p.reload({waitUntil:'domcontentloaded'});await ready();await wait(1200);gets.length=0;await open();console.log('싱크만 바뀜',gets,await at());assert.equal(await at(),+(a0+.3).toFixed(3));assert(!gets.includes('1.gp'),'악보는 받지 않는다');
 // 악보만 바꿨으면 악보를 받고 싱크는 그대로
 {const d=meta();d.at=d.gpAt=Date.now()+9000;files[id+'.json']=Buffer.from(JSON.stringify(d));rows.find(r=>r.id===id).at=d.at;}
 await p.reload({waitUntil:'domcontentloaded'});await ready();await wait(1200);gets.length=0;await open();assert(gets.includes('1.gp'),'악보를 받는다 '+gets);assert.equal(await at(),+(a0+.3).toFixed(3));
 // 5) 마디를 끼워도 완료하지 않은 싱크는 화면에만, 저장된 싱크는 저장된 것끼리 옮겨진다. 수정 완료 때는 새 마디 수의 싱크가 같이 간다
 await p.evaluate(()=>T.tweak(.4));await wait(300);const s0=await recAt(),n0=await p.evaluate(()=>T.S.score.masterBars.length);
 await p.evaluate(()=>{T.neMode(true);return T.ins(5);});await p.waitForFunction(n=>T.S.score?.masterBars.length===n+1&&T.S.layoutReady&&T.AUX.sync,n0,{timeout:60000});await wait(1500);
 assert.equal(await recAt(),s0);assert.equal(await at(),+(s0+.4).toFixed(3));assert.equal(await p.evaluate(()=>T.drafting()),true);
 puts=[];await p.evaluate(()=>{T.neMode(false);return T.auto(true);});await p.waitForFunction(()=>!T.busyUp());const m3=meta();console.log('마디 넣고 수정 완료',puts,m3.key,m3.sync.pts?.length);assert.deepEqual(puts,[id+'.gp',id+'.json']);assert.match(m3.key,/\|21\|1$/);assert.equal(m3.sync.pts.length,22);assert.equal(+(m3.sync.pts[0]+(m3.sync.nudge||0)).toFixed(3),s0);
 assert.deepEqual(errs,[]);console.log('PASS 싱크 완료·수정 완료 따로 저장');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});`;
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(__dirname);m._compile(s,file);
