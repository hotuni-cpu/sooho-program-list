/* 한 악기만 볼 때도 같은 곡의 다른 악기가 음원 연결 창에 모두 나오고, 처음에는 꺼져 있고, 켜면 소리가 난다 (2026-12-25 15:02 수호). 준비(가짜 공유 서버)는 part-reuse 와 같다 */
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'part-reuse.cjs');let s=fs.readFileSync(file,'utf8');const cut=s.indexOf(' const open=async()=>');if(cut<0)throw Error('part-reuse 모양이 바뀜');
s=s.slice(0,cut).replace("panel(){auxPanel(true);stemPanel();}","panel(){auxPanel(true);stemPanel();},guestParts,guestsOn,mixer(){renderMixer();},viewHidden,mute:n=>stemInstMute(n),state:n=>{const q=stemInstState(n);return {off:q.off,g:q.gs.map(x=>x.part)}}").replace("S,get AUX",'S,hold(){let v=S.synthL;Object.defineProperty(S,"synthL",{configurable:true,get:()=>v,set:x=>{v=x;if(x){let m=0;for(const q of x)m+=q*q;T.sum=m;T.n=(T.n||0)+1;}}});},get AUX')+String.raw`
 const text=n=>p.evaluate(n=>[...document.querySelectorAll('#auxStem .sr')].find(x=>x.querySelector('[data-s="'+n+'"]'))?.textContent.replace(/\s+/g,' ')||'',n);
 const open=async()=>{await p.evaluate(()=>localStorage.setItem('gpv.myInst','베이스'));await p.evaluate(x=>{__gpvShared.open(x);},X.row);await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&T.AUX.bytes&&!T.AUX.busy,X.d.gpName);await p.waitForFunction(()=>T.AUX.stem,{},{timeout:60000});};
 await p.evaluate(()=>T.hold());await open();assert.equal(await p.evaluate(()=>!!T.S.soloSheet),false,'창을 열기 전에는 다른 파트를 읽지 않는다');gets.length=0;
 await p.evaluate(()=>T.panel());await p.waitForFunction(()=>T.S.soloSheet?.extra?.size===3);await p.waitForTimeout(500);
 const a=await p.evaluate(()=>({parts:T.guestParts().map(g=>[g.part,g.mute]),on:T.guestsOn().length,shown:T.S.tracks.length,sheet:!!T.S.partSheet,g:T.state('guitar'),b:T.state('bass')}));
 console.log(JSON.stringify(a),await text('guitar'));
 assert.deepEqual(a.parts.map(x=>x[0]).sort(),['일렉기타 1','일렉기타 2','통기타']);assert(a.parts.every(x=>x[1]),'처음에는 꺼짐');assert.equal(a.on,0);assert.equal(a.shown,1);assert.equal(a.sheet,false);
 assert.match(await text('guitar'),/켜기/);assert.doesNotMatch(await text('guitar'),/모든 파트에서/);
 await p.evaluate(()=>{T.S.sound='mix';T.n=0;T.mute('guitar');});await p.waitForFunction(()=>T.n>0,{},{timeout:90000});const loud=await p.evaluate(()=>T.sum);assert.match(await text('guitar'),/끄기/);
 await p.evaluate(()=>{T.n=0;T.mute('guitar');});await p.waitForFunction(()=>T.n>0,{},{timeout:90000});const quiet=await p.evaluate(()=>T.sum);console.log('기타 켬/끔 소리',loud.toFixed(1),quiet.toFixed(1));assert(loud>quiet*1.2,'켜면 소리가 더해진다');
 await p.evaluate(()=>T.mute('guitar'));await p.waitForTimeout(800);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem(T.S.mixKey)).tracks['solo:통기타'].mute),false);
 // 다시 열어도 켠 것은 그대로, 받은 악보는 다시 받지 않는다. 모든 파트 보기의 켜고 끄기와는 따로
 gets.length=0;await p.reload({waitUntil:'domcontentloaded'});await ready();await p.waitForTimeout(1200);await open();await p.waitForFunction(()=>T.S.soloSheet?.extra?.size===3);assert.equal(await p.evaluate(()=>T.guestsOn().length),3);
 assert.deepEqual(gets.filter(x=>/^[345]\.gp$/.test(x)),[]);
 await p.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');T.S.readParts(true);});await p.waitForFunction(()=>T.S.partSheet?.extra?.size===3&&!T.S.partsReading());assert.equal(await p.evaluate(()=>T.guestsOn().length),0,'모든 파트 보기는 따로');
 // 소리 창의 「트랙과 악기」에도 모두 나오고, 음원 연결 창과 같은 값이다 (15:08 수호: 「여기는 왜 다 안나오지?」)
 const list=()=>p.evaluate(()=>[...document.querySelectorAll('#trackList .track')].map(x=>[x.querySelector('.track-name').textContent.replace(/^[0-9]+\. /,'').replace(/ ▾|악보에 표시 중/g,'').trim(),x.querySelector('.chip-mute').getAttribute('aria-pressed')]));
 await p.evaluate(()=>localStorage.setItem('gpv.myInst','베이스'));await p.evaluate(()=>{T.S.sound='mix';T.panel();T.mixer();});await p.waitForTimeout(500);let L=await list();console.log(JSON.stringify(L));assert.equal(L.length,4);assert(L.slice(1).every(x=>x[1]==='false'));
 await p.evaluate(()=>document.querySelector('#trackList [data-part="통기타"] .chip-mute').click());await p.waitForTimeout(500);L=await list();assert.equal(L.find(x=>x[0]==='통기타')[1],'true');assert.equal(await p.evaluate(()=>T.guestParts().find(g=>g.part==='통기타').mute),true);
 await p.evaluate(()=>T.mute('guitar'));await p.waitForTimeout(500);assert((await list()).slice(1).every(x=>x[1]==='true'),'음원 연결 창에서 끄면 여기도 꺼짐');
 assert.deepEqual(errs,[]);console.log('PASS 한 악기 보기에서 다른 악기 켜기');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});`;
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(__dirname);m._compile(s,file);
