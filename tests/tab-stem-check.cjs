// Offline Playwright + @coderline/alphatab 1.8.4. Optional first argument is a baseline viewer.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
const base=process.argv[2], root=path.resolve(__dirname,'..');
async function fixture(browser,file,phone,hz,canvas,down){
 const page=await browser.newPage({viewport:{width:phone?390:1220,height:844},isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1,serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.warn(e.stack?.slice(0,350))});
 if(process.env.DEBUG_HZ)page.on('console',e=>{if(!e.text().includes('404'))console.log(e.text().slice(0,200))});
 const html=fs.readFileSync(file,'utf8').replace("    createApi();",`    window.marks=[];
    for(const type of ['svg','html5']){
      const proto=Object.getPrototypeOf(AT.Environment.getRenderEngineFactory(type).createCanvas());
      const text=proto.fillText,rect=proto.fillRect;
      proto.fillText=function(t,x,y){
        if(/^(11|15|14|1)$/.test(t)&&String(this.font?.families).includes('GpvTab')){
          const adjust=t.length===2 ? this.font.size*.96*.1 : 0;
          marks.push({t,x:x+adjust,y,size:this.font.size,align:this.textAlign,type});
        }
        return text.apply(this,arguments);
      };
      proto.fillRect=function(x,y,w,h){
        if(w>0&&w<2&&h>4)marks.push({x:x+w/2,y,h,type});
        return rect.apply(this,arguments);
      };
    }
    createApi();
    window.testHz={S,AT,loadScore,el};`)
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
 await page.evaluate(down=>{
   const {S,AT,loadScore,el}=testHz;marks.length=0;
   const bars=Array(8).fill(':8 d5 f#4 b4 g4 d5 f4 d5 e4').join(' | ');
   const tab=Array(8).fill(down?':16 11.6 11.6 11.6 (11.5 1.1) 11.5 15.5 11.4 15.4 :4 14.4 r':':16 11.1 11.1 11.1 (11.2 1.6) 11.2 15.2 11.3 15.3 :4 14.3 r').join(' | ');
   const tex=['\\tempo 100 .','\\track "Vocal"','\\staff {score} \\tuning piano \\instrument 53',bars,...['Bass','Electric 1','Electric 2'].map(n=>'\\track "'+n+'"\n\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2\n'+tab)].join('\n');
   const score=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   for(const b of score.tracks[0].staves[0].bars) b.voices[0].beats.forEach((beat,i)=>{beat.preferredBeamDirection=1;beat.lyrics=['가나다라마바사아'[i]]});
   el.selProfile.value='tab';loadScore(score,'fixture.gp',false);
   Object.defineProperty(S.api,'tickCache',{configurable:true,value:{masterBars:score.masterBars.map((masterBar,i)=>({masterBar,start:i*3840,end:i*3840+3840}))}});
 },down);
 await page.waitForFunction(()=>testHz.S.layoutReady,null,{timeout:8000});
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(900);
 await page.waitForFunction(()=>testHz.S.layoutReady);
 assert.deepEqual(errors,[]);
 return page;
}


(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const [phone,hz,canvas,down] of [[false,true,false,false],[false,true,true,false],[true,true,false,false],[true,true,true,false],[false,false,false,true],[false,false,true,true]]){
   const p=await fixture(b,path.resolve(base||path.join(root,'viewer.html')),phone,hz,canvas,down);
   const a=await p.evaluate(()=>({type:testHz.S.api.settings.core.engine,marks}));
   const points=a.marks.filter(q=>q.type===a.type),stems=points.filter(q=>q.h);
   const frets=points.filter(q=>q.t);
   const matches=frets.filter(q=>q.align===1).map(q=>{
     const distances=stems.filter(r=>Math.abs(r.x-q.x)<.02).map(r=>down?r.y-q.y:q.y-r.y-r.h).filter(d=>d>0);
     return {t:q.t,gap:Math.min(...distances)-.42*q.size};
   });
   const gaps=matches.filter(q=>q.t==='11' && q.gap<5).map(q=>q.gap);
   console.log({phone,hz,canvas,down,engine:a.type,count:frets.length,centered:matches.filter(m=>isFinite(m.gap)).length,outer:gaps.length,min:Math.min(...gaps)});
   assert(frets.length>=9 && ['1','11','14','15'].every(n=>frets.some(q=>q.t===n)));
   assert.equal(matches.length,frets.length);
   assert(matches.every(q=>Number.isFinite(q.gap)));
   assert(gaps.length>=3 && Math.min(...gaps)>=1.7);
   await p.close();
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
