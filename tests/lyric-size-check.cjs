const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const canvas of [false,true]){
   const p=await viewerPage(browser,canvas);
   await p.evaluate(()=>{
    const {AT,S,openFiles}=viewerTest;
    localStorage.setItem('gpv.lyricOn','1');
    window.drawn={};
    const proto=CanvasRenderingContext2D.prototype,fill=proto.fillText;
    proto.fillText=function(t,x,y,...a){
     if(/^[은마음에]$/.test(t))window.drawn[t]={size:this.font.match(/[\d.]+px/)?.[0],x,w:this.measureText(t).width};
     return fill.call(this,t,x,y,...a);
    };
    const pattern=':4 0.1 :32 0.1 0.1 :8 0.1 :16 r :2 r';
    const sc=AT.importer.ScoreLoader.loadAlphaTex('. \\track "기타" \\staff {tabs} '+Array(8).fill(pattern).join(' | '),S.api.settings);
    sc.tracks[0].staves[0].bars[1].voices[0].beats.slice(0,4).forEach((b,i)=>b.lyrics=['은마음에'[i]]);
    window.old=S.score;
    openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],'spacing.gp')]);
   });
   await p.waitForFunction(()=>viewerTest.S.score!==old&&viewerTest.S.layoutReady,null,{timeout:8000});
   await p.waitForTimeout(850);
   const result=await p.evaluate(canvas=>{
    if(canvas)return window.drawn;
    return Object.fromEntries([...document.querySelectorAll('.at-surface text[data-ly]')].filter(t=>/^[은마음에]$/.test(t.textContent)).map(t=>{
     const r=t.getBoundingClientRect();return [t.textContent,{size:getComputedStyle(t).fontSize,x:r.left+r.width/2,w:r.width}];
    }));
   },canvas);
   console.log(canvas?'canvas':'svg',result);
   assert.equal(Object.keys(result).length,4);
   assert.equal(new Set(Object.values(result).map(v=>v.size)).size,1);
   assert(result.음.x-result.마.x>=(result.음.w+result.마.w)/2-0.5);
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
