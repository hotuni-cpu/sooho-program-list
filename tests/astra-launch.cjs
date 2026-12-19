// Offline viewer and extension tests. Never invoke a real URL handler.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const read=name=>fs.readFileSync(require('node:path').join(__dirname,'..',name),'utf8');
(async()=>{
  let update,installed,click,calls=0;
  const chrome={
    tabs:{onUpdated:{addListener:f=>update=f},query:async()=>[]},
    runtime:{onInstalled:{addListener:f=>installed=f},sendNativeMessage:async(name,msg)=>{
      assert.equal(name,'com.sooho.astra');assert.equal(msg,'start');calls++;return {ready:true};
    }},
    action:{onClicked:{addListener:f=>click=f},setBadgeText:async()=>{},setTitle:async()=>{}}
  };
  vm.runInNewContext(read('pc-helper/chatgpt-extension/worker.js'),{chrome});
  await installed();
  for(const url of ['https://chatgpt.com.example.org/','http://chatgpt.com/',undefined])
    update(1,{status:'complete'},{url});
  assert.equal(calls,0);
  update(1,{status:'complete'},{url:'https://chatgpt.com/c/test'});
  update(2,{status:'complete'},{url:'https://chatgpt.com/'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);
  await click();assert.equal(calls,2);
  const src=read('viewer.html');
  const block=src.slice(src.indexOf('  const astraPC='),src.indexOf('  function syncReviewStatus'));
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage({userAgent:'Windows NT 10.0',serviceWorkers:'block'});
    const site='https://hotuni-cpu.github.io';
    let ready=false,probes=0;
    await page.route('**/*',route=>{
      if(route.request().url().startsWith(site+'/viewer.html'))return route.fulfill({contentType:'text/html',body:'<body><script>function toast(){} function syncReviewStatus(){} '+block+'</script>'});
      if(route.request().url()==='http://127.0.0.1:47863/ready'){
        probes++;return route.fulfill({status:ready?200:503,body:ready?'ready':'',headers:{'Access-Control-Allow-Origin':site,'Access-Control-Allow-Private-Network':'true'}});
      }
      return route.abort();
    });
    await page.goto(site+'/viewer.html?astra=1');
    const panel=page.locator('#astraPcNotice');
    await panel.waitFor({timeout:5500});
    assert.equal(await panel.locator('a').getAttribute('href'),'sooho-astra://start');
    await page.evaluate(()=>document.addEventListener('click',e=>e.preventDefault(),true));
    ready=true;
    await panel.locator('a').click();
    await panel.waitFor({state:'hidden',timeout:5000});
    assert(probes>=2);
    await page.goto(site+'/viewer.html');
    await page.waitForTimeout(1800);
    assert.equal(await panel.count(),0);
    assert(probes>=3);
    console.log('PASS ChatGPT only, deduplication, manual retry, viewer launch link, readiness and no prompt when running');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
