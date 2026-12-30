// 폰 → 서버 → PC 도우미를 진짜 코드로 끝까지. AI와 폰만 가짜다. 이 컴퓨터 안의 서버만 쓴다.
// WRANGLER=<wrangler 실행 파일> node tests/home-pc.cjs
const {spawn}=require('child_process'),fs=require('fs'),assert=require('assert/strict'),{chromium}=require('playwright');
const R=require('path').resolve(__dirname,'..'),D=fs.mkdtempSync(require('os').tmpdir()+'/home-pc-'),sl=t=>new Promise(r=>setTimeout(r,t));const t0=Date.now(),log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1),...a);
fs.cpSync(R+'/worker',D+'/w',{recursive:true});fs.writeFileSync(D+'/w/.dev.vars','ADMIN_KEY="test-admin"\nVIEW_KEY="test-view"\n');fs.copyFileSync(__dirname+'/home-pc.py',D+'/pc.py');
let wr,pc,out='',wout='';const kids=[];
const wstart=()=>{wr=spawn(process.env.WRANGLER||'wrangler',['dev','--port','8799','--persist-to',D+'/state','--show-interactive-dev-session=false'],{cwd:D+'/w',env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:'1'},detached:true});kids.push(wr);wr.stdout.on('data',d=>wout+=d);wr.stderr.on('data',d=>wout+=d)};
const up=async()=>{for(let i=0;i<150;i++){try{await fetch('http://127.0.0.1:8799/home-pc/state',{method:'POST',headers:{Connection:'close'}});return}catch{await sl(200)}}throw Error('worker '+wout.slice(-900))};
const pstart=()=>{pc=spawn('python3',['-I',D+'/pc.py',R+'/pc-helper',D],{env:{...process.env,http_proxy:'',https_proxy:'',HTTP_PROXY:'',HTTPS_PROXY:'',no_proxy:'*'}});kids.push(pc);pc.stdout.on('data',d=>out+=d);pc.stderr.on('data',d=>out+=d)};
const until=async(f,ms=15000,m='')=>{const t=Date.now();for(;;){const v=await f();if(v)return v;if(Date.now()-t>ms)throw Error('timeout '+m+' '+out.slice(-600));await sl(30)}};
(async()=>{let b;try{
 wstart();await up();log('서버 켜짐');pstart();const id=(await until(()=>out.match(/ID (\w{64})/)))[1];await until(()=>/등록되지/.test(out),9000,'reg');log('등록 전에는 거절');
 b=await chromium.launch({args:['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults']});
 const link=fs.readFileSync(R+'/astra-link.js','utf8').replace('https://sooho-sound.hotuni.workers.dev/home-pc/','http://127.0.0.1:8799/home-pc/');
 const mk=async(ua,key)=>{const c=await b.newContext({userAgent:ua});await c.route('https://hotuni-cpu.github.io/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<script>'+link+'</script>'}));
  await c.route('http://127.0.0.1:47863/ready',r=>{pc.stdin.write('line\n');r.fulfill({body:'ready',headers:{'Access-Control-Allow-Origin':'*','X-Sooho-Home':id,'Access-Control-Expose-Headers':'X-Sooho-Home'}})});
  const p=await c.newPage();p.reqs=[];p.on('request',r=>{if(r.url().includes('8799'))p.reqs.push(r.url().split('/').pop())});p.on('console',m=>/error/i.test(m.type())&&log('C',m.text().slice(0,160)));await p.goto('https://hotuni-cpu.github.io/x');await p.evaluate(k=>localStorage.setItem('sooho.shKey',k),key);return p};
 const call=(p,path,body,sess='connect',abort=0)=>p.evaluate(async([path,body,sess,abort])=>{const t=performance.now();const s=abort?AbortSignal.timeout(abort):undefined;try{const r=await SoohoAstra.fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Sooho-Drum':sess},body:JSON.stringify(body),signal:s});return [r.status,await r.json(),Math.round(performance.now()-t)]}catch(e){return [e.name,Math.round(performance.now()-t)]}},[path,body,sess,abort]);
 const AND='Mozilla/5.0 (Linux; Android 14) Chrome/130',WIN='Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130';
 const phone=await mk(AND,'test-admin'),desk=await mk(WIN,'test-admin'),guest=await mk(AND,'test-view');
 let r=await call(phone,'status',{});log('등록 전 폰',r);assert.equal(r[0],503);
 assert(await desk.evaluate(()=>SoohoAstra.ready()));await until(()=>/준비됨/.test(out),9000,'paired');log('PC에서 열자 등록·연결됨');
 r=await call(phone,'status',{});log('연결 확인',r[0],r[1].session,r[1].model,r[2]+'ms');assert.equal(r[0],200);const S=r[1].session;assert.equal(S,'relay:astra');
 phone.reqs.length=0;r=await call(phone,'score-review',{sleep:4},S);log('4초짜리 일',JSON.stringify(r),'요청',phone.reqs.join());assert(r[0]===200&&r[2]<4900&&phone.reqs.length<=3);
 r=await call(phone,'score-review',{sleep:.1,big:'x'.repeat(9e6)},'relay:claude');log('9MB 악보·클로드',r[0],r[1].ai,r[1].model,r[1].n,r[2]+'ms');assert(r[1].n>9e6&&r[1].ai==='claude');
 r=await call(phone,'score-review',{sleep:.1,bad:1},S);log('도우미가 거절',r);assert.equal(r[0],400);
 r=await call(guest,'status',{});log('관리자 아닌 사람',r[0],r[1].error);assert.equal(r[0],403);
 const two=await Promise.all([call(phone,'score-review',{sleep:1},S),call(phone,'score-review',{sleep:1},S)]);log('두 개 한꺼번에',two.map(x=>x[0]+'/'+x[2]));assert(two.every(x=>x[0]===200));
 r=await call(phone,'score-review',{sleep:2},S,700);log('폰에서 취소',r);await sl(1600);
 // 일하는 중 폰 화면이 꺼져 연결이 끊김
 const job=call(phone,'score-review',{sleep:4},S);await sl(1200);await phone.context().setOffline(true);await sl(1500);await phone.context().setOffline(false);r=await job;log('폰 인터넷이 끊겼다 이어짐',r[0],r[2]+'ms');
 // 서버가 다시 켜짐
 process.kill(-wr.pid,'SIGKILL');await until(()=>/끊겼습니다/.test(out),9000,'cut');wstart();await up();log('서버 다시 켜짐');await desk.evaluate(()=>SoohoAstra.ready());await until(()=>out.lastIndexOf('준비됨')>out.lastIndexOf('끊겼습니다'),9000,'re');
 r=await call(phone,'score-review',{sleep:.2},S);log('다시 이은 뒤',r[0],r[2]+'ms');assert.equal(r[0],200);
 pc.stdin.write('cpu\n');const c1=+(await until(()=>out.match(/CPU ([\d.]+)\s*$/)))[1];await sl(8000);out+='\n';pc.stdin.write('cpu\n');const c2=+(await until(()=>out.match(/\n\n?CPU ([\d.]+)\s*$/)))[1];log('쉬는 8초 동안 도우미가 쓴 CPU',((c2-c1)*1000).toFixed(2)+'ms');
 pc.kill();await sl(500);r=await call(phone,'status',{});log('도우미 끔',r[0],r[1].error,r[2]+'ms');assert.equal(r[0],503);
 log('PASS');}catch(e){process.exitCode=1;log('FAIL',e.stack.slice(0,700));console.log(out.slice(-800),wout.slice(-800))}finally{await b?.close();for(const k of kids)try{process.kill(k===wr||k.spawnfile.includes('wrangler')?-k.pid:k.pid,'SIGKILL')}catch{}fs.rmSync(D,{recursive:true,force:true});process.exit()}})();
