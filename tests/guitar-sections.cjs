// node tests/guitar-sections.cjs — 그림 PDF와 한 단씩 차례로 나오는 기타 영상
const assert=require('node:assert/strict');
const fs=require('node:fs');
require('../tabscan.js');
require('../capture7-core.js');
function page(labels) {
  const w=820,h=labels.length*220,frame=Cap7.newFrame(w,h);
  const ctx={
    getImageData(x,y,width,height){return {data:frame.data.slice((y*w+x)*4,(y*w+x+width*height)*4)};},
    putImageData(){},fillRect(){},save(){},restore(){}
  };
  const line=(x,y,width,height,v=0)=>{
    for(let b=y;b<y+height;b++)for(let a=x;a<x+width;a++)frame.data.fill(v,(b*w+a)*4,(b*w+a)*4+3);
  };
  labels.forEach((label,i)=>{
    const y=220*i+50;
    for(let j=0;j<6;j++)line(60,y+j*20,740,1,222);
    line(60,y-20,2,160);
    for(const x of [260,440,620,798])line(x,y,2,101);
    line(370,y,2,148); // 박자 기둥
    if(label){
      line(39,y+15,13,3);
      if(label===2)line(39,y+20,12,4);
      for(let j=0;j<6;j++)line(35,y+30+10*j,14,8);
    }
  });
  return Object.assign(frame,{getContext:()=>ctx,width:w,height:h});
}
async function batch(label,guitar,state){
  const f=page([label]);
  return Cap7.run({width:f.w,height:f.h,duration:2,grab:async(t,r,w,h)=>
    w===f.w&&h===f.h?f:Cap7.newFrame(w,h)},{mode:'page',region:{x:0,y:0,w:f.w,h:f.h},guitar,guitarState:state});
}
(async()=>{
  for(const n of [1,2]){
    const result=await TabScan.guitarPages([page([1,0]),page([0,2]),page([0,0])],n);
    const rows=result.flatMap(c=>c._guitarRows);
    assert.deepEqual(rows.map(r=>r.first),[1,5,9]);
    assert.deepEqual(rows.map(r=>r.label),[n,0,0]);
    assert.ok(rows.every(r=>r.bars.length===3));
    const state={};
    for(const label of [1,0,2,0]){
      const r=await batch(label,n,state);
      assert.equal(r.systems.length,state.active===n?1:0);
      if(label)assert.equal(state.active,label);
    }
  }
  assert.equal(await TabScan.guitarPages([page([1,2])],0,async()=>null),null);
  const html=fs.readFileSync(require.resolve('../viewer.html'),'utf8');
  const same=Function('return '+html.slice(html.indexOf('function samePartGrid('),html.indexOf('    function partMap(')))();
  const make=n=>({masterBars:Array.from({length:n},()=>({timeSignatureNumerator:4,timeSignatureDenominator:4}))});
  const base=make(96),other=make(96);
  assert.ok(same(base,other));assert.ok(!same(base,make(95)));
  other.masterBars[3].timeSignatureNumerator=3;assert.ok(!same(base,other));
  const near=Function('return '+html.slice(html.indexOf('function nearPartGrid('),html.indexOf('    function extendPartGrid(')))();
  const extend=Function('return '+html.slice(html.indexOf('function extendPartGrid('),html.indexOf('    function partMap(')))();
  const shorter=make(95);
  assert.ok(near(base,shorter) && near(shorter,base));
  assert.ok(!near(other,shorter) && !near(base,make(94)) && !near(make(4),make(5)));
  shorter.masterBars[0].isAnacrusis=true;assert.ok(!near(base,shorter));
  const pts=Array.from({length:96},(_,i)=>1.5*i+.5), sync={pts,beats:Array(95).fill(null),nudge:.1};
  const longer=extend(sync,95);
  assert.deepEqual(longer.pts,[...pts,144.5]);assert.equal(longer.beats.length,96);
  assert.equal(longer.nudge,.1);assert.equal(sync.pts.length,96);
  // 프렛 뒤에 얕은 붙임줄과 짧은 독립 기둥이 모두 찍힌 6선 TAB만 이음.
  function fixture(remaining,stem=true,arc=true) {
    const pixels=new Uint8Array(60*180*4).fill(255);
    const dot=(x,y)=>pixels.fill(0,(y*60+x)*4,(y*60+x)*4+3);
    if(stem)for(let y=135;y<=170;y++)dot(40,y);
    if(arc)for(let x=13;x<=34;x++)dot(x,Math.round(9+.06*(x-23)**2));
    const canvas={getContext:()=>({getImageData:()=>({data:pixels})})};
    const beats=[0,40,80,120+remaining*20].map((x,i)=>({units:i===3?4:2,
      notes:[{string:5,fret:i===2?8:6,pitch:i===2?72:70}],src:{x,low:170}}));
    beats.unshift({units:2,notes:[]});
    const tab={timeSig:[(12+remaining)/4,4],tuning:Array(6),bars:[{at:{top:20,page:0,gap:20},beats}],report:{}};
    TabScan.shortTies(tab,[canvas]);TabScan.shortTies(tab,[canvas]);
    return beats;
  }
  for(const len of [4,8]){
    const beats=fixture(len);
    assert.equal(beats.length,6);assert.equal(beats[4].src.writtenUnits,8);assert.equal(beats[4].units,len);
    assert.ok(beats[3].notes[0].tieOrigin && beats[4].notes[0].tieDest);
    assert.deepEqual(beats.slice(3).map(b=>b.notes[0].fret),[8,8,6]);
  }
  assert.equal(fixture(4,false).length,5);assert.equal(fixture(4,true,false).length,5);
  // 마디 번호와 실제 기둥을 함께 검사. 비어 있는 두 기둥만 빼면 4박이 되는 경우.
  function numberedFixture(printed, realStem) {
    const before=[2,2,2,2,2,2,4,2,2];
    const beats=before.map((u,i)=>({units:u/2,src:{x:45+40*i,low:190},notes:[{fret:5,string:2,fromStem:i===1||i===3}]}));
    const tab={report:{},timeSig:[4,4],tuning:[40,45,50,55,59,64],bars:[{beats,at:{
      printed,top:40,gap:20,raw:20,left:10,edge:450,page:0,review:{before}
    }}]};
    const canvas={getContext:()=>({getImageData(x,y,w,h){
      const data=new Uint8Array(4*w*h).fill(255);
      if(realStem)for(let j=150;j<=190;j++)data[((j-y)*w+85-x)*4+1]=0;
      return {data};
    }})};
    TabScan.printedRhythm(tab,[canvas]);
    return tab;
  }
  const recovered=numberedFixture(1,false);
  assert.deepEqual(recovered.bars[0].beats.map(t=>t.units),[2,2,2,2,4,2,2]);
  assert.equal(recovered.report.numberedBars,1);
  assert.equal(numberedFixture(1,true).bars[0].beats.length,9);
  assert.equal(numberedFixture(undefined,false).bars[0].beats.length,9);
  assert.equal(numberedFixture(3,false).report.numberedBars,undefined);
  require('../tabgp.js');
  const bendXml=TabGP.buildGpif({title:'bend',artist:'',tuning:[40,45,50,55,59,64],instrument:'electric',timeSig:[4,4],bpm:136,
    bars:[{beats:[1,2].map(bendSemitones=>({units:8,notes:[{string:3,fret:7,pitch:62,bendSemitones}]}))}]});
  assert.deepEqual([...bendXml.matchAll(/name="BendDestinationValue"><Float>([0-9]+)/g)].map(m=>+m[1]),[50,100]);
  assert(!bendXml.includes('name="Slide"'));
  const xml=TabGP.buildGpif({title:'test',artist:'',tuning:[40,45,50,55,59,64],instrument:'acoustic',timeSig:[4,4],bpm:136,
    bars:[{beats:Array.from({length:4},(_,i)=>({units:1,triplet:i<3,notes:[{string:2,fret:5,pitch:55}]}))}]});
  assert.equal((xml.match(/<PrimaryTuplet num="3" den="2"/g)||[]).length,1);
  assert.equal((xml.match(/<NoteValue>16th<\/NoteValue>/g)||[]).length,2);
  // 원본의 4/4 확인 + 마디선 + 대다수의 박자가 모두 맞아야 헤더를 복원한다.
  const bars=Array.from({length:12},(_,i)=>({printed:i+1,evs:Array.from({length:8},()=>({timed:true,units:2}))}));
  const report={};
  assert.deepEqual(TabScan.verifiedMeter(bars,[3,4],null,true,report),[4,4]);
  assert.deepEqual(report.headerMeter,[3,4]);
  assert.deepEqual(TabScan.verifiedMeter(bars,[3,4],null,false,{}),[3,4]);
  assert.deepEqual(TabScan.verifiedMeter(bars,[3,4],[3,4],true,{}),[3,4]);
  bars[5].printed=8;
  assert.deepEqual(TabScan.verifiedMeter(bars,[3,4],null,true,{}),[3,4]);
  bars[5].printed=6;
  bars.slice(0,7).forEach(b=>b.evs.length=6);
  assert.deepEqual(TabScan.verifiedMeter(bars,[3,4],null,true,{}),[3,4]);
  console.log('PASS 기타 구간, 마디선 보존, 파트 선택 취소, 영상 구간 연결과 박자표 비교');
})().catch(e=>{console.error(e);process.exitCode=1;});
