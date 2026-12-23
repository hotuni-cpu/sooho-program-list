// 튜너는 ESC 로 닫힌다: 1번 안(보통·악보만 보기), 8번, 클로드 버전에서 새 창으로 띄운 튜너.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await viewerPage(browser);await page.evaluate(()=>{window.__tunerFake=true;});
  const open=()=>page.evaluate(()=>!document.getElementById('tunerOv').hidden),click=()=>page.evaluate(()=>document.getElementById('btnTuner').click());
  await click();assert.equal(await open(),true);await page.keyboard.press('Escape');assert.equal(await open(),false);
  await click();assert.equal(await open(),true);await page.locator('#tunerMic').focus();await page.keyboard.press('Escape');assert.equal(await open(),false,'입력 고르기에 있을 때');
  await page.evaluate(()=>{viewerTest.S.fsImmersive();});await page.evaluate(async()=>{if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});});await page.waitForTimeout(900);
  await page.evaluate(()=>{if(!viewerTest.S.immersive)viewerTest.S.immersive=true;});
  await click();await page.keyboard.press('Escape');assert.equal(await open(),false);assert.equal(await page.evaluate(()=>viewerTest.S.immersive),true,'전체화면은 그대로');
  await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>viewerTest.S.immersive),false,'다음 ESC 는 전체화면');console.log('1번 OK');
  const ctx=await browser.newContext(),root=path.join(__dirname,'..');
  await ctx.route('**/*',r=>{const p=new URL(r.request().url()).pathname.slice(1);if(!p)return r.fulfill({contentType:'text/html',body:'<title>LIST</title>'});const f=path.join(root,p);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
  const t=await ctx.newPage();await t.addInitScript(()=>{window.__tunerFake=true;});
  await t.goto('http://sooho.test/tuner.html');assert.equal(await t.locator('#tunerOv').isVisible(),true);await t.keyboard.press('Escape');await t.waitForURL('http://sooho.test/',{timeout:5000});console.log('8번 OK');
  const o=await ctx.newPage();await o.goto('http://sooho.test/');const [w]=await Promise.all([ctx.waitForEvent('page'),o.evaluate(()=>{const a=document.createElement('a');a.href='/tuner.html#fromclaude';a.target='_blank';a.rel='noopener';document.body.append(a);a.click();})]);
  await w.waitForSelector('#tunerOv:not([hidden])');const c=w.waitForEvent('close',{timeout:5000});await w.keyboard.press('Escape').catch(()=>{});await c;console.log('새 창 OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
