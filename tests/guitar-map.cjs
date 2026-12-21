const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await viewerPage(browser);
  await page.addScriptTag({content:fs.readFileSync('upload-proof.js','utf8').replace('root.UploadProof={','root.UploadProof={guitarPanel,')});
  await page.evaluate(()=>{
   const d=document.createElement('dialog');document.body.append(d);
   const panel=UploadProof.guitarPanel(d,'일렉기타 1',172);
   d.showModal();panel.start(true);
   panel.status('157~168마디 · 이번 교정 12마디 · 다음 대기 4마디','running','아스트라 6.3 · 부분 교정');
   panel.paint(new Set(Array.from({length:24},(_,i)=>132+i)),new Set(Array.from({length:132},(_,i)=>i)),[156,171],new Set(),'12마디 분할');
  });
  for(const [width,height] of [[1280,720],[660,760],[390,844],[360,640],[320,568]]){
   await page.setViewportSize({width,height});
   const data=await page.evaluate(()=>{
    const d=document.querySelector('.gpBrief'),m=d.querySelector('.map'),cells=[...m.children];
    return [cells.length,m.scrollHeight-m.clientHeight,d.scrollWidth-d.clientWidth,
     cells.every((c,i)=>c.textContent===String(i+1)&&c.scrollWidth<=c.clientWidth&&c.getBoundingClientRect().bottom<=m.getBoundingClientRect().bottom+1),
     Math.ceil(d.querySelector('.key').getBoundingClientRect().bottom-d.getBoundingClientRect().bottom)];
   });
   console.log(width,data);assert.deepEqual(data.slice(0,4),[172,0,0,true]);assert.ok(data[4]<=0);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
