/* PC 클로드 버전의 「📁」 단추: 옆 창(파일 기능 없음)은 안내만, 앱 창은 눌러야 묻고 허용하면 저장, 거절했으면 권한 창을 연다. 바깥 통신 없음 (2026-12-19 21:46 수호: 「안나온다고」) */
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 for(const mode of ['window','prompt','denied','reject']){
  const c=await b.newContext({viewport:{width:900,height:1000},serviceWorkers:'block',userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0 Safari/537.36'}),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(/^\/[\w./-]+$/.test(q)&&fs.existsSync(root+q)&&fs.statSync(root+q).isFile())return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(m=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':'pc'});
   const W=window.W={perm:m==='denied'?'denied':'prompt',asks:0,manage:0,files:{}};
   const files={readdir:async()=>[{name:'재이의 게임리스트',isDirectory:true}],mkdir:async()=>{},stat:async f=>({size:W.files[f].length}),readFile:async f=>{if(!W.files[f])throw Error('ENOENT');return W.files[f];},writeFile:async(f,d)=>{W.files[f]=d;}};
   const desk=m==='window'?{install:{state:async()=>'installed'}}:{fs:files,os:{},install:{state:async()=>'installed'},permissions:{state:async()=>W.perm,request:async()=>{W.asks++;if(m==='reject'&&W.asks===1)throw Error('ENOTSUP: hidden');W.perm='granted';return {'full-access':'granted'};},manage:async()=>{W.manage++;W.perm='granted';}}};
   window.claude={use:async n=>n==='desktop'?desk:null};},mode);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__gpvShared&&document.querySelector('#shDirBtn').dataset.k);
  await p.evaluate(()=>document.querySelector('#btnShared').click());await p.waitForTimeout(400);
  const st=()=>p.evaluate(()=>{const b=document.querySelector('#shDirBtn'),r=b.getBoundingClientRect();return {k:b.dataset.k,t:b.textContent,off:b.disabled,h:Math.round(r.height),y:Math.round(document.querySelector('#sharedPanel').getBoundingClientRect().height&&b.nextElementSibling?b.offsetTop+b.offsetHeight:0),asks:W.asks,manage:W.manage};});
  const a=await st();assert.equal(a.asks,0,'누르기 전에는 묻지 않음');
  if(mode==='window'){assert.equal(a.k,'window');assert(a.off);if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'/pcdir.png'});}
  else{assert.equal(a.k,mode==='denied'?'denied':'ask');await p.click('#shDirBtn');await p.waitForTimeout(300);
   if(mode==='reject'){assert.equal((await st()).k,'ask');await p.click('#shDirBtn');await p.waitForTimeout(300);}
   const z=await st();assert.equal(z.k,'on');assert.equal(z.y,a.y,'아래 단추 자리가 그대로');assert.equal(z.manage,mode==='denied'?1:0);
   await p.evaluate(()=>__gpvShared.songDir.put('gp:x|1','시험곡','시험곡.gp',new Uint8Array([1,2,3])));await p.waitForFunction(()=>W.files['D:/AI/재이의 게임리스트/수호 악보함/시험곡/시험곡.gp'],{},{timeout:9000});}
  assert.deepEqual(errs,[]);console.log('통과',mode,a.t);await c.close();}
 await b.close();})().catch(e=>{console.error(e);process.exit(1);});
