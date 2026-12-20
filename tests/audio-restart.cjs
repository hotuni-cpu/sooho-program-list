const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
  const page=await browser.newPage({serviceWorkers:'block'});
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
    .replace('    createApi();','    createApi(); window.T={S,AT,LAST,AUX,Core,auxKey,auxDetach,applySolfa,loadScore,auxLabel};')
    .replace('restoreLast().then(ok =>','if(sessionStorage.restart)restoreLast().then(ok =>')
    .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.routeWebSocket('**/*',w=>w.close());
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname;
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers:{'Access-Control-Allow-Origin':'*'}});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404});
  });
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.T?.S.api);
  await page.evaluate(async()=>{
    const {S,AT,LAST,Core,auxKey}=T;
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 r.1 | 3.4.1 | r.1 | 2.3.1',S.api.settings);
    const name='시험(베이스).gp',blob=new Blob([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)]);
    await LAST.put({files:[{name,blob}]});
    const x=new Float32Array(24000*8);
    await LAST.putKey(auxKey(name,sc),{name:'시험.wav',type:'audio/wav',blob:new Blob([Core.synthToWav(x,x,1,24000)]),sync:{pts:[-.1,1.9,3.9,5.9,7.9],bpm:120,off:-.1,scoreBpm:120,nudge:0}});
    localStorage.setItem('gpv.myInst','모든 파트');
    localStorage.setItem('sooho.viewer.lastPart.v1',JSON.stringify({name,size:blob.size,mode:'모든 파트',shared:true,link:{id:'a'.repeat(24)}}));
    sessionStorage.restart='1';
  });
  async function reopen(){
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.T?.S.layoutReady&&T.S.score&&!T.S.restoringSound,null,{timeout:10000});
    return page.evaluate(()=>[T.S.score.masterBars.length,T.AUX.name,T.AUX.sync?.pts?.[0]??null,document.querySelector('#btnAuxText').textContent]);
  }
  const r=await reopen();console.log('reload',r);
  assert.deepEqual(r,[4,'시험.wav',-.1,'🎵 음원연결됨']);
  await page.evaluate(()=>T.auxDetach());
  assert.deepEqual(await reopen(),[4,'',null,'🎵 음원연결']);
  console.log('PASS shared audio, timing and detach');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
