// node tests/drum-check.cjs · AT_DIST points to the alphaTab 1.8.4 dist folder.
// No user score, audio, network or stored account is needed.
const assert=require('node:assert/strict'),path=require('node:path');
const a=process.env.AT_DIST?require(path.resolve(process.env.AT_DIST,'alphaTab.js')):require('@coderline/alphatab');
require('../drum-score.js');
require('../capture7-core.js');
const D=globalThis.SoohoDrums;
function picture(){
  const w=940,h=510,data=new Uint8ClampedArray(w*h*4);
  function paint(x,y,c){data.set(c? [12,18,30,255]:y<350?[60,75,85,255]:[213,224,240,255],(y*w+x)*4);}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)paint(x,y);
  for(let j=0;j<5;j++)for(let x=20;x<=920;x++)paint(x,410+8*j,1);
  for(let j=0;j<=4;j++)for(let y=410;y<=442;y++)paint(20+j*225,y,1);
  for(let j=0;j<4;j++)for(let k=0;k<8;k++){
    const x=50+j*225+25*k;
    for(let t=-3;t<=3;t++)for(let l=-1;l<=1;l++){
      paint(x+t,406+t+l,1);paint(x+t,406-t+l,1);
    }
    if(k%2===0)for(let t=-4;t<=4;t++)for(let u=-3;u<=3;u++)paint(x+t,(k%4?422:438)+u,1);
  }
  return {w,h,data};
}
async function test(){
  const f=picture(),r=D.region(f);
  assert(r && r.y>=340 && r.y<=400 && r.y+r.h>445);
  assert.equal(D.region({w:f.w,h:f.h,data:new Uint8ClampedArray(f.data.length)}),null);
  const src={width:f.w,height:f.h,duration:3,async grab(t,R,w,h){
    if(!R)return f;
    const data=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++){const k=((R.y+y)*f.w+R.x)*4;data.set(f.data.subarray(k,k+w*4),y*w*4);}
    return {w,h,data};
  }};
  const result=await Cap7.run(src,{mode:'page'});
  assert.equal(result.systems.length,1);
  const m=D.draft('타격',18);
  D.append(m,result.systems[0],1.2);
  assert.equal(m.bars.length,4);
  assert.deepEqual(m.bars[0][0].sort(),[36,42]);
  assert.deepEqual(m.bars[0][4].sort(),[38,42]);
  m.bars[1][3]=[50,46];m.bars[2][8]=[];m.bars[3][12]=[49,36];
  const bytes=D.toGP(m,a),s=a.importer.ScoreLoader.loadScoreFromBytes(bytes,new a.Settings());
  assert.equal(s.tracks[0].playbackInfo.primaryChannel,9);
  assert(s.tracks[0].isPercussion);
  assert(s.instructions.includes('SOOHO_DRUM_V1'));
  const notes=[],back=m.bars.map(b=>b.map(()=>[]));
  for(const [i,b] of s.tracks[0].staves[0].bars.entries())for(const bt of b.voices[0].beats)for(const n of bt.notes){
    assert.equal(b.clef,a.model.Clef.Neutral);
    const midi=s.tracks[0].percussionArticulations[n.percussionArticulation].outputMidiNumber;
    notes.push({p:midi,t:bt.absolutePlaybackStart/1920});
    back[i][bt.playbackStart/240].push(midi);
  }
  assert.deepEqual(back,m.bars);
  const T={bpm:120,barSec:[0,2,4,6],endSec:8,notes,instructions:s.instructions},sr=12000;
  assert.equal(await D.sync(new Float32Array(sr*10),sr,T),null);
  for(const [off,rate] of [[1.2,1],[.43,1.12],[2.15,.89]]){
    const samples=new Float32Array(sr*18);
    for(const n of notes){
      const start=Math.round((off+n.t*rate)*sr);
      for(let j=0;j<500;j++)samples[start+j]+=.6*Math.sin((n.p===36?.04:1.1)*j)*Math.exp(-j/130);
    }
    const sync=await D.sync(samples,sr,T,'drums');
    assert(sync&&sync.method==='drum');
    assert(sync.pts.every((t,i)=>Math.abs(t-(off+i*rate*2))<.04),JSON.stringify(sync));
  }
  console.log('OK · drum capture, GP round trip, 16th hits, rests, video anchors, silence, three tempos/offsets');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
