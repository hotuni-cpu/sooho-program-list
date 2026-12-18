// Synthetic offline regression: a video strip touching a score's border.
const assert = require('node:assert/strict');
require('../capture7-core.js');
const C = global.Cap7;
const w=1920,h=319,band=40;
function fill(f,x0,y0,x1,y1,v) {
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const p=(y*f.w+x)*4; f.data[p]=f.data[p+1]=f.data[p+2]=v;
  }
}
function score(withPhoto=true) {
  const f=C.newFrame(w,h);
  if(withPhoto) for(let y=0;y<band;y++)for(let x=0;x<w;x++){
    const p=(y*w+x)*4, v=25+(x*7+y*11)%120;
    f.data[p]=f.data[p+1]=f.data[p+2]=v;
  }
  fill(f,2,band,6,h,80); // continuous border prevents blank-row detection
  fill(f,210,band+5,233,band+18,20); // tempo mark above staff
  fill(f,350,band+25,354,band+62,40); // cymbal stem above staff
  for(let i=0;i<5;i++)fill(f,235,band+115+i*15,1860,band+116+i*15,125);
  for(let x=235;x<1850;x+=400)fill(f,x,band+115,x+2,band+176,25);
  for(let x=300;x<1840;x+=100)fill(f,x,band+149,x+13,band+158,10);
  return Object.assign(f,{g:15,t:12.5});
}
const source=score(), clean=C.trimVideoEdge(source);
assert.equal(clean.h,h-band);assert.equal(clean.trimTop,band);
assert.equal(clean.w,w);assert.equal(clean.g,15);assert.equal(clean.t,12.5);
assert.deepEqual(clean.data,source.data.subarray(band*w*4)); // every remaining pixel including tempo
assert.equal(C.trimVideoEdge(clean),clean);assert.equal(C.reviewSaved(source).h,h-band);
const blank=score(false);assert.equal(C.trimVideoEdge(blank),blank);
const thick=score(false);fill(thick,0,0,w,4,25);assert.equal(C.trimVideoEdge(thick),thick);
const bottom=score(false);fill(bottom,0,h-28,w,h,28);const cropped=C.trimVideoEdge(bottom);
assert.equal(cropped.h,h-28);assert.equal(cropped.trimTop,0);
assert.deepEqual(cropped.data,bottom.data.subarray(0,(h-28)*w*4));
const noScore=C.newFrame(w,h);fill(noScore,0,0,w,band,70);assert.equal(C.trimVideoEdge(noScore),noScore);
const flowing={...source,flow:true};assert.equal(C.reviewSaved(flowing),flowing);
const pieces=C.splitSystems(source);
assert.equal(pieces.systems.length,1);
assert(pieces.systems[0].h<=h-band);
let darkRow=0;for(let x=0;x<pieces.systems[0].w;x++)if(pieces.systems[0].data[x*4]<170)darkRow++;
assert(darkRow < pieces.systems[0].w*.4,'photo not in first row');
console.log('PASS: attached video strip, exact remaining pixels, clean score, thick line, bottom edge, no-score guard, flow restore, splitSystems');
