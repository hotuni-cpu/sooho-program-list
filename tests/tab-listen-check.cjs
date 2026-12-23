// Offline Playwright + @coderline/alphatab 1.8.4. One-line TAB selection, preview and per-track persistence.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
const root=path.resolve(__dirname,'..');
async function fixture(browser,file,phone,hz,canvas,down,lyrics=false){
 const page=await browser.newPage({viewport:{width:phone?390:1220,height:844},isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1,serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.warn(e.stack?.slice(0,350))});
 if(process.env.DEBUG_HZ)page.on('console',e=>{if(!e.text().includes('404'))console.log(e.text().slice(0,200))});
 const html=fs.readFileSync(file,'utf8').replace("    createApi();",`    window.marks=[];
    const start=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(){marks.push(this.frequency.value); return start.apply(this,arguments)};
    createApi();
    window.testHz={S,AT,loadScore,el,NE,neMode,neScale,neDy,neSave,neLoad,neUndo,neRedo,nePath,neSelect,neType,prepStart,prepEnd,playFromBar};`)
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
 await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.match(/Bravura\.(woff2?|otf|eot)$/))return r.fulfill({path:path.join(dist,'font',path.basename(p)),headers});
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid' && /^\/[\w.-]+\.js$/.test(p) && fs.existsSync(root+p))return r.fulfill({path:root+p});
   if(p==='/check')return r.fulfill({json:{role:'admin'},headers});
   return r.fulfill({status:404,headers});
 });
 await page.addInitScript(({phone,hz,canvas,down})=>{Object.assign(localStorage,{'gpv.tabStemDir':down?'down':'up','gpv.stemIn':'none','gpv.myInst':'모든 파트','gpv.hzAll':hz?'1':'0','gpv.lite':'0','gpv.canvas':canvas?'1':'0','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':phone?'phone':'pc','sooho.shKey':'fixture','sooho.solfa':'1','gpv.lyricOn':'1'})},{phone,hz,canvas,down});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.testHz?.S.api,{},{timeout:6000});
 await page.evaluate(lyrics=>{
   const {S,AT,loadScore,el,NE,neMode,neScale,neDy,neSave,neLoad,neUndo,neRedo,nePath,neSelect,neType}=testHz;marks.length=0;
   const guitar=Array(16).fill(':8 (5.5 7.4) (5.5 7.4) (5.5 7.4) (5.5 7.4) (5.5 7.4) (5.5 7.4) (5.5 7.4) (5.5 7.4)').join(' | ');
   const bass=Array(16).fill(':4 5.3 5.3 5.3 5.3').join(' | ');
   const tex=['\\tempo 136 .','\\track "Electric 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2',guitar,'\\track "Bass"','\\staff {tabs} \\tuning G2 D2 A1 E1',bass].join('\n');
   const score=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   if(lyrics)score.tracks[1].staves[0].bars.forEach(bar=>bar.voices[0].beats.forEach(bt=>bt.lyrics=['노래']));
   score.masterBars.forEach(b=>b.keySignature=-1);
   testHz.fresh=()=>AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   el.selProfile.value='tab';loadScore(score,'fixture.gp',false);
   Object.defineProperty(S.api,'tickCache',{configurable:true,value:{masterBars:score.masterBars.map((masterBar,i)=>({masterBar,start:i*3840,end:i*3840+3840}))}});
 },lyrics);
 await page.waitForFunction(()=>testHz.S.layoutReady,null,{timeout:8000});
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(900);
 await page.waitForFunction(()=>testHz.S.layoutReady);
 assert.deepEqual(errors,[]);
 return page;
}


async function earlyPlay(p){
  const state=()=>p.evaluate(()=>[...window.calls]);
  await p.evaluate(()=>{
    const {S,el,prepStart}=testHz;
    window.calls=[];window.playerReady=false;
    let tick=0;
    S.countIn=false;S.ciMode=false;S.pendingSeek=null;
    Object.defineProperties(S.api,{
      isReadyForPlayback:{configurable:true,get:()=>window.playerReady},
      tickPosition:{configurable:true,get:()=>tick,set:v=>tick=v},
      playPause:{configurable:true,value(){calls.push('start')}},
      play:{configurable:true,value(){calls.push(tick);return true}}
    });
    S.renderingSong=true;S.layoutReady=false;
    prepStart('mix','test');el.btnPlay.click();
  });
  await p.waitForTimeout(230);
  assert.deepEqual(await state(),[]);
  assert.equal(await p.locator('#btnPlay').getAttribute('aria-busy'),'true');
  await p.evaluate(()=>{const {S}=testHz;S.renderingSong=false;S.restoringSound=1;S.layoutReady=true;window.playerReady=true});
  await p.waitForTimeout(330);assert.deepEqual(await state(),[]);
  await p.evaluate(()=>{testHz.S.restoringSound=0});
  await p.waitForTimeout(330);assert.deepEqual(await state(),[]);
  await p.evaluate(()=>testHz.prepEnd('mix'));
  await p.waitForTimeout(600);assert.deepEqual(await state(),['start']);
  await p.evaluate(()=>{const {S,el}=testHz;S.connecting=1;el.btnPlay.click();el.btnPlay.click();S.connecting=0;});
  await p.waitForTimeout(450);assert.deepEqual(await state(),['start']);
  await p.evaluate(()=>{window.playerReady=false;testHz.playFromBar(4,0);testHz.playFromBar(8,480)});
  await p.waitForTimeout(260);assert.deepEqual(await state(),['start']);
  await p.evaluate(()=>{window.playerReady=true});
  await p.waitForTimeout(480);assert.deepEqual(await state(),['start',8*3840+480]);
  await p.evaluate(()=>{const {S,el,fresh,loadScore}=testHz;S.layoutReady=false;el.btnPlay.click();loadScore(fresh(),'next.gp',false)});
  await p.waitForTimeout(600);assert.deepEqual(await state(),['start',8*3840+480]);
  await p.evaluate(()=>{const {S,el,fresh,loadScore}=testHz;S.readingScore=45;el.btnPlay.click();loadScore(fresh(),'new.gp',false)});
  await p.waitForFunction(()=>window.calls.length===3,null,{timeout:5000});
  await p.waitForTimeout(320);
  assert.deepEqual(await state(),['start',8*3840+480,'start']);
  assert.equal(await p.locator('#btnPlay').getAttribute('aria-busy'),null);
  console.log('PASS delay score, audio, prep and player, cancel, last bar, song change, first read');
}

(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const [phone,hz,canvas,lyrics=false] of [[false,true,false],[true,true,true],[false,false,false],[false,false,false,true],[true,true,true,true]]){
   const p=await fixture(b,path.join(root,'viewer.html'),phone,hz,canvas,false,lyrics);
   if(!phone && hz){
     const number=await p.evaluate(()=>{const el=document.querySelector('#scoreHeaders [data-bar="6"] span');return el && [el.textContent,getComputedStyle(el).color,getComputedStyle(el).fontWeight]});
     assert.deepEqual(number,['6','rgb(121, 121, 121)','400']);
   }
   const info=()=>p.evaluate(()=>{const {NE,S,el,nePath}=testHz;return {hz:S.hz,track:S.trackIndex,copy:!!S.partSheet,on:NE.on,boxes:NE.boxes.length,at:NE.sel&&nePath(NE.sel),info:document.querySelector('#neInfo')?.textContent,left:el.paper.scrollLeft,marks}});
   const pos=(tr,fret,bi)=>p.evaluate(({tr,fret,bi})=>{
    const {NE,S,neScale,neDy,el}=testHz;
    const o=NE.boxes.find(b=>b.note.fret===fret && b.note.beat.voice.bar.index===bi && b.note.beat.voice.bar.staff.track.index===tr);
    if(!o)return NE.boxes.slice(0,1).map(b=>[b.kind,b.note.beat.voice.bar.staff.track.index]);
    const sc=neScale(),x=sc.r.left+(o.x+o.w/2)*sc.k,y=sc.r.top+(o.y+o.h/2+neDy(o))*sc.k;
    return {x,y,kind:o.kind,tag:document.elementFromPoint(x,y)?.tagName};
   },{tr,fret,bi});
   if(lyrics){
     assert.equal((await info()).copy,true);
     await p.evaluate(()=>document.querySelector('#btnEdit').click());
     await p.waitForFunction(()=>testHz.S.layoutReady);
     await p.waitForTimeout(300);
   }else if(phone)await p.evaluate(()=>testHz.neMode(true));
   const bi=hz?8:0;
   if(hz){const q=await pos(0,7,bi);await p.evaluate(x=>testHz.el.paper.scrollLeft=x-115,q.x);await p.waitForTimeout(280)}
   const q=await pos(0,7,bi);
   const before=await info();
   assert.equal(before.hz,hz);assert.equal(before.track,1);assert.equal(q.kind,'tab');
   const z=await p.evaluate(()=>window.GPV_ZOOMFIX||1);
   if(phone)await p.touchscreen.tap(q.x*z,q.y*z);else await p.mouse.click(q.x,q.y);
   await p.waitForTimeout(270);
   if(!phone&&!(await info()).on){assert.equal(await p.locator('#notePick').isVisible(),true);await p.evaluate(()=>{marks.length=0});await p.keyboard.press('Escape');await p.waitForTimeout(270);}   // 누르면 고르기만, Esc 로 수정 모드 (2026-12-24)
   const selected=await info();
   assert.equal(selected.at,'0.0.'+bi+'.0.0.3',JSON.stringify(selected));
   const cursor=p.locator('#neCur');
   const box=await cursor.boundingBox({timeout:1500});
   assert.ok(box && Math.abs(box.x+box.width/2-q.x*z)<3 && Math.abs(box.y+box.height/2-q.y*z)<3,JSON.stringify({box,q}));
   assert.equal(await cursor.innerText(),'7');
   assert.equal(await p.locator('#nePad').isVisible(),true);
   assert.match(selected.info,/실음 A3 라 · 이동도 미/);assert.deepEqual(selected.marks,[220]);
   await p.locator('#nePad [data-a=together]').click({timeout:1200});
   await p.locator('#nePad [data-d="8"]').click({timeout:1200});
   await p.waitForTimeout(1200);
   const edited=await info();
   assert.equal(await cursor.innerText(),'8');
   assert.match(edited.info,/실음 B♭3/);
   assert.deepEqual(edited.marks.map(Math.round),[220,147,220,233]);
   assert.ok(Math.abs(edited.left-before.left)<2,JSON.stringify(edited));
   const result=await p.evaluate(bi=>{
     const {S,NE,neMode,neSave,neLoad,neUndo,neRedo,fresh,neSelect,neType}=testHz;
     const first=(s,tr)=>s.tracks[tr].staves[0].bars[bi].voices[0].beats[0].notes;
     const read=s=>[first(s,0).find(n=>n.string===3).fret,first(s,0).find(n=>n.string===2).fret,first(s,1)[0].fret];
     const values=[read(S.score)];
     neSelect(first(S.score,1)[0],'tab');neType('6');values.push(read(S.score));
     neUndo();values.push(read(S.score));neUndo();values.push(read(S.score));
     neRedo();neRedo();values.push(read(S.score));
     neSave(null,true);const clone=fresh();neLoad(clone,'fixture.gp');values.push(read(clone));
     return values;
   },bi);
   assert.deepEqual(result,[[8,5,5],[8,5,6],[8,5,5],[7,5,5],[8,5,6],[8,5,6]]);
   console.log('PASS',{phone,hz,canvas,lyrics},'select, pitch, chord, edit, scroll, track, undo/redo and re-open');
   await p.close();
 }
 const load=await fixture(b,path.join(root,'viewer.html'),false,true,false,false);
 await earlyPlay(load);await load.close();
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
