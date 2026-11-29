/* 인식 엔진 회귀 시험: 정답을 아는 시험용 TAB 악보를 만들어 V4 엔진의 숫자 인식 정확도를 잰다.
   실행: 저장소 폴더에서  node tests/bench.js   (playwright 와 chromium 필요)
   엔진을 고친 뒤 이 숫자가 내려가면 회귀(전보다 나빠짐)이다. */
const {chromium}=require('playwright');const path=require('path');const root=path.resolve(__dirname,'..');
const CASES=[{name:'보통 (줄 간격 14)',opt:{}},{name:'작게 (10)',opt:{gap:10}},{name:'크게 (20)',opt:{gap:20}},{name:'두 자리 많음',opt:{twoDigit:.5}},{name:'두 자리 작게',opt:{twoDigit:.5,gap:10}}];
(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.goto('file://'+root+'/ytcapture.html');await p.waitForTimeout(800);await p.addScriptTag({path:root+'/tests/synth.js'});
for(const cs of CASES){const a=await p.evaluate(cs=>{let t=0,ok=0,w=0,m=0,x=0;for(let sd=1;sd<=4;sd++){const {canvas,truth}=SynthTab.makeTab(sd*7919,cs.opt);const mo=ScoreV4.analyze(canvas,{first:true});const r=SynthTab.score(mo,truth);t+=r.truth;ok+=r.ok;w+=r.wrong;m+=r.miss;x+=r.extra;}return {정확도:+(ok/t*100).toFixed(1)+'%',맞음:ok,틀림:w,놓침:m,헛것:x,전체:t};},cs);
console.log(cs.name.padEnd(16),JSON.stringify(a));}
await b.close();})();
