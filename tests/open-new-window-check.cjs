const {chromium}=require('/opt/npm-tools/node_modules/playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
async function run(name,mode,opt={}){const c=await b.newContext(opt);const urls=[];
 await c.route('**/*',r=>{const u=r.request().url();if(u.startsWith('http://localhost:8123')||u.startsWith('https://hotuni-cpu.github.io/sooho-program-list/')){const f='/home/claude/sooho-program-list/'+(new URL(u).pathname.split('/').pop()||'index.html');return require('fs').existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});}
  if(u.startsWith('https://claude.ai/')){urls.push(r.request().url());return r.fulfill({contentType:'text/html',body:'ok'});}return r.abort();});
 if(mode!=='gh')await c.addInitScript(m=>{window.claude={use:async n=>n==='desktop'?(m==='app'?{fs:{},install:{}}:{install:{}}):null}},mode);
 const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));
 await p.goto((mode==='gh'?'https://hotuni-cpu.github.io/sooho-program-list/':'http://localhost:8123/')+'index.html');await p.waitForTimeout(800);
 await p.click('a.item[href^="viewer.html"]');await p.waitForTimeout(1200);
 const pages=c.pages().map(x=>x.url());console.log(name,JSON.stringify({pages,errs}));await c.close();}
await run('클로드PC','cl');await run('데스크톱앱','app');await run('깃허브PC','gh');await run('태블릿','cl',{hasTouch:true,isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 14; SM-T870)'});
const c=await b.newContext();await c.route('**/*',r=>{const u=r.request().url();if(!u.startsWith('http://localhost:8123'))return r.abort();const f='/home/claude/sooho-program-list/'+new URL(u).pathname.slice(1);return require('fs').existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});const p=await c.newPage();
await p.goto('http://localhost:8123/index.html#open-viewer');await p.waitForTimeout(1500);console.log('새 창 도착',p.url());await p.goto('http://localhost:8123/index.html#open-viewer');await p.waitForTimeout(1200);console.log('홈으로 돌아옴',p.url());
await p.evaluate(()=>sessionStorage.clear());await p.goto('http://localhost:8123/tuner.js');await p.goto('http://localhost:8123/index.html#open-zzz');await p.waitForTimeout(500);console.log('모르는 이름',p.url());await b.close();})();
