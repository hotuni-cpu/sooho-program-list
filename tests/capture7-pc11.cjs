// Isolated 7 → 11 → 7 browser test. No real downloads or AI review.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
  try{
    const p=await b.newPage({serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
      const f=new URL(r.request().url()).pathname.split('/').pop();
      if(f==='capture7.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(f,'utf8').replace('window.__cap7 = S;', 'window.__cap7 = S; window.test11={captureMeter,openVideoUrl,urlInput,$,collect(files){chooseVideo=file=>{files.push(file.name);activeVideo={};cancelUrl()}}};')});
      if((/^[\w.-]+\.js$/.test(f))&&fs.existsSync(f))return r.fulfill({path:f});
      return r.abort();
    });
    await p.goto('https://hotuni-cpu.github.io/sooho-program-list/capture7.html');
    const result=await p.evaluate(async()=>{
      const meter=window.test11.captureMeter;
      let now=0;
      const actual=performance.now.bind(performance);
      performance.now=()=>now;
      const advance=(t,at)=>{now=t;meter.progress('',0,{phase:'page',at,total:100,rows:3,shots:25})};
      advance(0,0);advance(1000,10);advance(2000,20);
      if(!document.getElementById('capStats').textContent.includes('0:08 남음'))throw Error('estimate');
      advance(17000,35);
      if(document.getElementById('capStats').textContent.includes('0:08 남음'))throw Error('speed change');
      meter.stop();performance.now=actual;
      const calls=[],files=[];
      let ready=false;
      const prompts=[],links=[];
      window.confirm=msg=>{prompts.push(msg);return prompts.length===2};
      window.SoohoAstra.fetch=async(path,opts)=>{
        const model='claude-opus-5-6';
        if(path==='status')return Response.json({model,ok:true,songReview:true,videoInfo:true,session:'stub'});
        if(path!=='song-review')throw Error(path);
        links.push(JSON.parse(opts.body).video.url);
        return Response.json({model,ok:true,sure:false});
      };
      const {openVideoUrl,urlInput,$,collect}=window.test11;collect(files);
      window.fetch=async(raw,opts)=>{
        const u=new URL(raw),data=JSON.parse(opts.body||'{}');
        calls.push([u.pathname,data.video||data.url||u.search]);
        if(u.pathname==='/dl')return Response.json({id:'abc'});
        if(u.pathname==='/status'){ready=true;return Response.json({state:'done'});}
        if(!ready)return Response.json({missing7:true},{status:404});
        return new Response('video',{headers:{'Content-Type':'video/mp4','X-Sooho-Name':'test%20TAB.mp4'}});
      };
      urlInput.value='https://youtu.be/invalid';
      await openVideoUrl();
      const link='https://www.youtube.com/watch?v=gNzAYH_5kU8&t=1';
      Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>link}});
      await $('pasteLink').onclick();
      if(urlInput.value!==link || $('go').disabled || calls.length)throw Error('paste');
      urlInput.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste'}));
      if($('go').disabled || calls.length)throw Error('Ctrl+V');
      window.__cap7.systems=[{}];
      $('go').click();
      for(let i=0;!files.length && i<60;i++)await new Promise(r=>setTimeout(r,50));
      urlInput.value='https://youtu.be/abcdefghijk';
      if(!$('linkReceipt').textContent.includes('claude-opus-5-6 · 링크 전송 후 응답 받음 · gNzAYH_5kU8'))throw Error('receipt');
      if(prompts.length||files.length!==1||links[0]!==link.split('&')[0])throw Error('new capture');
      await openVideoUrl();
      if(files.length!==1||prompts.length!==1||!prompts[0].includes('test TAB.mp4'))throw Error('cancel');
      urlInput.value='https://youtu.be/abcdefghijk';
      await openVideoUrl();
      if(files.length!==2||prompts.length!==2)throw Error('accept');
      urlInput.value='https://youtu.be/12345678901';
      window.fetch=async()=>{throw Error('offline')};
      await openVideoUrl();
      return {calls,files,fallback:!$('watchTools').hidden,retry:!$('go').disabled};
    });
    assert.deepEqual(result,{calls:[['/capture7','gNzAYH_5kU8'],['/dl','https://youtu.be/gNzAYH_5kU8'],['/status','?finish=1&id=abc'],['/capture7','gNzAYH_5kU8'],['/capture7','abcdefghijk'],['/capture7','abcdefghijk']],files:['test TAB.mp4','test TAB.mp4'],fallback:true,retry:true});
    assert.deepEqual(errors,[]);
    console.log('capture7-pc11 OK');
  }finally{await b.close()}
})();
