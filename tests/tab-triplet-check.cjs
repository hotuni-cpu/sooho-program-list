// Offline AlphaTab rendering: both SVG and Canvas, before/after the shared TAB triplet hook.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),root=path.resolve(__dirname,'..');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await page.routeWebSocket('**/*',w=>w.close());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.pathname==='/test')return r.fulfill({body:'<!doctype html><div id="score" style="width:900px"></div><script src="/alphaTab.min.js"></script><script src="/drum-score.js"></script>',contentType:'text/html'});
   if(u.pathname==='/alphaTab.min.js')return r.fulfill({path:dist+'/alphaTab.min.js'});
   if(u.pathname==='/drum-score.js')return r.fulfill({path:root+'/drum-score.js'});
   if(/Bravura\.(woff2?|otf|eot)$/.test(u.pathname))return r.fulfill({path:dist+'/font/'+path.basename(u.pathname)});
   return r.abort();
  });
  await page.goto('https://test.invalid/test');
  await page.waitForFunction(()=>window.alphaTab&&window.SoohoDrums);
  const results=await page.evaluate(async()=>{
   const A=alphaTab,T=A.model.MusicFontSymbol.Tuplet3, f=A.Environment.defaultRenderers.find(f=>f.staffId==='tab');
   await document.fonts.ready;
   const settings=new A.Settings();settings.display.resources.smuflFontFamilyName='Bravura';
   const tex='\\track "Guitar" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 :4 7.3 :16 7.3{tu 3} 8.3{tu 3} 7.3{tu 3} :8 8.2 :4 r r';
   const render=async(engine,enabled)=>{
    settings.core.useWorkers=false;settings.core.enableLazyLoading=false;settings.core.engine=engine;settings.core.fontDirectory='/font/';
    settings.display.staveProfile=A.StaveProfile.Tab;settings.notation.rhythmMode=A.TabRhythmMode.ShowWithBars;
    settings.player.playerMode=A.PlayerMode.Disabled;
    const score=A.importer.ScoreLoader.loadAlphaTex(tex,settings);
    const notes=score.tracks[0].staves[0].bars[0].voices[0].beats.filter(b=>b.tupletNumerator===3);
    if(notes.length!==3)throw Error('fixture triplets not parsed: '+notes.length);
    const old=f.create, traces=[],stems=[];
    f.create=function(){
     const r=old.apply(this,arguments),p=r.paintTuplets,stem=r.paintBeamingStem;
     r.paintBeamingStem=function(beat,cy,x,top,bottom,c){
      const rect=c.fillRect,own=Object.hasOwn(c,'fillRect');
      c.fillRect=function(rx,ry,w,h){if(h>2)stems.push({x:rx,w,h,triplet:beat.tupletNumerator===3,scale:(c.settings.display.scale||1)*(A.Environment.highDpiFactor||1)});return rect.apply(this,arguments);};
      try{return stem.apply(this,arguments);}finally{if(own)c.fillRect=rect;else delete c.fillRect;}
     };
     r.paintTuplets=function(cx,cy,c){
      const starts=[],glyphs=[], paths=[],widths=[],saved={};
      for(const name of ['moveTo','lineTo','fillMusicFontSymbols','stroke']){
       const fn=c[name];saved[name]={fn,own:Object.hasOwn(c,name)};
       c[name]=function(...args){
        if(name==='stroke')widths.push(this.lineWidth);else if(name==='fillMusicFontSymbols'){
         if(args[3]?.length===1&&args[3][0]===T)glyphs.push({x:args[0],y:args[1],scale:args[2]});
        }else paths.push([name,...args]);
        return fn.apply(this,args);
       };
      }
      try{
       for(const b of notes)if(b.voice.bar===this.bar)starts.push(cx+this.x+this.getBeatX(b,3));
       return p.apply(this,arguments);
      }finally{
       for(const [k,v]of Object.entries(saved)){if(v.own)c[k]=v.fn;else delete c[k];}
       if(glyphs.length)traces.push({starts,glyphs,paths,widths});
      }
     };return r;
    };
    const renderer=new A.rendering.ScoreRenderer(settings);renderer.width=900;
    const errs=[];renderer.error.on(e=>errs.push(e.stack||e.message||String(e)));try{renderer.renderScore(score,[0]);if(errs.length)throw Error(errs.join("; "));}finally{renderer.destroy();f.create=old;}
    return {engine,enabled,trace:traces.at(-1),stems,dur:notes.map(b=>[b.duration,b.tupletNumerator,b.tupletDenominator])};
   };
   const old=[];for(const engine of ['svg','html5'])old.push(await render(engine,false));
   SoohoDrums.installTabTuplets(A);SoohoDrums.installTabTuplets(A);
   const fixed=[];for(const engine of ['svg','html5'])fixed.push(await render(engine,true));
   return {old,fixed};
  });
  for(let i=0;i<2;i++){
   const a=results.old[i],b=results.fixed[i];
   assert(a.trace&&b.trace,JSON.stringify(results));
   const old=a.trace,now=b.trace;
   assert.equal(old.glyphs[0].scale,1);
   assert.equal(now.glyphs[0].scale,.7);
   assert(old.widths.length&&old.widths.length===now.widths.length);
   assert(now.widths.every((w,i)=>Math.abs(w/old.widths[i]-.65)<.001),JSON.stringify([old.widths,now.widths]));
   console.log(a.engine,'bracket widths',old.widths,now.widths);
   assert.deepEqual(b.dur,a.dur);
   assert.deepEqual(now.starts,old.starts);
   const oldRange=[Math.min(...old.paths.map(p=>p[1])),Math.max(...old.paths.map(p=>p[1]))];
   const range=[Math.min(...now.paths.map(p=>p[1])),Math.max(...now.paths.map(p=>p[1]))];
   assert(oldRange[0]<old.starts[0]&&oldRange[1]>old.starts[2],JSON.stringify(old));
   assert(Math.abs(range[0]-now.starts[0])<=.6&&Math.abs(range[1]-now.starts[2])<=.6,JSON.stringify(now));
   assert(b.stems.some(x=>x.triplet)&&b.stems.some(x=>!x.triplet),JSON.stringify(b.stems));
   assert(b.stems.every(x=>Math.abs(x.x*x.scale-Math.round(x.x*x.scale))<1e-6&&Math.abs(x.w*x.scale-Math.round(x.w*x.scale))<1e-6));
   assert.equal(new Set(b.stems.map(x=>x.w)).size,1);
   console.log(a.engine,'original',oldRange,'new',range,'stems',now.starts,'symbol scale',now.glyphs[0].scale,'stem width',b.stems[0].w);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS SVG and Canvas triplet label 70%, bracket endpoints meet stems, equal pixel-aligned stem widths, unchanged notes and timing');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
