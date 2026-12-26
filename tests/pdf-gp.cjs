const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>console.log('error',e.message));
    await page.addScriptTag({url:'/upload-proof.js'});
    if(process.argv[3]){
      await page.evaluate(()=>{window.action=UploadProof.choosePart('베이스',{pdf:true});});
      await page.locator('dialog[open] [data-mode=duet]').click();
      assert.equal(await page.evaluate(()=>action),'duet');
      const result=await page.evaluate(async gps=>{
        const {AT,S}=viewerTest,model='gpt-6.3-astra',requests=[],files=[],learned=[];
        window.SoohoAstra={good:m=>m===model,name:()=>model,fetch:async(path,opts)=>{
          if(path!=='status')requests.push(JSON.parse(opts.body));
          return Response.json({ok:true,model,...path==='status'?{session:'local',pdfGp:1}:
            {parts:gps.map((gp,i)=>({part:['보컬','베이스'][i],gp}))}});
        }};
        const read=b=>AT.importer.ScoreLoader.loadScoreFromBytes(b,new AT.Settings());
        window.ProofLearning={pair:async(t,src,gp)=>{learned.push([src.length,read(gp).tracks.length]);return {ok:true}}};
        window.__gpvLibAdd=list=>files.push(...list);
        const file=new File(['%PDF-fixture'],'test.pdf',{type:'application/pdf'});
        const pair=await UploadProof.pdfOnce(AT,file,'보컬+베이스',()=>true);
        await S.partFiles(pair,'Test',[file],{},[],{show(){},end(){},open:async f=>files.includes(f)},[]);
        const tracks=await Promise.all(files.map(async f=>read(new Uint8Array(await f.arrayBuffer())).tracks.map(t=>t.name)));
        return [requests.length,tracks,learned];
      },process.argv.slice(2).map(p=>fs.readFileSync(p).toString('base64')));
      assert.deepEqual(result,[1,[['보컬'],['베이스'],['보컬','베이스']],[[1,2]]]);
      console.log('PASS one PDF, three GPs and unverified learning pair');
      return;
    }
    await page.evaluate(()=>{
      window.action=UploadProof.choosePart('일렉기타 1',{pdf:true});
    });
    await page.locator('dialog[open] [data-mode=once]').click();
    assert.equal(await page.evaluate(()=>action),'once');
    const gp=fs.readFileSync(process.argv[2]);
    const dl=page.waitForEvent('download');
    const data=await page.evaluate(async gp=>{
      const model='gpt-6.3-astra',part='일렉기타 1';
      const file=new File(['%PDF-test',new Uint8Array([0,255,10])],'원본.pdf');
      const body=[];
      UploadProof.keep.fresh=true;
      let reply={filename:'테스트.gp',gp};
      window.SoohoAstra={used:()=>'astra',good:m=>m===model,name:()=>model,fetch:async(path,opts)=>{
        body.push([path,JSON.parse(opts.body)]);
        return Response.json({ok:true,model,...path==='status'?{session:'local',pdfGp:1}:reply});
      }};
      window.ProofLearning={pair:async()=>({ok:true})};
      const run=()=>UploadProof.pdfOnce(viewerTest.AT,file,part,()=>true);
      const good=await run();
      let blocked=0;
      for(const bad of [{filename:'테스트.txt',gp},{filename:'테스트.gp',gp:btoa('not GP')},{bars:['1.1.1']}]){
        reply=bad;
        try{await run();}catch(e){if(e.message.includes('GP 파일'))blocked++;}
      }
      return [body.find(x=>x[0]==='score-review')[1],good.count,blocked];
    },gp.toString('base64'));
    assert.equal(data[0].whole,'pdf-gp');
    assert.equal(data[0].images,undefined);
    assert.deepEqual(Buffer.from(data[0].pdf,'base64'),Buffer.concat([Buffer.from('%PDF-test'),Buffer.from([0,255,10])]));
    assert.deepEqual(data.slice(1),[2,3]);
    const file=await dl;
    assert.equal(file.suggestedFilename(),'테스트.gp');
    assert.deepEqual(fs.readFileSync(await file.path()),gp);
    console.log('PASS PDF bytes, mode, binary GP, text rejection');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
