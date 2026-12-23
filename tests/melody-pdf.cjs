// node tests/melody-pdf.cjs — 오선 멜로디 PDF 직접 읽기. 실제 악보는 넣지 않고 같은 방식의 PDF 명령을 만들어 확인한다.
const assert=require('node:assert/strict');require('../melody-pdf.js');
const names=['save','restore','transform','paintFormXObjectBegin','paintFormXObjectEnd','setLineWidth','beginText','setFont','setTextMatrix','setCharSpacing','setWordSpacing','setHScale','setTextRise','setLeading','moveText','setLeadingMoveText','nextLine','showText','constructPath','stroke','closeStroke','fill','eoFill','fillStroke','eoFillStroke','closeFillStroke','closeEOFillStroke','endPath','moveTo','lineTo','curveTo','curveTo2','curveTo3','rectangle'];
const OPS=Object.fromEntries(names.map((n,i)=>[n,i+1])), G=5;
function pdf(rows){
  const fn=[],ar=[],op=(n,...a)=>{fn.push(OPS[n]);ar.push(a);};
  const line=(x0,y0,x1,y1,w=.6)=>{op('setLineWidth',w);op('constructPath',[OPS.moveTo,OPS.lineTo],[x0,y0,x1,y1]);op('stroke');};
  const text=(font,u,x,y,size=20,w=300)=>{op('setFont',font,size);op('setTextMatrix',1,0,0,1,x,y);for(const [k,c] of [...u].entries()){if(k)op('setTextMatrix',1,0,0,1,x+k*size*w/1000,y);op('showText',[{unicode:c,width:w}]);}};
  const api={
    note(bot,x,step,kind,o={}){const y=bot+step*G/2;text('M',{q:'œ',h:'˙',w:'w'}[kind],x,y);const sx=x+(o.down?0:6);if(kind!=='w')line(sx,y,sx,y+(o.down?-17:17));if(o.flag)text('M','j',sx,y+17);if(o.dot)text('M','.',x+9,y);return [sx,y+17];},
    beam(a,b){op('constructPath',[OPS.moveTo,OPS.lineTo,OPS.lineTo,OPS.lineTo],[a[0],a[1],b[0],b[1],b[0],b[1]-2.4,a[0],a[1]-2.4]);op('eoFill');},
    tie(x0,x1,y){op('constructPath',[OPS.moveTo,OPS.curveTo],[x0,y,x0+3,y+4,x1-3,y+4,x1,y]);op('eoFill');},
    text,line,bar(bot,x,w){line(x,bot+4*G,x,bot,w);},dots(bot,x){text('M','.',x,bot+1.5*G);text('M','.',x,bot+2.5*G);}
  };
  rows.forEach((draw,i)=>{const bot=700-i*90;for(let k=0;k<5;k++)line(40,bot+k*G,560,bot+k*G);text('M','&',44,bot+G);text('M','#',60,bot+4*G);draw(api,bot);});
  const fonts={M:{name:'AAAAAA+Maestro',fontMatrix:[.001]},T:{name:'Times',fontMatrix:[.001]},A:{name:'Arial',fontMatrix:[.001]},K:{name:'Batang',fontMatrix:[.001]}};
  const page={getOperatorList:async()=>({fnArray:fn,argsArray:ar.map((a,i)=>fn[i]===OPS.setTextMatrix?a:a)}),commonObjs:{get:k=>fonts[k]}};
  return {OPS,getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>page})})};
}
const four=(P,b,x,s)=>[0,1,2,3].forEach(k=>P.note(b,x+k*25,s,'q'));
(async()=>{
  const lib=pdf([(P,b)=>{
    P.text('T','= 96',60,b+45,10,500);P.text('M','c',70,b+10);
    // 1마디: 점4분 8분 2분(붙임줄), 코드 F#m, 가사
    P.note(b,90,1,'q',{dot:1});P.note(b,125,2,'q',{flag:1});P.note(b,150,3,'h');P.tie(157,196,b+12);
    P.text('A','F',88,b+32,10,600);P.text('M','#',94.5,b+35,14,240);P.text('A','m',98,b+32,10,700);
    P.text('K','봄',90,b-20,9,900);P.text('K','비',126,b-20,9,900);P.text('K','－',150,b-20,9,900);
    P.bar(b,190);P.note(b,195,3,'q');four(P,b,220,4);P.bar(b,330);
    P.bar(b,333,2.4);P.dots(b,338);four(P,b,350,0);P.bar(b,460);P.text('T','1.',464,b+32,8,300);four(P,b,470,1);P.dots(b,554);P.bar(b,557);P.bar(b,560,2.4);
  },(P,b)=>{
    P.text('T','1.',74,b+32,8,300);four(P,b,80,2);P.bar(b,190);
    const a=P.note(b,200,1,'q'),c=P.note(b,215,1,'q');P.beam(a,c);P.text('M','Œ',235,b+10);P.text('M',String.fromCharCode(0xF0EE),260,b+10);P.bar(b,330);P.note(b,400,1,'w');P.bar(b,560);
  }]);
  const t=await MelodyPdf.read(new Uint8Array(1),lib,'시험');
  assert.equal(t,null,'열 마디 중 하나 넘게 틀리면 기존 판독기로 넘긴다');
  const good=pdf([(P,b)=>{
    P.text('T','= 96',60,b+45,10,500);P.text('M','c',70,b+10);
    P.note(b,90,1,'q',{dot:1});P.note(b,125,2,'q',{flag:1});P.note(b,150,3,'h');P.tie(157,196,b+12);
    P.text('A','F',88,b+32,10,600);P.text('M','#',94.5,b+35,14,240);P.text('A','m',98,b+32,10,700);
    P.text('K','봄',90,b-20,9,900);P.text('K','비',126,b-20,9,900);
    P.bar(b,190);P.note(b,195,3,'h');[225,245,265].forEach(x=>P.note(b,x,4,'q'));P.text('T','3',247,b+45,8,500);P.bar(b,330);
    P.bar(b,333,2.4);P.dots(b,338);four(P,b,350,0);P.bar(b,460);P.text('T','1.',464,b+32,8,300);four(P,b,470,1);P.dots(b,554);P.bar(b,557);P.bar(b,560,2.4);
  },(P,b)=>{
    P.text('T','1.',74,b+32,8,300);four(P,b,80,2);P.bar(b,190);
    const a=P.note(b,200,1,'q'),c=P.note(b,215,1,'q');P.beam(a,c);P.text('M','Œ',235,b+10);P.text('M',String.fromCharCode(0xF0EE),260,b+10);P.bar(b,330);P.note(b,400,1,'w');P.bar(b,560);
  }]);
  const r=await MelodyPdf.read(new Uint8Array(1),good,'시험');
  assert.deepEqual(r.report.order,[1,2,3,4,3,5,6,7]);assert.equal(r.bpm,96);assert.equal(r.key.name,'G');assert.deepEqual(r.doubt,[]);
  const b=r.bars.map(x=>x.beats.map(e=>(e.notes.map(n=>(n.tieDest?'~':'')+n.pitch).join()||'r')+(e.triplet?'t':'')+':'+e.units).join(' '));
  assert.equal(b[0],'66:6 67:2 69:8');            // G장조의 파는 파#
  assert.equal(b[1],'~69:8 71t:4 71t:4 71t:4');
  assert.equal(b[6],'66:2 66:2 r:4 r:8');assert.equal(b[7],'66:16');
  assert.equal(r.bars[0].beats[0].chord,'F#m');assert.deepEqual(r.bars[0].beats.map(e=>e.lyric),['봄','비',undefined]);
  // D.S. al Coda
  const B=Array.from({length:10},()=>({}));B[2].start=true;B[5].end=true;B[4].ending=1;
  assert.deepEqual(MelodyPdf.playOrder(B,{segno:3,toCoda:7,jump:8,coda:9,fine:-1}).map(o=>o.i),[0,1,2,3,4,5,2,3,6,7,8,3,6,7,9]);
  console.log('PASS 음높이·길이·붙임줄·셋잇단·코드·가사, 도돌이표·1번 끝·D.S. al Coda, 틀리면 넘기기');
})().catch(e=>{console.error(e);process.exit(1);});
