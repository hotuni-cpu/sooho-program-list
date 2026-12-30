// 녹음을 눌러도 빠르기 방식(악보대로·음원대로)을 바꾸지 않아 아무것도 다시 만들지 않는지, 들을 때는 녹음한 방식으로 트는지 본다.
// (2026-12-30 11:14 수호: 「음원대로 돼 있으면 음원대로 하고 악보대로 돼 있으면 악보대로 하면 될 것 같아」)
// node tests/rec-tempo.cjs [viewer.html 경로]   ALPHATAB_DIR 은 revived-features.cjs 와 같다. SLOW=4 는 느린 기기 흉내, JUST=1 이면 재기만 하고 판정하지 않는다(옛 판과 견줄 때)
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const R=path.join(__dirname,'..')+'/',AT=(process.env.ALPHATAB_DIR||'/tmp/at/package/dist')+'/',V=process.argv[2]||R+'viewer.html';
const mt={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.wasm':'application/wasm'};
(async()=>{
 const srv=http.createServer((q,s)=>{const u=decodeURIComponent(q.url.split('?')[0]),at=u.startsWith('/at/'),root=at?AT:R,p=u==='/viewer.html'?V:path.join(root,at?u.slice(4):u.slice(1));
  if(!(p===V||p.startsWith(root))||!fs.existsSync(p)||fs.statSync(p).isDirectory()){s.writeHead(404);return s.end();}
  let b=fs.readFileSync(p);
  if(!at&&/\.(html|js)$/.test(p)){let t=b.toString().replaceAll('https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.4/dist/','http://localhost:'+srv.address().port+'/at/');
   if(u==='/viewer.html'){const k='  function loadSample() {';t=t.replace(k,()=>'  window.__E=s=>eval(s);\n'+k).replace(/ integrity="[^"]*"/g,'').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i,'');}b=Buffer.from(t);}
  s.writeHead(200,{'content-type':mt[path.extname(p)]||'application/octet-stream','access-control-allow-origin':'*'});s.end(b);});
 await new Promise(r=>srv.listen(0,r));const O='http://localhost:'+srv.address().port+'/';
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{for(const mode of ['score','audio']){
  const c=await b.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});await c.route('**/*',r=>{const u=r.request().url();return u.startsWith(O)||!/^https?:/.test(u)?r.continue():r.abort();});await c.routeWebSocket(/.*/,()=>{});
  await c.addInitScript(m=>{localStorage.setItem('gpv.role','admin');localStorage.setItem('gpv.tempoMode',m);},mode);
  const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(String(e.stack||e).slice(0,300)));p.on('dialog',d=>d.dismiss());
  if(process.env.SLOW)await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate',{rate:+process.env.SLOW});
  await p.goto(O+'viewer.html');await p.waitForFunction(()=>window.__E&&__E('S').layoutReady,null,{timeout:60000});await p.waitForTimeout(2000);
  const o=await p.evaluate(async()=>{
   const E=__E,S=E('S'),A=E('AUX'),AT=E('AT'),Rc=window.__gpvRec,o={},W=ms=>new Promise(r=>setTimeout(r,ms)),until=async(f,ms=30000)=>{const t=performance.now();while(performance.now()-t<ms){let v;try{v=f()}catch(e){}if(v)return Math.round(performance.now()-t);await W(20)}return -1};
   const N=48,BPM=108,sr=22050,bar=240/BPM,sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "T" \\tempo 120 . '+Array(N).fill(':4 3.3 5.3 3.3 5.3').join(' | '));
   const old=S.score;E('openFiles')([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'rec.gp')]);await until(()=>S.score!==old&&S.layoutReady&&!E('OPENING').on);await W(1000);
   const x=new Float32Array(Math.round(sr*(N*bar+2)));for(let n=0;n<N*4;n++){const j=Math.round((.5+n*bar/4)*sr);for(let k=0;k<3000;k++)x[j+k]+=.4*Math.sin(.12*k)*Math.exp(-k/700);}
   Object.assign(A,{bytes:new Uint8Array(E('Core').synthToWav(x,x,1,sr)),name:'t.wav',type:'audio/wav',stem:null,sync:{pts:Array.from({length:N+1},(_,j)=>.5+j*bar),bpm:BPM,scoreBpm:120,tempoFit:true,nudge:0,off:.5,barBpm:Array(N).fill(BPM)}});
   E('auxApply')(S.score,A.sync);E('auxRerender')();E('setSound')('mix');
   const ok=()=>E('ready')()&&!S.pendingSeek&&!E('WARP').busy&&(S.sound!=='mix'||S.mixReady);await W(500);o.first=await until(ok,90000);await W(1500);
   let n=0;window.__n=()=>n++;window.__rr=E('auxRerender');E('auxRerender=function(){window.__n();return window.__rr.apply(this,arguments)}');const take=()=>{const v=n;n=0;return v;};
   const mode=()=>E('tempoMode')(),ae=()=>S.api.player.output.audioElement;o.mode0=mode();
   let t=performance.now();await Rc.arm();o.arm=Math.round(performance.now()-t);await until(ok,90000);o.armReady=Math.round(performance.now()-t);o.armN=take();o.modeArm=mode();o.bpmShown=(document.getElementById('barBpmOv')||{}).childElementCount||0;
   const long=[];const po=new PerformanceObserver(l=>l.getEntries().forEach(e=>long.push(Math.round(e.duration))));po.observe({entryTypes:['longtask']});
   E('countGo')(null);o.on=await until(()=>Rc.state().on);o.play=await until(()=>S.playing);await W(1500);long.length=0;
   // 끊김: 0.1초마다 음원 자리가 흐른 만큼 나아갔는지
   let bad=0,p0=ae().currentTime,w0=performance.now(),s0=p0,sw=w0;for(let i=0;i<60;i++){await W(100);const q=ae().currentTime,w=performance.now();if(Math.abs((q-p0)-(w-w0)/1000)>.05)bad++;p0=q;w0=w;}
   o.drift=+((p0-s0)-(w0-sw)/1000).toFixed(3);o.gaps=bad;o.long=long.slice();po.disconnect();
   o.recMode=mode();
   await Rc.arm();await until(()=>!Rc.state().on);await Rc.closed();await until(()=>!S.playing);await W(300);o.offN=take();o.modeOff=mode();
   const L=E('LAST'),key='recTl:'+Rc.state().last,tl=await L.getKey(key);o.tm=tl.tm;const v=tl.pts.filter(q=>q[1]!=null&&q[0]>1);o.rate=Math.round((v.at(-1)[1]-v[0][1])/(v.at(-1)[0]-v[0][0])/960*60);
   const listen=async()=>{const r={};btnRecPlay.click();r.play=await until(()=>S.playing);r.n=take();r.mode=mode();await W(4000);const v=[];for(let i=0;i<8;i++){await W(150);v.push(1);}r.playing=S.playing;btnRecPlay.click();await until(()=>!S.playing);await W(400);r.back=take();r.after=mode();await until(ok,60000);return r;};
   o.listen=await listen();delete tl.tm;await L.putKey(key,tl);o.legacy=await listen();return o;});
  console.log(mode,JSON.stringify(o));
  if(!process.env.JUST){assert.deepEqual([o.armN,o.offN,o.modeArm,o.recMode,o.tm,o.bpmShown],[0,0,mode,mode,mode,0],'녹음이 방식을 바꿈');assert.ok(Math.abs(o.rate-(mode==='score'?120:108))<=2,'녹음 자리 표 빠르기 '+o.rate);
   assert.ok(o.listen.playing&&o.listen.n===0&&o.listen.back===0&&o.listen.mode===mode,'들을 때 다시 만듦');assert.ok(o.legacy.playing&&o.legacy.mode==='audio'&&o.legacy.after===mode,'옛 녹음은 음원대로');}
  assert.deepEqual(errs,[]);await c.close();}
 console.log('PASS 녹음 빠르기 방식');}finally{await b.close();srv.close();}
})().catch(e=>{console.error(e);process.exit(1);});
