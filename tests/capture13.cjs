// node tests/capture13.cjs · 네트워크·개인 영상 없이: 13번이 두 기타를 나눠 PDF 2개·GP 2개를 만드는지
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{const browser=await chromium.launch();try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{const f=path.join(__dirname,'..',decodeURIComponent(new URL(r.request().url()).pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.abort();});
  await page.goto('https://test.invalid/capture13.html');await page.waitForTimeout(500);
  const draw=`window.row=(num,left,rest)=>{const c=document.createElement('canvas');c.width=1920;c.height=420;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,1920,420);g.fillStyle='#000';
    for(let j=0;j<5;j++)g.fillRect(left,110+j*12,1855-left,1);if(!rest)for(let j=0;j<6;j++)g.fillRect(left,220+j*20,1855-left,1);
    for(const x of [left,540,980,1415,1854])g.fillRect(x,110,1,rest?49:211);
    if(num){g.font='italic 22px serif';g.fillText(num,left+4,90);}
    if(!rest)for(const x of [200,650,1100,1500]){g.fillStyle='#fff';g.fillRect(x-7,272,14,16);g.fillStyle='#000';g.font='19px sans-serif';g.textAlign='center';g.fillText('5',x,287);g.textAlign='left';}return c;};
    window.shot=(c,t)=>({f:{w:c.width,h:c.height,data:c.getContext('2d').getImageData(0,0,c.width,c.height).data},t});`;
  await page.evaluate(draw);
  const split=await page.evaluate(()=>{
    const run=l=>{const d=Pair13.divide(Pair13.units(l));return [d.how,...d.bars,d.sure];};
    const turn=[];for(const p of [0,1])for(let i=0;i<7;i++)turn.push(shot(row(i?1+i*4:'',60,p&&i===2),p*90+i*12));
    const stack=[];for(let i=0;i<6;i++){stack.push(shot(row(i?1+i*4:'',60),i*12));stack.push(shot(row('',60,i===3),i*12));}
    // 한 기타가 한 화면에 두 줄씩 나오는 악보를 위아래 두 기타로 착각하지 않는다
    const one=[];for(let i=0;i<12;i++)one.push(shot(row(i?1+i*4:'',60),Math.floor(i/2)*24));
    const o=Pair13.divide(Pair13.units(one));
    return [run(turn),run(stack),[o.how==='stack',o.sure]];
  });
  assert.deepEqual(split,[['turn',28,28,true],['stack',24,24,true],[false,false]]);
  // 화면 전체: 캡처만 가짜로 바꾸고 나머지는 진짜
  const made=await page.evaluate(async()=>{
    const S=__cap7;S.systems=[];for(const p of [0,1])for(let i=0;i<5;i++)S.systems.push({src:row(i?1+i*4:'',60,p&&i===2),g:20,on:true,flow:false,t:p*70+i*12});
    S.requestedPart=3;S.fileName='시험.mp4';S.vdur=140;document.querySelector('#title').value='시험';
    const saved=[];URL.createObjectURL=b=>{saved.push(b);return 'blob:x';};
    document.querySelector('#duoMake').disabled=false;document.querySelector('#duoMake').click();
    for(let i=0;i<600&&document.querySelector('#duoZip').disabled;i++)await new Promise(r=>setTimeout(r,100));
    return [document.querySelector('#duoBars1').textContent,document.querySelector('#duoBars2').textContent,document.querySelector('#duoSay').textContent,[...document.querySelectorAll('#duoCard .get button')].map(b=>b.disabled),S.systems.map(s=>s.duo).join('')];
  });
  assert.match(made[0],/^20마디/);assert.match(made[1],/^20마디/);assert.match(made[2],/두 기타 모두 20마디/);assert.deepEqual(made[3],[false,false,false,false]);assert.equal(made[4],'1111122222');
  // 기타 하나만 고르면 7번 화면 그대로
  await page.waitForFunction(()=>!__cap7.busy);
  await page.evaluate(()=>document.querySelector('input[name=guitar][value="1"]').click());
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#duoCard').offsetParent===null,document.querySelector('#finishBtn').offsetParent!==null]),[true,true]);
  assert.deepEqual(errors,[]);console.log('capture13 OK');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
