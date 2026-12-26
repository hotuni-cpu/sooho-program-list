const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch();
  try {
    const p=await b.newPage();
    await p.addInitScript({path:'youtube-drag/drag.js'});
    await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:
      '<div id="movie_player"><video style="width:400px;height:240px;-webkit-user-drag:none"></video><button>pause</button></div><div id="target" style="height:180px;background:green">target</div>'}));
    await p.goto('https://www.youtube.com/watch?v=abcdefghijk&t=99&private=test');
    await p.evaluate(()=>{
      window.drops=[];window.clicks=0;
      document.querySelector('video').onclick=()=>clicks++;
      target.ondragover=e=>e.preventDefault();
      target.ondrop=e=>{e.preventDefault();drops.push(['text/plain','text/uri-list'].map(k=>e.dataTransfer.getData(k)))};
    });
    const video=p.locator('video');
    await video.click();
    assert.equal(await p.evaluate(()=>clicks),1);
    for(const id of ['abcdefghijk','12345678901']){
      if(id==='12345678901')await p.evaluate(()=>history.pushState({},'', '/watch?v=12345678901'));
      await p.mouse.move(120,110);await p.mouse.down();await p.mouse.move(120,338,{steps:10});await p.mouse.up();
      const link='https://youtu.be/'+id;
      assert.deepEqual(await p.evaluate(()=>drops.at(-1)),[link,link]);
      assert.equal(await video.getAttribute('draggable'),null);
    }
    await p.locator('button').dragTo(p.locator('#target'));
    await p.evaluate(()=>history.pushState({},'', '/'));
    await p.mouse.move(120,110);await p.mouse.down();await p.mouse.move(120,338,{steps:10});await p.mouse.up();
    assert.equal(await p.evaluate(()=>drops.length),2);
    console.log('PASS native video drag, current link only, control and click handling');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
