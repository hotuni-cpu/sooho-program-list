// node tests/capture13.cjs · 네트워크·개인 영상 없이: 13번이 정밀 판독기를 쓰고, 못 읽는 줄도 마디 수를 지키는지
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{const browser=await chromium.launch();try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{const f=path.join(__dirname,'..',path.basename(new URL(r.request().url()).pathname));return fs.existsSync(f)&&/\.(html|js)$/.test(f)?r.fulfill({path:f}):r.abort();});
  await page.goto('http://localhost:47777/capture13.html');
  const out=await page.evaluate(async()=>{
    const c=canvas(1920,420),g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1920,420);g.fillStyle='black';
    for(let j=0;j<5;j++)g.fillRect(60,70+j*12,1795,1);for(let j=0;j<6;j++)g.fillRect(60,220+j*20,1795,1);
    for(const x of [60,540,980,1415,1854])g.fillRect(x,70,1,251);
    const seen=c.getContext('2d').getImageData(0,0,1920,420),row={f:{w:1920,h:420,data:seen.data},left:60/1920,count:4,tab:true,div:[540,980,1415],top:0,a:70,t:0,grid:{top:220,g:20,x0:60,x1:1854,bars:[540,980,1415]}};
    const rest={...row,tab:false,count:3};
    const r=await localGp([row,rest],'시험','일렉기타 2',90,new AbortController().signal,()=>{});
    const s=alphaTab.importer.ScoreLoader.loadScoreFromBytes(r.bytes,new alphaTab.Settings());
    return [s.masterBars.length,s.tempo,s.tracks[0].name,typeof PairReader.toTab];
  });
  assert.deepEqual(out,[7,90,'일렉기타 2','function']);assert.deepEqual(errors,[]);console.log('capture13 OK');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
