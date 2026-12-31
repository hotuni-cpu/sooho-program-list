// No network. Exercise the viewer, iframe and attachment code with artificial AI responses.
const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await viewerPage(b,false,page=>page.route('**/score4.html*',r=>r.fulfill({path:'score4.html'})));
  p.setDefaultTimeout(7000);
  p.on('pageerror',e=>console.error(e.stack?.slice(0,320)));
  await p.click('#btnSheetUp');
  await p.fill('#sheetYoutube input','https://youtu.be/testonly004');
  await p.click('#sheetYoutube .primary');
  const f=await p.locator('#score4Window iframe').elementHandle().then(el=>el.contentFrame());
  await f.waitForFunction(()=>window.Score4&&document.querySelector('#url').value.includes('testonly004'));
  assert(await f.evaluate(()=>frameElement.score4.isNew()));
  await f.evaluate(async()=>{
    const {AT,S}=parent.viewerTest;
    const parts=['일렉기타 1','베이스'].map((part,i)=>{
      const sc=AT.importer.ScoreLoader.loadAlphaTex('\\track "'+part+'" \\staff {tabs} \\instrument '+(i?33:27)+' :4 3.3 3.3 3.3 3.3',S.api.settings);
      sc.title=i?"뭐라할까":"뭐라할까 - 브리즈(The Breeze)";
      const gp=new Blob([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)]);
      return {part,gp,pdf:new Blob(['%PDF-sample-'+part]),title:sc.title};
    });
    Score4AI.send=async(file,o)=>{
      await o.registered('mock');
      await o.receive(parts,{id:'mock',ai:'astra',label:'AI',folder:'mock'});
    };
    if(document.querySelector('dialog[open] h3'))throw Error('unexpected AI prompt');
    await Score4.run(()=>new File(['test'],'Test.mp4'),['astra'],'Test');
  });
  assert.equal(await p.evaluate(()=>viewerTest.S.isSample),true);
  await f.getByRole('button',{name:'최종 적용 (2)',exact:true}).click();
  await p.waitForFunction(()=>viewerTest.S.gpOriginal?.rec?.files?.length===2,null,{timeout:8500}).catch(async e=>{console.log(await f.locator('#autoList4').textContent(),await f.locator('#state4').textContent());throw e});
  assert.equal(await p.evaluate(()=>viewerTest.S.score.title),'뭐라할까');
  const labels=await f.locator('#results4').textContent();
  for(const part of ['베이스','일렉기타 1'])for(const ext of ['gp','pdf'])assert(labels.includes('뭐라할까('+part+').'+ext),labels);
  const result=await p.evaluate(()=>[viewerTest.S.score.tracks.map(t=>t.name),viewerTest.S.gpOriginal.rec.files.map(t=>t.part)]);
  for(const row of result)assert.deepEqual(row.sort(),['베이스','일렉기타 1']);
  console.log('two GP parts with matching PDF originals PASS');
 }finally{await b.close()}
})();
