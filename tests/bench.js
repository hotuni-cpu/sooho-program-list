/* 인식 엔진 회귀 시험: 정답을 아는 시험용 TAB 악보를 만들어 V4 엔진의 숫자 인식 정확도를 잰다.
   실행: 저장소 폴더에서  node tests/bench.js   (playwright 와 chromium 필요)
   엔진을 고친 뒤 이 숫자가 내려가면 회귀(전보다 나빠짐)이다. */
const {chromium}=require('playwright');const path=require('path');const root=path.resolve(__dirname,'..');
const CASES=[{name:'보통 (줄 간격 14)',opt:{}},{name:'작게 (10)',opt:{gap:10}},{name:'크게 (20)',opt:{gap:20}},{name:'두 자리 많음',opt:{twoDigit:.5}},{name:'두 자리 작게',opt:{twoDigit:.5,gap:10}}];
(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.goto('file://'+root+'/ytcapture.html');await p.waitForTimeout(800);await p.addScriptTag({path:root+'/tests/synth.js'});
for(const cs of CASES){const a=await p.evaluate(cs=>{let t=0,ok=0,w=0,m=0,x=0;for(let sd=1;sd<=4;sd++){const {canvas,truth}=SynthTab.makeTab(sd*7919,cs.opt);const mo=ScoreV4.analyze(canvas,{first:true});const r=SynthTab.score(mo,truth);t+=r.truth;ok+=r.ok;w+=r.wrong;m+=r.miss;x+=r.extra;}return {정확도:+(ok/t*100).toFixed(1)+'%',맞음:ok,틀림:w,놓침:m,헛것:x,전체:t};},cs);
console.log(cs.name.padEnd(16),JSON.stringify(a));}
// 사진 -> 기타프로 타브 자료: 마디 안의 박(세로줄)이 줄·프렛까지 정답과 같은 비율
const gp=await p.evaluate(()=>{let ok=0,tot=0,bars=0,barsOk=0;for(let sd=1;sd<=4;sd++){const {canvas,truth}=SynthTab.makeTab(sd*104729,{});const tab=TabScan.toTab([ScoreV4.analyze(canvas,{first:true})],{});
  const cols={};truth.digits.forEach(d=>{const k=Math.round(d.x);(cols[k]=cols[k]||[]).push(d);});const ms=[];Object.keys(cols).map(Number).sort((x,y)=>x-y).forEach(x=>{const m=truth.bars.findIndex(bx=>bx>x)-1;(ms[m]=ms[m]||[]).push(cols[x].map(d=>(5-d.string)+':'+d.v).sort().join('+'));});
  const got=tab.bars.map(b=>b.beats.filter(bt=>bt.notes.length).map(bt=>bt.notes.map(n=>n.string+':'+n.fret).sort().join('+')));bars+=ms.length;if(tab.bars.length===ms.length)barsOk++;
  ms.forEach((m,i)=>m.forEach((v,j)=>{tot++;if(got[i]&&got[i][j]===v)ok++;}));}return {박_정확도:+(ok/tot*100).toFixed(1)+'%',맞은박:ok,전체박:tot,마디수_맞은악보:barsOk+'/4'};});
console.log('사진→기타프로'.padEnd(16),JSON.stringify(gp));
// 베이스 악보 모양(4줄·위쪽 기둥·오선 안 쉼표·X 뮤트·빠르기): 실제 악보 「퇴사할게여」에서 틀린 것을 본뜬 시험. 글자 인식(코드 이름)은 뺌
const bass=await p.evaluate(()=>{let ok=0,tot=0,tempo=0,x=0,xt=0;for(let sd=1;sd<=6;sd++){const {canvas,truth}=SynthTab.makeBass(sd*13,{});const m=ScoreV4.analyze(canvas,{first:true});const tab=TabScan.toTab([m],{});
  if(tab.bpm===truth.tempo)tempo++;
  truth.bars.forEach((bar,i)=>bar.forEach((e,j)=>{tot++;const g=tab.bars[i]&&tab.bars[i].beats[j];if(!g)return;const w=e.rest?'r'+e.units:e.notes.map(n=>(3-n.line)+':'+n.v).join('+')+'/'+e.units,h=g.notes.length?g.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).join('+')+'/'+g.units:'r'+g.units;if(w===h)ok++;if(!e.rest&&e.notes[0].v==='X'){xt++;if(g.notes[0]&&g.notes[0].dead)x++;}}));}
  return {박_정확도:+(ok/tot*100).toFixed(1)+'%',맞은박:ok,전체박:tot,빠르기_맞음:tempo+'/6',X음_맞음:x+'/'+xt};});
console.log('베이스 악보 모양'.padEnd(16),JSON.stringify(bass));
// 슬라이드 아웃(2026-11-29 수호 설명: X 뒤 꼬리 = 뮤트가 아니라 위/아래로 끝까지 미끄러지는 음). 꼬리 없는 악보에서 헛것이 없는지도 잼
const slide=await p.evaluate(()=>{let ok=0,tot=0,xok=0,xt=0,fake=0;for(let sd=1;sd<=6;sd++){const {canvas,truth}=SynthTab.makeBass(sd*17,{xRate:.3,slideOut:.5});const m=ScoreV4.analyze(canvas,{first:true});const tab=TabScan.toTab([m],{});
  truth.bars.forEach((bar,i)=>bar.forEach((e,j)=>{if(e.rest||e.notes[0].v!=='X')return;const g=tab.bars[i]&&tab.bars[i].beats[j],n=g&&g.notes[0];if(e.notes[0].out){tot++;if(n&&!n.dead&&n.slide===(e.notes[0].out==='down'?4:8))ok++;}else{xt++;if(n&&n.dead)xok++;}}));
  const plain=SynthTab.makeBass(sd*13,{});fake+=(TabScan.toTab([ScoreV4.analyze(plain.canvas,{first:true})],{}).report.slideOut||0);
  const gt=SynthTab.makeTab(sd*7,{});fake+=(TabScan.toTab([ScoreV4.analyze(gt.canvas,{first:true})],{}).report.slideOut||0);}
  return {슬라이드아웃_맞음:ok+'/'+tot,꼬리없는X_뮤트유지:xok+'/'+xt,꼬리없는악보_헛것:fake};});
console.log('슬라이드 아웃'.padEnd(16),JSON.stringify(slide));
// 줄을 뚫고 올라가는 기둥(끝 줄 위 숫자에서 줄 위 빔까지): 실제 2단 베이스 악보에서 기둥을 마디선으로 보고 숫자 2 를 11 로 읽던 실수를 본뜬 시험
const thru=await p.evaluate(()=>{let ok=0,tot=0,barOk=0;for(const G of [16,24]){const c=document.createElement('canvas');c.width=G*40;c.height=G*9;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.strokeStyle='#000';x.fillStyle='#000';x.lineWidth=Math.max(1,G*.05);
  const top=G*3.5,L=G*2,R=G*38;for(let i=0;i<4;i++){x.beginPath();x.moveTo(L,top+i*G);x.lineTo(R,top+i*G);x.stroke();}
  const bars=[L,G*14,G*26,R];bars.forEach(bx=>{x.beginPath();x.moveTo(bx,top);x.lineTo(bx,top+3*G);x.stroke();});
  const notes=[[5,3,'2'],[8,3,'3'],[11,2,'2'],[17,3,'2'],[20,3,'5'],[23,3,'3'],[29,3,'2'],[32,2,'3'],[35,3,'2']];x.font='bold '+G*.9+'px Times New Roman,serif';x.textAlign='center';x.textBaseline='middle';
  notes.forEach(([nx,li,v])=>{const X=nx*G,Y=top+li*G;x.fillStyle='#fff';x.fillRect(X-G*.3,Y-G*.4,G*.6,G*.8);x.fillStyle='#000';x.fillText(v,X,Y+G*.03);x.beginPath();x.moveTo(X,Y-G*.45);x.lineTo(X,top-G*1.4);x.stroke();});
  x.lineWidth=G*.2;[[5,8],[17,23],[29,35]].forEach(([a,b2])=>{x.beginPath();x.moveTo(a*G,top-G*1.4);x.lineTo(b2*G,top-G*1.4);x.stroke();});
  const m=ScoreV4.analyze(c,{first:true}),s=m.staves[0];if(!s)continue;const inner=s.bars.filter(bx=>bx>L+G&&bx<R-G);if(inner.length===2&&Math.abs(inner[0]-G*14)<3&&Math.abs(inner[1]-G*26)<3)barOk++;
  notes.forEach(([nx,li,v])=>{tot++;const d=m.digits.filter(d=>!d.reject&&Math.abs(d.x-nx*G)<G*.4&&Math.abs(d.y-(top+li*G))<G*.3);if(d.length===1&&String(d[0].label)===v)ok++;});}
  return {숫자_맞음:ok+'/'+tot,마디선_맞은악보:barOk+'/2'};});
console.log('줄 뚫는 기둥'.padEnd(16),JSON.stringify(thru));
// 지워진 붙임줄 뒤 음(2026-12-01 수호가 보낸 그림: 숫자는 지워지고 줄만 끊긴 자리 + 기둥 = 앞 음에 이어지는 음. 전에는 그 박을 빼먹어 뒤 음이 당겨지고 끝에 쉼표가 붙었다)
const ghost=await p.evaluate(()=>{let ok=0,tot=0,fake=0;for(const G of [12,18,28])for(const erase of [true,false]){const c=document.createElement('canvas');c.width=G*30;c.height=G*9;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.strokeStyle='#000';x.fillStyle='#000';x.lineWidth=Math.max(1,G*.05);
  const top=G*4,L=G*2,R=G*28;for(let i=0;i<4;i++){x.beginPath();x.moveTo(L,top+i*G);x.lineTo(R,top+i*G);x.stroke();}[L,R].forEach(bx=>{x.beginPath();x.moveTo(bx,top);x.lineTo(bx,top+3*G);x.stroke();});
  const notes=[[5,2,'4'],[9,1,'4'],[12,1,'4',1],[15,1,'4'],[18,2,'4'],[21,3,'2']];x.font='bold '+G*.9+'px Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';
  notes.forEach(([nx,li,v,gone])=>{const X=nx*G,Y=top+li*G;x.fillStyle='#fff';x.fillRect(X-G*.36,Y-G*.45,G*.72,G*.9);x.fillStyle='#000';if(!(gone&&erase))x.fillText(v,X,Y+G*.03);x.lineWidth=Math.max(1,G*.06);x.beginPath();x.moveTo(X,top-G*.5);x.lineTo(X,top-G*2.3);x.stroke();});
  x.lineWidth=G*.22;x.beginPath();x.moveTo(9*G,top-G*2.3);x.lineTo(21*G,top-G*2.3);x.stroke();
  const tab=TabScan.toTab([ScoreV4.analyze(c,{first:true})],{}),bs=(tab.bars[0]||{beats:[]}).beats.filter(b=>b.notes.length);
  if(erase){tot++;const g=bs[2]&&bs[2].notes[0];if(bs.length===6&&g&&g.tieDest&&g.fret===4&&g.string===2&&bs[3].notes[0].fret===4&&!bs[3].notes[0].tieDest)ok++;}else fake+=(tab.report.tieGhost||0);}
  return {지워진음_붙임줄로:ok+'/'+tot,안지운악보_헛것:fake};});
console.log('지워진 붙임줄'.padEnd(16),JSON.stringify(ghost));
// 그림체 사전(learn.js styleHarvest/styleApply): 확신한 모양을 모은 뒤 확신 못 한 숫자를 읽었을 때 정확도가 떨어지지 않고 오르는지 (작은 악보·두 자리 많은 악보)
const style=await p.evaluate(()=>{const out={};for(const [nm,opt] of [['작게',{gap:10}],['두자리작게',{twoDigit:.5,gap:10}],['보통',{}]]){let ok0=0,ok1=0,w0=0,w1=0,t=0,fx=0;localStorage.removeItem('sooho.styleBook.v1');for(let sd=1;sd<=4;sd++){const {canvas,truth}=SynthTab.makeTab(sd*7919,opt);const m=ScoreV4.analyze(canvas,{first:true});const a=SynthTab.score(m,truth);ScoreLearn.styleHarvest([m],'bench-'+nm,[canvas]);fx+=ScoreLearn.styleApply([m],'bench-'+nm,ScoreV3.eligible);const c=SynthTab.score(m,truth);t+=a.truth;ok0+=a.ok;ok1+=c.ok;w0+=a.wrong;w1+=c.wrong;}out[nm]={맞음:ok0+'→'+ok1,틀림:w0+'→'+w1,사전으로읽음:fx,전체:t};}localStorage.removeItem('sooho.styleBook.v1');return out;});
console.log('그림체 사전'.padEnd(16),JSON.stringify(style));
await b.close();})();
