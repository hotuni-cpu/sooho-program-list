// node tests/melody-rest-check.js — 사진이나 개인 악보 없이 오선의 음표, 이음줄, 쉼표를 직접 그려 검사한다.
'use strict';
const fs=require('node:fs'), assert=require('node:assert/strict');
const root={NoteBeat:require('../notebeat.js')};
const load=(file,from,to)=>Function('window',fs.readFileSync(require.resolve('../'+file),'utf8').replace(from,to))(root);
load('score-recognition.js','root.SoohoRecognition = { create };','root.SoohoRecognition = { melodyReader,arcReader };');
load('tabscan.js','root.TabScan = {','root.TabScan = { linkParts,');
const {melodyReader,arcReader}=root.SoohoRecognition;
const q={top:96,bot:160,g:16,bars:[]};
function sheet(notes,slur,rest=true) {
  const width=440, height=256, data=new Uint8ClampedArray(width*height*4).fill(255);
  function dot(x,y) {
    const i=4*(Math.round(y)*width+Math.round(x));
    data[i]=data[i+1]=data[i+2]=0;
  }
  function rect(x,y,w,h) {
    for(let i=0;i<w;i++) for(let j=0;j<h;j++) dot(x+i,y+j);
  }
  for(let i=0;i<5;i++) rect(0,96+i*16,width,2);
  for(const x of [16,415]) rect(x,96,2,66);
  if (notes) {
    for(const [x,y,t] of [[68,136,80],[112,152,88],[156,152,96]]) {
      rect(x-1,t,2,y-t+1);
      for(let i=-10;i<=10;i++) for(let j=-8;j<=8;j++)
        if (Math.hypot(i/10,(j+.28*i)/7.3)<1) dot(x-9+i,y+j);
    }
    for(let x=67;x<=112;x++) rect(x,80+(x-67)*8/45,1,8);
    if(slur) for(let i=0;i<=44;i++) {
      const t=i/44;
      rect(59+i,151+16*(1-(1-t)**3+t*(1-t)),1,3);
    }
  }
  if(rest) rect(225,notes?120:98,21,8);
  return {width,height,getContext(){return this;},getImageData(x,y,w,h) {
    assert.equal(x,0); assert.equal(w,width);
    return {data:data.slice(y*w*4,(y+h)*w*4)};
  }};
}
const whole=[{x:235,units:16,rest:true,kind:'R1'}];
function read(c,events) { return melodyReader(c,q,16)(events,16,16,416); }
for(const slur of [true,false]) {
  const c=sheet(true,slur);
  for (const initial of [[],whole]) {
    const ev=read(c,initial);
    assert.equal(ev[3].rest,true);
    assert.deepEqual(ev.map(e=>[e.step??null,e.units]),[[3,2],[1,2],[1,4],[null,8]]);
    const evs=ev.map(e=>({...e,staffStep:e.step,notes:e.rest?[]:[{pitch:e.step===3?69:66}]}));
    root.TabScan.linkParts([{mi:0,nb:q,tabs:[],count:1,edges:[16,416]}],[c],[{evs}],[],arcReader);
    assert.equal(!!evs[0].legatoOrigin,slur);
    assert.equal(!!evs[1].legatoDest,slur);
    assert.equal(evs[2].legatoDest,undefined);
    assert(!evs.some(e=>e.notes.some(n=>n._start||n._stop)));
  }
}
assert.equal(read(sheet(false,false),whole),whole);
assert.deepEqual(read(sheet(false,false,false),[]),[]);
assert.deepEqual(read(sheet(true,true,false),[]),[]);
assert.equal(whole[0].units,16);
console.log('멜로디 재판독, 빈 마디 유지, 박자 합과 하행 이음줄 검사 통과');
