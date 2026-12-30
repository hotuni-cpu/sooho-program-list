// 되묻기를 지우면서 함께 끊겼던 기능이 신호만으로 계속 도는지 본다.
// (2026-12-29 22:53 수호: 「실행 경로가 끊긴 기능을 찾아 … 이벤트 형식으로 최대한 원래 기능을 되살린다」)
// node tests/revived-features.cjs [metro|open|first|meter|lyric|rec|prac|small|later|again|engine]   소리 장치(AudioWorklet) 때문에 진짜 http 서버로 띄우고, 바깥 서버는 모두 막는다.
const assert=require('node:assert/strict');const H={};
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');const fs=require('fs'),path=require('path'),http=require('http');
const R=path.join(__dirname,'..')+'/',AT=(process.env.ALPHATAB_DIR||'/tmp/at/package/dist')+'/';
const mt={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.wasm':'application/wasm'};
H.sl=ms=>new Promise(r=>setTimeout(r,ms));
H.open=async(opt={},args=[])=>{
 const srv=http.createServer((q,s)=>{const u=decodeURIComponent(q.url.split('?')[0]);const at=u.startsWith('/at/');const root=at?AT:R,p=path.join(root,at?u.slice(4):u.slice(1)||'index.html');
  if(!p.startsWith(root)||!fs.existsSync(p)||fs.statSync(p).isDirectory()){s.writeHead(404);return s.end();}
  let b=fs.readFileSync(p);
  if(/^\/(viewer\.html|.*\.js)$/.test(u)&&!at){let t=b.toString();t=t.replaceAll('https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.4/dist/','http://localhost:'+srv.address().port+'/at/');
   if(u==='/viewer.html'){const k='  function loadSample() {';t=t.replace(k,()=>'  window.__E=s=>eval(s);\n'+k).replace(/ integrity="[^"]*"/g,'').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i,'');}
   b=Buffer.from(t);}
  s.writeHead(200,{'content-type':mt[path.extname(p)]||'application/octet-stream','access-control-allow-origin':'*'});s.end(b);});
 await new Promise(r=>srv.listen(0,r));const O='http://localhost:'+srv.address().port+'/';
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',...args]});
 const c=await b.newContext(Object.assign({viewport:{width:1280,height:900}},opt));
 await c.route('**/*',r=>{const u=r.request().url();if(u.startsWith(O)||!/^https?:/.test(u))return r.continue();return r.abort();});
 await c.routeWebSocket(/.*/,()=>{});
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e.stack||e).slice(0,400)));p.on('console',m=>{if(/warn|error/.test(m.type())&&!/Failed to load resource/.test(m.text()))errs.push('C '+m.text().slice(0,200))});p.on('dialog',d=>d.dismiss());
 await p.goto(O+'viewer.html');await p.waitForFunction(()=>window.__E&&__E('S').layoutReady,null,{timeout:60000});await H.sl(2000);
 return {b,c,p,errs,O,close:async()=>{await b.close();srv.close();}};
};

const metro=async()=>{const S=__E('S');window.__ck=[];window.__mc=__E('metClick');__E('metClick=function(t){window.__ck.push(t);return window.__mc.apply(this,arguments)}');await mk(6);S.metronome=true;document.querySelector('#btnPlay').click();await until(()=>S.playing);await W(4500);document.querySelector('#btnPlay').click();await until(()=>!S.playing);const n=__ck.length;await W(900);return{ck:__ck.slice(0,n),after:__ck.length-n}};
const rec=async()=>{const S=__E('S'),R=window.__gpvRec;await R.arm();const o={armed:R.state().armed};const lab=[];__E('countGo')(null);o.on=await until(()=>R.state().on);const iv=setInterval(()=>{const x=document.querySelector('#btnRec .btn-text').textContent;if(lab.at(-1)!==x)lab.push(x)},100);o.play=await until(()=>S.playing);o.halt=await until(()=>!S.playing,20000);o.off=await until(()=>!R.state().on);await R.closed();clearInterval(iv);o.last=R.state().last;o.lab=lab;const tl=await __E('LAST').getKey('recTl:'+R.state().last);o.n=tl&&tl.pts.length;const v=tl?tl.pts.filter(q=>q[1]!=null):[];o.head=v.slice(0,3);o.tail=v.slice(-2);o.toast=window.__toast.splice(0);return o;};
const play=async()=>{const S=__E('S'),R=window.__gpvRec,o={};R.setArmed(false);window.__au.length=0;document.querySelector('#btnRecPlay').click();o.play=await until(()=>S.playing);const a=window.__au.find(x=>/^blob/.test(x.src));o.au=!!a;await W(2500);const rel=()=>[+a.currentTime.toFixed(2),Math.round(S.lastTick),a.paused,a.playbackRate];o.mid=rel();S.recPause();o.pz=await until(()=>a.paused,3000);await W(300);o.p=rel();S.recPause();o.rs=await until(()=>!a.paused,3000);await W(1200);o.r=rel();o.endd=await until(()=>!S.playing,9000);o.pl=S.playing;o.toast=window.__toast.splice(0);return o;};
const prac=async()=>{const S=__E('S'),o={};localStorage.setItem('gpv.myInst','일렉기타 1');__E('PRAC');__E('pracStart')(100,false);o.on=__E('PRAC').on;o.play=await until(()=>S.playing);o.seen=await until(()=>__E('PRAC').seen);o.halt=await until(()=>!S.playing,20000);o.end=await until(()=>!__E('PRAC').on,15000);o.on2=__E('PRAC').onsets.length;o.bars=[...__E('PRAC').bars];o.fin=__E('PRAC').fin;await W(3000);o.db=__E('pracDb()').rows;o.msg=(document.querySelector('#viewAsk')||{}).textContent?.slice(0,200);o.toast=window.__toast.splice(0);o.rec=window.__gpvRec.state();return o;};
const hold=async()=>{const o={};await mk(4);const d=document.createElement('div');d.innerHTML='<input type=range min=0 max=100 value=50 id=zz>';document.body.appendChild(d);d.style.cssText='position:fixed;top:0;left:0;z-index:99999';let ch=0;zz.addEventListener('change',()=>ch++);await until(()=>d.querySelector('.pm-plus'));const b=d.querySelector('.pm-plus');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));o.a=zz.value;await W(1100);o.b=zz.value;b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));await W(300);o.c=zz.value;o.ch=ch;d.remove();return o};
const free=async()=>{const S=__E('S'),wf=__E('whenFree'),r=[];S.playing=true;wf(()=>!S.playing,()=>true).then(v=>r.push(v));await W(200);const before=r.length;S.playing=false;window.dispatchEvent(new Event('sooho-play-state'));await W(50);return{before,r}};
const band=async()=>{await until(()=>__E('ENS').on,8000);return __E('ENS').on};
// 바쁠 때 부른 일을 버리지 않고 멈춘 뒤에 하는지 (2026-12-30 00:16 수호: 「응답되기를 하지 않아서 되지 않는 기능이 있는지 샅샅이 뒤져봐」)
const later=async()=>{const S=__E('S'),A=__E('AUX'),o={},stop=()=>{S.playing=false;window.dispatchEvent(new Event('sooho-stopped'));};await mk(4);
 let n=0,d=0,x=0,l=0;S.playing=true;__E('afterPlay')(()=>{n++},20);__E('waitDeviceIdle')().then(()=>d=1,()=>d=-1);await W(200);o.busy=[n,d];stop();await W(100);o.idle=[n,d];
 const b0=A.bytes;A.bytes=null;__E('whenFree')(()=>!!A.bytes&&!A.busy,()=>true).then(()=>x=1);await W(50);A.bytes=new Uint8Array(3);await W(50);o.audio=x;A.bytes=b0;
 S.readingScore=true;__E('lyricTask')('x',async()=>{l=1});await W(60);const l0=l;S.readingScore=false;await W(60);o.lyric=[l0,l];return o;};
const again=async()=>{const S=__E('S'),U=__E('SUG'),L=__E('LIVE'),F=__E('FL'),o={},ev=t=>window.dispatchEvent(new Event(t));await mk(12,240);
 await __E('flFlash')();o.flash=[F.flashShow];await W(1400);o.flash.push(F.flashShow);
 let r=0;const f0=__E('sugModelSet'),g0=__E('sugMark');window.__f0=f0;window.__g0=g0;window.__r=()=>r++;__E('sugModelSet=function(v){if(!v)window.__r()}');__E('sugMark=function(){}');U.pvOn=true;S.playing=true;ev('sooho-play-state');await W(50);S.playing=false;ev('sooho-stopped');await W(100);o.sug=r;U.pvOn=false;__E('sugModelSet=window.__f0');__E('sugMark=window.__g0');
 const au=new Audio(URL.createObjectURL(wav(20)));au.loop=true;await au.play();__E('liveStart')(au,()=>0,()=>0);L.ran=true;ev('sooho-stopped');await W(50);o.live=[au.paused,L.on];
 window.__out=[];__E('bandOut=function(m){window.__out.push(m)}');const E=__E('ENS'),B=__E('BAND');E.on=true;E.ch=1;__E('countGo')(0);await until(()=>__E('CLK').silent,9000);B.lead='g1';B.follow='';__E('bandBeat')();await until(()=>__out.some(m=>m.t==='sync'),12000);o.sync=__out.find(m=>m.t==='sync');__E('ensStop')();return o;};
// 악보를 여는 동안에는 어느 길로 눌러도 시작하지 않고, 준비가 끝나면 눌러야 시작한다 (2026-12-30 08:56 수호)
const opening=async()=>{const S=__E('S'),O=__E('OPENING'),AT=__E('AT'),o={n:0,bad:0};const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "T" . '+Array(120).fill(':4 3.3 5.3 3.3 5.3').join(' | ')),f=new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'open.gp');
 __E('openFiles')([f]);const ways=[()=>btnPlay.click(),()=>__E('togglePlay')(),()=>__E('countGo')(0),()=>__E('playFromBar')(3)];
 await until(()=>{if(!O.on)return o.n>0;ways[o.n++%4]();if(S.playing||S.playWait||__E('MET').counting)o.bad++;},20000);await W(1200);o.later=S.playing;o.cls=btnPlay.classList.contains('opening');btnPlay.click();o.start=await until(()=>S.playing,8000);await W(600);btnPlay.click();
 await __E('openFiles')([new File(['xx'],'bad.gp')]);await W(500);o.stuck=O.on;return o;};
// 악보를 열고 처음 재생할 때도 첫 음이 온전한지: 소리 길을 첫 재생 전에 만들어 두고, 첫 음과 뒤 음의 크기를 견준다 (2026-12-30 10:56 수호: 「여기서 첫 소리가 안 들려」)
const first=async()=>{const S=__E('S');await mk(4);await until(()=>__E('firstHitReady')());const ch=GPV_BOOST.chainsForTest()[0],o={way:!!ch};if(!ch)return o;
 const ctx=ch.og.context,sp=ctx.createScriptProcessor(256,1,1),b=[];sp.onaudioprocess=e=>{let m=0;for(const v of e.inputBuffer.getChannelData(0))m=Math.max(m,Math.abs(v));b.push([e.playbackTime,m])};ch.og.connect(sp);sp.connect(ctx.destination);
 btnPlay.click();await until(()=>S.playing);await W(3000);btnPlay.click();const i=b.findIndex(x=>x[1]>.003),t=b[i]?.[0],pk=(x,y)=>Math.max(0,...b.filter(z=>z[0]-t>=x&&z[0]-t<y).map(z=>z[1]));
 o.first=pk(-.01,.3);o.next=pk(.95,1.3);return o;};
// 첫 마디 직전에 부르기 시작한 글자가 버려지지 않는지
const lyric=async()=>{const S=__E('S'),A=__E('AUX');await mk(4);const at=()=>S.score.tracks[0].staves[0].bars[0].voices[0].beats.map(b=>(b.lyrics||[]).join('')).join('|').replace(/[^가-힣|\u00a0]/g,'');
 btnAux.click();await W(500);const i=document.getElementById('auxInput'),d=new DataTransfer();d.items.add(wav(9));i.files=d.files;i.dispatchEvent(new Event('change'));await until(()=>A.bytes&&A.sync&&!A.busy,25000);await W(1500);if(S.playing)btnPlay.click();
 const p0=A.sync.pts[0],t=x=>'[00:'+(p0+x).toFixed(2).padStart(5,'0')+']';if(p0<.3)return{p0};
 await __E('lySyncApply')(t(-.25)+' 봄이\n1마디 '+t(.02)+' 오는');await W(500);return{p0,ly:at()};};
// 악보 PDF 의 박자표 숫자를 읽는지 (2026-12-30 10:54 수호의 3/4 곡이 4/4 로 세어짐)
const meter=()=>{const st=[{x0:50,y0:100,y1:132}],n=(v,x,y,size)=>({v,x,y,size}),f=(...a)=>__E('findMeter')(a,st)?.join('/')||null;   // 줄 간격 5
 return{three:f(n(3,85,115,20),n(4,85,125,20)),six:f(n(6,85,115,20),n(8,85,125,20)),small:f(n(3,85,115,9.3),n(4,85,124,9.3)),none:f(n(120,85,60,12)),fret:f(n(3,85,115,9),n(4,85,124,9),n(5,140,115,9),n(7,180,124,9))}};
(async()=>{
 const only=process.argv[2],go=k=>!only||only===k;
 const page=async f=>{const {p,errs,close}=await H.open();
 await p.evaluate(()=>{window.W=ms=>new Promise(r=>setTimeout(r,ms));const A0=Audio;window.__au=[];window.Audio=function(...a){const x=new A0(...a);window.__au.push(x);return x;};window.__toast=[];window.__t0=__E('toast');__E('toast=function(m){window.__toast.push(String(m));return window.__t0.apply(this,arguments)}');
 window.until=async(f,ms=15000)=>{const t=performance.now();while(performance.now()-t<ms){let v;try{v=f()}catch(e){}if(v)return Math.round(performance.now()-t);await W(20)}return -1};
 window.mk=async(bars,tempo=120)=>{const S=__E('S'),AT=__E('AT');const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "T" \\tempo '+tempo+' . '+Array(bars).fill(':4 3.3 5.3 3.3 5.3').join(' | '));const f=new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'t'+bars+'.gp');const old=S.score;await __E('openFiles')([f]);await until(()=>S.score!==old&&S.layoutReady&&__E('ready()'));await W(800);};
 window.wav=(sec,f=440)=>{const sr=22050,n=sr*sec,b=new DataView(new ArrayBuffer(44+n*2)),w=(o,t)=>[...t].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');b.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,sr,true);b.setUint32(28,sr*2,true);b.setUint16(32,2,true);b.setUint16(34,16,true);w(36,'data');b.setUint32(40,n*2,true);for(let i=0;i<n;i++){const t=i/sr%.5;b.setInt16(44+i*2,Math.sin(i/sr*f*6.283)*Math.exp(-t*8)*12000,true)}return new File([b.buffer],'t.wav',{type:'audio/wav'})};});

  const step=(n,f,ms=40000)=>Promise.race([p.evaluate(f),H.sl(ms).then(()=>{throw Error(n+' 시간 초과')})]);
  try{await f(step,p);assert.deepEqual(errs.filter(e=>!/^C /.test(e)),[]);}finally{await close();}};
 const jobs=[];
 if(go('metro'))jobs.push(page(async step=>{const m=await step('메트로놈',metro),d=m.ck.slice(1).map((t,i)=>t-m.ck[i]);assert.ok(m.ck.length>=6,'메트로놈 '+m.ck.length);assert.ok(d.every(x=>Math.abs(x-.5)<.06),'간격 '+d);assert.ok(m.after<=1,'멈춘 뒤에도 침');console.log('PASS 메트로놈 '+m.ck.length+'번');}));
 if(go('open'))jobs.push(page(async step=>{const o=await step('여는 중',opening);assert.ok(o.n>=3&&!o.bad&&!o.later&&!o.cls&&o.start>=0&&!o.stuck,JSON.stringify(o));console.log('PASS 여는 중에는 재생 안 함');}));
 if(go('meter'))jobs.push(page(async step=>{const o=await step('박자표',meter);assert.deepEqual(o,{three:'3/4',six:'6/8',small:'3/4',none:null,fret:null});console.log('PASS 박자표 읽기');}));
 if(go('lyric'))jobs.push(page(async step=>{const o=await step('첫 가사',lyric);assert.ok(o.p0<.3||/봄이\u00a0?오는/.test(o.ly),JSON.stringify(o));console.log('PASS 첫 가사 '+JSON.stringify(o));}));
 if(go('first'))jobs.push(page(async step=>{const o=await step('첫 소리',first);assert.ok(o.way&&o.next>.01&&o.first>o.next*.85,JSON.stringify(o));console.log('PASS 첫 소리 '+JSON.stringify(o));}));
 if(go('rec'))jobs.push(page(async step=>{await step('악보',()=>mk(4));const r=await step('녹음',rec);assert.ok(r.on>=0&&r.halt>=0&&r.off>=0,'저절로 끝나지 않음 '+JSON.stringify(r));assert.ok(r.n>10,'시간표 '+r.n);assert.ok(r.lab.length>4,'시간 표시 '+r.lab);
  const q=await step('녹음 재생',play);assert.ok(q.au&&q.play>=0&&q.pz>=0&&q.rs>=0&&q.endd>=0,JSON.stringify(q));assert.ok(q.r[1]>q.p[1],'악보가 안 따라감');console.log('PASS 녹음·녹음 재생');}));
 if(go('prac'))jobs.push(page(async step=>{await step('악보',()=>mk(4));const r=await step('연습',prac,60000);assert.ok(r.seen>=0&&r.end>=0&&r.fin,JSON.stringify(r));assert.ok(r.bars.length>=1,'마디 점수 없음');console.log('PASS 연습 채점');}));
 if(go('small'))jobs.push(page(async (step,p)=>{const h=await step('누르고 있기',hold);assert.ok(+h.b-+h.a>4&&h.b===h.c&&h.ch===1,JSON.stringify(h));assert.deepEqual(await step('빈 신호',free),{before:0,r:[true]});
  await p.evaluate(()=>localStorage.setItem('sooho.ensOn','1'));await p.reload();await p.waitForFunction(()=>window.__E&&__E('S').layoutReady,null,{timeout:30000});await p.evaluate(()=>{window.W=ms=>new Promise(r=>setTimeout(r,ms));window.until=async(f,ms)=>{const t=performance.now();while(performance.now()-t<ms){if(f())return 1;await W(50)}return -1}});assert.equal(await step('합주 기억',band),true);console.log('PASS 누르고 있기·빈 신호·합주 기억');}));
 if(go('later'))jobs.push(page(async step=>{const r=await step('나중에',later);assert.deepEqual(r,{busy:[0,0],idle:[1,1],audio:1,lyric:[0,1]});console.log('PASS 멈춘 뒤에 이어 하기');}));
 if(go('again'))jobs.push(page(async step=>{const r=await step('그 밖',again);assert.deepEqual(r.flash,[true,false]);assert.equal(r.sug,1);assert.deepEqual(r.live,[true,false]);assert.ok(r.sync&&r.sync.gid==='g1'&&r.sync.qms>0&&r.sync.bar>1,'합주 맞춤 신호 '+JSON.stringify(r.sync));console.log('PASS 깜빡임·추천 되돌리기·음악 멈춤·합주 맞춤');}));
 if(go('engine'))jobs.push((async()=>{const {c,O,close}=await H.open();try{let job=0,eng=0;const q=await c.newPage();
  await q.route('**/api/**',r=>{const u=r.request().url();const j=x=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});
   if(u.endsWith('api/engine'))return j(++eng<2?{engine:'mp3tab',status:'loading'}:{engine:'mp3tab',status:'ready',size:'small',model:'m',license:'x'});
   if(u.endsWith('api/transcribe'))return j({job:'j1'});
   return j(++job<3?{status:'run',progress:.2,phase:'듣는 중'}:{status:'done',result:{notes:Array.from({length:16},(_,i)=>({start:i*.5,end:i*.5+.4,pitch:52+i%5,program:27,instrument:'electric_guitar',velocity:90})),beats:[],downbeats:[]}});});
  await q.goto(O+'mp3tab.html');await q.click('.engine-look');await q.waitForSelector('.engine-ok');assert.equal(eng,2);
  await q.evaluate(()=>{const n=22050*8,v=new DataView(new ArrayBuffer(44+n*2)),w=(o,t)=>[...t].forEach((x,i)=>v.setUint8(o+i,x.charCodeAt(0)));w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,22050,true);v.setUint32(28,44100,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.sin(i/8)*9000,true);const d=new DataTransfer();d.items.add(new File([v.buffer],'a.wav',{type:'audio/wav'}));const f=document.querySelector('input[type=file][accept*=audio]')||document.querySelector('input[type=file]');f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}));});
  for(let i=0;i<2;i++){await q.click('.engine-look');}
  await q.waitForFunction(()=>/분석 완료/.test(document.querySelector('#dropSub').textContent),null,{timeout:20000});assert.equal(job,3);assert.equal(await q.locator('.engine-look').count(),0);console.log('PASS 채보 결과 받기');}finally{await close();}})());
 for(const x of await Promise.allSettled(jobs))if(x.status==='rejected'){console.log('FAIL',String(x.reason?.message||x.reason).slice(0,600));process.exitCode=1;}
})();
