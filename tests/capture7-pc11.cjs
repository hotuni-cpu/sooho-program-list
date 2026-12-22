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
      if(f==='capture7.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(f,'utf8').replace('window.__cap7 = S;', 'window.__cap7 = S; window.test11={openVideoUrl,urlInput,$,collect(files){chooseVideo=file=>{files.push(file.name);activeVideo={};cancelUrl()}}};')});
      if((/^[\w.-]+\.js$/.test(f))&&fs.existsSync(f))return r.fulfill({path:f});
      return r.abort();
    });
    await p.goto('https://hotuni-cpu.github.io/sooho-program-list/capture7.html');
    const result=await p.evaluate(async()=>{
      const calls=[],files=[];
      let ready=false;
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
      $('go').click();
      for(let i=0;!files.length && i<60;i++)await new Promise(r=>setTimeout(r,50));
      urlInput.value='https://youtu.be/abcdefghijk';
      window.fetch=async()=>{throw Error('offline')};
      await openVideoUrl();
      return {calls,files,fallback:!$('watchTools').hidden,retry:!$('go').disabled};
    });
    assert.deepEqual(result,{calls:[['/capture7','gNzAYH_5kU8'],['/dl','https://youtu.be/gNzAYH_5kU8'],['/status','?id=abc'],['/capture7','gNzAYH_5kU8']],files:['test TAB.mp4'],fallback:true,retry:true});
    assert.deepEqual(errors,[]);
    console.log('capture7-pc11 OK');
  }finally{await b.close()}
})();
