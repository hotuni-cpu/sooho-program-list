const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(browser);
 const svg=await p.evaluate(()=>{
 const {AT,S,graceStyle}=viewerTest;
 viewerTest.protoProbe();
 const st=S.api.settings,imp=new AT.importer.AlphaTexImporter();
 imp.initFromString('\\track "보컬"\n\\staff {score}\n:4 3.3 -.3 r 5.2 | :4 3.3{tu 3} 5.3{tu 3} 7.3{tu 3} 3.3 5.3',st);
 const sc=imp.readScore(),t=sc.tracks[0],bs=t.staves[0].bars.flatMap(b=>b.voices[0].beats);
 bs.slice(0,-1).forEach(b=>b.dynamics=AT.model.DynamicValue.PPP);
 graceStyle(sc);
 st.core.engine='svg';st.display.staveProfile=AT.StaveProfile.Score;
 const r=new AT.rendering.ScoreRenderer(st);r.width=800;
 let svg='';r.partialRenderFinished.on(e=>svg+=e.renderResult);r.renderScore(sc,[0]);
 return svg;
 });
 const assert=require('node:assert/strict');
 assert.match(svg, /<path d="[^"]* C[^"]*" stroke="#9E9E9E"/);
 assert.match(svg, /<path d="[^"]* L[^"]*" stroke="#9E9E9E"/);
 for(const glyph of [58597,59523,57508]) assert.ok(svg.split('<text ').some(t=>t.split('<\/text>')[0].includes('&#'+glyph+';') && t.split('>')[0].includes('fill="#9E9E9E"')));
 assert.match(svg, /<rect [^>]+fill="#252A2E"/);
 assert.match(svg, /<rect [^>]+fill="#000000"/);
 console.log('gray tie, rest, tuplet, note and dark staff PASS');
 }finally{await browser.close()}
})();
