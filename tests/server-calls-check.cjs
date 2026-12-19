// 가짜 서버로 뷰어 한 대가 서버를 몇 번 부르는지 센다. 진짜 서버·ntfy·합주 방에는 닿지 않는다.
process.chdir(require('path').resolve(__dirname,'..'));
const fs=require('fs'),vm=require('vm'),path=require('path'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')), A=require(dist+'/alphaTab.js'),st=new A.Settings();
const role=process.env.ROLE||'member', SEC=+(process.env.SEC||120);
const primary='https://sooho-sound.hotuni.workers.dev', isolate=s=>s.replaceAll(primary,'https://primary.invalid');
const html=isolate(fs.readFileSync('viewer.html','utf8').replace('    createApi();','    createApi(); window.inspectEnsemble={S,ENS,NT};'));
const worker=fs.readFileSync('worker/sound-worker.js','utf8');
const Room=vm.runInNewContext('('+worker.slice(worker.indexOf('export class BandRoom')+7,worker.indexOf('export const fullApi',worker.indexOf('export class BandRoom')))+')',{setTimeout,clearTimeout,URL,Response,json:o=>Response.json(o)});
const wss=new Set(),room=new Room({getWebSockets:()=>wss});
const id=i=>i.toString(16).padStart(24,'0'),folder=id(100),rows=[{id:folder,title:'연습실',kind:'folder',folder:''}],files={};
const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 '+Array(16).fill(':4 3.4 2.3 0.3 1.2').join(' | '),st);
sc.title='첫곡';files[id(1)]=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
rows.push({id:id(1),title:'첫곡',kind:'score',folder,part:'베이스',at:1001,gpName:'첫곡(베이스).gp',gp:true,files:{gp:true},hasAudio:false});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*','Access-Control-Max-Age':'600'};
let mode='ok',log=[],wsMsgs=0,wsOpen=0;
const r2=new Map();let r2t=1000;const put=(k,o)=>r2.set(k,{body:JSON.stringify(o),at:new Date(1797600000000+(r2t++)*1000).toISOString()});
put('music-work/owner.json',{uid:'sooho'});for(let i=0;i<30;i++)put('music-work/data__users__sooho__library__items__s'+i+'.json',{title:'곡'+i,at:i});
for(let i=0;i<40;i++)put('music-learn/fixes__f'+i+'.json',{n:i});for(let i=0;i<20;i++)put('music-notice/notes__n'+i+'.json',{n:i});
const norm=p=>p.replace(/[a-f0-9]{24,64}/g,'<id>').replace(/\d{6,}/g,'<n>').replace(/(\/r2\/[\w-]+\/)(.*?)(__[^_]+)?\.json/,(m,a,b)=>a+b.split('__').slice(0,5).join('__')+'__*.json');
const sleep=t=>new Promise(r=>setTimeout(r,t));
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--mute-audio']});
 const c=await browser.newContext({viewport:{width:1160,height:950},serviceWorkers:'block'});
 if(process.env.REAL)await c.addInitScript(()=>{window.__real=1;});
 await c.addInitScript(role=>{if(!window.__real)window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';window.__gpvNtfyBase='https://test.invalid/blocked';Object.assign(localStorage,{...(role==='admin'?{'sooho.shKey':'fixture','gpv.soundKey':'fixture'}:{}),'gpv.devId':'AA','gpv.ensCh':'16','gpv.myInst':'베이스'});},role);
 await c.routeWebSocket('**/*',ws=>{
   if(mode!=='ok'||!/127\.0\.0\.1:47999\/band\/ws|primary\.invalid\/band\/ws/.test(ws.url())){log.push(['WS-거절',ws.url().replace(/\?.*/,'')]);ws.close();return}
   wsOpen++;wss.add(ws);ws.onClose(()=>wss.delete(ws));ws.onMessage(msg=>{wsMsgs++;room.webSocketMessage(ws,msg)});
 });
 await c.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url()),host=u.hostname,p=u.pathname.replace(/^\/functions\/v1\/sooho-backup/,''),send=json=>r.fulfill({json,headers});
  const srv=host==='primary.invalid'?'주':host==='fixture.supabase.co'?'예비':'';
  if(srv)log.push([srv+' '+req.method(),norm(p)]);
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:isolate(fs.readFileSync('server-failover.js','utf8'))});
  if(p==='/supabase-backup-config.js')return r.fulfill({contentType:'application/javascript',body:"window.SOOHO_SUPABASE_BACKUP={projectUrl:'https://fixture.supabase.co'}"});
  if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
  if(host==='ntfy.sh')return r.abort();
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});
  if(host==='test.invalid'&&p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers});
  if(host==='test.invalid'&&/^\/[\w./-]+\.(js|mjs|json)$/.test(p)&&fs.existsSync('.'+p))return r.fulfill({path:'.'+p,headers});
  if(srv==='주'&&mode==='429')return r.fulfill({status:429,headers,body:'limit'});
  if(srv==='예비'){
    if(p==='/band/send')return send({ok:true});
    if(p==='/band/wait'){await sleep(11000);return send({msgs:[],last:'sb:0'});}
    if(p==='/band/time')return send({now:Date.now()});
  }
  if(!srv)return host==='test.invalid'?r.fulfill({status:404,headers}):r.abort();
  if(p==='/band/time')return send({now:Date.now()});
  if(p==='/band/send')return send({ok:true});
  if(p==='/band/wait'){await sleep(15000);return send({msgs:[],last:''});}
  if(p==='/check')return send({role});
  if(p==='/list')return send({items:rows});
  const m=p.match(/^\/s\/([a-f0-9]{24})\.(.*)$/);
  if(m&&req.method()==='GET'){const f=rows.find(x=>x.id===m[1]);if(m[2]==='json')return send(f);if(m[2]==='gp'&&files[m[1]])return r.fulfill({body:files[m[1]],headers});}
  if(p.startsWith('/study/'))return send({items:[],cursor:''});
  const rm=p.match(/^\/r2\/([\w-]+)(?:\/(.+))?$/);
  if(rm){const dir=rm[1],name=rm[2]?decodeURIComponent(rm[2]):'';
    if(!name){const pre=dir+'/'+(u.searchParams.get('p')||'');return send({items:[...r2].filter(([k])=>k.startsWith(pre)).map(([k,v])=>({name:k.slice(dir.length+1),size:v.body.length,at:v.at})),cursor:null});}
    const k=dir+'/'+name;
    if(req.method()==='GET'){const v=r2.get(k);return v?r.fulfill({body:v.body,contentType:'application/json',headers}):r.fulfill({status:404,headers});}
    if(req.method()==='PUT'){r2.set(k,{body:req.postData()||'{}',at:new Date().toISOString()});return send({ok:true,name});}
    if(req.method()==='DELETE'){r2.delete(k);return send({ok:true});}
  }
  return r.fulfill({status:404,headers});
 });
 const p=await c.newPage();p.setDefaultTimeout(25000);const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,120)));
 const phase=async(name,sec)=>{log=[];const w0=wsMsgs;await sleep(sec*1000);const by={};for(const [a,b] of log){const k=a+' '+b;by[k]=(by[k]||0)+1;}
   const n=log.filter(x=>x[0].startsWith('주')).length,nb=log.filter(x=>x[0].startsWith('예비')).length;
   console.log('\n## '+name+' ('+sec+'초) 주 서버 '+n+'번 → 하루 '+Math.round(n*86400/sec)+'번 · 예비 '+nb+'번 → 하루 '+Math.round(nb*86400/sec)+'번 · 웹소켓 글 '+(wsMsgs-w0));
   Object.entries(by).sort((a,b)=>b[1]-a[1]).forEach(([k,v])=>console.log('  '+v+'  '+k));};
 await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.inspectEnsemble?.S.api,null,{timeout:30000});
 await phase('1 뷰어만 열어 둠('+role+')',SEC);
 log=[];
 await p.locator('#btnShared').click();await sleep(1500);if(await p.locator('#shPw').isVisible().catch(()=>false)){await p.locator('#shPw').fill('fixture');await p.locator('#shPw').press('Enter');}
 await p.locator('#sharedList .sh-open').filter({hasText:'연습실'}).click();
 await p.getByRole('button',{name:'베이스 열기',exact:true}).first().click();
 await p.waitForFunction(()=>{const q=inspectEnsemble;return q.S.shItem&&q.S.layoutReady},null,{timeout:30000});
 const by={};for(const [a,b] of log){const k=a+' '+b;by[k]=(by[k]||0)+1;}console.log('\n## 공유 로그인 + 곡 열기 한 번에 든 요청',log.length);Object.entries(by).forEach(([k,v])=>console.log('  '+v+'  '+k));
 await phase('2 공유 곡을 열어 둠',SEC);
 if(process.env.PLAY){await p.locator('#btnPlay').click().catch(()=>{});await phase('2p 재생 중',SEC);await p.locator('#btnPlay').click().catch(()=>{});}
 await p.locator('#btnEns').click();
 await p.waitForFunction(()=>inspectEnsemble.ENS.on&&inspectEnsemble.NT.es?.readyState===1,null,{timeout:20000}).catch(e=>console.log('합주 연결 대기 실패',e.message.slice(0,80)));
 await phase('3 합주 켜 둠(웹소켓 정상)',SEC);
 if(process.env.MOVED){ // 다른 기기가 「예비로 옮겼어」를 알리면 이 기기도 넘어가는지
   room.pub(JSON.stringify({t:'moved',id:'mvtest1',v:3,ch:16}));
   await p.waitForFunction(()=>window.SoohoFailover.bandActive()&&inspectEnsemble.NT.poll,null,{timeout:8000});
   console.log('\n알림을 받고 예비 서버로 넘어감: 확인');await phase('3m 알림 받고 넘어간 뒤',30);await browser.close();return;}
 if(process.env.NO429){console.log('오류',JSON.stringify(errs.slice(0,5)));await browser.close();return;}
 mode='429';for(const ws of [...wss])ws.close();
 await phase('4 합주 중 주 서버가 429',SEC);
 await phase('4b 그 뒤 계속 429',SEC);
 console.log('\n오류',JSON.stringify(errs.slice(0,5)),'웹소켓 연결',wsOpen);
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
