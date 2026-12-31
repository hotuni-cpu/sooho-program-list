const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
process.chdir(path.resolve(__dirname,'..'));
// 두 브라우저는 실제 BandRoom 코드를 메모리 안에서만 사용한다. 외부 통신과 실제 회원 신호는 차단한다.
const A=require(dist+'/alphaTab.js'),st=new A.Settings(),log=(...a)=>console.log(...a);
// --backup 모드는 기본 서버 503과 예비 서버의 폴링 응답을 재현한다.
const backup=process.argv.includes('--backup'), relay=[],primary='https://sooho-sound.hotuni.workers.dev';
const isolate=s=>s.replaceAll(primary,'https://primary.invalid');
// 90ms 동안 카운트 준비가 늦어져도 두 기기의 첫 박 예약은 같아야 한다.
const html=isolate(fs.readFileSync('viewer.html','utf8').replace('ensCount(target, beat, num, true, e.index + 1);', '$& { const until=performance.now()+90; while(performance.now()<until) {} }').replace('    createApi();','    createApi(); window.inspectEnsemble={S,ENS,MET,NT,entries,viewBar,viewPending,run:s=>eval(s)};').replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>'));
const worker=fs.readFileSync('worker/sound-worker.js','utf8');
const Room=vm.runInNewContext('('+worker.slice(worker.indexOf('export class BandRoom')+7,worker.indexOf('export const fullApi',worker.indexOf('export class BandRoom')))+')',{setTimeout,clearTimeout,URL,Response,json:o=>Response.json(o)});
const tabs=[],wss=new Set(),events=[],reads=[],errors=[],room=new Room({getWebSockets:()=>wss});
const id=i=>i.toString(16).padStart(24,'0'), folder=id(100),rows=[{id:folder,title:'연습실',kind:'folder',folder:''}],files={};
const make=(i,title,part,bpm=120)=>{
 const tab=part==='베이스';
 const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo '+bpm+' . \\track "'+part+'" '+(tab?'\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 ':'\\staff {score} \\instrument percussion ')+Array(16).fill(tab?':4 3.4 2.3 0.3 1.2':':4 36 38 36 38').join(' | '),st);
 sc.title=title;files[id(i)]=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
 rows.push({id:id(i),title,kind:'score',folder,part,at:1000+i,gpName:title+'('+part+').gp',gp:true,files:{gp:true},hasAudio:false});
};
make(1,'첫곡','베이스');make(2,'첫곡','드럼');make(3,'다음곡','드럼');make(4,'다음곡','베이스');
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
const state=p=>p.evaluate(()=>{
 const {S,ENS,viewBar,viewPending,MET}=inspectEnsemble;
 return {file:S.fileName,bar:viewBar(),pos:ENS.posTick,play:S.playing,count:MET.counting,tick:S.lastTick,first:ENS.firstAt,pending:viewPending().length};
});
const wait=(p,fn,arg,timeout=15000)=>p.waitForFunction(fn,arg,{timeout});
const click=(p,x)=>p.locator(x).click({timeout:4000});
const sleep=t=>new Promise(r=>setTimeout(r,t));
const report=async tag=>log(tag,JSON.stringify(await Promise.all(tabs.map(state))));
async function init(browser,who) {
 const c=await browser.newContext({viewport:{width:1160,height:950},serviceWorkers:'block',permissions:[]});
 await c.addInitScript(({name,backup})=>{if(!backup)window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';window.__gpvNtfyBase='https://test.invalid/blocked';Object.assign(localStorage,{'gpv.devId':name,'gpv.ensCh':'16','gpv.myInst':name==='AA'?'베이스':'드럼','gpv.phone':'pc','gpv.phoneHere':'1','gpv.hzAll':'0','gpv.hzOne':'0'});},{name:who,backup});
 await c.routeWebSocket('**/*',ws=>{
   if(backup||!ws.url().includes('127.0.0.1:47999/band/ws')){ws.close();return}
   wss.add(ws);ws.onClose(()=>wss.delete(ws));ws.onMessage(msg=>{const data=JSON.parse(msg);events.push({who,...data});room.webSocketMessage(ws,msg)});
 });
 await c.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url()),p=u.pathname.replace(/^\/functions\/v1\/sooho-backup/,'') , send=json=>r.fulfill({json,headers});
  if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:isolate(fs.readFileSync('server-failover.js','utf8'))});
  if(p==='/supabase-backup-config.js')return r.fulfill({contentType:'application/javascript',body:"window.SOOHO_SUPABASE_BACKUP={projectUrl:'https://fixture.supabase.co'}"});
  if(backup&&u.hostname==='primary.invalid')return r.fulfill({status:503,headers});
  if(backup&&u.hostname==='fixture.supabase.co'){
    if(p==='/band/send'){
      const data=JSON.parse(req.postData());
      events.push({who,...data});relay.push(data);
      return send({ok:true});
    }
    if(p==='/band/wait'){
      const since=u.searchParams.get('since');
      return send({msgs:since?relay.slice(Number(since.slice(3))):[],last:'sb:'+relay.length});
    }
  }
  if(u.hostname==='ntfy.sh')return r.abort();
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});
  if(u.hostname==='test.invalid'&&p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers});
  if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync('.'+p))return r.fulfill({path:'.'+p,headers});
  if(p==='/band/time')return send({now:Date.now()});
  if(p==='/check')return send({role:'member'});
  if(p==='/list')return send({items:rows});
  const m=p.match(/^\/s\/([a-f0-9]{24})\.(.*)$/);
  if(m&&req.method()==='GET'){
    const f=rows.find(x=>x.id===m[1]);reads.push([who,f?.gpName,m[2]]);
    if(m[2]==='json')return send(f);
    if(m[2]==='gp'&&files[m[1]])return r.fulfill({body:files[m[1]],headers});
  }
  return r.fulfill({status:404,headers});
 });
 const p=await c.newPage();tabs.push(p);p.setDefaultTimeout(25000);
 p.on('pageerror',e=>{errors.push(e.message);log(who,e.stack?.slice(0,330))});
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await wait(p,()=>window.inspectEnsemble?.S.api,null,30000);
 await click(p,'#btnOpen');await click(p,'#btnShared');await p.locator('#shPw').fill('fixture');await p.locator('#shPw').press('Enter');
 await p.locator('#sharedList .sh-open').filter({hasText:'연습실'}).click();
 const name=who==='AA'?'베이스':'드럼';

 const buttons=p.getByRole('button',{name:name+' 열기',exact:true});
 await buttons.nth(who==='AA'?0:1).click();
 await wait(p,()=>{const q=inspectEnsemble;return q.S.shItem&&q.S.layoutReady&&q.entries().length},null,30000);
 await p.evaluate(()=>localStorage.setItem('gpv.tempoMode','audio'));
 await click(p,'#btnEns');
 await wait(p,backup?()=>inspectEnsemble.ENS.on&&window.SoohoFailover.bandActive()&&inspectEnsemble.NT.poll?.ok:()=>inspectEnsemble.ENS.on&&inspectEnsemble.NT.es?.readyState===1);
 assert.equal(await p.evaluate(()=>inspectEnsemble.S.tempoMode()),'score');
 assert(await p.evaluate(()=>inspectEnsemble.run(`(()=>{
   const old=S.ensTiming,prev=ENS.timing,clock=ENS.clock;
   try{
     S.ensTiming={key:auxKey(S.fileName,S.score),sync:{pts:Array.from({length:S.score.masterBars.length+1},(_,i)=>i*3)}};
     ENS.clock=ensBuildClock();
     const e=entries()[0],rate={value:1},sec=helpTickSec((e.start+e.end)/2,rate);
     return ENS.clock===clockMap()&&Math.abs(sec-1.5)<.001&&Math.abs(rate.value-1.5)<.001;
   }finally{S.ensTiming=old;ENS.timing=prev;ENS.clock=clock;}
 })()`)));
 return p;
}
// 따라오는 기기 (2026-12-30 08:57 수호: 리더는 준비가 돼야 시작, 따라오는 기기는 음원 없이 제시간에)
async function follow(){
 const browser=await chromium.launch({args:['--no-sandbox','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
 const [a,b]=await Promise.all(['AA','BB'].map(w=>init(browser,w)));
 const E=(p,s)=>p.evaluate(s=>inspectEnsemble.run(s),s);
 const open=(p,i)=>p.evaluate(i=>void window.__gpvShared.open({id:i.toString(16).padStart(24,'0'),title:i<3?'첫곡':'다음곡',kind:'score',at:1000+i}),i);
 const ready=(p,n)=>wait(p,n=>inspectEnsemble.S.fileName===n&&inspectEnsemble.run('bandReady()&&!OPENING.on'),n,30000);
 // 두 기기가 같은 순간에 어느 자리를 그리는지(ms)
 const pos=p=>p.evaluate(()=>[inspectEnsemble.run('clkMs(clockNowTick())')-Date.now(),inspectEnsemble.S.playing]);
 const gap=async()=>{const [x,y]=await Promise.all([a,b].map(pos));assert(x[1]&&y[1],'둘 다 가고 있어야 한다');return Math.round(Math.abs(x[0]-y[0]))};
 const stop=async()=>{for(const p of [a,b])if((await state(p)).play)await click(p,'#btnPlay');await sleep(700)};
 // B 기기에 무거운 음원을 붙여 둔다
 await E(b,`(async()=>{const n=44100*60,u=new DataView(new ArrayBuffer(44+n*4)),w=(o,s)=>[...s].forEach((c,i)=>u.setUint8(o+i,c.charCodeAt()));
  w(0,'RIFF');u.setUint32(4,36+n*4,true);w(8,'WAVEfmt ');u.setUint32(16,16,true);u.setUint16(20,1,true);u.setUint16(22,2,true);u.setUint32(24,44100,true);u.setUint32(28,176400,true);u.setUint16(32,4,true);u.setUint16(34,16,true);w(36,'data');u.setUint32(40,n*4,true);
  const sync={method:'t',bpm:120,scoreBpm:120,off:0,pts:Array.from({length:17},(_,i)=>i*2),nudge:0,shifts:[]};
  await LAST.putKey(auxKey('다음곡(드럼).gp',S.score),{name:'x.wav',type:'audio/wav',blob:new Blob([u.buffer]),sync,stemKey:'',at:Date.now()})})()`);
 await open(b,2);await ready(b,'첫곡(드럼).gp');await open(b,3);await ready(b,'다음곡(드럼).gp');
 let s=await E(b,'({bytes:!!AUX.bytes,has:!!S.hasAudio,held:!!ENS.held,pts:S.ensTiming?.sync?.pts?.length||0})');
 log('합주 중에 연 곡',JSON.stringify(s));assert(!s.bytes&&!s.has&&s.held&&s.pts===17,'따라오는 기기가 음원을 읽었다');
 await click(a,'#btnCountGo');await Promise.all([a,b].map(p=>wait(p,()=>inspectEnsemble.S.playing)));await sleep(400);
 let g=await gap();log('준비된 기기의 차이',g+'ms');assert(g<60);await stop();
 // 느린 기기가 악보를 여는 중에 리더가 시작
 const cdp=await b.context().newCDPSession(b);await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});
 await open(b,2);await E(a,'void countGo(0)');
 const late=await (await wait(b,()=>inspectEnsemble.run('BAND.late')?'late':inspectEnsemble.S.playing&&'ready',null,8000)).jsonValue()==='late',t0=Date.now();await wait(b,()=>inspectEnsemble.S.playing,null,20000);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});await sleep(500);
 g=await gap();log('여는 중에 신호를 받은 기기',JSON.stringify({late,joinedAfter:Date.now()-t0,gap:g}));assert(late&&g<60);
 // 스스로 멈춘 기기는 끌어들이지 않는다
 await click(b,'#btnPlay');await sleep(6500);assert(!(await state(b)).play,'멈춘 기기를 다시 끌어들였다');await stop();
 // 합주 도중에 새로 연 기기
 await click(a,'#btnCountGo');await wait(a,()=>inspectEnsemble.S.playing);
 await E(b,'void ensSet(false)');await sleep(300);await E(b,'void ensSet(true)');
 await wait(b,()=>inspectEnsemble.S.playing,null,15000);await sleep(300);g=await gap();log('도중에 들어온 기기',g+'ms');assert(g<60);await stop();
 // 리더는 여는 중에 시작하지 못한다
 await open(a,4);await wait(a,()=>inspectEnsemble.run('OPENING.on'));const n=events.filter(e=>e.t==='go').length;
 await E(a,'togglePlay();countGo(0)');await sleep(300);assert.equal(events.filter(e=>e.t==='go').length,n,'리더가 준비 전에 시작했다');await ready(a,'다음곡(베이스).gp');
 // 합주를 끄면 음원을 그때 준비한다
 await open(b,3);await ready(b,'다음곡(드럼).gp');assert(!(await E(b,'!!AUX.bytes')));await E(b,'void ensSet(false)');
 await wait(b,()=>inspectEnsemble.run('!!AUX.bytes&&S.hasAudio&&!OPENING.on'),null,20000);log('합주를 끈 뒤 음원 준비됨');
 assert.deepEqual(errors,[]);log('PASS 따라오는 기기');
 }catch(e){log('FAIL',e.stack?.slice(0,600));await report('last').catch(()=>{});process.exitCode=1}
 finally{await browser.close()}
}
async function main(){
 const browser=await chromium.launch({args:['--no-sandbox','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND']});
 try{
 const [a,b]=await Promise.all(['AA','BB'].map(w=>init(browser,w)));
 assert.equal((await state(a)).file,'첫곡(베이스).gp');
 assert.equal((await state(b)).file,'다음곡(드럼).gp');
 if(backup){
   // 알림 창이 열려 있으면 먼저 닫고 악보에서 직접 세 번째 마디를 고른다.
   if(await a.locator('#soohoChat .sc-close').isVisible())await a.locator('#soohoChat .sc-close').click();
   await a.locator('#soohoChat').waitFor({state:'hidden'});
   const xy=await a.evaluate(()=>{
     const {S}=inspectEnsemble,at=document.getElementById('at').getBoundingClientRect();
     const sys=S.systems.find(s=>s.bars.includes(2)),bb=sys.barBounds.find(b=>b.index===2);
     return [at.left+bb.x+bb.w*.45,at.top+sys.y+sys.staffs[0].y+sys.staffs[0].h*.55];
   });
   await a.mouse.click(...xy,{delay:75});
 }else{
   await click(a,'#btnNextBar');
   await click(a,'#btnNextBar');
 }
 await wait(a,()=>inspectEnsemble.viewBar()===3);
 assert.equal((await state(a)).bar,3);
 if(!backup){
   await a.evaluate(()=>{
     const {S,run}=inspectEnsemble;
     S.shItem=null;run('VIEW.alt=null');
     window.__gpvShared.title=()=> '첫 곡 - 시험가수';
   });
   assert(await a.evaluate(()=>inspectEnsemble.run("viewKey('첫 곡')===viewKey('첫곡(베이스)')&&!viewCandidate('첫 곡 - 시험가수','첫곡 - 음원 2')&&!viewCandidate('첫 곡 - 시험가수','다음곡')")));
 }
 if(await a.locator('#soohoChat .sc-close').isVisible())await a.locator('#soohoChat .sc-close').click();
 await a.setViewportSize({width:1920,height:1080});
 await click(a,'#btnView2');
 if(!backup){
   await a.locator('#viewAsk button',{hasText:'첫곡(베이스)'}).click();
   await wait(a,()=>window.__gpvView.state().sentSid!=='' );
   assert.equal(await a.evaluate(()=>window.__gpvView.state().sentSid),id(1));
 }
 await b.locator('#viewAsk').waitFor({timeout:4500});
 await wait(a,()=>inspectEnsemble.viewPending().length>0);
 await report('picking');
 await click(a,'#btnCountGo');await sleep(580);
 assert(!events.some(e=>e.t==='go'),'early start');
 assert.equal((await state(a)).bar,3,'대기 중 마디 변경');
 await b.locator('#viewAsk button').filter({hasText:'드럼'}).click();
 await wait(b,()=>inspectEnsemble.S.fileName==='첫곡(드럼).gp'&&inspectEnsemble.S.layoutReady);
 await wait(a,()=>!inspectEnsemble.viewPending().length);
 await report('selected');
 for(const p of [a,b])assert.equal(await p.evaluate(()=>inspectEnsemble.S.tempoMode()),'score');
 for(const p of [a,b]){
   const s=await state(p);
   assert.equal(s.bar,3);
   assert.equal(s.pos,7680);
   assert.equal(s.pending,0);
 }
 assert(reads.some(([who,name,ext])=>who==='BB'&&name==='첫곡(드럼).gp'&&ext==='gp'));
 for(const [starter,other] of [[b,a],[a,b]]){
   const before=events.length;
   await click(starter,'#btnCountGo');
   await wait(other,()=>inspectEnsemble.MET.counting||inspectEnsemble.S.playing);
   await Promise.all([a,b].map(p=>wait(p,()=>inspectEnsemble.S.playing&&inspectEnsemble.S.lastTick>7680)));
   const go=events.slice(before).filter(e=>e.t==='go');
   assert(go.length&&go.every(e=>e.bar===3),'시작 마디 불일치');
   assert.equal(new Set(go.map(e=>e.id)).size,1,'중복 출발');
   const both=await Promise.all([a,b].map(state));
   assert(both.every(s=>s.bar===3&&s.first!=null));
   assert.equal(both[0].first,both[1].first,'첫 박 예약 시각 불일치');
   await report('playing');
   await click(starter,'#btnPlay');
   await wait(starter,()=>!inspectEnsemble.S.playing);
   assert((await state(other)).play,'개별 정지');
   await click(other,'#btnPlay');
   await wait(other,()=>!inspectEnsemble.S.playing);
   await sleep(550);
 }
 assert.deepEqual(errors,[]);
 for(const p of [a,b]){
   assert(await p.locator('#tempoSeg [data-tm=audio]').isDisabled());
   assert.equal(await p.locator('#tempoSeg [data-tm=score]').getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>inspectEnsemble.run('ensSet(false,true)'));
   assert(await p.evaluate(()=>!inspectEnsemble.S.tmForce&&localStorage.getItem('gpv.tempoMode')==='audio'));
 }
 assert.equal(!!relay.length,backup);
 log(backup?'예비 서버 모의':'BandRoom 모의','PASS 함께 보기, 대기, 양방향 3마디 카운트, 개별 정지');
 }catch(e){log('FAIL',e.stack?.slice(0,600));await report('last').catch(()=>{});process.exitCode=1}
 finally{await browser.close()}
}
process.argv.includes('--follow')?follow():main();
