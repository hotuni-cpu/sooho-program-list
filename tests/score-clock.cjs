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

// 실제 게이지에 전달되는 문구와 너비도 검사한다. 파트마다 shUp이 0~100%를 반복한다.
(async()=>{
  const vm=require('node:vm'), source=html.slice(html.indexOf('  function scoreClock('),html.indexOf('  function gaugeSet('));
  const label={},detail={},bar={style:{}},row={offsetParent:{},offsetWidth:360,
    getBoundingClientRect:()=>({width:360,height:16,left:0,top:0}),
    classList:{toggle(){},remove(){},add(){}},
    querySelector:k=>({'.g-in':bar,'.g-pc':label,'.g-what':detail})[k]};
  let ms=0,cleanup,render;
  const GAUGE={jobs:new Map()},S={score:{},layoutReady:true};
  const c=vm.createContext({GAUGE,S,performance:{now:()=>ms},localStorage:storage,
    clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),toast(){},gaugeEl:()=>({}),
    clearInterval(){},setInterval:()=>1,setTimeout:(fn,n)=>{if(n===80)render=fn;else cleanup=fn;},
    document:{getElementById:()=>row,querySelectorAll:()=>[],elementFromPoint:()=>null},
    openFiles:files=>{S.curFiles=files;S.layoutReady=false;return true;}});
  vm.runInContext(source,c);
  const p=c.scoreProgress([{}],true,true);
  assert.equal(c.scoreProgress([{}],true),null);
  ms=3000;c.gaugeDraw();assert.equal(bar.style.width,'0%');
  p.show('판독',{phase:'page',pages:3});ms+=5000;
  p.show('파일',{phase:'pack'});ms+=600;
  let prev=0;
  for(let i=1;i<=3;i++){
    p.show('파트 '+i,{phase:'merge',item:i,count:3});
    for(const n of [0,.5,1,0]){
      GAUGE.jobs.set('shUp',n);ms+=500;c.gaugeDraw();
      const value=parseInt(label.textContent);
      assert(value>=prev && value<100 && bar.style.width===value+'%');
      assert(detail.textContent.includes('파트 '+i));prev=value;
    }
  }
  GAUGE.jobs.delete('shUp');p.end(true);p.end(false);
  assert.match(label.textContent,/^100% · 총 14\.6초$/);
  ms+=3000;c.gaugeDraw();assert.match(label.textContent,/14\.6초/);
  const p2=c.scoreProgress([{}],false);cleanup();
  assert.equal(bar.style.width,'0%');
  const pending=p2.open({});
  await Promise.resolve();
  assert(render);ms+=500;render();assert(!GAUGE.scan.done);
  S.score={};ms+=500;render();assert(!GAUGE.scan.done);
  ms+=800;S.layoutReady=true;render();
  assert(await pending);p2.end(true);
  assert.match(label.textContent,/^100% · 총 1\.8초$/);
  const p3=c.scoreProgress([{}],false),stale=p3.open({});
  await Promise.resolve();S.curFiles=[{}];render();assert.equal(await stale,false);
  p3.end(false);assert(!GAUGE.scan && !GAUGE.jobs.size);
  console.log('공유 진행 3회, 중복 실행, 완료 시각, 렌더링 대기, 다른 파일 전환 통과');
})().catch(e=>{console.error(e);process.exitCode=1;});
