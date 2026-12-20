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
    window.testHz={S,el,AT,seekTick,scheduleReturnToStart,cancelReturnToStart,viewIdx,BK,BT,CLK,ENS,entries,loadScore,clockTick,btFollow,bkNote,bkFrame,hzFlow,hzApply,drawCursor,cursorFast,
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
 await page.addInitScript(({phone,hz,canvas})=>{Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':hz?'1':'0','gpv.lite':'0','gpv.canvas':canvas?'1':'0','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':phone?'phone':'pc','sooho.shKey':'fixture','sooho.solfa':'1','gpv.lyricOn':'1'})},{phone,hz,canvas});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.testHz?.S.api,{},{timeout:6000});
 await page.evaluate(drums=>{
   const {S,AT,loadScore,el}=testHz;
   window.ledgers=[];window.verticals=[];
   const proto=Object.getPrototypeOf(AT.Environment.getRenderEngineFactory(S.api.settings.core.engine).createCanvas());
   const fill=proto.fillRect;
   proto.fillRect=function(x,y,w,h){
     if(Math.abs(w-1.44)<.001 && h>=35)verticals.push([x,y,h]);
     if(w>12 && w<28 && h>1.39 && h<3)ledgers.push([this.color.rgba,w,h]);
     return fill.apply(this,arguments);
   };
   window.drumMarks=[];
   const ink=SoohoDrums.inkStaffLines;
   SoohoDrums.inkStaffLines=(r,...args)=>{
     ink(r,...args);
     if(!r.bar?.staff?.isPercussion)return;
     const paint=r.paintContent;
     r.paintContent=function(cx,cy,c){
       const symbol=c.fillMusicFontSymbol,ring=c.strokeCircle,mid=cx+this.x+this.width/2;
       const F=AT.model.MusicFontSymbol,metrics=this.smuflMetrics;
       c.strokeCircle=function(x,y,rad){
         if(this.color.rgba==='#000000')drumMarks.push(['half',rad,cy+r.y+r.getScoreY(0)-y]);
         if(this.color.rgba==='#00756D')drumMarks.push(['open',rad,cy+r.y+r.getScoreY(0)-y]);
         return ring.apply(this,arguments);
       };
       const move=c.moveTo;
       c.moveTo=function(x,y){
         if(this.color.rgba==='#00756D')drumMarks.push(['close',x,y]);
         return move.apply(this,arguments);
       };
       c.fillMusicFontSymbol=function(x,y,scale,sym){
         if(sym===F.RestWhole)drumMarks.push(['whole',this.color.rgba,x+metrics.glyphWidths.get(sym)*scale/2-mid]);
         return symbol.apply(this,arguments);
       };
       try{return paint.apply(this,arguments);}
       finally{c.moveTo=move;c.fillMusicFontSymbol=symbol;c.strokeCircle=ring;}
     };
   };
   window.beamChecks=[];const lower=SoohoDrums.lowerRests;
   SoohoDrums.lowerRests=(r,bar)=>{
     const old=r.initializeBeamDrawingInfo;
     if(!old)return lower(r,bar);
     let raw; r.initializeBeamDrawingInfo=function(h,d){const i=old.apply(this,arguments);raw=[i.startY,i.endY];return i};
     const z=lower(r,bar),fn=z.initializeBeamDrawingInfo;
     z.initializeBeamDrawingInfo=function(h,d){const i=fn.apply(this,arguments);if(h.beats.length>1)beamChecks.push({drum:bar.staff.isPercussion,raw,now:[i.startY,i.endY],dir:d});return i};return z;
   };
   const bars=Array(20).fill(drums?':8 a5 f#4 b4 g4 :4 r :4 e4':':8 d5 f#4 b4 g4 d5 f4 d5 e4').join(' | ');
   const tab=Array(20).fill(':8 1.3 2.3 1.3 0.3 2.2 1.2 2.3 2.2').join(' | ');
   const tex=['\\tempo 100 .','\\track "Vocal"','\\staff {score} \\tuning piano \\instrument 53',bars,...['Bass','Electric 1','Electric 2'].map(n=>'\\track "'+n+'"\n\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2\n'+tab)].join('\n')+(drums?' \\track "드럼" \\staff {score} \\instrument percussion '+Array(20).fill(':8 49 92 38 46 36 42 38 51').fill('r.1',1,2).join(' | '):'');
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
(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const canvas of [false,true]){
   const p=await fixture(b,path.join(root,'viewer.html'),false,true,canvas,true);
   const gaps=await p.evaluate(()=>{
     const gaps=[];
     for(let i=1;i<verticals.length;i++){
       const [x,y,h]=verticals[i], [x0,y0,h0]=verticals[i-1];
       if(y===y0 && h===h0 && x>x0 && x-x0<8)gaps.push(+(x-x0-1.44).toFixed(2));
     }
     return [...new Set(gaps)];
   });
   console.log({canvas,gaps});
   assert.deepEqual(gaps,[2.88],'double bar inner spacing, unchanged line thickness');
   const marks=await p.evaluate(()=>drumMarks);
   const circles=marks.filter(m=>m[0]==='open'),rests=marks.filter(m=>m[0]==='whole');
   console.log({canvas,circles:circles.length,rests:rests.slice(0,2)});
   assert(circles.length>0 && circles.every(([,rad,d])=>rad>2 && d>30),'open hats above beams');
   const halves=marks.filter(m=>m[0]==='half'),pluses=marks.filter(m=>m[0]==='close');
   assert(halves.length===circles.length && halves.every(([,rad,d])=>rad>4&&d>0&&d<9),'circle around half-open X');
   assert.equal(pluses.length,2*circles.length,'one two-stroke plus when closing');
   assert(rests.length>0 && rests.every(([,color,dx])=>color==='#000000' && Math.abs(dx)<.1),'centered black whole rest');
   const lines=await p.evaluate(()=>ledgers);
   console.log({canvas,lines:lines.length,styles:[...new Set(lines.map(JSON.stringify))].slice(0,5)});
   assert(lines.some(([color,,h])=>color==='#000000' && Math.abs(h-1.44*1.35)<.001),'crash ledger');
   assert(lines.some(([color,,h])=>color==='#5C5C5C' && Math.abs(h-1.44)<.001),'vocal ledger unchanged');
   const checks=await p.evaluate(()=>beamChecks);
   const drum=checks.filter(q=>q.drum);
   console.log({canvas,groups:drum.length,sloped:drum.filter(q=>Math.abs(q.raw[0]-q.raw[1])>0.01).length,flat:drum.filter(q=>q.now[0]===q.now[1]).length});
   assert(drum.every(q=>q.dir===0),'single-voice drum beams point up');
   assert(drum.length>0);assert(drum.some(q=>Math.abs(q.raw[0]-q.raw[1])>0.01));assert(drum.every(q=>q.now[0]===q.now[1]));
   assert(checks.filter(q=>!q.drum).every(q=>q.raw[0]===q.now[0]&&q.raw[1]===q.now[1]));
   await p.close();
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
