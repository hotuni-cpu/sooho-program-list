const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:960,height:1200},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  page.setDefaultTimeout(8500); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
   .replace('S.libAdd = autoAdd;', 'window.fixture={L,R2A,fetchItemRaw,removeItem}; S.libAdd = autoAdd;')
   .replace('    createApi();','    createApi();\n    window.testPart={S,AT,loadScore,viewIdx,openFiles};')
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});
  });
  await page.addInitScript(()=>Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.partOrder.v1':JSON.stringify(['보컬','일렉기타 1','베이스','드럼']),'gpv.hzAll':'0','gpv.hzOne':'0','gpv.phoneHere':'1','gpv.phone':'pc'}));
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  const result=await page.evaluate(async()=>{
    const {S,AT}=testPart,{L,fetchItemRaw,removeItem}=fixture;
    const ok=(v,msg)=>{if(!v)throw Error(msg);};
    ok(await L.ready && L.local,'local init');
    const MB=1048576,name='fixture - 베이스.gp', type='application/octet-stream';
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning E2 A1 D1 G0 \\instrument 33 :4 3.3 5.3 7.3 5.3',S.api.settings);
    const gp=new AT.exporter.Gp7Exporter().export(sc,S.api.settings);
    const data=new Uint8Array(25*MB+23);
    for(let i=0;i<data.length;i+=4093)data[i]=i%251;
    const bytes=await __gpvGpSrc.add(gp,[new File([data],'fixture.bin')]);
    const file=new File([bytes],name,{type});
    const same=async files=>{
      ok(files.length===1 && files[0].name===name && files[0].type===type,'metadata');
      const got=new Uint8Array(await files[0].arrayBuffer());
      ok(bytes.length===got.length && got.every((v,i)=>v===bytes[i]),'byte equality');
      ok(AT.importer.ScoreLoader.loadScoreFromBytes(got,S.api.settings).tracks[0].name==='베이스','reopen');
    };
    window.confirm=()=>true;
    const add=async (f,sh)=>{S.libAdd([f],sh);await S.libFlush();};
    await add(file);
    ok(L.items.length===1 && !L.items[0].parts[0].chunks,'device');
    await same(await S.libFetch(L.items[0]));
    await removeItem(L.items[0]);
    L.unsub();L.local=false;L.uid='fixture';
    const original=window.fetch, out=[];
    for(const mode of ['r2','claude']){
      const storage=new Map(),db=new Map();let seq=0,fail=Infinity;
      const refresh=()=>{L.items=Array.from(db,([docId,v])=>({...v,docId}));};
      L.r2=mode==='r2';
      L.db={collection:()=>({doc:(id='doc'+ ++seq)=>({id,set(v){db.set(id,v);refresh();},update(v){Object.assign(db.get(id),v);refresh();},delete(){db.delete(id);refresh();}})})};
      window.SoohoR2={host:'https://test.invalid'};
      const store=(id,b)=>{ok(b.size<=20*MB,'asset limit');if(storage.size===fail)throw Error('fixture interruption');storage.set(id,b);return {id};};
      L.assets=L.r2?fixture.R2A:{upload:b=>store('asset'+ ++seq,b),delete:id=>storage.delete(id)};
      window.fetch=async (url,opt={})=>{
        if(!/^(https:\/\/test.invalid\/r2\/music-score\/|\/_blob\/)/.test(url))return original(url,opt);
        const id=decodeURIComponent(url.split('/').pop());
        if(opt.method==='PUT')store(id,opt.body);
        else if(opt.method==='DELETE')storage.delete(id);
        else return storage.has(id)?new Response(storage.get(id)):new Response('',{status:404});
        return new Response('');
      };
      const small=new File([data.subarray(0,16*MB)],name,{type}), sh={id:'example',at:1};
      await add(small,sh);
      ok(storage.size===(L.r2?1:2) && db.size===1,'16MB');
      const old=L.items[0], ids=[...storage.keys()];
      fail=ids.length+1;
      await add(file,{...sh,at:2});
      ok(storage.size===ids.length && ids.every(k=>storage.has(k)) && L.items[0].size===small.size,'rollback');
      fail=Infinity;
      await add(file,{...sh,at:2});
      const saved=L.items[0];
      ok(storage.size===3 && db.size===1 && saved.parts.length===1 && !ids.some(k=>storage.has(k)),'replace');
      await same(await fetchItemRaw(saved));
      const id=saved.parts[0].chunks[1].id, b=storage.get(id);
      storage.set(id,b.slice(0,-1));
      let refused=false;
      try{await fetchItemRaw(saved);}catch(e){refused=/불완전/.test(e.message);}
      ok(refused,'short part');storage.set(id,b);
      await removeItem(saved);
      ok(!storage.size && !db.size,'delete');
      out.push(mode);
    }
    return [bytes.length,out];
  });
  assert.deepEqual(errors,[]);
  console.log('PASS GP byte equality, reopen, 16MB, 25MB+, rollback, replace, truncated chunk, delete. IndexedDB + simulated stores',result);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
