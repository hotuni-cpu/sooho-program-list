const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(browser);
 const svg=await p.evaluate(()=>{
 const {AT,S,graceStyle}=viewerTest;
 viewerTest.protoProbe();
 const st=S.api.settings,imp=new AT.importer.AlphaTexImporter();
 imp.initFromString('\\track "기타"\\staff {tabs} :1 (1.1 2.2 3.3 1.4 2.5 3.6) | (-.1 -.2 -.3 -.4 -.5 -.6)',st);
 const sc=imp.readScore();
 st.core.engine='svg';st.display.staveProfile=AT.StaveProfile.Tab;
 const r=new AT.rendering.ScoreRenderer(st);r.width=800;
 let svg='';r.partialRenderFinished.on(e=>svg+=e.renderResult);r.renderScore(sc,[0]);
 return svg;
 });
 const assert=require('node:assert/strict');
 const ink=await p.evaluate(svg=>{
   const wrapper=document.createElement('div');wrapper.innerHTML=svg;
   document.getElementById('at').appendChild(wrapper);
   const styles=[...wrapper.querySelectorAll('path.tab-tie')].map(el=>{
     const css=getComputedStyle(el);return [css.strokeWidth,css.shapeRendering];
   });
   wrapper.remove();return styles;
 },svg);
 assert.deepEqual(ink,Array(6).fill(['1px','geometricprecision']));
 const curves=svg.match(/<path [^>]*d="[^"]* C[^"]*"[^>]*>/g)||[];
 assert.equal(curves.length,6);
 for(const [idx,c] of curves.entries()){
   assert.equal(c.split(' C').length,2);
   assert(c.includes('fill: none')&&!c.includes('stroke-width="0.85"'));
   const [,y,,cy]=c.match(/[0-9.]+/g).map(Number);assert(Math.abs(cy-y)<4);
   const line=111.015-idx*11.52;
   assert(y-line>3&&cy-line<8,'tie stays clear of both adjacent strings');
 }
 const size=await p.evaluate(()=>{
   const {AT,S}=viewerTest, cv=AT.Environment.getRenderEngineFactory('html5').createCanvas();
   cv.settings=S.api.settings;
   const old=AT.Environment.highDpiFactor;
   cv.beginRender(400,200);
   const el=cv.endRender();
   return [el.width,el.height,el.style.width,el.getContext('2d').lineJoin,old===AT.Environment.highDpiFactor];
 });
 assert.deepEqual(size,[800,400,'400px','round',true]);
 console.log('single thin tab curves PASS');
 }finally{await browser.close()}
})();
