// Browser integration with local fixtures, no real AI, shared storage or band.
const {chromium,viewerPage}=require('./viewer-browser.js');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const gp=i=>execFileSync(process.execPath,['pc-helper/pdf-gp.cjs'],{input:JSON.stringify({
  title:'연습',part:'일렉기타 '+i,bpm:120,artist:'',tuning:[64,59,55,50,45,40],bars:[[4,4,[1,0,[1,i,0]]]]
})}).toString('base64');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(b,false,async p=>{
   p.on('pageerror',e=>console.log('PAGE',e.message));
   p.on('console',e=>{if(e.type()==='warning'&&!/canvas|font/i.test(e.text()))console.log(e.text().slice(0,130))});
   await p.route('**/capture7.html?*',r=>r.fulfill({path:'capture7.html'}));
 });
 p.setDefaultTimeout(8000);
 await p.locator('#btnSheetUp').click();
 const chooser=p.waitForEvent('filechooser');
 await p.locator('#viewAsk button').filter({hasText:'모든 악기 영상 한 번에'}).click();
 await p.getByRole('button',{name:'모든 파트 자동 분리',exact:true}).click();
 await (await chooser).setFiles({name:'sample.mp4',mimeType:'video/mp4',buffer:Buffer.from('test')});
 const frame=await p.locator('#coverVideo iframe').elementHandle().then(h=>h.contentFrame());
 await frame.waitForFunction(()=>window.__cap7?.coverRestored);
 await p.evaluate(gps=>{
   window.calls=[];
   window.SoohoAstra={good:()=>true,name:()=> 'AI',fetch:async(path,opt)=>{
     const body=JSON.parse(opt.body);
     calls.push(path);
     return Response.json({ok:true,model:'gpt-6.3-astra',pdfGp:1,session:'test',coverParts:1,
       filename:'연습.gp',gp:gps[body.part?.endsWith('2')?1:0],partPdf:btoa('%PDF-test')});
   }};
 },[gp(1),gp(2)]);
 await frame.evaluate(()=>{
   frameElement.soohoCover.canAudio=false;
   let release;
   const gate=new Promise(r=>{release=r;});
   window.SoohoAstra={good:()=>true,fetch:async(path,opt)=>{
     if(path==='cover-video'){
       if(!(opt.body instanceof File))throw Error('missing video');
       parent.calls.push('sent');await gate;
     }
     return Response.json({ok:true,model:'gpt-6.3-astra',session:'test',coverParts:1,parts:['일렉기타 1','일렉기타 2']});
   }};
   Cap7.run=async()=>{
     parent.calls.push('capture');release();
     const row=()=>({w:900,h:180,data:new Uint8ClampedArray(900*180*4).fill(255),g:10,t:1});
     return {systems:[row(),row()],info:{},region:{w:900,h:180},mode:'cursor'};
   };
 });
 const fs=require('node:fs'),path=require('node:path'),tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cover-'));
 const clip=path.join(tmp,'sample.webm');
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=white:s=320x180:d=2','-an','-c:v','libvpx',clip]);
 const video=fs.readFileSync(clip);
 fs.unlinkSync(clip);fs.rmdirSync(tmp);
 await frame.locator('#vf').setInputFiles({name:'test.webm',mimeType:'video/webm',buffer:video});
 try{await p.waitForSelector('#coverVideo',{state:'detached',timeout:18000});}
 catch(e){
   console.log(await frame.evaluate(()=>['info','result','saveMsg','coverHint','linkReceipt','st'].map(x=>document.getElementById(x)?.textContent)),await p.evaluate(()=>calls));throw e;
 }
 const result=await p.evaluate(()=>{
    const {S,AT}=viewerTest;
    return [S.score.tracks.map(t=>t.name),S.gpOriginal?.rec.files.map(f=>f.part),
      S.score.tracks.map(t=>t.staves[0].bars[0].voices[0].beats[0].notes[0]?.fret),calls];
 });
 assert.deepEqual(result[3].slice(0,2),['sent','capture']);
 console.log(result);
 assert.deepEqual(result[0],['일렉기타 1','일렉기타 2']);
 assert.deepEqual(result[1],result[0]);
 assert.deepEqual(result[2],[1,2]);
 await p.locator('#coverLibrary').click();
 await p.locator('#coverDownloads button').filter({hasText:'GP 저장'}).first().waitFor();
 assert.equal(await p.locator('#coverDownloads button').filter({hasText:'GP 저장'}).count(),2);
 await p.locator('#coverDownloads button').first().click();
 const popup=p.waitForEvent('popup');
 await p.evaluate(()=>{window.open('about:blank');});
 const list=await popup;
 await list.route('**/download11.html',r=>r.fulfill({path:'download11.html'}));
 await list.goto(new URL('/download11.html',p.url()).href);
 await list.setViewportSize({width:390,height:800});
 const buttons=list.locator('[data-cover-files] button');
 await buttons.first().waitFor({timeout:5000});
 assert.equal(await buttons.filter({hasText:'GP 저장'}).count(),2);
 assert.equal(await buttons.filter({hasText:'PDF 저장'}).count(),3);
 await list.evaluate(()=>window.SoohoNative={saveFile:(name,mime,data)=>{
   window.saved={name,mime,data};return 'Download/'+name;
 }});
 await buttons.filter({hasText:'GP 저장'}).first().click();
 await list.waitForFunction(()=>!!window.saved,null,{timeout:3000});
 assert.match(await list.evaluate(()=>saved.data),/^UEsD/);
 await list.close();
 console.log('PASS program 11 phone-sized screen, device save bridge');
 const set=async at=>p.evaluate(async at=>{
   const w=window.__gpvWork;
   w.next=null;w.boot=Promise.resolve();
   w.cloud={v:2,at,name:'다른.gp',dev:'remote',id:'fixture',done:at,gpAt:at};
   w.pendingOffer=w.cloud;
   document.dispatchEvent(new Event('visibilitychange'));
 },at);
 const at=Date.now()+10000;
 await set(at);
 await p.getByRole('button',{name:'현재 악보 유지',exact:true}).click();
 assert.equal(await p.evaluate(()=>viewerTest.S.fileName),'연습.gp');
 const requests=[];
 await p.route('**/s/fixture.*',r=>{
   const path=new URL(r.request().url()).pathname;
   requests.push(path);
   const headers={'Access-Control-Allow-Origin':'*'};
   return path.endsWith('.json')?r.fulfill({headers,json:{gp:true,gpName:'다른.gp',at:at+1,gpAt:at+1,hasAudio:true}}):r.fulfill({headers,body:Buffer.from(gp(2),'base64')});
 });
 await set(at+1);
 await p.getByRole('button',{name:'공유악보 최신 버전 열기',exact:true}).click();
 await p.waitForFunction(()=>viewerTest.S.fileName==='다른.gp',null,{timeout:8000});
 assert.deepEqual(requests,['/s/fixture.json','/s/fixture.gp']);
 console.log('PASS merged two tracks, embedded PDFs, local downloads, handoff decline and shared GP only');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
