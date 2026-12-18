// node tests/score-clock.cjs — 실제 시간을 기다리지 않고 쪽별 진행 신호를 재생한다.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../viewer.html'),'utf8');
const code=html.slice(html.indexOf('  function scoreClock('),html.indexOf('  function scoreProgress('));
const db=new Map(),storage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)};
const clock=Function('localStorage','clamp',code+';return scoreClock')(storage,(x,a,b)=>Math.max(a,Math.min(x,b)));
let t=0,pct=0;
const job=clock(1,true,()=>t);
function run(step,sec) {
  job.update(step);
  for(const part of [.1,.9]){
    t+=sec*part;
    const e=job.read();
    assert(e.pct>=pct && e.pct<=.99 && e.left>0 && e.total>=e.elapsed);
    assert(Math.abs(e.total-e.left-e.elapsed)<1e-6);
    pct=e.pct;
  }
}
for(let item=1;item<=5;item++) run({phase:'pdf',item,count:5,pages:5},.42);
for(let page=1;page<=5;page++) {
  run({phase:'page',page,pages:5},3.5);
  for(const phase of ['chord','lyric']) for(let item=1;item<=16;item++)
    run({phase,page,item,count:16,multi:true},.02);
}
run({phase:'number',item:1,count:1},.2);
for(let page=1;page<=5;page++){
  for(const phase of ['mc','ml'])for(let item=1;item<=39;item++) {
    run({phase,page,item,count:39},.025);
    if(page===5 && phase==='mc' && item===25)assert(pct>.8 && pct<.99);
  }
}
job.pause();const time=job.read().elapsed;t+=95;job.resume();
assert(Math.abs(job.read().elapsed-time)<1e-6);
run({phase:'pack'},.5);
job.finish(true);
const stats=db.get('gpv.scoreSeconds.v1');
assert(JSON.parse(stats).page>2.6);
const next=clock(1,false,()=>t);
assert.equal(next.read().pct,0);
next.update({phase:'page',page:1,pages:1});t+=20;assert(next.read().late);
next.update({phase:'pack'});next.finish(false);
assert.equal(db.get('gpv.scoreSeconds.v1'),stats);
console.log('5쪽, 코드·가사 전환, 남은 시간, 선택 대기, 지연, 취소와 재시작 통과');
