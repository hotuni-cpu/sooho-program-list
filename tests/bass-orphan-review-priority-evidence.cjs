/* Offline review ordering only. No changes to production engine or learning.
 * node tests/bass-orphan-review-priority-evidence.cjs
 * New controlled source bitmaps and independent model truth, not full OCR.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const file=n=>fs.readFileSync(path.join(__dirname,n),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const prev=file('bass-orphan-fret-residual-evidence.cjs');
assert.equal(blob(prev),'ad4dc565f9e588431a30fc22a04d7f95340dcdc4');
const start='(async()=>{\nconst source=';
assert.equal(prev.split(start).length,2);
const setup=Function('require','__dirname',prev.split(start)[0]+'\nreturn {ctx,helpers};')(require,__dirname);
const ctx=setup.ctx;
const residual=prev.slice(prev.indexOf(' function residual(c,o){'),prev.indexOf(' function diagnose(c,r){'));
assert(residual.startsWith(' function residual')&&residual.includes('accepted:rows.some'));
(async()=>{
const src=(async function(){
 /*HELPERS*/
 /*RESIDUAL*/
 // Predeclared local contrast features, not digit identification:
 // use the center columns too, but discount ink continuing outside the
 // normal glyph-height patch. No score threshold deletes a candidate.
 function local(c,o){
  const {G,top,lines,st}=o, cx=Math.round(st.x),
   rad=Math.floor(G*.72),outer=Math.ceil(G*1.35),h=Math.floor(G*.75),inner=Math.floor(G*.46);
  const perLine=[];
  for(let i=0;i<lines;i++){
   const cy=Math.round(top+i*G),w=2*outer+1;
   if(cx-outer<0||cx+outer>=c.width||cy-h<0||cy+h>=c.height)continue;
   const a=c.getContext('2d').getImageData(cx-outer,cy-h,w,2*h+1).data;
   const gray=(x,y)=>{const j=((y+h)*w+x+outer)*4;return (a[j]+a[j+1]+a[j+2])/3;};
   let above=0,below=0,innerInk=0,guardInk=0,guardRows=0;
   for(let y=-h;y<=h;y++){
    if(Math.abs(y)<=1)continue;
    const side=[];
    for(let x=rad+2;x<=outer;x++)side.push(gray(x,y),gray(-x,y));
    side.sort((a,b)=>a-b);
    const bg=(side[side.length/2-1]+side[side.length/2])/2;
    if(bg<175)continue;
    let n=0;for(let x=-rad;x<=rad;x++)if(bg-gray(x,y)>=26)n++;
    if(Math.abs(y)<=inner){innerInk+=n;if(n>=1){if(y<0)above++;else below++;}}
    else {guardInk+=n;if(n>=1)guardRows++;}
   }
   const compact=guardInk/Math.max(1,innerInk);
   const priority=innerInk>=8&&above>=2&&below>=2&&guardRows<=2&&compact<=.4?2:
    innerInk>=5&&above+below>=3&&compact<=.8?1:0;
   perLine.push({i,above,below,innerInk,guardInk,guardRows,priority});
  }
  return {priority:Math.max(0,...perLine.map(r=>r.priority)),perLine};
 }
 // Distinct glyph fonts, uneven small widths, opacity, JPEG and row offsets.
 // Paired identical source images below are counterexamples excluded from
 // independent ranks. Expected positives have a fret omitted from OCR model;
 // negatives have artifacts or symbols without a missing pitched event.
 const cases=[
  {name:'narrow-one',truth:true,glyph:'1',font:'13px Lato',color:'#333',row:2},
  {name:'narrow-seven',truth:true,glyph:'7',font:'13px Noto Serif',color:'#aaa',row:1,dx:-1},
  {name:'faded-two',truth:true,glyph:'2',font:'14px Inter',color:'#bbb',row:2,q:65},
  {name:'thin-four',truth:true,glyph:'4',font:'12px DejaVu Sans',row:3,dx:1,q:60},
  {name:'small-six',truth:true,glyph:'6',font:'12px Open Sans',row:1,color:'#888'},
  {name:'faded-nine',truth:true,glyph:'9',font:'bold 14px Carlito',color:'#bbb',row:2},
  {name:'double-ten',truth:true,glyph:'10',font:'14px Liberation Sans',row:1,dx:1,q:70},
  {name:'double-sixteen',truth:true,glyph:'16',font:'bold 13px Noto Sans',row:3,color:'#777'},
  {name:'weak-one',truth:true,glyph:'1',font:'12px Liberation Serif',row:1,color:'#ccc',q:55},
  {name:'dark-three',truth:true,glyph:'3',font:'bold 15px Inter',row:2},
  {name:'partial-five',truth:true,glyph:'5',font:'14px Noto Serif',row:1,eraseHalf:true},
  {name:'totally-erased',truth:true,row:2},
  {name:'empty-print',truth:false,row:1},
  {name:'line-through-all',truth:false,mark:'vertical',row:2},
  {name:'pencil-streak',truth:false,mark:'lean',row:2,q:60},
  {name:'surface-dot',truth:false,mark:'dot',row:2},
  {name:'two-dots',truth:false,mark:'twoDots',row:1},
  {name:'smudge',truth:false,mark:'smudge',row:3,color:'#999'},
  {name:'crossout',truth:false,mark:'slash',row:1},
  {name:'dark-annotation',truth:false,glyph:'13',font:'bold 14px Lato',row:2,dx:2},
  {name:'thin-annotation',truth:false,glyph:'I',font:'13px Noto Serif',row:1},
  {name:'annotation-above-row',truth:false,glyph:'8',font:'11px Liberation Sans',row:2,dy:-5},
  {name:'known-fret',truth:false,glyph:'11',present:true,row:2},
  {name:'known-rest',truth:false,mark:'rest',rest:true,row:1},
  {name:'known-tie-gap',truth:false,previous:'5',gap:true,row:1},
  {name:'broken-stem',truth:false,mark:'dot',empty:true,row:1},
  {name:'identical-glyph-note',truth:true,pair:true,glyph:'8',font:'bold 14px Noto Sans',row:2},
  {name:'identical-glyph-mark',truth:false,pair:true,glyph:'8',font:'bold 14px Noto Sans',row:2}
 ];
 function fixture(p){
  const G=14,top=126,bottom=168,W=510,H=270;
  const c=makeFixtureCanvas(W,H),x=c.getContext('2d');
  x.fillStyle='#fafafa';x.fillRect(0,0,W,H);
  x.fillStyle='#222';
  const lines=Array.from({length:4},(_,i)=>({y:top+i*G})),edges=[44,466],target=224,y=top+p.row*G;
  for(const l of lines)x.fillRect(44,l.y,422,1);
  for(const v of edges)x.fillRect(v,top,1,bottom-top);
  const pos=[108,166,target,282,345,400,446],digits=[],stems=[];
  for(const [i,sx] of pos.entries()){
   const at=sx===target,far=Math.round(top-G*2.6),near=Math.round(top-G*.5);
   x.fillStyle='#222';x.fillRect(sx-4,far,9,3);
   if(!at||!p.empty)x.fillRect(sx,far,1,near-far+1);
   else x.fillRect(sx,far,1,6);
   stems.push({x:sx,a:far,b:near,near,far,edge:top,dir:-1,...(at?{beam:true}:{anchor:sx})});
   const v=at?p.glyph:i===1?p.previous||'X':String((i+4)%10),yy=at?y:top+G;
   if(v){x.font=at?(p.font||'bold 14px Noto Sans'):'bold 14px Noto Sans';x.textAlign='center';x.textBaseline='middle';x.fillStyle=at?p.color||'#222':'#222';x.fillText(v,sx+(at?p.dx||0:0),yy+(at?p.dy||0:0));}
   if(!at||p.present)digits.push({x:sx,y:yy,label:v,box:[sx-5,yy-6,sx+5,yy+6],score:.99,margin:.2,verified:true});
  }
  if(p.eraseHalf){x.fillStyle='#fafafa';x.fillRect(target-8,y+2,16,7);}
  x.fillStyle=p.color||'#222';
  if(p.mark==='vertical')x.fillRect(target,top-7,2,3*G+14);
  if(p.mark==='lean')for(let y0=top-7;y0<bottom+8;y0++)x.fillRect(target+Math.round((y0-top)*.12),y0,2,1);
  if(p.mark==='dot')x.fillRect(target+1,y-4,2,2);
  if(p.mark==='twoDots'){x.fillRect(target-4,y-4,2,2);x.fillRect(target+4,y+4,2,2);}
  if(p.mark==='smudge')x.fillRect(target-5,y+2,8,2);
  if(p.mark==='slash')for(let j=-6;j<=6;j++)x.fillRect(target+Math.round(.7*j),y+j,2,1);
  if(p.mark==='rest'){x.fillRect(target-1,y-5,3,5);x.fillRect(target-2,y,1,8);}
  const model={staves:[{gap:G,top,bot:bottom,x0:44,x1:466,lines,bars:edges,gaps:p.gap?[{x:target,line:1}]:[],rhythm:{stems,beams:[{l:108,r:446,y:Math.round(top-G*2.6),dir:-1}],flags:[],dotted:[]}}],digits,rests:p.rest?[{label:'erest',box:[target-4,y-6,target+4,y+6],score:.99}]:[],ornaments:[],ties:[]};
  return {c,model,target};
 }
 const rows=[];let pairPixels=null,pairModel=null;
 window.ScoreV3=originalV3;
 for(const p of cases){
  const f=fixture(p),c=p.q?await jpeg(f.c,p.q):f.c,r=scan(f.model,c,{timeSig:[4,4]});
  if(p.pair){
   const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   if(pairPixels===null){pairPixels=pixels.slice();pairModel=JSON.stringify(f.model);}
   else if(pairPixels.length!==pixels.length||!pixels.every((v,i)=>v===pairPixels[i])||pairModel!==JSON.stringify(f.model))throw Error('paired evidence must be identical');
  }
  const o=r.probes.find(o=>Math.abs(o.st.x-f.target)<2&&o.pixel?.accepted);
  const t=performance.now(),old=o?residual(c,o):null,oldMs=performance.now()-t;
  const t2=performance.now(),now=o?local(c,o):null,newMs=performance.now()-t2;
  rows.push({name:p.name,truth:p.truth,pair:!!p.pair,eligible:!!o,oldPriority:o?old.accepted?2:0:null,newPriority:now?.priority??null,oldMs,newMs,features:now?.perLine||[]});
 }
 return rows;
}).toString().replace('/*HELPERS*/',setup.helpers).replace('/*RESIDUAL*/',residual);
const rows=await vm.runInContext('('+src+')()',ctx);
const independent=rows.filter(r=>!r.pair),eligible=independent.filter(r=>r.eligible);
const positive=eligible.filter(r=>r.truth),negative=eligible.filter(r=>!r.truth);
const tiers=k=>[2,1,0].map(v=>({tier:v,tp:positive.filter(r=>r[k]===v).length,fp:negative.filter(r=>r[k]===v).length}));
const pairs=k=>{let win=0,tie=0,loss=0;for(const p of positive)for(const n of negative){if(p[k]>n[k])win++;else if(p[k]===n[k])tie++;else loss++;}return {win,tie,loss,auc:(win+tie/2)/(win+tie+loss)};};
const pair=rows.filter(r=>r.pair);
assert.equal(positive.length,12);assert.equal(negative.length,10);assert.equal(independent.length,26);
assert.deepEqual(tiers('oldPriority'),[{tier:2,tp:3,fp:1},{tier:1,tp:0,fp:0},{tier:0,tp:9,fp:9}]);
assert.deepEqual(tiers('newPriority'),[{tier:2,tp:10,fp:4},{tier:1,tp:1,fp:3},{tier:0,tp:1,fp:3}]);
assert.deepEqual(pairs('oldPriority'),{win:27,tie:84,loss:9,auc:.575});
assert.deepEqual(pairs('newPriority'),{win:63,tie:46,loss:11,auc:86/120});
assert.equal(pair.length,2);assert(pair.every(r=>r.eligible));
assert.deepEqual(pair[0].features,pair[1].features);
assert.equal(pair[0].newPriority,pair[1].newPriority);assert.equal(pair[0].oldPriority,pair[1].oldPriority);
assert(independent.filter(r=>['known-fret','known-rest','known-tie-gap','broken-stem'].includes(r.name)).every(r=>!r.eligible));
assert(eligible.every(r=>[0,1,2].includes(r.newPriority)));
console.log(JSON.stringify({rows,eligible:eligible.length,positive:positive.length,negative:negative.length,old:tiers('oldPriority'),new:tiers('newPriority'),oldPairs:pairs('oldPriority'),newPairs:pairs('newPriority'),oldMs:eligible.reduce((a,r)=>a+r.oldMs,0),newMs:eligible.reduce((a,r)=>a+r.newMs,0)},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
