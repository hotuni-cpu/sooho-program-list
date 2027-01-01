/* Offline only: test a pixel-backed review candidate after a plain mute X.
 * node tests/bass-orphan-stem-review-evidence.cjs
 * Uses pinned production code and frozen X counterfactual in memory.
 * No engine changes, no automatic note/timing correction, no live service or learned truth.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const file=n=>fs.readFileSync(path.join(__dirname,n),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const prev=file('bass-v3-mute-gate-evidence.cjs');
assert.equal(blob(prev),'738c7c5f3d73cd48960e1fd09711fe55dc82f4f8');
const cut='(async()=>{\n const results=await vm.runInContext(';
assert.equal(prev.split(cut).length,2);
const ctx=Function('require','__dirname',prev.split(cut)[0]+'\nreturn ctx;')(require,__dirname);
const source=file('../tabscan.js');
vm.runInContext(source,ctx);ctx.plainTabScan=ctx.TabScan;
// Observe the actual fallback branch, including rests/graces/slides already excluded.
const a='const ns = prev.notes.filter(n => !n.dead && n.fret >= 0); if (!ns.length) return;';
assert.equal(source.split(a).length,2);
let traced=source.replace(a,`const ns = prev.notes.filter(n => !n.dead && n.fret >= 0); if (!ns.length) {
  root.__orphan.push({st:{...st},previous:{x:prev.x,notes:prev.notes.map(n=>({...n}))},top:s.top,G,lines:lines.length,
      edges:[s.x0,...(s.bars||[]),s.x1],headX,stemLen});return;
}`);
const barAnchor='const beats = settle(b.evs, barUnits);';
assert.equal(traced.split(barAnchor).length,2);
traced=traced.replace(barAnchor,'root.__candidateEvents.push(...structuredClone(b.evs)); '+barAnchor);
vm.runInContext(traced,ctx);
const {createCanvas}=require('@napi-rs/canvas');ctx.makeFixtureCanvas=createCanvas;
(async()=>{
const out=await vm.runInContext(`(async()=>{
 // Parameters fixed from the reproduced stage, not fitted to the new cases.
 // A normal-length stem, immediately after a plain X in the same bar, plus
 // a continuous dark shaft above the staff. No inference about string/fret/rest/tie.
 function eligible(o){
  const {st,previous:p,G,edges,headX}=o;
  return o.lines===4&&G===14&&st.dir===-1&&!st.half&&!st.inner&&!st.recovered&&
   st.x>=headX+G*.6&&edges.every(x=>Math.abs(x-st.x)>G*.6)&&
   !edges.some(x=>x>p.x&&x<st.x)&&p.notes.length===1&&p.notes[0].dead&&!p.notes[0].xSlide&&
   Number.isFinite(st.far)&&Number.isFinite(st.near)&&st.far<o.top-G*.7&&st.near<=o.top+G*.2;
 }
 function shaft(c,o){
  const {G,st}=o;
  // Exclude the horizontal beam/flag at the far end and the staff at the near end.
  const y0=Math.ceil(st.far+G*.35), y1=Math.floor(Math.min(st.near-G*.15,o.top-G*.35));
  const x0=Math.round(st.x)-2,x1=x0+4;
  if(y1-y0+1<G*.9||x0<0||x1>=c.width||y0<0||y1>=c.height)return {rows:0,coverage:0,run:0,accepted:false};
  const h=y1-y0+1,w=5,im=c.getContext('2d').getImageData(x0,y0,w,h).data;
  // One narrow shaft may lean by one pixel, but cannot jump to an adjacent glyph.
  let best={rows:h,coverage:0,run:0,accepted:false};
  for(let center=1;center<=3;center++){
   let count=0,longest=0,current=0;
   for(let y=0;y<h;y++){
    const dark=[center-1,center,center+1].some(x=>im[(y*w+x)*4]<180);
    if(dark){count++;current++;longest=Math.max(longest,current);}else current=0;
   }
   const coverage=count/h,run=longest/h,accepted=coverage>=.75&&run>=.65;
   if(coverage+run>best.coverage+best.run)best={rows:h,coverage,run,accepted};
  }
  return best;
 }
 function scan(m,c,opt={}){
  window.__orphan=[];window.__candidateEvents=[];
  const t=performance.now(),tab=TabScan.toTab([structuredClone(m)],opt),traceMs=performance.now()-t;
  const raw=structuredClone(window.__orphan),events=structuredClone(window.__candidateEvents),plain=plainTabScan.toTab([structuredClone(m)],opt);
  if(JSON.stringify(tab)!==JSON.stringify(plain))throw Error('instrumentation changed engine result');
  const t1=performance.now(),probes=raw.map(o=>({...o,geometry:eligible(o),pixel:eligible(o)?shaft(c,o):null}));
  return {tab,probes,events,traceMs,reviewMs:performance.now()-t1};
 }
 // Independent controlled model cases. Not OCR throughput or end-to-end accuracy.
 // Every case includes a newly drawn source and an independently specified expectation.
 // The absent digit in positive models represents a failed OCR stage; the pixel
 // test reads only the shaft, not the digit or case label.
 const cases=[
  {name:'missing-clear',expect:true,ink:'full',glyph:'7'},
  {name:'missing-faded',expect:true,ink:'full-faint',glyph:'12'},
  {name:'missing-lean',expect:true,ink:'lean',glyph:'4'},
  {name:'fragment-only',expect:false,ink:'fragment'},
  {name:'no-shaft',expect:false,ink:'empty'},
  {name:'broken-shaft',expect:false,ink:'broken'},
  {name:'known-note',expect:false,ink:'full',present:true,glyph:'7'},
  {name:'actual-rest',expect:false,ink:'empty',rest:true},
  {name:'actual-omitted-tie',expect:false,ink:'full',previous:'5',gap:true},
  {name:'pitched-tie-fallback',expect:false,ink:'full',previous:'5'},
  {name:'cross-bar',expect:false,ink:'full',cross:true},
  {name:'short-stem',expect:false,ink:'fragment',short:true},
  {name:'other-spacing',expect:false,ink:'full',spacing:16},
  {name:'six-line',expect:false,ink:'full',six:true},
  {name:'slide-out-x',expect:false,ink:'full',slide:true},
  // This is a deliberate indistinguishable counterexample: a long vertical
  // printing artifact at a plausible stem location, not a missing musical event.
  {name:'full-print-artifact',expect:false,ink:'full',ambiguous:true}
 ];
 window.ScoreV3=originalV3;
 function fixture(p){
  const G=p.spacing||14,top=112,bottom=top+(p.six?5:3)*G,W=470,H=250;
  const cv=makeFixtureCanvas(W,H),x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);
  x.fillStyle='#111';
  const lines=Array.from({length:p.six?6:4},(_,i)=>({y:top+i*G}));
  for(const l of lines)x.fillRect(40,l.y,390,1);
  const edges=p.cross?[40,180,430]:[40,430];edges.forEach(q=>x.fillRect(q,top,1,bottom-top));
  const locations=[100,140,180+20,250,300,350,400],target=locations[2],prev=locations[1],y=top+G;
  const digits=[],stems=[];
  for(const [i,sx] of locations.entries()){
   const label=i===1?p.previous||'X':String((i+3)%10);
   const isTarget=i===2, value=isTarget?p.glyph:label;
   const ink=isTarget?p.ink:'full',far=Math.round(top-G*2.6),near=Math.round(top-G*.5);
   // A detected beam stem can have extrapolated length even if only a small
   // vertical fragment is visible. Model metadata is held constant in controls.
   x.fillStyle='#111';x.fillRect(sx-5,far,11,3);
   if(ink==='full'||ink==='full-faint'||ink==='lean'){
    x.fillStyle=ink==='full-faint'?'#777':'#111';
    for(let row=far;row<=near;row++)x.fillRect(sx+(ink==='lean'&&row>(far+near)/2?1:0),row,1,1);
   }else if(ink==='fragment')x.fillRect(sx,far,1,7);
   else if(ink==='broken'){x.fillRect(sx,far,1,8);x.fillRect(sx,near-5,1,6);}
   stems.push({x:sx,a:far,b:isTarget&&p.short?far+7:near,near:isTarget&&p.short?far+7:near,far,edge:top,dir:-1,
     ...(isTarget?{beam:true}:{anchor:sx})});
   if(!isTarget||p.present){
    x.fillStyle='#111';x.font='bold 15px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText(value||'7',sx,y);
    digits.push({x:sx,y,label:value||'7',box:[sx-5,y-6,sx+5,y+6],score:.99,margin:.2,verified:true});
   }else if(value){x.fillStyle='#111';x.font='bold 15px Arial';x.textAlign='center';x.textBaseline='middle';x.fillText(value,sx,y);}
  }
  const rests=p.rest?[{label:'erest',box:[target-4,y-6,target+4,y+6],score:.99}]:[];
  if(p.rest){x.fillStyle='#111';x.fillRect(target-1,y-5,3,5);x.fillRect(target-2,y,1,8);}
  const ornaments=p.slide?[{kind:'slide',out:'down',near:{x:prev,y}}]:[];
  const model={staves:[{gap:G,top,bot:bottom,x0:40,x1:430,lines,bars:edges,gaps:p.gap?[{x:target,line:1}]:[],
    rhythm:{stems,beams:[{l:100,r:400,y:Math.round(top-G*2.6),dir:-1}],flags:[],dotted:[]}}],digits,rests,ornaments,ties:[]};
  return {cv,model,target};
 }
 const modelCases=[];
 for(const p of cases){
  const {cv,model,target}=fixture(p),r=scan(model,cv,{timeSig:[4,4]});
  const hits=r.probes.filter(o=>Math.abs(o.st.x-target)<2);
  const result=r.events.filter(o=>Math.abs(o.x-target)<2).map(o=>o.notes.map(n=>({fret:n.fret,dead:!!n.dead,tieDest:!!n.tieDest,fromStem:!!n.fromStem})));
  modelCases.push({name:p.name,expected:p.expect,ambiguous:!!p.ambiguous,geometry:hits.some(o=>o.geometry),pixel:hits.some(o=>o.pixel?.accepted),probe:hits.map(o=>o.pixel),result,traceMs:r.traceMs,reviewMs:r.reviewMs});
 }
 // Reproduced image plus four fresh seeds fixed before scanning; all genuine
 // engine-output cases are scored against the generator's independent truth.
 const plan=[
  {seed:10100007,font:'Carlito',ghost:2,q:60,repro:true},
  {seed:10118001,font:'Noto Sans',ghost:1,q:60},
  {seed:10118002,font:'Open Sans',ghost:0,q:65},
  {seed:10118003,font:'Liberation Sans',ghost:2,q:55},
  {seed:10118004,font:'DejaVu Sans',ghost:0,q:65}
 ];
 const images=[];
 for(const p of plan){
  const fixture=SynthTab.makeBass(p.seed,{gap:14,width:1400,restRate:.22,xRate:.15,digitFont:p.font,keepDigitLine:true,target:true,targetValues:['1','4','7','8','9','12','13','0'],ghost:p.ghost});
  const c=await jpeg(fixture.canvas,p.q);
  window.ScoreV3=experimentalV3;window.__extraX=[];
  const t=performance.now(),m=ScoreV4.analyze(c,{first:true}),analyzeMs=performance.now()-t;
  const r=scan(m,c),G=fixture.truth.gap;
  const truth=fixture.truth.bars.flat();
  const probes=r.probes.map(o=>{
   const matched=truth.filter(e=>Math.abs(e.x-o.st.x)<=G*.85);
   const label=matched.length===1?(matched[0].rest?'rest':'note'):'unmatched';
   const inBar=r.tab.bars.find(b=>o.st.x>b.at?.left&&o.st.x<=b.at?.edge);
   const finalNote=!!inBar?.beats.some(bt=>bt.notes?.length&&Number.isFinite(bt.src?.x)&&Math.abs(bt.src.x-o.st.x)<=G*.85);
   return {geometry:o.geometry,pixel:o.pixel?.accepted||false,coverage:o.pixel?.coverage??null,run:o.pixel?.run??null,label,
     meter:inBar?.at?.raw??null,finalNote,reasons:inBar?.at?.review?.reasons||[]};
  });
  images.push({seed:p.seed,font:p.font,repro:!!p.repro,truth:truth.length,analyzeMs,traceMs:r.traceMs,reviewMs:r.reviewMs,probes});
 }
 return {modelCases,images};
})()`,ctx);
const tally=(rows,k)=>({hits:rows.filter(r=>r[k]&&r.expected).length,miss:rows.filter(r=>!r[k]&&r.expected).length,false:rows.filter(r=>r[k]&&!r.expected).length,clear:rows.filter(r=>!r[k]&&!r.expected).length});
out.geometry=tally(out.modelCases,'geometry');out.pixel=tally(out.modelCases,'pixel');
assert.deepEqual(out.geometry,{hits:3,miss:0,false:4,clear:9});
assert.deepEqual(out.pixel,{hits:3,miss:0,false:1,clear:12});
assert(out.modelCases.find(r=>r.name==='full-print-artifact').pixel,'counterexample must remain visible');
assert(out.modelCases.filter(r=>!r.ambiguous).every(r=>r.pixel===r.expected));
const model=n=>out.modelCases.find(r=>r.name===n);
assert(model('known-note').result.some(ns=>ns.some(n=>n.fret===7&&!n.dead&&!n.tieDest)));
assert(model('actual-rest').result.some(ns=>ns.length===0));
assert(model('actual-omitted-tie').result.some(ns=>ns.some(n=>n.fret===5&&n.tieDest&&!n.fromStem)));
assert(model('pitched-tie-fallback').result.some(ns=>ns.some(n=>n.fret===5&&n.tieDest&&n.fromStem)));
const reproduced=out.images[0].probes;
assert(reproduced.length===1&&reproduced[0].geometry&&reproduced[0].pixel&&reproduced[0].label==='note');
assert.equal(reproduced[0].meter,16);assert(!reproduced[0].finalNote);
assert(!reproduced[0].reasons.includes('meter-mismatch'));
assert(out.images.slice(1).every(r=>r.probes.length===0),'fresh image scope changed; investigate before altering the rule');
console.log(JSON.stringify(out,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
