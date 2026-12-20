const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const html=fs.readFileSync(process.argv[2]||'viewer.html','utf8');
const src=html.slice(html.indexOf('  async function stpNode('),html.indexOf('  STP.timer = setInterval'));
(async()=>{
 const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
 try{
 const p=await b.newPage({serviceWorkers:'block'});
 await p.routeWebSocket('**/*',w=>w.close());
 await p.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({contentType:'text/html',body:'<title>test</title>'}):r.request().url()==='http://localhost/sstretch.js?v=2'?r.fulfill({contentType:'application/javascript',path:'sstretch.js'}):r.abort());
 p.on('console',m=>console.log(m.text().slice(0,210)));p.on('requestfailed',r=>console.log(r.url().slice(0,90))); await p.goto('http://localhost/');
 const c=await p.context().newCDPSession(p);
 await c.send('Emulation.setCPUThrottlingRate',{rate:4});
 const result=await p.evaluate(async ({src,module})=>{
 const ctx=new AudioContext({sampleRate:44100});await ctx.resume();
 const analyzer=ctx.createAnalyser();analyzer.fftSize=512;
 const gain=ctx.createGain.bind(ctx);ctx.createGain=()=>{const g=gain();g.connect(analyzer);return g};
 const STP={key:'',loading:'',failed:'',ready:false},S={},WARP={},ENS={on:true},AUX={stem:{key:'song'}},CLK={silent:true,wall0:0},cfg={en:true,on:{piano:true},all:1,g:{}};
 const tone=new Int16Array(2*44100*12);for(let i=0;i<tone.length;i++)tone[i]=5000*Math.sin((i>>1)*.06);
 const reads=[],E={SOURCES:['drums','bass','other','vocal','guitar','piano'],SR:44100,async stemInt16(k,n){reads.push(n);return tone.slice()}};
 const metCtx=()=>ctx,STEM=()=>E,helpCfg=()=>cfg,helpTickSec=()=>ctx.currentTime,clockNowTick=()=>0,ensSpeed=()=>1,JANK={mark(){}},stemNote=()=>{};
 const worklet=URL.createObjectURL(new Blob([module],{type:"text/javascript"}));src=src.replace("new URL('sstretch.js?v=2', location.href).href","worklet");const tick=eval(src+';stpTick');
 const start=performance.now();let last=start,gap=0,first=0,peak=0;
 const a=new Float32Array(512);tick();
 while(performance.now()-start<6000){
  await new Promise(r=>requestAnimationFrame(r));const t=performance.now();gap=Math.max(gap,t-last);last=t;
  analyzer.getFloatTimeDomainData(a);peak=Math.max(peak,...a);
  if(peak>.01&&!first)first=t-start;
  if(first&&t-start>first+500)break;
 }
 await ctx.close();return {firstMs:Math.round(first),maxFrameGapMs:Math.round(gap),peak,reads:reads.length,status:STP.note};
 },{src,module:fs.readFileSync('sstretch.js','utf8')});
 console.log(result);assert(result.firstMs>0);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
