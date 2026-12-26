const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const canvas of [false,true]){
   const p=await viewerPage(browser,canvas);
   await p.evaluate(()=>{
    const {AT,S,openFiles}=viewerTest;
    localStorage.setItem('gpv.hzAll','1');
    localStorage.setItem('gpv.staves','scoretab');
    window.trace={rests:[],ties:[],linked:[],flats:[]};
    for(const f of AT.Environment.defaultRenderers){
     if(!['tab','score'].includes(f.staffId))continue;
     const create=f.create;
     f.create=function(renderer,bar){
      const r=create.call(this,renderer,bar),paint=r.paintContent;
      r.paintContent=function(cx,cy,c){
       const fill=c.fillMusicFontSymbol,curve=c.bezierCurveTo;
       if(bar.index===10)trace.linked.push([f.staffId,this.isLinkedToPrevious]);
       c.fillMusicFontSymbol=function(x,y,k,sym,ctr){
        if(sym===0xe260)trace.flats.push(k);
        if(sym===0xe4e3 && bar.index===1)trace.rests.push([f.staffId,x+(ctr?0:r.smuflMetrics.glyphWidths.get(sym)*k/2)-cx-r.x-r.width/2]);
        return fill.apply(this,arguments);
       };
       c.bezierCurveTo=function(...args){if(bar.index===9)trace.ties.push([f.staffId,...args,c.color.r]);return curve.apply(this,args);};
       try{return paint.apply(this,arguments);}finally{c.fillMusicFontSymbol=fill;c.bezierCurveTo=curve;}
      };
      return r;
     };
    }
    const bars=Array(13).fill(':4 0.1 0.1 0.1 0.1');bars[1]=':1 r';bars[10]=':1 -.1';
    const sc=AT.importer.ScoreLoader.loadAlphaTex('. \\track "기타" \\staff {score tabs} '+bars.join(' | ')+' \\track "보컬" \\staff {score} '+bars.join(' | '),S.api.settings);
    sc.masterBars.forEach(m=>m.keySignature=-6);
    window.old=S.score;
    openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'rest.gp')]);
   });
   await p.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady,null,{timeout:8000});
   await p.waitForTimeout(850);
   const t=await p.evaluate(()=>trace);console.log(canvas?'canvas':'svg',t.rests,t.linked,t.ties.slice(0,2),t.flats.slice(0,6));
   assert(new Set(t.rests.map(r=>r[0])).size===2 && t.rests.every(([,dx])=>Math.abs(dx)<0.1));
   assert(t.linked.length && t.linked.every(([,v])=>v));
   assert(t.ties.length>=2 && t.ties[0][7]===0 && Math.abs(t.ties[0][2]-t.ties[1][2])>=1.9);
   assert(t.flats.length>=6 && t.flats.slice(0,6).every(k=>k===0.54));
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
