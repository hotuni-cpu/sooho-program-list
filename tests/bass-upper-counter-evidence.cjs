/* Offline shape-only diagnosis; not a new OCR rule.
 * node tests/bass-upper-counter-evidence.cjs
 * Reconstruct the prior known false 16->18 synthetic example, then use
 * independently generated glyphs. No real notes, network, engine mutation,
 * actual program interaction, or production recognition claims.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createCanvas,loadImage,GlobalFonts}=require('@napi-rs/canvas');
const previous=fs.readFileSync(path.join(__dirname,'bass-font-bank-evidence.cjs'),'utf8');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
if(blob(previous)!=='473a21790d8f9ae80c66ee7a679fbccd440283f6')throw Error('prior test hash changed');
const end=previous.indexOf('const result=vm.runInContext(');
if(end<0)throw Error('prior fixture setup unavailable');
// Reuse the prior pinned fixture-only VM setup, not its OCR execution.
// The setup itself pins all five source blobs and replaces fetch with a stub.
const ctx=Function('require','__dirname',previous.slice(0,end)+'\nreturn ctx;')(require,__dirname);
async function jpeg(c,q){const img=await loadImage(c.toBuffer('image/jpeg',q));const out=createCanvas(c.width,c.height);out.getContext('2d').drawImage(img,0,0);return out;}
function evidence(c,box,tail){
  const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data, W=c.width;
  const ink=(x,y)=>1-a[(y*W+x)*4]/255;
  const [x0,y0,x1,y1]=tail,w=x1-x0+1,h=y1-y0+1;
  if(w<5||h<7)return {pass:false,rows:[],count:0};
  // Require a light interior bounded by the two strong upper-loop strokes
  // in two consecutive *unobscured* rows, with no template scores involved.
  const rows=[];let run=0,maxRun=0;
  for(let y=y0+Math.ceil(h*.12);y<y0+Math.floor(h*.5);y++){
    const around=[box[0]-3,box[0]-2,box[0]-1,box[2]+1,box[2]+2,box[2]+3].map(x=>ink(x,y)).sort((a,b)=>a-b);
    const bg=(around[2]+around[3])/2;
    const v=Array.from({length:w},(_,i)=>Math.max(0,ink(x0+i,y)-bg));
    let bounded=false;
    if(bg<=.25)for(let i=1;i<w-2;i++){
      if(i/w<.25||(i+1)/w>.75)continue;
      if(v[i]<=.35&&v[i+1]<=.35&&Math.max(...v.slice(0,i))>=.60&&Math.max(...v.slice(i+2))>=.60){bounded=true;break;}
    }
    rows.push({y:y-y0,bg:+bg.toFixed(3),v:v.map(x=>+x.toFixed(3)),bounded});
    run=bounded?run+1:0;maxRun=Math.max(maxRun,run);
  }
  return {pass:maxRun>=2,count:maxRun,rows};
}
function cropBounds(c){
  const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let l=c.width,r=-1,t=c.height,b=-1;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(a[(y*c.width+x)*4]<215){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
  if(r<l)throw Error('empty glyph');return [l,t,r,b];
}
async function sample(p,num){
  const c=createCanvas(54,34),x=c.getContext('2d');
  x.font=p.weight+' '+p.size+'px '+p.font;x.textBaseline='alphabetic';
  // Independent glyph truth is the string given to the rasterizer, not OCR.
  // Tight clean-crop bounding boxes are oracle geometry for this shape test,
  // unlike the exact prior OCR failure crop reproduced separately.
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#111';
  x.fillText(String(num),18+p.ox,23+p.oy);const tail=cropBounds(c);
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
  if(p.line){x.fillStyle='#111';x.fillRect(2,tail[1]+Math.round((tail[3]-tail[1])*p.lineAt),c.width-4,p.thickness);}
  x.fillStyle='#111';x.fillText(String(num),18+p.ox,23+p.oy);
  const q=await jpeg(c,p.q);
  return evidence(q,tail,tail);
}
(async()=>{
  // Same prior seed, original fixture/quality and OCR crop coordinates.
  const q=ctx.SynthTab.makeBass(301800531,{gap:14,width:1400,restRate:.22,xRate:.14,digitFont:'Inter',keepDigitLine:true,target:true,targetValues:['10','11','12','13','14','15','16','17','18','19','20','21','22','23','24'],offset:0});
  const hits=q.truth.bars.flat().filter(e=>e.notes.length&&Math.abs(e.x-1157)<=11.9&&Math.abs(q.truth.top+e.notes[0].line*14-140)<2);
  if(hits.length!==1||hits[0].notes[0].v!=='16')throw Error('known failure truth not reproduced');
  const prior=evidence(await jpeg(q.canvas,55),[1150,136,1164,145],[1156,136,1164,145]);
  // Fixed, independent variation grid; all metrics are shape-sample counts,
  // not end-to-end recognition scores. No threshold selection from these results.
  const fonts=['Inter','Open Sans','Noto Sans','Lato','Carlito','Liberation Sans'];
  for(const font of fonts)if(!GlobalFonts.has(font))throw Error('required font unavailable: '+font);
  const groups=[],start=performance.now();
  for(const font of fonts){
    const stat={font,six:0,sixPass:0,eight:0,eightPass:0,cleanSix:0,cleanSixPass:0,cleanEight:0,cleanEightPass:0,other:0,otherPass:0};
    for(const size of [13,15,17])for(const weight of [400,700])for(const variant of [
      {line:false,ox:.25,oy:.75,q:85},{line:true,ox:.75,oy:.25,q:50,lineAt:.45,thickness:1},{line:true,ox:.25,oy:.25,q:65,lineAt:.35,thickness:2}
    ])for(const num of [6,8,3,0]){
      const p={font,size,weight,...variant},r=await sample(p,num);
      const key=num===6?'six':num===8?'eight':'other';stat[key]++;if(r.pass)stat[key+'Pass']++;
      if(!variant.line&&(num===6||num===8)){const clean=num===6?'cleanSix':'cleanEight';stat[clean]++;if(r.pass)stat[clean+'Pass']++;}
    }
    groups.push(stat);
  }
  console.log(JSON.stringify({prior,groups,glyphMs:performance.now()-start},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
