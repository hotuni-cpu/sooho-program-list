'use strict';
/* 13번 = 7번 판독기 + 14번과 함께 쓰는 영상 나누기·PDF·저장(capture14.js).
   GP 판독만 정밀 판독기(pair-reader.js)로 바꾼다. 타브에 인쇄된 기둥·빔·점·쉼표·빗금과 벤딩·붙임줄·슬라이드를 직접 읽는다. */
const greyOf=f=>{const g=new Uint8Array(f.w*f.h);for(let i=0;i<g.length;i++)g[i]=(f.data[i*4]*77+f.data[i*4+1]*150+f.data[i*4+2]*29)>>8;return {w:f.w,h:f.h,g};};
const engine14=localRow;
localRow=async function(row,bpm,start){
  const c=picture(row);
  c._guitarRows=[{...row.grid,first:start,label:row.left>.045}];
  const r=await TabScan.recognize([c],{bpm,capturePair:Cap7.pairedFrets,ai:false,archive:false,lyrics:false,chords:false,solfa:false,fresh:true});
  Cap7.alignPairedRhythm(r.tab,r.models,r.canvases);
  const m=r.models[0]||{};
  row.engine=r.tab.bars;
  row.heard=(m.noteBeat?.systems||[]).flatMap(s=>s.bars.map(b=>({x0:b.x0,x1:b.x1,units:b.units,events:b.events.map(e=>({x:e.x,units:e.units,rest:!!e.rest}))})));
  // 엔진이 그림을 키우거나 잘랐으면 자리가 달라진다. 같은 크기일 때만 숫자 자리를 넘긴다
  const k=r.canvases?.[0];
  row.digits=!k||k.width===c.width&&k.height===c.height?(m.digits||[]).map(d=>({label:d.label,x:d.x,y:d.y,box:d.box})):[];
  return r.tab.bars;
};
localGp=async function(rows,title,part,bpm,signal,report){
  for(const [i,row] of rows.entries()){
    signal.throwIfAborted();report(i);
    await new Promise(r=>setTimeout(r,5));
    if(row.tab)await localRow(row,bpm,1);
  }
  const list=rows.map(r=>({f:greyOf(r.f),digits:r.digits||[],heard:r.heard||[]}));
  const read=PairReader.toTab(list),bars=[],review=[],by=rows.map(()=>[]);
  for(const b of read.bars)by[b.at.page].push(b);
  rows.forEach((row,i)=>{
    const start=bars.length+1;let got=by[i],own=got.length===row.count;
    // 정밀 판독이 안 되는 줄(오선이 없는 타브 등)은 7번 엔진이 읽은 것을 쓴다. 어느 쪽이든 마디는 없애지 않는다
    if(!own&&row.tab&&row.engine?.length===row.count)got=row.engine;
    else if(!own)got=Array.from({length:row.count},(_,k)=>got[k]||{beats:[{units:16,notes:[],rest:true}]});
    got.forEach((b,k)=>{if(row.tab&&(!own||b.at?.sure===false))review.push(start+k);});
    bars.push(...got.map(b=>({beats:b.beats})));
  });
  review.label='확신이 낮은 마디 · 원본과 대조';
  const tab={tuning:[40,45,50,55,59,64],title,artist:'',capo:0,key:{accidentals:0},bpm,instrument:'electric',timeSig:[4,4],bars,systems:rows.map(r=>r.count)};
  return {bytes:TabGP.writeGp(tab,{instrumentInfo:{...TabGP.INSTRUMENTS.electric,name:part},keepX:true}),review};
};
