const {chromium}=require('playwright'),assert=require('assert');
(async()=>{
const b=await chromium.launch({args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
try{
const p=await b.newPage({serviceWorkers:'block'});await p.routeWebSocket('**/*',w=>w.close());
await p.route('**/*',r=>{
 const f=new URL(r.request().url()).pathname;
 if(f==='/')return r.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><div id="guitarStatus"></div><script src="/stems.js"></script><script src="/guitar-lab.js"></script>'});

 if(['/stems.js','/guitar-lab.js'].includes(f))return r.fulfill({path:require('path').join(__dirname,'..',f)});
 return r.abort();
});
await p.goto('https://test.invalid/');
const test=await p.evaluate(async()=>{
 const E=StemEngine,bytes=new Uint8Array(1),audio={left:new Float32Array(4096).fill(.5),right:new Float32Array(4096).fill(.25),dur:4096/E.SR}; E.decode=async()=>audio;
 const meta=await E.save({name:'test',size:bytes.length,dur:audio.dur},{other:[audio.left,audio.right]});
 let data,out;
 window.SoohoPC={desktop:async()=>({os:{homedir:async()=>''},fs:{exists:()=>true,mkdir(){},rm:async()=>{},writeFile:(f,a)=>data=a,readFile:()=>out},
 childProcess:{spawn:(py,[file,job])=>{
 const events={};
 queueMicrotask(()=>{out=data;events.exit(0)});
 return {stdout:{on(){}},on:(k,f)=>events[k]=f};
 }}})};
 const opts={E,bytes,at:0,meta,current:()=>true,refresh(){},reset(){}};
 await SoohoGuitar.act('ro-run',opts);
 const before=E.guitarChoice(meta);
 await SoohoGuitar.act('ro-special',opts);SoohoGuitar.stopPreview();
 await SoohoGuitar.act('ro-use',opts);
 const after=E.guitarChoice(meta);
 const old=await E.stemInt16(meta.key,'other'),g=await E.stemInt16(meta.key,'guitar',meta.at),o=await E.stemInt16(meta.key,'other',meta.at);
 await SoohoGuitar.act('ro-use',opts);
 return [before,after,E.guitarChoice(meta),g.length,old.every((x,i)=>x===g[i]+o[i]),g.some(x=>x>500),await E.stemInt16(meta.key,'guitar')===null];
});
console.log(test);assert.deepEqual(test,['base','special','base',8192,true,true,true]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
