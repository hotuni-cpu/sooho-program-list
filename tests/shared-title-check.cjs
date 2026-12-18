// In-memory shared folder. Playwright and alphaTab 1.8.4; no external requests.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'..');
const dist = process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
  const browser=await chromium.launch({args:['--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const page=await browser.newPage({viewport:{width:430,height:880},serviceWorkers:'block'});
    const errors=[], files=new Map(), writes=[];
    const rows=()=>Array.from(files).filter(([k])=>k.endsWith('.json')).map(([k,v])=>({...JSON.parse(v),id:k.slice(0,-5)}));
    const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
      .replace('    createApi();','    createApi(); window.probe={S,AT,loadScore,AUX};')
      .replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>')
      .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled')
      .replace(/const SOUND_HOST = '[^']+'/, "const SOUND_HOST = 'https://test.invalid/mock'");
    await page.addInitScript(()=>{
      window.__gpvNtfyBase='https://test.invalid/blocked';
      window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';
    });
    page.on('pageerror',e=>errors.push(e.message));
    await page.routeWebSocket('**/*',ws=>ws.close());
    await page.route('**/*',r=>{
      const req=r.request(), p=new URL(req.url()).pathname;
      if(p==='/viewer.html') return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
      if(p.endsWith('/alphaTab.min.js')) return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers:{'Access-Control-Allow-Origin':'*'}});
      if(/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p)) return r.fulfill({path:root+p});
      if(p==='/mock/check') return r.fulfill({json:{role:'member'}});
      if(p==='/mock/list') return r.fulfill({json:{items:rows().map(x=>({...x,files:{gp:true}}))}});
      if(p.startsWith('/mock/s/')){
        const k=p.slice(8);
        if(req.method()==='PUT'){
          files.set(k,req.postDataBuffer()); writes.push(k);
          return r.fulfill({json:{ok:true}});
        }
        if(files.has(k)) return r.fulfill({body:files.get(k)});
      }
      return r.fulfill({status:404});
    });
    await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.probe?.S.api && window.__gpvShared);
    await page.evaluate(()=>{
      const {S,AT,loadScore}=probe;
      window.fixture=(multi)=>{
        const parts=['\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34 :4 5.2 6.2 5.2 6.2'];
        if(multi) parts.push('\\track "일렉기타 1" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 :4 7.4 5.5 7.4 5.5','\\track "드럼" \\staff {score} \\instrument 0 :4 c4 d4 c4 d4');
        const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 100 . '+parts.join('\n'),S.api.settings);
        sc.title='테스트곡 - 베이스';
        loadScore(sc,'테스트곡(베이스).gp',false);
      };
      fixture(false);
    });
    await page.waitForFunction(()=>probe.S.score?.tracks.length===1 && probe.S.layoutReady);
    const upload=async name=>{
      const def = await page.evaluate(n=>{
        document.getElementById('shUpload').click();
        const el=document.getElementById('shUpName'), def=el.value;
        el.value=n; document.getElementById('shUpForm').requestSubmit(); return def;
      },name);
      await page.waitForFunction(()=>!document.getElementById('shUpload').disabled &&
        !document.getElementById('sharedMsg').textContent.includes('불러오는'),null,{timeout:10000});
      const msg=await page.locator('#sharedMsg').textContent();
      console.log(name,def,msg);
      return def;
    };
    assert.equal(await upload('테스트곡(베이스)'),'테스트곡(베이스)');
    assert.equal(rows().length,1);
    const first=rows()[0];
    assert.deepEqual([first.title,first.part],['테스트곡','베이스']);
    files.set(first.id+'.json',Buffer.from(JSON.stringify({...first,title:'테스트곡 - 베이스',part:'',gpName:'테스트곡 - 베이스.gp'})));
    await upload('테스트곡（베이스）');
    assert.deepEqual(rows().map(x=>[x.id,x.title,x.part]),[[first.id,'테스트곡','베이스']]);
    await page.evaluate(()=>fixture(true));
    await page.waitForFunction(()=>probe.S.score?.tracks.length===3 && probe.S.layoutReady);
    const before=writes.length;
    await upload('테스트곡');
    assert.equal(rows().length,3);
    assert.equal(writes.slice(before).length,4);
    assert.ok(!writes.slice(before).includes(first.id+'.gp'));
    assert.deepEqual(rows().map(x=>x.part).sort(),['드럼','베이스','일렉기타 1'].sort());
    await upload('테스트곡 - 베이스');
    assert.deepEqual(writes.slice(before+4),[first.id+'.gp',first.id+'.json']);
    assert.deepEqual(await page.locator('#sharedList .gd-name').allTextContents(),['테스트곡']);
    for(const row of rows()){
      assert.equal(row.title,'테스트곡');
      const tracks=await page.evaluate(b=>{
        const {S,AT}=probe;
        return AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(b),S.api.settings).tracks.map(x=>x.name);
      },Array.from(files.get(row.id+'.gp')));
      assert.deepEqual(tracks,[row.part]);
    }
    const done=writes.length;
    await upload('테스트곡');
    await upload('테스트곡(건반)');
    assert.equal(writes.length,done);
    const cases=await page.evaluate(()=>{
      const s=__gpvShared.songs;
      const old=[{id:'a',title:'테스트곡 - 베이스',gp:true,hasAudio:true,audioId:'a',part:'베이스'},
        {id:'b',title:'테스트곡 - 베이스(드럼)',gp:true,hasAudio:true,audioId:'a'},
        {id:'c',title:'테스트곡(일렉기타 1)',gp:true,audioVersion:1},
        {id:'d',title:'테스트곡 - 음원 2(베이스)',gp:true,hasAudio:true,audioId:'d'}];
      return [s.groups(old).map(g=>[g.title,g.tracks.length]),s.plan(old,'',{name:'테스트곡 - 음원 2(베이스)'}).hit?.id,
        s.parse('노래 - 별빛(겨울)').base,s.parse('노래_베이스.gp'),s.parse('노래 - 베이스 - 음원 2(드럼)').part];
    });
    assert.deepEqual(cases,[[['테스트곡',3],['테스트곡 - 음원 2',1]],'d','노래 - 별빛(겨울)',{base:'노래',part:'베이스',version:0},'드럼']);
    const id=i=>i.toString(16).padStart(24,'0');
    const store=(i,x)=>files.set(id(i)+'.json',Buffer.from(JSON.stringify(x)));
    const item=(folder,title,part,extra={})=>({kind:'score',folder:id(folder),title,part,gp:true,at:100,...extra});
    store(1,{kind:'folder',title:'한 곡',folder:''});
    store(2,{kind:'folder',title:'두 곡',folder:''});
    store(3,item(1,'첫 곡 - 베이스','베이스'));
    store(4,item(1,'첫 곡','일렉기타 1'));
    store(5,item(1,'첫 곡(베이스)','베이스',{at:12}));
    store(6,item(1,'첫 곡','드럼'));
    store(7,item(2,'다음 곡','보컬'));
    store(8,item(2,'다음 곡','건반'));
    store(9,item(2,'마지막 곡','공용',{trackParts:['통기타','베이스','드럼']}));
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.probe?.S.api && window.__gpvShared);
    await page.setViewportSize({width:360,height:800});
    await page.evaluate(()=>{
      document.getElementById('btnShared').click();
      document.getElementById('shPw').value='fixture';
      document.getElementById('shLock').requestSubmit();
    });
    const folder=page.locator('#sharedList .sh-open');
    await folder.first().waitFor({timeout:5000});
    for(const width of [360,1200]){
      await page.setViewportSize({width,height:800});
      const one=folder.filter({hasText:'한 곡'}),two=folder.filter({hasText:'두 곡'});
      assert.equal(await one.locator('.gd-meta').textContent(),'1곡');
      assert.deepEqual(await one.locator('.sh-contents').allTextContents(),['첫 곡 · 일렉기타 1, 베이스, 드럼']);
      assert.equal(await two.locator('.gd-meta').textContent(),'2곡');
      assert.deepEqual(await two.locator('.sh-contents').allTextContents(),['다음 곡 · 보컬, 건반','마지막 곡 · 통기타, 베이스, 드럼, 공용']);
      assert.ok(await two.locator('.sh-contents').evaluateAll(a=>a[0].getBoundingClientRect().bottom<=a[1].getBoundingClientRect().top &&
        a.every(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth)));
    }
    await folder.filter({hasText:'한 곡'}).click();
    assert.deepEqual(await page.locator('#sharedList .gd-name').allTextContents(),['첫 곡']);
    assert.equal(writes.length,done);
    assert.deepEqual(errors,[]);
    console.log('Shared titles and part files OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
