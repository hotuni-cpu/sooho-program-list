const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{
  const p=await viewerPage(browser);
  await p.route('**/Bravura.woff2*',r=>r.fulfill({path:require.resolve('../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
  if(!await p.evaluate(()=>!!window.UploadProof))await p.addScriptTag({path:require.resolve('../upload-proof.js')});
  const results=await p.evaluate(async()=>{
    const saved=await UploadProof.keepOriginal([new File(['test'],'test.pdf')],'베이스');
    const offer=()=>UploadProof.offerReview('viewer',()=>{},()=>{},()=>{});
    localStorage.setItem('sooho.guitar.progress.v1',JSON.stringify([['old',{n:1}]]));
    const check=async()=>{
      await Promise.race([offer(),new Promise(r=>setTimeout(r,250))]);
      return !!document.querySelector('dialog.guitarContinue[open],#guitarResumeButton');
    };
    const draft=await check();
    const meta={app:'viewer',id:'real',title:'test',part:'베이스',ready:true,stopped:true,count:3,first:1,final:0};
    localStorage.setItem('sooho.guitar.pending.v1.viewer',JSON.stringify(meta));
    const stopped=await check(),dialog=document.querySelector('dialog.guitarContinue[open]');
    dialog?.querySelector('[data-action=later]')?.click();
    return [!!saved,draft,stopped,!!dialog];
  });
  assert.deepEqual(results,[true,false,true,true]);
  for(const tab of [true,false]){
    await p.evaluate(tab=>{
      const {AT,loadScore}=viewerTest;
      const sc=AT.importer.ScoreLoader.loadAlphaTex(' . :8 9.3 9.3 9.3 11.3{gr sl} 12.3 12.3 12.3 12.3 12.3 | :1 1.3',new AT.Settings());
      const t=sc.tracks[0];if(!tab)t.name='보컬';
      t.staves[0].showStandardNotation=true;t.staves[0].bars[0].keySignature=-6;
      loadScore(sc,'Test.gp',true);
    },tab);
    await p.waitForTimeout(1200);
    if(tab){
      const [left,right,slide]=await p.evaluate(()=>{
        const text=[...document.querySelectorAll('svg text')];
        const boxes=v=>text.filter(t=>t.textContent===v).map(t=>t.getBoundingClientRect());
        const g=boxes('11')[0];
        return [g.left-boxes('9').at(-1).right,boxes('12')[0].left-g.right,
          viewerTest.S.score.tracks[0].staves[0].bars[0].voices[0].beats[3].notes[0].slideOutType];
      });
      assert(left>right && right>1 && slide>0);
    }else{
      const widths=await p.evaluate(()=>[...document.querySelectorAll('svg text')].filter(t=>t.textContent.includes(String.fromCodePoint(0xe260))).map(t=>[t.style.fontSize,t.getBoundingClientRect().width]));
      assert(widths.length>=6 && widths.every(([scale,w])=>scale==='72%'&&w>0&&w<=8),JSON.stringify(widths));
    }
  }
  console.log('PASS saved source, explicit stop, grace gap, slide preservation and flat width');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
