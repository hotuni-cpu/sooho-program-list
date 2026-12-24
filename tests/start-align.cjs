// 중간에서 재생할 때 악기 소리가 음원과 어긋난 채 들리지 않는지 (2026-12-24 20:03 수호). 느린 기기처럼 악기 재생기의 출발·옮김을 늦춘다. 진짜 서버·합주 없음.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {chromium}=require('playwright');
const file=process.argv[2]||path.join(__dirname,'../viewer.html');
const src=fs.readFileSync(file,'utf8'),a=src.indexOf('  const SYN = { el: null'),b=src.indexOf('  window.__gpvSynMute');
const f0=src.indexOf('  const FASTWAV'),f1=src.indexOf('  // alphaTab 의 음원 재생기: 파일을 넣을 때');
(async()=>{
 const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.setContent('<script>'+`
  const GPV_BOOST={level:'',outGain:()=>1},S={sound:'mix',vol:{synth:1,audio:1}},LOG=[],JANK={mark:(e,o)=>LOG.push([e,o])};
  let AE=new Audio();const stpAe=()=>AE,synRevoke=()=>{},synMemPut=()=>{};
  const SPEED_CAL=1;${src.slice(f0,f1)}
  ${src.slice(a,b)}
  function wav(sec){const sr=8000,n=sec*sr,v=new DataView(new ArrayBuffer(44+n*2)),w=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
   w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
   for(let i=0;i<n;i++)v.setInt16(44+i*2,3000*Math.sin(i*.3),true);return URL.createObjectURL(new Blob([v],{type:'audio/wav'}));}
  function slow(el,ms){ // 출발과 자리 옮김이 ms 늦는 기기
    const P=HTMLMediaElement.prototype,ct=Object.getOwnPropertyDescriptor(P,'currentTime');let on=false,t=0;
    const go=()=>{clearTimeout(t);P.pause.call(el);t=setTimeout(()=>{if(on)P.play.call(el);},ms+Math.random()*40);};
    el.play=()=>{on=true;go();return Promise.resolve();};el.pause=()=>{on=false;clearTimeout(t);P.pause.call(el);};
    Object.defineProperty(el,'paused',{get:()=>!on});
    Object.defineProperty(el,'currentTime',{get:()=>ct.get.call(el),set:v=>{ct.set.call(el,v);if(on)go();}});
  }
  async function run(ms,volume){
    AE.pause();AE=new Audio(wav(60));AE.volume=volume;S.vol.audio=volume;SYN.stop();SYN.el=null;SYN.url='';SYN.ae=null;SYN.nx=null;SYN.lead=0;SYN.seekT=0;SYN.off=false;LOG.length=0;
    SYN.loadUrl(wav(60),'k');slow(SYN.el,ms);SYN.apply();
    await new Promise(r=>AE.readyState>2?r():AE.oncanplay=r);
    const out=[];
    for(const at of [20,41,8]){
      AE.pause();await new Promise(r=>setTimeout(r,300));
      AE.currentTime=at;await AE.play();const t0=performance.now();let bad=0,first=0,worst=0;const end=[];
      while(performance.now()-t0<9000){
        await new Promise(r=>setTimeout(r,20));
        const v=SYN.el.volume,d=Math.abs(SYN.el.currentTime-AE.currentTime);
        if(!SYN.el.paused&&!SYN.el.muted&&v>.05){if(!first)first=performance.now()-t0;if(d>.04){bad+=20;worst=Math.max(worst,d);}if(performance.now()-t0>6000)end.push(d);}
      }
      out.push({at,first:Math.round(first),late:Math.round(end.sort((a,b)=>a-b)[end.length>>1]*1000),bad,worst:Math.round(worst*1000),seeks:LOG.filter(x=>x[0].includes('자리 맞춤')).length});LOG.length=0;
    }
    return out;
  }
  setInterval(()=>{if(!SYN.el)return;SYN.bind(false);SYN.sync(false);},200);
  `+'</script>');
  const old=/처음 3초/.test(src)?null:1;
  for(const ms of [0,180]){
    const rows=await page.evaluate(ms=>run(ms,1),ms);console.log('늦음 '+ms+'ms',JSON.stringify(rows));
    if(!old)for(const r of rows){assert(r.late<=12&&r.worst<=80&&r.bad<=700,'어긋난 채 들림');assert(r.first&&r.first<2600,'너무 늦게 남');}
  }
  if(!old){const r=await page.evaluate(()=>run(0,0));console.log('음원 끔',JSON.stringify(r));assert(r.every(x=>x.first<700),'음원이 꺼져 있으면 바로');}
  console.log('PASS start align');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
