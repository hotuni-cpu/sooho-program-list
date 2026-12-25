/* 악보 옵션과 개인 옵션 (2026-12-25 16:18 수호, 표: docs/viewer-options.md). 준비(가짜 공유 서버)는 part-reuse 와 같다 */
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'part-reuse.cjs');let s=fs.readFileSync(file,'utf8');const cut=s.indexOf(' const open=async()=>');if(cut<0)throw Error('part-reuse 모양이 바뀜');
s=s.slice(0,cut).replace("auto(f){return shAutoUpdate(f);}","auto(f){return shAutoUpdate(f);},mine(n,r){shMineSet(n,r);},busyUp(){return SHA.busy;},inst(i,c){setInstrument(i,c);},TRN,trnSave(){trnSave();},tempoMode(){return tempoMode();},vol(v,m){const t=S.tracks[0];t.volume=v;t.mute=m;rememberMix(0);},solo(v){S.tracks[0].solo=v;rememberMix(0);}")+String.raw`
 const id=X.id,meta=()=>JSON.parse(files[id+'.json']),wait=ms=>p.waitForTimeout(ms),set=o=>p.evaluate(o=>{for(const k in o)localStorage.setItem(k,o[k]);},o),get=k=>p.evaluate(k=>localStorage.getItem(k),k);
 const go=async(n,i)=>{await p.evaluate(()=>localStorage.setItem('gpv.myInst','베이스'));await p.evaluate(x=>{__gpvShared.open(x);},rows.find(r=>r.id===i));await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.bytes&&!T.AUX.busy,n);await wait(700);};
 const open=()=>go(X.d.gpName,id),reload=async()=>{await p.reload({waitUntil:'domcontentloaded'});await ready();await wait(1200);await open();};
 const save=async()=>{await p.evaluate(()=>T.auto(true));await p.waitForFunction(()=>!T.busyUp());return meta();};
 const st=()=>p.evaluate(()=>({ov:T.S.tracks[0].override,vol:T.S.tracks[0].volume,mute:T.S.tracks[0].mute,solo:T.S.tracks[0].solo,oct:T.TRN.oct}));
 await open();await p.evaluate(({n,id})=>T.mine(n,{id,title:'x',at:1}),{n:X.d.gpName,id});
 // 1) 올리는 것: 악보 옵션만
 await set({'gpv.noteSize':'1.3','gpv.padX':'4','gpv.lyricOn':'0','gpv.docView':'page'});await p.evaluate(()=>{T.inst(0,19);T.vol(.4,false);T.TRN.oct=3;T.trnSave();});await wait(200);
 const a=await save();console.log(Object.keys(a.opts.view).length+'개',JSON.stringify(a.opts.sound).slice(0,160));
 assert.equal(a.opts.view['gpv.noteSize'],'1.3');for(const k of ['gpv.padX','gpv.lyricOn','gpv.crisp','gpv.hl','gpv.docView'])assert(!(k in a.opts.view),k+' 는 개인');
 assert.equal(a.opts.sound.tracks[0].override,19);assert.equal(a.opts.sound.trn.oct,3);assert(!/volume|mute|solo/.test(JSON.stringify(a.opts.sound)));assert(a.optAt>0);
 // 2) 옵션이 그대로면 옵션 판도 그대로, 바뀌면 새 판
 const b=await save();assert.equal(b.optAt,a.optAt);assert(b.gpAt>a.gpAt);
 await set({'gpv.noteSize':'1.4'});const c=await save();assert(c.optAt>b.optAt);
 // 3) 다른 기기: 같은 판이면 이 기기 값, 새 판이면 무조건 새 값. 볼륨·M·여백은 내 것 그대로
 await set({'gpv.noteSize':'0.8'});await p.evaluate(()=>{T.inst(0,null);T.vol(.6,true);});await wait(3500);await reload();assert.equal(await get('gpv.noteSize'),'0.8','같은 판이면 그대로');assert.equal((await st()).ov,null);
 {const d=meta();d.optAt=d.at=Date.now()+9000;d.opts.view['gpv.noteSize']='1.7';d.opts.view['gpv.padX']='9';d.opts.sound.tracks[0].override=26;d.opts.sound.tracks[0].volume=2;d.opts.sound.trn={semi:0,oct:-2,trk:{}};files[id+'.json']=Buffer.from(JSON.stringify(d));rows.find(r=>r.id===id).at=d.at;}
 await reload();const r=await st();console.log('새 판을 받은 뒤',r,await get('gpv.noteSize'),await get('gpv.padX'));
 assert.equal(await get('gpv.noteSize'),'1.7');assert.equal(await get('gpv.padX'),'4');assert.deepEqual(r,{ov:26,vol:.6,mute:true,solo:false,oct:-2});
 await reload();assert.equal((await st()).ov,26,'다시 열어도 그대로');
 // 4) 볼륨·M·S 는 모든 악보 공통, 악기 음원은 악보마다
 await p.evaluate(()=>{T.vol(1.2,false);T.solo(true);});const Y=song('2'.repeat(24),'d'.repeat(24),'둘째곡',330,4);await go(Y.d.gpName,Y.id);const y=await st();console.log('다른 곡',y);assert.deepEqual([y.vol,y.mute,y.solo],[1.2,false,true]);assert.notEqual(y.ov,26);
 // 5) 빠르기는 악보대로 고정, 관리자만
 await set({'gpv.tempoMode':'audio'});assert.equal(await p.evaluate(()=>T.tempoMode()),'score');assert.equal(await p.evaluate(()=>document.querySelector('#tempoSeg [data-tm=audio]').disabled),true);
 await p.evaluate(()=>window.__gpvRole('admin'));assert.equal(await p.evaluate(()=>T.tempoMode()),'audio');assert.equal(await p.evaluate(()=>document.querySelector('#tempoSeg [data-tm=audio]').disabled),false);
 assert.deepEqual(errs,[]);console.log('PASS 악보 옵션·개인 옵션');await b0.close();
})().catch(e=>{console.error(e);process.exit(1);});`;
s=s.replace('const b=await chromium.launch','const b0=await chromium.launch').replace('c=await b.newContext','c0=await b0.newContext').replace(/await c\.(addInitScript|routeWebSocket|route|newPage)/g,'await c0.$1');
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(__dirname);m._compile(s,file);
