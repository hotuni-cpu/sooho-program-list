// node tests/capture14.cjs · no network or personal video needed
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage();
    await page.route('**/*',route=>{
      const name=path.basename(new URL(route.request().url()).pathname);
      const file=path.join(__dirname,'..',name);
      return fs.existsSync(file)&&/\.(html|js)$/.test(name)?route.fulfill({path:file}):route.abort();
    });
    await page.goto('http://localhost:47777/capture14.html');
    const result=await page.evaluate(async()=>{
      const c=canvas(1000,600),g=c.getContext('2d');
      c.videoWidth=1000;c.videoHeight=600;c.duration=10;
      const draw=(y,x=60)=>{
        g.fillStyle='black';
        for(let j=0;j<5;j++)g.fillRect(x,y+j*7,960-x,1);
        for(let j=0;j<6;j++)g.fillRect(x,y+90+j*10,960-x,1);
        for(const k of [x,290,500,730,951,959])g.fillRect(k,y,1,141);
      };
      const clear=()=>{g.fillStyle='white';g.fillRect(0,0,c.width,c.height);};
      clear();draw(80);draw(380);
      const stack=collect(c,'auto',0);stack.add(1);stack.add(2);
      const pair=stack.finish();
      const seq=collect(c,'sequence',5);
      clear();draw(80);
      for(const t of [1,2,6,7])seq.add(t);
      const manual=seq.finish();
      const auto=collect(c,'auto',0);
      for(const [t,x] of [[0,60],[2,20],[5,60],[8,20]]){
        clear();draw(80,x);auto.add(t);auto.add(t+.5);
      }
      const parts=auto.finish();
      const requests=[];
      window.fetch=async(url,opt)=>{
        requests.push([url.split('/').pop(),opt.body&&JSON.parse(opt.body)]);
        if(requests.length===1)return Response.json({missing7:true},{status:404});
        if(requests.length===2)return Response.json({id:'job'});
        if(requests.length===3)return Response.json({state:'done'});
        return new Response(new Blob(['video'],{type:'video/mp4'}));
      };
      await from11('https://youtu.be/abcdefghijk',new AbortController().signal);
      return [pair.map(sum),manual.map(sum),parts.map(sum),requests.map(r=>r[0]),requests[1][1].kind];
    });
    assert.deepEqual(result,[[4,4],[4,4],[8,8],['capture7','dl','status?finish=1&id=job','capture7'],'video']);
    console.log('capture14 OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
