/* QUICK_DRUM or QUICK_TAB points to a local video. No model or network access. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
if(!process.env.QUICK_DRUM&&!process.env.QUICK_TAB){console.log('Set QUICK_DRUM for capture7 integration');process.exit(0);}
(async()=>{
 const b=await chromium.launch();
 const p=await b.newPage({serviceWorkers:'block'});
 try{
  p.setDefaultTimeout(20000);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  p.on('dialog',d=>d.accept());
  await p.route('**/*',r=>{
    const f=new URL(r.request().url()).pathname.slice(1);
    if(f==='capture7.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(root+'/'+f,'utf8').replace('window.__cap7 = S;', 'window.__cap7 = S;window.captureTest={videoInstrument,staffDraft};')});
    if(/(alphaTab.min|alphatab-sooho)\.js$/.test(f))return r.fulfill({path:dist+'/alphaTab.min.js'});
    if(/Bravura\.(woff2?|otf|eot)$/.test(f))return r.fulfill({headers:{"Access-Control-Allow-Origin":"*"},path:dist+'/font/'+path.basename(f)});
    if(/^[\w.-]+\.(js|html)$/.test(f)&&fs.existsSync(root+'/'+f))return r.fulfill({path:root+'/'+f});
    return r.abort();
  });
  await p.addInitScript(()=>{
    const orig=window.fetch;
    window.fetch=(url,opts)=>{
      if(!String(url).startsWith('http://127.0.0.1:47863/'))return orig(url,opts);
      const {bars,images,part}=JSON.parse(opts.body);
      if(part){
        window.checkedParts=(window.checkedParts||[]).concat(part);
        return Promise.resolve(Response.json({ok:true,model:'gpt-6.3-astra',pages:images.map((_,i)=>i?'ok':'blur')}));
      }
      if(bars)window.calls=(window.calls||0)+1;
      return Promise.resolve(Response.json({ok:true,scoreReview:true,model:'gpt-6.3-astra',session:'test',
        bars:bars?.map(({bar,slots})=>({bar,sure:true,edits:bar===1?[{slot:1,ids:slots[0].includes(50)?[36]:[50]}]:[]}))}));
    };
  });
  await p.goto('https://test.invalid/capture7.html');
  assert(await p.locator('#autoAstra').isChecked());
  assert.equal(await p.locator('#astraPart').inputValue(),'');
  assert.equal(await p.locator('input[type=file]').count(),1);
  assert.equal(await p.locator('#astraPart option').count(),9);
  await p.addScriptTag({url:'https://test.invalid/alphatab-sooho.js'});
  const cases=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=800;c.height=180;
    const ctx=c.getContext('2d');
    const sample=(n,name)=>{
      ctx.fillStyle='white';ctx.fillRect(0,0,800,180);ctx.fillStyle='black';
      for(let j=0;j<n;j++)ctx.fillRect(0,30+15*j,800,1);
      for(let x=10;x<800;x+=180)ctx.fillRect(x,30,2,15*(n-1)+1);
      __cap7.fileName=name;
      return captureTest.videoInstrument([{src:c}]);
    };
    const picked=[sample(6,'기타'),sample(6,'일렉기타 2'),sample(4,'test'),sample(5,'피아노'),sample(5,'보컬 2')];
    const original=NoteBeat.readAll;
    NoteBeat.readAll=()=>({systems:[{bars:[{events:[{step:0,units:16}]}]}]});
    __cap7.lines=[{src:c}];
    for(const part of ['건반','보컬']){
      const bytes=captureTest.staffDraft(part).bytes;
      const sc=alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes,new alphaTab.Settings());
      picked.push(sc.tracks[0].playbackInfo.program,sc.masterBars.length);
    }
    __cap7.lines=null;__cap7.fileName='';NoteBeat.readAll=original;
    return picked;
  });
  assert.deepEqual(cases,['통기타','일렉기타 2','베이스','건반','보컬 2',0,1,52,1]);
  if(process.env.QUICK_TAB){
    await p.locator('#vf').setInputFiles(process.env.QUICK_TAB);
    await p.waitForSelector('#drumZip',{timeout:350000});
    const result=await p.evaluate(()=>[window.checkedParts,window.calls,__cap7.rec.tab.bars.length,
      __cap7.scorePair.bytes.length,__cap7.scorePair.pdf.length,document.getElementById('saveMsg').textContent]);
    console.log(result);
    assert.ok(result[0].length && !result[0].includes('드럼')&&!result[1]&&result[2]>0&&result[3]>100&&result[4]>100);
    assert.match(result[5],/1쪽 · 흐림/);
    assert(!await p.isVisible('#drumGp'));
    assert.deepEqual(errors,[]);
    return;
  }
  const chooser=p.waitForEvent('filechooser');await p.click('#astraPick');
  await (await chooser).setFiles(process.env.QUICK_DRUM);
  const d=p.locator('dialog[open]');
  await d.waitFor({timeout:90000});
  assert.match(await d.textContent(),/수정안 1/);
  await d.getByText('남은 수정안 모두 적용',{exact:true}).click();
  await d.locator('input[type=number]').fill('87');
  await d.getByText('확인하고 PDF + GP 만들기').click();
  await p.waitForSelector('#drumZip');
  await p.locator('#showTitle').evaluate(el=>{el.click()});
  await p.waitForSelector('#drumZip');
  const files=new Map();
  for(const id of ['drumZip','pdf','gp']){
    const req=p.waitForEvent('download');await p.click('#'+id);const dl=await req;
    files.set(dl.suggestedFilename(),fs.readFileSync(await dl.path()));
  }
  const [zip,pdf,gp]=files.values();
  assert.equal(pdf.toString('ascii',0,5),'%PDF-');assert.equal(gp.toString('ascii',0,2),'PK');
  let pos=0;
  for(const bytes of [pdf,gp]){
    const len=zip.readUInt32LE(pos+18),n=zip.readUInt16LE(pos+26);
    const name=zip.toString('utf8',pos+30,pos+30+n);
    pos+=30+n+zip.readUInt16LE(pos+28);
    assert.equal(files.get(name),bytes);assert(zip.subarray(pos,pos+len).equals(bytes));pos+=len;
  }
  const parsed=await p.evaluate(data=>{
    const score=alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(data),new alphaTab.Settings());
    return [score.tempo,score.masterBars.length,window.calls];
  },Array.from(gp));
  assert.equal(parsed[0],87);assert(parsed[1]>0);assert.equal(parsed[2],1);
  await p.evaluate(()=>{const orig=window.fetch;window.fetch=(u,o)=>String(u).includes('127.0.0.1:47863')?Promise.reject(Error('offline')):orig(u,o);});
  await p.click('#astraReview');await d.waitFor();assert.match(await d.textContent(),/연결 실패/);
  await d.getByText('취소',{exact:true}).click();
  await p.waitForSelector('#astraReview:enabled');
  assert(await p.isVisible('#drumZip'));assert.deepEqual(errors,[]);
  console.log('PASS',parsed,[...files.keys()],pdf.length,gp.length);
 }catch(e){console.log(await p.locator('#st,#info,#drumStatus,#saveMsg').allTextContents());throw e;}
 finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
