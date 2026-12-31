const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await viewerPage(b,false,page=>page.route('**/score4.html*',r=>r.fulfill({path:'score4.html'})));
  await p.goto('http://127.0.0.1:47777/score4.html');
  assert.deepEqual(await p.evaluate(()=>Score4.models()),['claude','astra']);
  await p.uncheck('#models4 [value=claude]');
  await p.reload();
  assert.deepEqual(await p.evaluate(()=>Score4.models()),['astra']);
  await p.evaluate(()=>{
    window.submissions=[];
    const realFetch=window.fetch;
    window.fetch=async(url,...args)=>{
      if(!String(url).startsWith('http://127.0.0.1:47322/'))return realFetch(url,...args);
      const path=new URL(url).pathname;
      return Response.json(path==='/dl'?{id:'test'}:path==='/status'?{state:'done',file:'fixture.mp4'}:{});
    };
    Score4AI.lookup=async()=>({matches:[],read:null});
    Score4.completed=async(id,file,providers)=>submissions.push(providers);
  });
  await p.fill('#url','https://youtu.be/testonly004');
  await p.click('#go');
  await p.waitForFunction(()=>!document.querySelector('#go').disabled);
  assert.equal(await p.evaluate(()=>submissions.length),0);
  await p.click('#addJob4');
  await p.waitForFunction(()=>submissions.length===1,null,{timeout:3000});
  assert.deepEqual(await p.evaluate(()=>submissions),[['astra']]);
  const got=await p.evaluate(()=>{
    Score4.run=(_,models)=>models;
    return Score4.addVideo('',new File(['test'],'test.mp4'));
  });
  assert.deepEqual(got,['astra']);
  await p.uncheck('#models4 [value=astra]');
  await p.reload();
  assert.deepEqual(await p.evaluate(()=>Score4.models()),[]);
  await p.evaluate(()=>{Score4.run=()=>{throw Error('unexpected submission')};Score4.addVideo('',new File(['test'],'test.mp4'));});
  await p.evaluate(()=>{window.clockTest=Score4.taskRow('test',()=>{});});
  await p.waitForFunction(()=>clockTest.row.textContent.includes('경과 1초'),null,{timeout:3500});
  await p.evaluate(()=>{clockTest.finish();clockTest.row.remove();});
  console.log('saved AI checks PASS');
 }finally{await b.close()}
})();
