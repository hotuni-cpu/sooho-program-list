// 음원 연결 창: 악기마다 오른쪽에 악보 악기 볼륨·끄기. 바깥 통신·실제 소리 없음. SHOT=폴더 를 주면 그림도 남긴다.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8').replace('    createApi();','    createApi();\n    window.T={S,AT,AUX,loadScore,auxPanel,stemPanel,STEM};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch({args:['--no-sandbox']});
 for(const [name,vp,mode] of [['pc',{width:1400,height:950},'pc'],['tablet',{width:800,height:1200},'tablet'],['phone',{width:412,height:860},'phone']]){
  const c=await b.newContext({viewport:vp,serviceWorkers:'block',hasTouch:mode!=='pc'}),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(8000);
  await c.routeWebSocket('**/*',w=>w.close());
  await c.route('**/*',r=>{const u=new URL(r.request().url()),q=u.pathname;if(q.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:{'Access-Control-Allow-Origin':'*'}});if(u.hostname!=='test.invalid')return r.abort();if(q==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});if(/^\/[\w.-]+\.js$/.test(q)&&fs.existsSync(root+q))return r.fulfill({path:root+q});return r.fulfill({status:404});});
  await p.addInitScript(m=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'gpv.myInst':'베이스','gpv.phoneHere':'1','gpv.phone':m});},mode);
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.StemEngine);
  await p.evaluate(()=>{const {S,AT,loadScore,AUX}=T,bar=x=>Array(8).fill(x).join(' | ');
   loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "보컬" \\staff {score} \\tuning piano '+bar(':4 C4 D4 E4 F4')+' \\track "일렉기타 1" \\staff {tabs} '+bar(':4 7.3 6.2 5.1 4.2')+' \\track "일렉기타 2" \\staff {tabs} '+bar(':4 7.3 6.2 5.1 4.2')+' \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+bar(':4 5.3 6.2 5.1 4.2'),S.api.settings),'시험.gp',false);});
  await p.waitForFunction(()=>T.S.layoutReady);
  await p.evaluate(()=>{const E=StemEngine,{AUX,S}=T;Object.assign(AUX,{name:'시험.mp3',bytes:new Uint8Array(8),sync:{off:0,nudge:0,bpm:120,scoreBpm:120,conf:2,pts:[]},stem:{key:'k'},stemKey:'k',mix:E.presetMix('all')});S.tracks[1].volume=1;S.tracks[2].volume=.5;T.auxPanel(true);});
  const row=n=>p.locator('#auxStem .sr',{has:p.locator('[data-s="'+n+'"]')}),st=()=>p.evaluate(()=>T.S.tracks.map(t=>[+t.volume.toFixed(2),!!t.mute]));
  assert.equal(await p.locator('#auxStem input[data-i]').count(),3);   // 보컬·기타·베이스만, 건반·그 외·드럼은 이 악보에 없음
  const set=(n,v)=>row(n).locator('input[data-i]').evaluate((r,v)=>{r.value=v;r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));},String(v));
  const state=async (key,on,color)=>{
    const button=row('bass').locator('[data-a="'+key+'-bass"]');
    assert.equal(await button.textContent(),on?'ON':'OFF');
    assert.equal(await button.getAttribute('aria-pressed'),String(on));
    assert.equal(await button.evaluate(b=>getComputedStyle(b).backgroundColor),color);
  };
  const base=await st();await set('bass',60);let s=await st();assert.deepEqual(s[3],[.6,false]);assert.deepEqual(s.slice(0,3),base.slice(0,3));
  await state('mute',true,'rgb(135, 206, 250)');
  await state('inst',true,'rgb(186, 242, 122)');
  await set('guitar',40);s=await st();assert.deepEqual([s[1][0],s[2][0]],[.4,.2]);await set('guitar',0);await set('guitar',100);s=await st();assert.deepEqual([s[1][0],s[2][0]],[1,.5]);
  await row('guitar').locator('[data-a="inst-guitar"]').click();s=await st();assert(s[1][1]&&s[2][1]&&!s[3][1]);assert.equal(await row('guitar').locator('[data-a="inst-guitar"]').textContent(),'OFF');
  await row('guitar').locator('[data-a="inst-guitar"]').click();s=await st();assert(!s[1][1]&&!s[2][1]);
  await row('bass').locator('.si .pm-plus').click();assert.equal((await st())[3][0],.8);assert.match(await row('bass').locator('.si .v').textContent(),/^4$/);
  // 음원 쪽은 전처럼 따로 움직인다
  await row('bass').locator('[data-a="mute-bass"]').click();assert.equal(await p.evaluate(()=>T.AUX.mix.m.bass),true);assert.equal((await st())[3][1],false);
  // 모든 파트로 펼친 다른 파일의 드럼: 처음 꺼짐, 켜기·볼륨이 따로 기억되고, 악보(S.score)는 그대로
  await p.evaluate(()=>{const {S,AT,stemPanel}=T,sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 :4 5.3 6.2 5.1 4.2 \\track "드럼" \\instrument percussion :4 36 38 36 38',S.api.settings);
   localStorage.setItem('gpv.myInst','모든 파트');S.partSheet={owner:S.score,score:sc,extra:new Map([['드럼',{id:'d',at:1}]]),sourceTracks:[3,undefined]};stemPanel();});
  const drum=()=>row('drums').locator('[data-a="inst-drums"]').textContent(),n0=await p.evaluate(()=>T.S.score.tracks.length);
  assert.equal(await drum(),'OFF');await row('drums').locator('[data-a="inst-drums"]').click();assert.equal(await drum(),'ON');await set('drums',60);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem(T.S.mixKey)).tracks['part:드럼']),{volume:.6,mute:false});assert.equal(await p.evaluate(()=>T.S.score.tracks.length),n0);
  const box=await p.evaluate(()=>{const d=document.getElementById('auxPad').getBoundingClientRect(),over=[...document.querySelectorAll('#auxStem .sr *')].filter(x=>{const r=x.getBoundingClientRect();return r.width&&(r.right>d.right+1||r.left<d.left-1);}).length;return {w:Math.round(d.width),over,slider:Math.round(document.querySelector('#auxStem input[data-i]').getBoundingClientRect().width)};});
  console.log(name,JSON.stringify(box),errs.slice(0,2));assert.equal(box.over,0);if(name==='phone'){
    assert.equal(box.slider,0);
    assert(await row('bass').locator('.si .pm-plus').isVisible());
    assert(await row('bass').locator('.si .pm-btn:not(.pm-plus)').isVisible());
  }else assert(box.slider>=60);
  // 전체 볼륨: 음원과 악보 악기가 따로 움직이고, 소리·악기 창의 값과 같다
  const all=(k,v)=>p.locator('#auxStem input['+k+']').evaluate((r,v)=>{r.value=v;r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));},String(v)),vol=()=>p.evaluate(()=>[T.S.vol.audio,T.S.vol.synth,...[...document.querySelectorAll('#auxStem .sall .v')].map(x=>x.textContent)]);
  const v0=await st();await all('data-all',40);await all('data-allsyn',140);assert.deepEqual(await vol(),[.4,1.4,'2','7']);assert.deepEqual(await st(),v0);
  await all('data-allsyn',100);assert.deepEqual(await vol(),[.4,1,'2','5']);await p.evaluate(()=>{const r=document.getElementById('rngSynth');r.value=200;r.dispatchEvent(new Event('input'));r.dispatchEvent(new Event('input'));});assert.deepEqual(await vol(),[.4,2,'2','10']);
  await p.locator('#auxStem .sall .si .pm-btn:not(.pm-plus)').click();assert.deepEqual(await vol(),[.4,1.8,'2','9']);
  assert.equal(await p.locator('#auxStem .sall').evaluate(x=>Math.round(x.querySelector('.si').getBoundingClientRect().left-x.parentNode.querySelector('.shead .si').getBoundingClientRect().left)),0);
  if(process.env.PIC)await p.locator('#auxPad').screenshot({path:process.env.PIC+'-'+name+'.png'});
  // 악기별 소리는 음원 연결 창 맨 위
  assert.ok(await p.evaluate(()=>{const b=document.querySelector('#auxPad .drawer-body'),x=document.getElementById('auxStem').getBoundingClientRect();b.scrollTop=0;return !document.getElementById('auxStem').hidden&&[...b.children].filter(c=>c.id!=='auxStem'&&c.offsetHeight).every(c=>c.getBoundingClientRect().top>=x.bottom);}),'맨 위');
  const upload=p.locator('#auxStem [data-a="stem-upload"]');
  assert(await upload.isVisible());
  assert.equal(await upload.textContent(),'분리된 음원 다시 올리기');
  assert(await upload.evaluate(b=>b.offsetWidth>=b.scrollWidth && b.offsetHeight>=b.scrollHeight));
  if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'/aux-'+name+'.png'});await c.close();}
 console.log('통과');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
