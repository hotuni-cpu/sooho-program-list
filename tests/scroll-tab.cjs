// Synthetic scrolling TAB. No source PDF or external service required.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const p=await browser.newPage();
    await p.goto(pathToFileURL(path.resolve(__dirname,'engine-host.html')).href);
    const result=await p.evaluate(()=>{
      const sample=(starts,closed=true)=>{
        const c=document.createElement('canvas');c.width=1800;c.height=starts.length*340;
        const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
        g.fillStyle='black';g.font='24px "Times New Roman"';g.textAlign='center';
        starts.forEach((n,i)=>{
          const y=100+i*340;
          for(let k=0;k<6;k++)g.fillRect(50,y+27*k,1700,2);
          for(let k=0;k<5;k++){
            const x=360+290*k;g.fillRect(x,y,3,136);g.fillText(String(n+k),x-2,y-6);
          }
          if(closed&&i===starts.length-1)g.fillRect(1739,y,11,137);
        });
        return TabScan.scrollPages([c])?.[0]._guitarRows.flatMap(r=>Array.from({length:r.bars.length+1},(_,k)=>r.first+k))||null;
      };
      return [sample([2,5,8,11,14]),sample([2,5,8,11,14],false),sample([2,5,13,16,19]),sample([2,5,8,2,5])];
    });
    assert.deepEqual(result,[Array.from({length:18},(_,i)=>i+1),null,[1,2,3,4,5,6,7,8,13,14,15,16,17,18,19,20,21,22,23],null]);
    console.log('마디 번호 중복 정리, 빠진 번호만 건너뛰기, 끝선 누락·역행 차단 확인');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
