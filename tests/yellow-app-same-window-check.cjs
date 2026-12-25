/* PC 노란 앱(Chrome --app)에서는 모든 프로그램이 앱 안에서, 보통 브라우저 탭에서는 새 창으로 열리는지 */
const path=require('path'),fs=require('fs'),assert=require('assert');
let pw;try{pw=require('playwright');}catch(e){pw=require('/opt/npm-tools/node_modules/playwright');}
const ROOT=path.resolve(__dirname,'..'),BASE='https://hotuni-cpu.github.io/sooho-program-list/';
const PAGES=['viewer.html','mp3tab.html','stems.html','capture7.html','tuner.html','download11.html','capture13.html','capture14.html'];
async function run(app){
  const b=await pw.chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome'}),c=await b.newContext();
  /* Chrome --app 창은 도구 줄·주소 줄이 없다(둘 다 visible=false). 보통 탭은 그대로 둔다 */
  if(app)await c.addInitScript(()=>{for(const k of ['toolbar','locationbar'])Object.defineProperty(window,k,{value:{visible:false},configurable:true});});
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(!u.href.startsWith(BASE))return r.abort();
    const n=u.pathname.split('/').pop()||'index.html';if(PAGES.includes(n))return r.fulfill({contentType:'text/html',body:'<title>'+n+'</title>'});
    const f=path.join(ROOT,n);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
  const p=await c.newPage(),out={};
  for(const n of PAGES){await p.goto(BASE+'index.html');await p.waitForSelector('a.item[href^="'+n+'"]');const before=c.pages().length;
    await p.click('a.item[href^="'+n+'"]');await p.waitForTimeout(700);
    const extra=c.pages().filter(x=>x!==p).slice(before-1);
    const inside=/\/index\.html/.test(p.url())?!!(await p.$('iframe[name="sooho-fs"]')):p.url().includes(n);
    out[n]=extra.length?'새 창':inside?'안에서':'안 열림';for(const x of extra)await x.close();}
  await p.goto(BASE+'index.html');const pc=await p.evaluate(()=>matchMedia('(hover: hover) and (pointer: fine)').matches);await b.close();assert(pc,'PC 조건이 아님');return{pc,out};
}
(async()=>{const a=await run(true),t=await run(false);console.log('노란 앱',JSON.stringify(a));console.log('브라우저',JSON.stringify(t));
  for(const n of PAGES){assert.equal(a.out[n],'안에서','노란 앱 '+n);assert.equal(t.out[n],'새 창','브라우저 '+n);}
  console.log('노란 앱 안에서 열기 통과');})().catch(e=>{console.error(e);process.exit(1);});
