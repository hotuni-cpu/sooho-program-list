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
  const idx=read('index.html'),list=idx.slice(idx.indexOf('// 아스트라 PC 도우미 (2026'),idx.indexOf('// 다크 모드 / 일반 모드'));
  const libs='<script>'+read('pchelper.js')+'</script><script>'+read('astra-link.js')+'</script>';
  const browser=await chromium.launch();
  try{
    const site='https://hotuni-cpu.github.io',cors={'Access-Control-Allow-Origin':site,'Access-Control-Allow-Private-Network':'true','Access-Control-Allow-Headers':'Content-Type, X-Sooho-Token'};
    // base: 기본 도우미 켜짐, astra: 아스트라 도우미 켜짐, works: 실행 파일이 실제로 켜지는지
    async function open(state,page0,ua='Windows NT 10.0'){
      const context=await browser.newContext({userAgent:ua,serviceWorkers:'block'}),page=await context.newPage();
      const log={spawn:[],probes:0,links:[]};
      page.on('console',m=>{if(m.text().startsWith('LINK '))log.links.push(m.text().slice(5));});
      await context.addInitScript(t=>{try{localStorage.setItem('sooho.astraPC.v1','1');if(t)localStorage.setItem('sooho.pcToken',t);}catch(_){}},state.token?'t'.repeat(40):'');
      await page.route('**/*',route=>{
        const r=route.request(),u=r.url(),json=v=>route.fulfill({status:200,contentType:'application/json',headers:cors,body:JSON.stringify(v)});
        if(u.startsWith(site+'/')){
          const fake=t=>t.replace(/(?:root\.)?location\.href = 'sooho-helper:\/\/start'/g,"console.log('LINK helper')").replace(/location\.href ?= ?(SoohoAstra|A)\.open/g,"console.log('LINK astra')");
          return route.fulfill({contentType:'text/html; charset=utf-8',body:'<body><button id="astraBtn" data-astra-start hidden></button><p id="status"></p>'+fake(libs+'<script>function toast(){} function syncReviewStatus(){} '+(page0==='list'?list:block)+'</script>')});
        }
        if(u==='http://127.0.0.1:47863/ready'){log.probes++;return state.astra?route.fulfill({status:200,body:'ready',headers:cors}):route.abort();}
        if(u.startsWith('http://127.0.0.1:47321/')){
          if(!state.base)return route.abort();
          if(r.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
          const p=new URL(u).pathname;
          if(p==='/hello')return json({app:'sooho-helper',paired:true,outputEvents:true});
          if(p==='/home')return json({home:'C:\\Users\\me'});
          if(p==='/spawn'){log.spawn.push(r.postDataJSON());if(state.works)state.astra=true;return json({id:'1'});}
          if(p==='/proc')return json({out:'',err:'',code:state.works?0:1});
        }
        return route.abort();
      });
      await page.goto(site+(page0==='list'?'/index.html':'/viewer.html?astra=1'));
      return {page,log,state,context};
    }
    const exe='C:\\Users\\me\\AppData\\Local\\Sooho\\Astra\\SoohoAstra.exe';
    // 목록: 열면 저절로 켜진다
    let t=await open({base:true,token:true,works:true},'list');
    await t.page.waitForFunction(()=>document.getElementById('astraBtn').textContent.includes('켜짐'),null,{timeout:8000});
    assert.deepEqual(t.log.spawn,[{exe,args:['--open','sooho-astra://start']}]);assert.deepEqual(t.log.links,[]);
    // 꺼진 뒤 단추를 누르면 다시 켠다
    t.state.astra=false;await t.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await t.page.waitForFunction(()=>document.getElementById('astraBtn').textContent.includes('켜기'));
    await t.page.click('#astraBtn');
    await t.page.waitForFunction(()=>document.getElementById('astraBtn').textContent.includes('켜짐'));
    assert.equal(t.log.spawn.length,2);await t.context.close();
    // 켜져 있으면 아무것도 부르지 않는다
    t=await open({base:true,token:true,astra:true},'list');
    await t.page.waitForFunction(()=>document.getElementById('astraBtn').textContent.includes('켜짐'));
    assert.equal(t.log.spawn.length,0);await t.context.close();
    // 기본 도우미가 없을 때 단추는 아스트라 하나만 부른다
    t=await open({token:true},'list');await t.page.waitForTimeout(18000);
    t.log.links.length=0;await t.page.click('#astraBtn');await t.page.waitForTimeout(1500);
    assert.deepEqual(t.log.links,['astra']);await t.context.close();
    // 다른 사람(표시 없음)·폰에는 단추가 없다
    t=await open({},'list','Mozilla/5.0 (Linux; Android 15)');await t.page.waitForTimeout(1200);
    assert.equal(await t.page.locator('#astraBtn').isVisible(),false);assert.equal(t.log.probes,0);await t.context.close();
    // 뷰어: 묻지 않고 켜고, 실패할 때만 안내한다
    t=await open({base:true,token:true,works:true},'viewer');
    await t.page.waitForTimeout(3500);assert.equal(t.log.spawn.length,1);assert.equal(await t.page.locator('#astraPcNotice').count(),0);await t.context.close();
    t=await open({base:true,token:true},'viewer');
    const panel=t.page.locator('#astraPcNotice');await panel.waitFor({timeout:20000});
    assert.match(await panel.innerText(),/응답이 없어요/);
    t.state.works=true;await panel.locator('a').click();await panel.waitFor({state:'hidden',timeout:6000});assert.equal(t.log.spawn.length,2);
    assert.deepEqual(t.log.links,[]);await t.context.close();
    console.log('PASS ChatGPT only, deduplication, list auto start and button, single link fallback, viewer auto start and notice only on failure');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
