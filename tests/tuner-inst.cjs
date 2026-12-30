/* 튜너의 「둘 다 / 기타 / 베이스」 고르기 (2026-12-30 수호): 옆에서 다른 악기가 울려도 고른 악기만 읽고, 고른 것은 다음에도 그대로.
   여기서는 만든 소리(줄마다 배음 12개)로 되돌아감만 막는다. 처음 만들 때는 진짜 악기 녹음(bass-more·guitar-more, 맞춤에 쓰지 않은 베이스 7가지·기타 6가지)을 같은 크기로 섞어 쟀다(목표에서 15센트 안 / 틀린 음):
     베이스를 읽을 때 전 20% / 73% → 89% / 8%, 기타를 읽을 때 전 7% / 82% → 75% / 15%. 낮은 소리만 남기는 방법은 67% / 30%(베이스). 한 번 재는 시간 0.87ms → 0.2ms.
     음원 분리 모델(6악기)은 다른 섞음 12개에서 65% / 26%(이 방법 96% / 4%), 7.8초 조각에 한 코어로 4.1초.
   못 가르는 것: 베이스 레 줄(73Hz)과 드롭 D 기타 6번 줄은 같은 높이다. 진짜 마이크·진짜 연습실 소리는 재지 않았다. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined}),root=path.join(__dirname,'..');
 try{
  const ctx=await browser.newContext({viewport:{width:360,height:740}});
  await ctx.route('**/*',r=>{const f=path.join(root,new URL(r.request().url()).pathname.slice(1)||'index.html');return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
  const p=await ctx.newPage();await p.addInitScript(()=>{window.__tunerFake=true;});
  const open=()=>p.goto('http://sooho.test/tuner.html'),on=()=>p.locator('#tunerInst [aria-pressed=true]').innerText();
  await open();assert.equal(await on(),'둘 다','처음에는 전과 같이');
  const r=await p.evaluate(()=>{
   const SR=48000,N=16384,str=(f,g,mic)=>{const o=new Float32Array(N);for(let h=1;h<=12;h++){const q=f*h*Math.sqrt(1+5e-5*h*h),a=g/h*(mic&&q<100?.15:1);for(let i=0;i<N;i++)o[i]+=a*Math.sin(2*Math.PI*q*i/SR+h*1.7);}return o;};
   const add=(...a)=>a[0].map((v,i)=>a.reduce((s,x)=>s+x[i],0)),off=(f,t)=>f>0?1200*Math.log2(f/t):null;
   const B=[41.2,55,73.42,98],G=[82.41,110,146.83,196,246.94,329.63],out={bass:[],alone:[],gtr:[],plain:[]};
   for(const mic of [0,1]){
    for(const b of B)for(const g of G)out.bass.push([b,g,mic,off(__tunerPick(add(str(b*1.008,.1,mic),str(g*.993,.1,mic)),SR),b*1.008)]);
    for(const g of G)out.alone.push([g,mic,__tunerPick(str(g,.1,mic),SR)]);
   }
   for(const b of B)for(const g of G)out.gtr.push([b,g,off(__tunerPick(add(str(b*1.008,.1),str(g*.993,.1)),SR,true),g*.993)]);
   for(const g of G)out.plain.push(__tunerPick(str(g,.1),SR,true));
   return out;});
  const miss=a=>a.filter(x=>x.at(-1)===null||Math.abs(x.at(-1))>8);
  assert.deepEqual(miss(r.bass),[],'기타가 울려도 베이스');
  assert.deepEqual(r.alone.filter(x=>x[2]!==0),[],'기타만 울리면 베이스 화면은 가만히');
  assert.ok(miss(r.gtr).length<=r.gtr.length*.2,'베이스가 울려도 기타: '+JSON.stringify(miss(r.gtr)));
  assert.ok(r.plain.every(f=>f<0),'베이스가 없으면 기타는 전처럼 읽는다');
  await p.locator('#tunerInst button',{hasText:'베이스'}).click();assert.equal(await on(),'베이스');
  await open();assert.equal(await on(),'베이스','다시 열어도 그대로');
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('#tunerInst button')].every(b=>{const q=b.getBoundingClientRect();return q.left>=0&&q.right<=innerWidth&&q.height>=40;})),'좁은 화면');
  await p.locator('#tunerInst button',{hasText:'둘 다'}).click();await open();assert.equal(await on(),'둘 다');
  console.log('PASS tuner instrument choice');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
