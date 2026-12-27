// Offline Playwright + @coderline/alphatab 1.8.4. Optional first argument is a baseline viewer.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
const base=process.argv[2], root=path.resolve(__dirname,'..');
async function fixture(browser,file,phone=true,hz=true,canvas=false,drums=false){
 const page=await browser.newPage({viewport:{width:phone?390:1220,height:844},isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1,serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.warn(e.stack?.slice(0,350))});
 if(process.env.DEBUG_HZ)page.on('console',e=>{if(!e.text().includes('404'))console.log(e.text().slice(0,200))});
 const html=fs.readFileSync(file,'utf8').replace("    createApi();",`    createApi();
    window.testHz={resetCursorBeat,beatX,curSnap,S,el,AT,seekTick,scheduleReturnToStart,cancelReturnToStart,viewIdx,BK,BT,CLK,ENS,entries,loadScore,clockTick,btFollow,bkNote,bkFrame,hzFlow,hzApply,drawCursor,cursorFast,
       finish:typeof hzFinish==='function'?hzFinish:null,frame:typeof hzFrame==='function'?hzFrame:null};`)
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
 await page.route('https://ntfy.sh/**',r=>r.abort());
 await page.addInitScript(()=>{window.__gpvNtfyBase='https://blocked.invalid';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws'});
 await page.addInitScript(({phone,hz,canvas})=>{Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':hz?'1':'0','gpv.lite':'0','gpv.canvas':canvas?'1':'0','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':phone?'phone':'pc','sooho.shKey':'fixture','sooho.solfa':'1','gpv.lyricOn':'1'})},{phone,hz,canvas});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.testHz?.S.api,{},{timeout:6000});
 await page.evaluate(drums=>{
   const {S,AT,loadScore,el}=testHz;
   const bars=Array(20).fill(drums?':8 d5 f#4 b4 g4 :4 r :4 e4':':8 d5 f#4 b4 g4 d5 f4 d5 e4').join(' | ');
   const tab=Array(20).fill(':8 1.3 2.3 1.3 0.3 2.2 1.2 2.3 2.2').join(' | ');
   const tex=['\\tempo 100 .','\\track "Vocal"','\\staff {score} \\tuning piano \\instrument 53',bars,...['Bass','Electric 1','Electric 2'].map(n=>'\\track "'+n+'"\n\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2\n'+tab)].join('\n')+(drums?' \\track "드럼" \\staff {score} \\instrument percussion '+Array(20).fill(':4 36 38 36 38').join(' | '):'');
   const score=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   for(const b of score.tracks[0].staves[0].bars) b.voices[0].beats.forEach((beat,i)=>{beat.preferredBeamDirection=1;beat.lyrics=['가나다라마바사아'[i]]});
   el.selProfile.value='tab';loadScore(score,'fixture.gp',false);
   Object.defineProperty(S.api,'tickCache',{configurable:true,value:{masterBars:score.masterBars.map((masterBar,i)=>({masterBar,start:i*3840,end:i*3840+3840}))}});
 },drums);
 await page.waitForFunction(()=>testHz.S.layoutReady,null,{timeout:8000});
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(900);
 await page.waitForFunction(()=>testHz.S.layoutReady);
 assert.deepEqual(errors,[]);
 return page;
}
async function gesture(p,phone,canvas){
 const point=await p.evaluate(()=>{
   const {S,el}=testHz;
   const calls=window.plays=[];let t=0;
   Object.defineProperties(S.api,{isReadyForPlayback:{configurable:true,value:true},tickPosition:{configurable:true,get(){return t},set(v){t=v}},play:{configurable:true,value(){calls.push(t);return true}}});
   const z=window.GPV_ZOOMFIX||1,sy=S.systems[0],bb=sy.barBounds[7],staff=sy.staffs[1],beat=S.beats.get(7)[4];
   el.paper.scrollLeft=bb.x-100;
   const r=el.at.getBoundingClientRect(),sr=el.stage.getBoundingClientRect();
   const scroller=S.hzPin ? el.paper : el.stage;
   scroller.scrollTop+=r.top+sy.y+staff.y+staff.h/2-(sr.top+sr.height/2);
   const ar=el.at.getBoundingClientRect();
   const x=(ar.left+beat.x)*z,y=(ar.top+sy.y+staff.y+staff.h*.5)*z;
   return {x,y,z,scroll:el.paper.scrollLeft,expected:7*3840+beat.start,target:document.elementFromPoint(x/z,y/z)?.tagName,background:getComputedStyle(el.stage).backgroundColor};
 });
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const tap=()=>phone?p.touchscreen.tap(point.x,point.y):p.mouse.click(point.x,point.y);
 await tap();
 await p.waitForFunction(()=>window.plays.length>0,null,{timeout:2400});
 const state=()=>p.evaluate(()=>({plays:window.plays,last:testHz.S.lastTick,edit:document.querySelector('.app').classList.contains('ne-on')}));
 assert.equal(point.background,'rgb(242, 243, 241)');
 assert.deepEqual(await state(),{plays:[point.expected],last:point.expected,edit:false});
 if(phone && !canvas){
   // 5화소 흔들림은 한 번 누름이다. 소리가 나중에 준비돼도 두 번 누르지 않는다.
   await p.evaluate(({x,y})=>{
     const {S,el}=testHz;
     Object.defineProperty(S.api,'isReadyForPlayback',{value:false,configurable:true});
     const fire=(type,dx)=>el.clip.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',isPrimary:true,pointerId:45,clientX:x+dx,clientY:y}));
     fire('pointerdown',0);fire('pointermove',5);fire('pointerup',5);
   },point);
   await p.waitForFunction(()=>testHz.S.playWait?.point?.barIndex===7 && testHz.S.playWait.point.offset===4*480,null,{timeout:2000});
   assert.equal((await state()).plays.length,1);
   await p.evaluate(()=>Object.defineProperty(testHz.S.api,'isReadyForPlayback',{value:true,configurable:true}) && true);
   await p.waitForFunction(()=>window.plays.length>1,null,{timeout:2000});
   assert.deepEqual((await state()).plays,[point.expected,point.expected]);
 }
 await p.evaluate(()=>{
   const {S,el}=testHz;
   S.lastTick=0;el.paper.scrollLeft=0;el.stage.scrollTop=0;el.paper.scrollTop=0;
 });
 console.log('PASS',phone?'touch':'mouse',canvas?'canvas':'SVG','bar 8 beat 3',point.expected,'light background');
}
async function run(browser,file,phone,hz,canvas){
 const p=await fixture(browser,file,phone,hz,canvas);
 if(hz && file!==base)await gesture(p,phone,canvas);
 if(hz&&file!==base)await p.evaluate(async phone=>{
   const {S,el}=testHz,P=el.paper;
   const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
   const check=(ok,msg)=>{if(!ok)throw Error(msg)};
   const fire=(type,x,t)=>{const e=new PointerEvent('pointer'+type,{bubbles:true,pointerType:'touch',isPrimary:true,pointerId:46,clientX:x,clientY:120});
     Object.defineProperty(e,'timeStamp',{value:t});el.clip.dispatchEvent(e);};
   P.scrollLeft=800;await frame();
   const wheel=(deltaY,deltaMode,ctrlKey=false)=>P.dispatchEvent(new WheelEvent('wheel',{deltaY,deltaMode,ctrlKey,shiftKey:!!(S.hzPin && P.scrollHeight>P.clientHeight),cancelable:true}));
   wheel(100,0);check(Math.abs(P.scrollLeft-1000)<2,'vertical wheel 2x '+P.scrollLeft);
   wheel(-3,1);check(Math.abs(P.scrollLeft-904)<2,'line wheel 2x');
   wheel(100,0,true);check(Math.abs(P.scrollLeft-904)<2,'zoom');
   if(!phone){P.scrollLeft=0;S.hzManual=false;return;}
   fire('down',240,0);fire('move',180,30);fire('up',120,60);
   const end=P.scrollLeft;await frame();await frame();await frame();
   check(P.scrollLeft>end+3,'touch coast');
   fire('down',120,120);const stopped=P.scrollLeft;await frame();await frame();
   check(P.scrollLeft===stopped,'touch brake');
   fire('move',180,160);fire('up',180,310);
   const still=P.scrollLeft;await frame();await frame();
   check(P.scrollLeft===still,'held release');
   fire('down',120,400);fire('move',180,430);fire('up',240,460);
   const reverse=P.scrollLeft;
   await new Promise(resolve=>setTimeout(resolve,530));await frame();
   const final=P.scrollLeft;await frame();
   check(final<reverse-10&&reverse-final<=P.clientWidth*.85+1&&P.scrollLeft===final,'bounded coast and stop');
   P.scrollLeft=0;S.hzManual=false;
 },phone);
 if(process.env.HZ_IMAGE&&phone&&hz&&!canvas)await p.screenshot({path:process.env.HZ_IMAGE+(file===base?'B':'A')+'.png',clip:{x:0,y:429,width:385,height:180}});
 const result=await p.evaluate(({phone,hz,canvas,old})=>{
   const {S,el,entries,BK,BT,btFollow,bkFrame,bkNote,hzFlow,finish,drawCursor}=testHz;
   const check=(ok,reason)=>{if(!ok)throw Error(reason)};
   const P=el.paper,C=el.clip;
   check(S.hz===hz && !!S.hzSmooth===(!old&&hz),'wrong mode');
   check(S.systems[0].staffs.length===4 && entries().length===20,'missing parts');
   const row=S.systems[0].staffs, data={phone,hz,canvas,staffGap:+(row[1].y-row[0].y-row[0].h).toFixed(2)};
   if(!canvas){
     const texts=[...el.at.querySelectorAll('text')];
     const y=t=>t.getBoundingClientRect().top;
     const notes=texts.filter(t=>t.dataset.sy).slice(0,8), lyrics=texts.filter(t=>t.dataset.ly).slice(0,8);
     const sharp=texts.find(t=>t.dataset.gpvAcc);
     check(notes.length===8 && lyrics.length===8 && sharp,'missing text');
     check(Math.max(...notes.map(y))-Math.min(...notes.map(y))<1,'uneven solfa');
     check(Math.max(...notes.map(t=>t.getBoundingClientRect().bottom))<Math.min(...lyrics.map(y)),'overlapping lyrics');
     data.solfa=+y(notes[0]).toFixed(2);data.lyric=+y(lyrics[0]).toFixed(2);
     data.sharp=+y(sharp).toFixed(2);
   }else check(!!el.at.querySelector('canvas'),'no canvas');
   if(!hz||canvas||(!phone&&old))return data;
   let reads=0,writes=0;
   const scroll=Object.getOwnPropertyDescriptor(Element.prototype,'scrollLeft');
   const visual=()=>scroll.get.call(P)-new DOMMatrix(C.style.transform).m41;
   const anchor=P.clientWidth*.3-C.offsetLeft, limit=P.scrollWidth-P.clientWidth;
   for(const [node,prop,proto] of [[P,'clientWidth',Element],[P,'scrollWidth',Element],[P,'scrollLeft',Element],[C,'offsetLeft',HTMLElement]]){
     const d=Object.getOwnPropertyDescriptor(proto.prototype,prop);
     Object.defineProperty(node,prop,{configurable:true,get(){reads++;return d.get.call(node)},set(v){writes++;d.set.call(node,v)}});
   }
   S.playing=true;S.hzManual=false;if(old)S.hzUserT=null;
   const origin=C.getBoundingClientRect().left+visual();
   let last=0,maxError=0,stalls=0;
   for(let i=0;i<360;i++){
     const x=anchor+110+i*.91;
     hzFlow(x,6000+i*16,2);const v=visual();
     maxError=Math.max(maxError,Math.abs(v-(x-anchor)));
     if(v<=last)stalls++; last=v;
   }
   Object.assign(data,{reads,writes,stalls,maxError:+maxError.toFixed(4)});
   if(!old)check(writes<5 && reads<12 && maxError<.01 && !stalls,'motion '+JSON.stringify(data));
   check(Math.abs(origin-C.getBoundingClientRect().left-last)<1.6,'painted position');
   hzFlow(limit+anchor+123,70000,19);
   check(Math.abs(visual()-limit)<2,'end');
   hzFlow(400,500,0);check(Math.abs(visual()-(400-anchor))<2,'repeat');
   const held=visual();
   P.dispatchEvent(new WheelEvent('wheel',{deltaX:30,cancelable:true}));
   hzFlow(1200,9000,3);check(Math.abs(visual()-held-(old?30:60))<2 && !C.style.transform,'wheel');
   if(old)S.hzUserT=performance.now()-2600;
   hzFlow(1200,9000,3);
   if(!old){
     check(Math.abs(visual()-held-(old?30:60))<2,'wheel hold after 2.5s');
     S.playing=false;drawCursor(19*3840);
     check(Math.abs(visual()-held-(old?30:60))<2,'stopped cursor stole position');
     testHz.seekTick(9000,false);S.playing=true;hzFlow(1200,9000,3);
   }
   check(Math.abs(visual()-(1200-anchor))<2,'resume');
   dispatchEvent(new Event('resize'));check(!C.style.transform && Math.abs(visual()-(1200-anchor))<2,'resize');
   if(!old&&phone) {
     const point=(type,x)=>C.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',isPrimary:true,pointerId:12,clientX:x,clientY:120}));
     hzFlow(1360,11000,3);const origin=visual();
     point('pointerdown',150);point('pointermove',230);point('pointerup',230);
     check(Math.abs(visual()-origin+80/(window.GPV_ZOOMFIX||1))<2 && !C.style.transform,'right to earlier bars');
     const earlier=visual();
     hzFlow(3000,16000,4);check(Math.abs(visual()-earlier)<2,'drag hold');
     point('pointerdown',230);point('pointermove',150);point('pointerup',150);
     check(visual()>earlier && Math.abs(visual()-origin)<2,'left to later bars');
   }
   S.hzMotion=null;S.hzManual=false;if(old)S.hzUserT=null;
   const raf=window.requestAnimationFrame,clock=performance.now.bind(performance);
   let now=clock()+1000;window.requestAnimationFrame=()=>1;performance.now=()=>now;
   BT.auto=false;BT.manual=0;S.endTick=76800;S.lastTick=9000;drawCursor(9000);
   let prev=0,sq=0,frames=0,dupes=0,back=0,flat=0,jerk=0,lastStep=0;
   const delays=[0,8,0,15,0,5,12,3];let n=0;
   for(let i=0;i<360;i++){
     const time=i*1000/60;
     if(time>=n*50+delays[n%delays.length]){
       now=10000+n*50+delays[n%delays.length];
       const tick=9000+n*80;S.lastTick=tick;
       bkNote(tick);const pos=visual();btFollow(tick);if(Math.abs(visual()-pos)>.001)dupes++;n++;
     }
     now=10000+time;bkFrame();
     const cur=visual();
     if(i>30){
       const step=cur-prev;
       sq+=step**2;frames++;if(step<-.001)back++;if(Math.abs(step)<.001)flat++;
       if(i>31)jerk+=(step-lastStep)**2;
       lastStep=step;
     }
     prev=cur;
   }
   Object.assign(data,{extraMoves:dupes,reverse:back,flat,deltaRms:+Math.sqrt(jerk/frames).toFixed(3),rms:+Math.sqrt(sq/frames).toFixed(3)});
   if(!old)check(dupes<=1 && !back && !flat && data.deltaRms<.3 && prev>600,'audio frame '+JSON.stringify(data));
   if(!old){
     // A native thumb moves to the right. Paper dragging must not subtract the pointer delta on release.
     const r=P.getBoundingClientRect();
     Object.defineProperty(P,'clientHeight',{configurable:true,value:P.offsetHeight-14});
     const thumb=(type,x)=>P.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'mouse',isPrimary:true,pointerId:17,clientX:x,clientY:r.bottom-5}));
     thumb('pointerdown',r.left+15);
     P.scrollLeft=1000;P.dispatchEvent(new Event('scroll'));
     thumb('pointermove',r.left+125);thumb('pointerup',r.left+125);
     delete P.clientHeight;
     hzFlow(80,0,0);
     check(S.hzManual&&Math.abs(visual()-1000)<1,'native thumb snapped to '+visual());
     testHz.seekTick(16*3840,false);
     finish(); S.playing=true;
     Object.assign(BK,{wall:0,rate:0,shown:0});
     let last=0,lateBack=0,burst=0,maxStep=0;
     // Measures 17–20. Several updates arrive together after a delayed audio callback.
     for(let i=0;i<480;i++){
       now=30000+i*1000/60;
       if(i%3===0 && (i%60<24 || i%60>=36)){
         while(burst<=i){const t=16*3840+burst*1000/60*1.6;S.lastTick=t;bkNote(t);btFollow(t);burst+=3;}
       }
       bkFrame();
       const x=visual();
       if(i>10){if(x<last-.01)lateBack++;maxStep=Math.max(maxStep,x-last);}
       last=x;
     }
     Object.assign(data,{lateBack,maxStep});
     check(!lateBack&&maxStep<9&&BK.rate>1.4&&BK.rate<1.8,'delayed audio '+JSON.stringify({lateBack,maxStep,rate:BK.rate}));
     // A sustained 300 ms synth lag must be corrected visually, without recurring audio seeks.
     finish();
     let hardSeeks=0,played=60000;
     Object.defineProperty(S.api,'tickPosition',{configurable:true,get:()=>played,set:()=>hardSeeks++});
     const {CLK,clockTick}=testHz;
     Object.assign(CLK,{active:true,silent:false,wall0:now,frameAt:now,ms0:38400,lastFix:now,measured:played});
     for(let i=1;i<=95;i++){
       now+=1000/60; played=61440+i*1000/60*1.6-480;
       clockTick();
     }
     data.hardSeeks=hardSeeks;
     check(hardSeeks===0 && CLK.ms0<38400 && CLK.ms0>38250,'synth catch-up '+JSON.stringify({hardSeeks,ms:CLK.ms0}));
     CLK.active=false;prev=visual();
   }
   window.requestAnimationFrame=raf;performance.now=clock;S.playing=false;finish?.();
   check(!C.style.transform && Math.abs(visual()-prev)<2,'stop');
   return data;
 },{phone,hz,canvas,old:file===base});
 await p.close();
 console.log(file===base?'before':'current',JSON.stringify(result));return result;
}
async function lastBars(browser){
 const p=await fixture(browser,root+'/viewer.html',false,false);
 await p.evaluate(()=>{
   const {S,AT,loadScore}=testHz;
   const notes=Array(104).fill(':4 1.2 2.2 0.2 1.2').concat(Array(10).fill(':1 r')).join(' | ');
   const tex=['\\tempo 120 .',...['드럼','베이스','일렉기타 1','통기타'].map((name,i)=>
     '\\track "'+name+'"\n\\staff {score tabs} '+(i===1?'\\tuning G2 D2 A1 E1 \\instrument 33':'\\tuning E4 B3 G3 D3 A2 E2 \\instrument 27')+'\n'+notes)].join('\n');
   const score=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   loadScore(score,'last-bars.gp',false);
   Object.defineProperty(S.api,'tickCache',{configurable:true,value:{masterBars:score.masterBars.map((masterBar,i)=>({masterBar,start:i*3840,end:i*3840+3840}))}});
 });
 await p.waitForFunction(()=>testHz.S.layoutReady&&testHz.S.systems.length>1);
 await p.locator('#btnHz').click();
 await p.waitForFunction(()=>testHz.S.hz && testHz.S.layoutReady && testHz.S.systems.length===1);
 const info=await p.evaluate(()=>{
   const {S,el}=testHz,parts=[...el.at.querySelector('.at-surface').children];
   return {tracks:S.api.tracks.map(t=>t.name),height:S.systems[0].staffs.map(s=>s.h),scale:S.api.settings.display.scale,
     chunks:parts.length,tops:[...new Set(parts.map(x=>x.getBoundingClientRect().top))],bars:S.systems[0].bars.length};
 });
 assert.equal(info.bars,104);assert(info.chunks>1);assert.equal(info.tops.length,1);
 assert.deepEqual(info.tracks,['통기타','일렉기타 1','베이스','드럼']);
 const [acoustic,electric,bass]=info.height;
 assert(Math.abs(acoustic-bass/3*5*.8*1.2)<1.1 && electric===acoustic,JSON.stringify(info));
 await p.evaluate(()=>{
   const {S,el,entries,seekTick,scheduleReturnToStart}=testHz;
   S.repeatAll=false;S.loop=null;
   const es=entries(),end=es[103].start; // 뒤의 빈 10마디는 표시하지 않는다.
   const check=(ok,msg)=>{if(!ok)throw Error(msg)};
   const timeout=window.setTimeout,clear=window.clearTimeout;
   let timer;
   window.setTimeout=(f,ms,...args)=>ms===10000?(timer=f,-1):timeout(f,ms,...args);
   window.clearTimeout=id=>id===-1?(timer=null):clear(id);
   try{
     seekTick(end,false);
     const left=el.paper.scrollLeft;
     check(left>2000,'did not reach final bars');
     scheduleReturnToStart();
     check(timer && el.paper.scrollLeft===left,'early return');
     timer();
     check(S.lastTick===es[0].start && el.paper.scrollLeft===0,'did not reset both tick and scroll');
     seekTick(end,false);S.repeatAll=true;scheduleReturnToStart();timer();
     check(S.lastTick===end && el.paper.scrollLeft>2000,'repeat was interrupted');
     S.repeatAll=false;scheduleReturnToStart();
     el.paper.dispatchEvent(new WheelEvent('wheel',{deltaX:-300,cancelable:true}));
     const held=el.paper.scrollLeft;
     testHz.drawCursor(0);
     check(!timer && held>1000 && held===el.paper.scrollLeft,'manual scroll should cancel reset');
   }finally{window.setTimeout=timeout;window.clearTimeout=clear;S.repeatAll=false;}
 });
 await p.close();
 console.log('PASS 104 played bars without 10 empty bars, page to horizontal, drum last, 6-string spacing, timed return, repeat');
}
async function beatSteps(browser,hz) {
 const p=await fixture(browser,root+'/viewer.html',true,hz,false,true);
 try {
  const result=await p.evaluate(()=>{
   const {S,el,ENS,CLK,drawCursor,cursorFast,resetCursorBeat,beatX,curSnap}=testHz;
   const check=(ok,msg)=>{if(!ok)throw Error(msg)};
   let time=5000;
   const original=performance.now;
   performance.now=()=>time;
   try {
    S.playing=true; S.hzManual=true; S.sound='midi';
    el.app.classList.add('hl-green'); el.app.classList.remove('hl-yellow','hl-none');
    const x=()=>Number(el.clip.querySelector('.curbeat').dataset.x);
    const color=()=>el.app.classList.contains('ens-red')?'R':el.app.classList.contains('ens-grn')?'G':'W';
    for (const ensemble of [false,true]) {
     ENS.on=CLK.silent=ensemble;
     resetCursorBeat();
     const positions=[];
     for(let b=0;b<8;b++){
      const tick=b*960;
      time+=500; drawCursor(tick);
      const start=x(),c=b%4===0?'R':'G';
      positions.push(start);
      check(color()===c,'color at '+tick);
      const bar=el.clip.querySelector('.curbar'),line=el.clip.querySelector('.curbeat');
      el.app.classList.add('hl-short');
      const fill=getComputedStyle(bar);
      check(+fill.opacity===(c==='R'?.24:.22),'one pulse opacity');
      check(fill.maskImage.includes('linear-gradient') && !el.clip.querySelector('.vocal-pulse'),'one shared fill');
      check([...bar.children].every(n=>getComputedStyle(n).display==='none'),'no double tint');
      if(S.hz){
       el.paper.scrollTop=b%2?0:150;
       el.paper.dispatchEvent(new Event('scroll'));
       const {band,staff,top}=S.hzPin;
       const y=band.offsetTop-top+staff.y;
       const mask=document.getElementById('ovl')._strips;
       check(mask.includes('transparent '+y+'px,') && mask.includes('transparent '+(y+staff.h)+'px'),'fixed staff extent');
       check(getComputedStyle(line).maskImage.includes('linear-gradient'),'same cursor mask');
      }
      check(el.clip.querySelector('.curbeat').style.transition==='none','transition');
      time+=40; cursorFast(tick+64);
      check(x()===start && color()===c,'early cutoff');
      time+=70; cursorFast(tick+176);
      check(color()==='W' && +fill.opacity===0,'all staves off together');
      for(const offset of [1,240,480,720,959]){
       cursorFast(tick+offset);
       check(x()===start && color()==='W','double flash or movement within beat '+tick);
      }
      if(b>0){cursorFast(tick-1);check(x()===start && color()==='W','boundary jitter');}
     }
     check(new Set(positions).size===8,'expected four steps per bar '+positions);
     cursorFast(0);check(color()==='R','repeat downbeat');
     resetCursorBeat();check(color()==='W','stop');
    }
    S.playing=false;
    check(curSnap(479)===479,'paused seek');
    check(beatX([],{x:0,w:408},1920,3840)===204,'rest bar');
    return 'four steps, RGGG, jitter, loop, rest and pause';
   } finally {performance.now=original; ENS.on=CLK.silent=S.playing=false;}
  });
  console.log('PASS',hz?'horizontal':'page',result);
 }finally{await p.close()}
}
async function pinnedNumbers(browser,canvas) {
 const p=await fixture(browser,root+'/viewer.html',true,true,canvas,true);
 try{
  await p.setViewportSize({width:844,height:390});
  await p.waitForFunction(()=>testHz.S.layoutReady && testHz.S.hzPin && testHz.el.paper.scrollHeight>testHz.el.paper.clientHeight);
  await p.waitForTimeout(800);
  const out=await p.evaluate(async()=>{
   const {S,el}=testHz, sy=S.systems[0],paper=el.paper;
   const bar=sy.barBounds[4],span=document.querySelector('#scoreHeaders [data-bar="'+(bar.index+1)+'"] span');
   const wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const sample=()=>{
    const r=span.getBoundingClientRect(),b=S.hzPin.band.getBoundingClientRect();
    return [r.top,r.left+r.width/2,b.top,el.at.getBoundingClientRect().left+bar.x,paper.scrollTop];
   };
   paper.scrollLeft=bar.x-200;paper.scrollTop=0;await wait();
   const a=sample();paper.scrollTop=paper.scrollHeight;await wait();
   const b=sample();paper.scrollLeft+=105;await wait();
   const c=sample();paper.scrollTop=0;await wait();
   return [a,b,c,sample()];
  });
  const [a,b,c]=out;
  assert(b[4]>40 && a[1]-c[1]>60,JSON.stringify(out));
  for(const r of out)assert(Math.abs(r[0]-a[0])<1 && r[0]>=r[2] && Math.abs(r[1]-r[3])<1,JSON.stringify(out));
  console.log('PASS pinned numbers',canvas?'canvas':'SVG',JSON.stringify(out));
 }finally{await p.close()}
}
async function phoneGlide(browser,canvas) {
 const p=await fixture(browser,root+'/viewer.html',true,true,canvas,!canvas);
 try {
  const size=()=>p.evaluate(()=>{
    const {S,el}=testHz, note=[...el.at.querySelectorAll('g.at text')].find(t=>/[\uE0A0-\uE0AF]/.test(t.textContent));
    return note ? parseFloat(getComputedStyle(note).fontSize)/S.systems[0].staffs[0].h : null;
  });
  const portrait=await size();
  await p.setViewportSize({width:844,height:390});
  // 가로 한 줄은 세로와 같은 크기다. 위아래로 넘치는 상황은 크기를 170%로 키워 만든다.
  await p.evaluate(()=>{const z=testHz.el.rngZoom;z.value='170';z.dispatchEvent(new Event('change'))});
  await p.evaluate(()=>testHz.el.app.classList.add('immersive','is-playing'));
  await p.waitForFunction(()=>testHz.S.layoutReady && testHz.S.hzPin && testHz.S.systems[0].staffs[0].h>50 && testHz.S.hzPin.band.querySelector('use,canvas'));
  await p.waitForTimeout(650);
  if(!canvas){
   // Some mobile browsers resolve the pinned SVG without its original .at-surface ancestors.
   const glyphs=await p.evaluate(()=>{
     const {S,el}=testHz;
     const use=S.hzPin.band.querySelector('use');
     const src=document.getElementById(use.getAttribute('href').slice(1));
     const notes=[...src.querySelectorAll('g.at text')];
     const top=S.systems[0].y+S.systems[0].staffs.at(-1).y;
     const below=t=>t.getBoundingClientRect().top-el.at.getBoundingClientRect().top>top-65;
     const head=notes.find(t=>t.textContent==='\uE0A4' && !below(t));
     const drum=notes.find(t=>t.textContent==='\uE0A4' && below(t));
     const rest=notes.find(t=>/[\uE4E3-\uE4EF]/.test(t.textContent) && !below(t));
     const host=document.createElementNS('http://www.w3.org/2000/svg','svg');
     host.style.cssText='position:absolute;visibility:hidden;font:13px sans-serif';
     document.body.append(host);
     try{
       const style=t=>{const s=getComputedStyle(t);return [s.fontFamily,s.fontSize,t.style.transform]};
       const copy=t=>{const g=t.parentElement.cloneNode(true);host.append(g);return style(g.querySelector('text'))};
       return {vocal:copy(head),drum:style(drum),rest:copy(rest),original:style(rest)};
     }finally{host.remove()}
   });
   assert.match(glyphs.drum[0],/alphaTab/i);
   assert.deepEqual(glyphs.vocal,glyphs.drum);
   assert.deepEqual(glyphs.rest,glyphs.original);
   console.log('PASS isolated full-screen vocal head matches drum, rests retain music font',glyphs.vocal);
   const landscape=await size();
   assert(portrait>0 && Math.abs(portrait-landscape)<.01,JSON.stringify({portrait,landscape}));
  }
  const result=await p.evaluate(async()=>{
   const {S,el,CLK,BK,frame,finish}=testHz;
   const check=(ok,msg)=>{if(!ok)throw Error(msg)};
   const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
   const left=()=>el.clip.getBoundingClientRect().left;
   const cursor=()=>el.clip.querySelector('.curbeat').getBoundingClientRect().left;
   const pump=now=>{BK.wall=now;frame(12000+(now-start)*1.6,now)};
   S.hzManual=false;S.playing=true;S.endTick=76800;document.body.classList.add('gpv-playing');
   for(let i=0;i<5;i++)await next();
   const start=await next();
   S.hzAudio={rate:1.6};
   pump(start);
   check(S.hzView.glide?.sheet,'missing sheet animation');
   const line=el.clip.querySelector('.curbeat');
   line.style.setProperty('display','block','important');
   const a=left(),t=cursor();
   check(t>0 && t<el.paper.clientWidth,'cursor hidden '+t);
   // 악보만 계속 흐르고 박자 선은 같은 악보 좌표에 머문다.
   check(!line.getAnimations().length,'cursor must not glide');
   await new Promise(resolve=>setTimeout(resolve,155));
   let now=await next(),prev=left(),moved=a-prev;
   check(moved>4 && Math.abs(cursor()-t+moved)<2,'stalled sheet or cursor '+JSON.stringify({a,prev,t,x:cursor(),h:S.hzManual,scroll:el.paper.scrollLeft,goal:S.hzView?.goal,style:getComputedStyle(el.clip).transform}));
   const band=S.hzPin.band, rect=n=>n.getBoundingClientRect();
   const y=rect(band).top, scoreTop=rect(el.at).top;
   el.paper.scrollTop=el.paper.scrollHeight;
   await next();now=await next();
   check(el.paper.scrollTop>100 && rect(el.at).top<scoreTop-100 && Math.abs(rect(band).top-y)<2,'pin vocal');
   check(!S.hzManual && rect(band).bottom<rect(el.paper).bottom-60,'vertical scroll blocked playback or lower tracks');
   let back=0,plans=new Set(),worst=0;
   while(now-start<1650){
     pump(now);
     const x=left(),g=S.hzView.glide;
     plans.add(g.sheet);
     check(Math.abs(rect(band).left-x)<1 && Math.abs(rect(band).top-y)<2,'vocal drift');
     if(x>prev+.15)back++;
     worst=Math.max(worst,Math.abs(x-el.paper.getBoundingClientRect().left-el.clip.offsetLeft+S.hzView.goal));
     prev=x; now=await next();
   }
   check(!back && plans.size===1 && worst<3,'animation handoff '+JSON.stringify({back,n:plans.size,worst}));
   CLK.active=CLK.silent=true;
   S.hzAudio=null;
   frame(32000,now);
   check(S.hzView.glide?.sheet && !line.getAnimations().length && left()<prev-200,'silent clock seek');
   const hold=left();
   el.paper.dispatchEvent(new WheelEvent('wheel',{deltaX:45,cancelable:true}));
   await next();frame(34000,performance.now());
   check(!el.clip.getAnimations().length && !el.clip.querySelector('.curbeat').getAnimations().length && Math.abs(left()-hold+90)<3,'manual hold');
   S.hzManual=false;
   frame(32000,await next());
   const before=left();S.playing=false;finish();
   check(!el.clip.getAnimations().length && Math.abs(left()-before)<2,'stop at visible position');
   return {moved,back,plans:plans.size,worst};
  });
  console.log('PASS phone',canvas?'canvas':'SVG','independent motion, handoff, seek, manual hold, stop',JSON.stringify(result));
 }finally{await p.close()}
}
(async()=>{const b=await chromium.launch();try{
 if(process.env.NUMBERS_ONLY){await pinnedNumbers(b,false);await pinnedNumbers(b,true);return;}
 if(!base){await beatSteps(b,true);await beatSteps(b,false);}
 if(process.env.BEAT_ONLY)return;
 if(!base){await phoneGlide(b,false);await phoneGlide(b,true);}
 if(!base)await lastBars(b);
 for(const mode of [[true,true,false],[false,false,false],[true,true,true],[false,true,false]]){
   const before=base&&await run(b,base,...mode);
   const after=await run(b,root+'/viewer.html',...mode);
   if(before){
     const diff=after.staffGap-before.staffGap;
     assert(diff>2);
     if(!after.canvas){
       assert(after.solfa>before.solfa);
       assert(Math.abs(after.solfa-before.solfa-after.lyric+before.lyric)<.15);
       assert(Math.abs(after.solfa-before.solfa-after.sharp+before.sharp)<.15);
     }
     if(before.reads&&after.reads)assert(after.reads<before.reads*.1 && after.writes<before.writes*.1 && after.rms<before.rms);
   }
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
