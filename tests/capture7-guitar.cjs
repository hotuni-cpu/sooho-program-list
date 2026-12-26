// node tests/capture7-guitar.cjs
const assert = require('node:assert/strict');
require('../drum-score.js');
require('../capture7-core.js');
function sheet({count=3, connected=true, cut=0, vocal=true, triplet=0}={}) {
  const f=Cap7.newFrame(720,90+count*100-cut);
  function line(x,y,w,h){
    for(let i=y;i<y+h && i<f.h;i++) for(let j=x;j<x+w;j++){
      const p=(i*f.w+j)*4; f.data[p]=f.data[p+1]=f.data[p+2]=0;
    }
  }
  if(vocal) for(let k=0;k<5;k++) line(20,15+7*k,680,1);
  if(connected) line(20,vocal?15:90,2,90+(count-1)*100+50-(vocal?15:90));
  for(let t=0;t<count;t++){
    const y=90+t*100;
    for(let k=0;k<6;k++) line(20,y+10*k,680,1);
    for(let x=20;x<710;x+=170) line(x,y,1,51);
    line(80+t*100,y+13,7,14);
    line(86+t*100,y+26,2,44);
    line(86+t*100,y+69,30,3);
  }
  if(triplet) {
    const b=140+100*(triplet-1);
    // 두 줄 빔, 그 아래 떨어진 괄호와 3, 다음 단의 주법 표시.
    for(const x of [430,439,448]) line(x,b-4,1,29);
    for(const y of [b+19,b+23]) line(430,y,19,3);
    for(const x of [430,447]) line(x,b+32,2,5);
    for(const x of [430,445]) line(x,b+35,4,2);
    for(const y of [b+31,b+35,b+39]) line(437,y,5,2);
    line(441,b+31,1,10);
    line(550,b+43,7,5);
  }
  return f;
}
async function run(f,guitar,mode='page'){
  const region={x:0,y:0,w:f.w,h:f.h};
  const src={width:f.w,height:f.h,duration:2,grab:async(t,r,w,h)=>{
    if(w===f.w && h===f.h) return f;
    return Cap7.newFrame(w,h);
  }};
  return Cap7.run(src,{mode,region,guitar});
}
function check(row,part){
  assert.equal(row.lines,6);
  const ink=(x)=>Array.from({length:row.h},(_,y)=>row.data[(y*row.w+x)*4]<100).filter(Boolean).length;
  for(let t=1;t<=3;t++) assert.equal(ink(82+(t-1)*100)>10,t===part);
  assert.ok(ink(86+(part-1)*100)>50,'박자 기둥 유지');
}
(async()=>{
  for(const part of [1,2]){
    for(const connected of [true,false]){
      const r=await run(sheet({connected}),part);
      assert.equal(r.systems.length,1);
      assert.equal(r.systems[0].t,0);
      check(r.systems[0],part);
    }
    const flow=await run(sheet(),part,'flow');
    assert.ok(flow.systems.length);
    assert.ok(flow.systems.every(s=>s.lines===6 && s.guitar===part));
    assert.ok(flow.strips.every(s=>s.guitar===part));
  }
  const dark=(f,x)=>Array.from({length:f.h},(_,y)=>f.data[(y*f.w+x)*4]<100).filter(Boolean).length;
  for(const part of [1,2]){
    const f=sheet({triplet:part});
    for(const mode of ['page','flow']){
      const result=await run(f,part,mode);
      const row=mode==='flow'?result.strips[0]:result.systems[0];
      assert.equal(dark(row,437),6+6+6,'잇단음표 숫자 끝까지');
      assert.equal(dark(row,447),6+6+5,'오른쪽 괄호 보존');
      assert.equal(dark(row,550),6,'다음 단 주법 제외');
    }
    if(part===1) assert.equal(dark((await run(f,2)).systems[0],437),6,'윗단의 3 중복 금지');
  }
  // 위 오선에 있는 공통 코드만 기타 두 단에 옮긴다. 가사·마디 번호는 제외.
  const score=sheet({vocal:false});
  const rect=(x,y,w,h)=>{
    for(let j=y;j<y+h;j++) score.data.fill(0,(j*score.w+x)*4,(j*score.w+x+w)*4);
  };
  for(let i=0;i<5;i++)rect(20,40+i*7,680,1);
  rect(80,8,13,11);rect(261,8,12,11);
  rect(410,30,6,6);rect(525,72,7,7);
  for(const part of [1,2]){
    const row=(await run(score,part)).systems[0];
    const blue=x=>Array.from({length:row.h},(_,j)=>(j*row.w+x)*4).filter(k=>row.data[k+2]-row.data[k]>70).length;
    assert.equal(blue(82),11);assert.equal(blue(263),11);
    assert.equal(blue(412),0);assert.equal(blue(527),0);
    assert.equal(row.lines,6);
  }
  // 맨 위 오선 위의 ♩= 표시와 떨어진 코드가 기타 1, 2에 모두 남아야 한다.
  rect(43,4,5,3);rect(47,0,1,6);
  rect(51,2,5,1);rect(51,4,5,1);rect(59,0,4,7);rect(65,0,4,7);
  for(const part of [1,2])for(const mode of ['page','flow']){
    const result=await run(score,part,mode);
    const row=mode==='page'?result.systems[0]:result.strips[0];
    assert.equal(dark(row,53),8,'등호 두 획');
    assert.equal(dark(row,60),13,'빠르기 숫자');
    assert.equal(dark(row,67),13,'두 번째 숫자');
    const blue=x=>Array.from({length:row.h},(_,j)=>(j*row.w+x)*4).filter(k=>row.data[k+2]-row.data[k]>70).length;
    assert.equal(blue(82),11,'코드 유지');
    assert.equal(blue(263),11,'두 번째 코드');
  }
  const clipped=sheet({count:2,cut:75});
  check((await run(clipped,1)).systems[0],1);
  assert.equal((await run(clipped,2)).systems.length,0);
  assert.equal((await run(sheet({count:1}),2)).systems.length,0);
  assert.equal((await run(sheet(),0)).systems[0].lines,23);
  // 떨어진 코드, 옅은 마디 번호, 오선, TAB이 같은 화면의 한 악보인 경우.
  const pair=Cap7.newFrame(880,235);
  function ink(x,y,w,h,v=30){
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
      const p=(j*pair.w+i)*4;pair.data.fill(v,p,p+3);
    }
  }
  for(let k=0;k<5;k++)ink(0,80+7*k,880,1,154);
  for(let k=0;k<6;k++)ink(0,166+10*k,880,1,154);
  for(let x=30;x<880;x+=120){
    ink(x,80,1,29);ink(x,166,1,51);
    ink(x+9,5,10,10);ink(x-5,69,10,7,185);
    ink(x+16,92,6,6);ink(x+16,184,5,6);
  }
  // A long beam at a non-staff spacing and a temporary title over the first measure.
  {
  const plain=pair.data.slice();
  ink(46,126,570,2);
  const clean={...pair,data:pair.data.slice()};
  ink(6,15,220,108,84);
  const intro={...pair,data:pair.data.slice()};
  pair.data.set(plain);
  const region={x:0,y:0,w:pair.w,h:pair.h};
  const video={width:pair.w,height:pair.h,duration:6,grab:async t=>t<2?intro:clean};
  const captured=await Cap7.run(video,{mode:'page',region,guitar:1});
  assert.equal(captured.systems.length,1);
  assert.equal(captured.info.refreshed,1);
  assert.equal(captured.info.missing,0);
  const [whole]=captured.systems;
  assert.equal(whole.lines,11);
  assert.equal(whole.t,0);
  assert.equal(whole.data[(50*whole.w+55)*4],255);
  assert.ok(whole.data[(72*whole.w+26)*4]<120);
  }
  // When the edge of a following chord enters the frame, leave the TAB beam intact.
  const edge=Cap7.newFrame(pair.w,260);
  edge.data.set(pair.data);
  for(let y=254;y<260;y++)for(let x=110;x<127;x++)edge.data.fill(20,(y*edge.w+x)*4,(y*edge.w+x)*4+3);
  const complete=Cap7.pairedSheet(edge);
  assert.ok(complete.h<254 && complete.h>216);
  assert.equal(complete.data[(7*edge.w+40)*4],30);
  assert.equal(Cap7.repeatRow(complete,true).bars.length,Cap7.repeatRow(complete,false).bars.length);
  // 오선 위 덧줄을 인식기가 여섯 번째 줄로 잘못 센 경우와 한 프렛의 두 숫자.
  const digit=(label,x,width)=>({label,x:x+width/2,y:166,box:[x,162,x+width,170]});
  const staff=top=>({top,gap:10,bars:[30,150,270,390,510,630,750],lines:Array.from({length:6},(_,i)=>({y:top+10*i}))});
  const lower=staff(166),model={staves:[staff(73),lower],digits:[digit('1',200,2),digit('7',206,4),digit('1',300,2),digit('7',306,4),digit('1',420,2),digit('2',441,4)]};
  const sample={...pair,data:pair.data.slice()};
  sample.data.fill(255,(166*880+199)*4,(166*880+212)*4);
  const canvas={width:880,height:235,getContext:()=>({getImageData:()=>sample})};
  Cap7.pairedFrets(model,canvas);
  assert.deepEqual(model.staves,[lower]);
  assert.deepEqual(model.digits.filter(d=>!d.merged).map(d=>d.label),['17','1','7','1','2']);
  assert.equal(Cap7.scoreTabGrid(sheet({count:2})),null);
  for(const mode of ['page','flow'])for(const part of [1,0]){
    const result=await run(pair,part,mode);
    assert.equal(result.systems.length,1);
    const row=result.systems[0];
    assert.equal(row.lines,11);
    const pixel=(f,x,y)=>f.data[(y*f.w+x)*4];
    const faint=row.data[(72*row.w+26)*4];
    assert.ok(faint<120, "옅은 마디 번호 획 보존");
    for(const [x,y,v] of [[40,7,30],[26,72,faint],[47,94,30],[47,185,30],[874,72,faint]])
      assert.equal(pixel(row,x,y),v,mode+' '+part+' '+x+','+y);
    const cuts=Cap7.cutStrip(row,row.w,4).lines;
    assert.ok(cuts.length>1);
    assert.equal(Array.from({length:24},(_,x)=>pixel(cuts[1],x,72)).filter(v=>v===faint).length,10);
    const lines=Cap7.engrave([row],{perLine:4,justify:false,tidy:false}).lines;
    assert.ok(lines.length>1);
    for(const f of lines){
      assert.ok(f.h>216);
      assert.ok(Array.from({length:32},(_,x)=>pixel(f,x,72)).includes(faint));
    }
    assert.equal(pixel(lines.at(-1),lines.at(-1).w-6,72),faint);
  }
  // 위·아래 두 묶음이 같은 마디선으로 정렬돼도 네 단으로 합치지 않는다.
  const stack=Cap7.newFrame(pair.w,pair.h*2);
  stack.data.set(pair.data);stack.data.set(pair.data,pair.data.length);
  assert.deepEqual(Cap7.splitSystems(stack).systems.map(s=>s.lines),[11,11]);
  for(const mode of ['page','flow']){
    const found=await run(stack,1,mode);
    assert(found.systems.length && found.systems.every(s=>s.lines===11),mode+' 상하 오선·TAB 묶음');
  }
  // 점2분 + 8분 셋잇단음표. 괄호나 프렛 정렬이 틀리면 기존 길이를 유지한다.
  function pairedTest(mark,offset){
    const xs=[20,70,100,130],beats=xs.map(x=>({units:4,notes:[{}],src:{x}}));
    const tab={tuning:Array(6),timeSig:[4,4],report:{scoreTab:true},bars:[{beats,at:{page:0,left:0,edge:150}}]};
    const events=xs.map((x,i)=>({x:x+(i===3?offset:0),units:i?2:12}));
    const models=[{pairedStaff:{top:150},digits:[],noteBeat:{systems:[{bot:100,g:10,bars:[{x0:0,x1:150,events,units:18}]}]}}];
    const canvas={getContext:()=>({getImageData:(x,y,w,h)=>{
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      if(mark){
        for(let j=0;j<w;j++)if(j<20||j>=40)data[4*(w*20+j)+1]=0;
        for(let k=11;k<=29;k++)data[4*(w*k+30)+1]=0;
      }
      return {data};
    }})};
    Cap7.alignPairedRhythm(tab,models,[canvas]);
    return beats.map(b=>b.triplet?-b.units:b.units);
  }
  assert.deepEqual(pairedTest(true,0),[12,-2,-2,-2]);
  assert.deepEqual(pairedTest(false,0),[4,4,4,4]);
  assert.deepEqual(pairedTest(true,16),[4,4,4,4]);
  const plain=sheet({count:1,vocal:false});
  check((await run(plain,1)).systems[0],1);
  console.log('PASS · 보컬+기타 3개, 세로선 연결/분리, 시간, 흐름형, 잘린 기타 2 제외, 원본, 단일 타브, 빔 아래 셋잇단음표, 공통 코드');
})().catch(e=>{ console.error(e);process.exitCode=1; });
