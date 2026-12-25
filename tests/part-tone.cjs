/* 소리 창에서 다른 파트의 소리도 Bass 와 같은 고르기 창으로 고른다 (2026-12-25 15:20 수호). 준비는 solo-parts 와 같다 */
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'part-reuse.cjs');let s=fs.readFileSync(file,'utf8');const cut=s.indexOf(' const open=async()=>');if(cut<0)throw Error('part-reuse 모양이 바뀜');
s=s.slice(0,cut).replace("panel(){auxPanel(true);stemPanel();}","panel(){auxPanel(true);stemPanel();},guestParts,guestsOn,mixer(){renderMixer();},BM,INSTRUMENT_GROUPS,BM_FILE,drumPlayback,guestProgram").replace("S,get AUX",'S,hold(){let v=S.synthL;Object.defineProperty(S,"synthL",{configurable:true,get:()=>v,set:x=>{v=x;if(x){let m=0,z=0;for(let i=1;i<x.length;i++){m+=x[i]*x[i];z+=Math.abs(x[i]-x[i-1]);}T.sum=m;T.z=z;T.n=(T.n||0)+1;}}});},get AUX')+String.raw`
 const open=async()=>{await p.evaluate(()=>localStorage.setItem('gpv.myInst','베이스'));await p.evaluate(x=>{__gpvShared.open(x);},X.row);await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.bytes&&!T.AUX.busy,X.d.gpName);await p.waitForFunction(()=>T.AUX.stem,{},{timeout:60000});await p.evaluate(()=>{T.hold();T.panel();});await p.waitForFunction(()=>T.S.soloSheet?.extra?.size===3);await p.evaluate(()=>{T.S.sound='mix';T.mixer();});await p.waitForTimeout(400);};
 const label=n=>p.evaluate(n=>document.getElementById('inst-g-'+n)?.textContent,n);
 const made=async f=>{await p.evaluate(()=>{T.n=0;});await f();await p.waitForFunction(()=>T.n>0,{},{timeout:90000});await p.waitForTimeout(300);return p.evaluate(()=>[T.sum,T.z]);};
 const pick=async c=>p.evaluate(c=>document.querySelector('#instPop button[data-c="'+c+'"]').click(),c);
 await open();const first=await label('통기타');console.log(first);assert.match(first,/^원래 악기 · /);assert.equal(await p.evaluate(()=>document.querySelector('#trackList').textContent.includes('악보 악기 소리')),false);
 const box=()=>p.evaluate(()=>[...document.querySelectorAll('#trackList .track')].map(x=>{const r=x.querySelector('.inst-pick').getBoundingClientRect();return Math.round(r.width);}));console.log('칸 너비',await box());
 const prog=()=>p.evaluate(()=>{const g=T.guestParts().find(x=>x.part==='통기타');return [g.t.playbackInfo.program,g.t.playbackInfo.bank||0];});const p0=await prog();
 const plain=await made(()=>p.evaluate(()=>document.querySelector('#trackList [data-part="통기타"] .chip-mute').click()));
 await p.evaluate(()=>document.getElementById('inst-g-통기타').click());await p.waitForTimeout(200);
 assert.match(await p.evaluate(()=>document.querySelector('#instPop b').textContent),/통기타/);
 const organ=await made(()=>pick(19));console.log('원래/오르간',plain,organ);assert(Math.abs(organ[1]/plain[1]-1)>.1,'소리가 달라진다');
 const now=await label('통기타');assert.notEqual(now,first);assert.equal(await p.evaluate(()=>document.querySelector('#instPop button[data-c="19"]').getAttribute('aria-pressed')),'true');assert.deepEqual(await prog(),p0,'파트 악보의 악기는 그대로');
 // 받지 못하면 듣던 소리 그대로
 await p.evaluate(()=>{const f=[...T.BM_FILE].find(([c])=>c>=5000);T.code=f[0];T.BM.got.set(f[1],Promise.resolve(null));T.n=0;});await pick(await p.evaluate(()=>T.code));await p.waitForTimeout(1200);assert.equal(await label('통기타'),now);assert.equal(await p.evaluate(()=>T.n),0);
 assert.equal(await p.evaluate(()=>document.querySelector('#instPop button[data-c="19"]').getAttribute('aria-pressed')),'true');
 // 원래 악기로 돌아오면 저장해 둔 처음 소리와 같다
 const k19=await p.evaluate(()=>T.S.synthKey);await p.evaluate(()=>{T.n=0;});await pick('');await p.waitForFunction(k=>T.S.mixReady&&T.S.synthKey!==k,k19,{timeout:60000});assert.equal(await label('통기타'),first);assert.equal(await p.evaluate(()=>T.n),0,'만들어 둔 소리를 다시 쓴다');
 await pick(19);await p.waitForFunction(k=>T.S.mixReady&&T.S.synthKey===k,k19,{timeout:60000});assert.equal(await p.evaluate(()=>T.n),0);
 await p.evaluate(()=>{document.getElementById('instPop').hidden=true;});
 if(process.env.SHOT){await p.setViewportSize({width:1100,height:900});await p.evaluate(()=>{document.querySelectorAll('#auxPad').forEach(x=>{x.hidden=true;});document.getElementById('btnMixer').click();});await p.waitForTimeout(900);await p.evaluate(()=>document.querySelector('#trackList').scrollIntoView());await p.waitForTimeout(400);console.log(await box());await p.screenshot({path:process.env.SHOT});}
 // 다시 열어도, 모든 파트 보기에서도 고른 소리
 await p.reload({waitUntil:'domcontentloaded'});await ready();await p.waitForTimeout(1200);await open();assert.equal(await label('통기타'),now);
 await p.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');T.S.readParts(true);});await p.waitForFunction(()=>T.S.partSheet?.extra?.size===3&&!T.S.partsReading());assert.equal(await p.evaluate(()=>T.guestParts().find(g=>g.part==='통기타').override),19);
 // 드럼 파트: 소리를 만드는 동안만 바뀌고 돌아온다
 const d=await p.evaluate(()=>{const AT=alphaTab,sc=AT.importer.ScoreLoader.loadAlphaTex('\\track "d" \\instrument percussion :4 36 38 36 38',new AT.Settings()),t=sc.tracks[0],a=t.percussionArticulations,p=t.playbackInfo.program,r=[];T.drumPlayback(t,{kit:25},r);const x=t.playbackInfo.program;for(const [o,k,v] of r.reverse())o[k]=v;return {x,same:t.percussionArticulations===a&&t.playbackInfo.program===p};});assert(d.x===85&&d.same,JSON.stringify(d));
 assert.deepEqual(errs,[]);console.log('PASS 다른 파트 소리 고르기');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});`;
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(__dirname);m._compile(s,file);
