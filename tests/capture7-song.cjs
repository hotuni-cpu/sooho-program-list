// Local browser regression. No real model calls or stored user files.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch();
  try{
    const p=await b.newPage({serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
      const f=new URL(r.request().url()).pathname.slice(1);
      if(f==='capture7.html')return r.fulfill({contentType:'text/html; charset=utf-8',
        body:fs.readFileSync(f,'utf8').replace('window.__cap7 = S;', 'window.__cap7 = S;window.testSong={setCaptureName,reviewSong};')});
      if(/^[\w.-]+\.js$/.test(f)&&fs.existsSync(f))return r.fulfill({path:f});
      return r.abort();
    });
    await p.goto('https://test.invalid/capture7.html');
    const result=await p.evaluate(async()=>{
      const {reviewSong,setCaptureName}=testSong,S=__cap7;
      const el=id=>document.getElementById(id);
      const c=document.createElement('canvas');
      S.systems=[{src:c,on:true}];
      let calls=0,sure=true,edit=false;
      window.fetch=async(url,options)=>{
        const ok={ok:true,model:'gpt-6.3-astra'};
        if(url.endsWith('/status'))return Response.json({...ok,songReview:true,session:'mock'});
        const body=JSON.parse(options.body);
        if(!url.endsWith('/song-review')||body.images.length!==1||body.name!=='인사 - 범진')throw Error('input');
        calls++;
        if(edit){el('title').value='내 제목';el('title').dispatchEvent(new Event('input'));}
        return Response.json({...ok,title:'인사',artist:'범진',sure});
      };
      const values=()=>[el('title').value,el('artist').value];
      const load=()=>setCaptureName('인사 - 범진.mp4');
      const results=[];
      for(const part of el('astraPart').options){
        el('astraPart').value=part.value;
        load();await reviewSong();await reviewSong();
        results.push(values());
      }
      load();sure=false;await reviewSong();
      const candidate=[...values(),el('songApply').hidden];
      el('songApply').click();
      const applied=values();
      load();edit=sure=true;await reviewSong();await reviewSong();
      const edited=values();
      edit=false;load();el('autoAstra').checked=false;await reviewSong();
      const disabled=values();
      el('autoAstra').checked=true;el('swapTA').click();el('taFix').click();load();await reviewSong();
      return {calls,results,candidate,applied,edited,disabled,learned:values()};
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(result.results,Array(9).fill(['인사','범진']));
    assert.deepEqual(result.candidate,['범진','인사',false]);
    assert.deepEqual(result.applied,['인사','범진']);
    assert.equal(result.edited[0],'내 제목');
    assert.deepEqual(result.disabled,['범진','인사']);
    assert.deepEqual(result.learned,['인사','범진']);
    assert.equal(result.calls,11);
    console.log('PASS song review, all parts, opt-out, manual edits, saved correction, no duplicate calls');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
