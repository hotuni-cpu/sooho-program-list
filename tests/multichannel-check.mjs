import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
const b=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();p.on('console',m=>console.log('[c]',m.text().slice(0,200)));
await p.goto('about:blank');
for(const NCH of [8,14]){
const r=await p.evaluate(async(NCH)=>{
  const sr=44100,sec=3,n=sr*sec,buf=new ArrayBuffer(44+24+n*NCH*2),v=new DataView(buf);
  // WAVE_FORMAT_EXTENSIBLE 없이 단순 PCM 헤더(채널 수만 크게)
  const W=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
  W(0,'RIFF');v.setUint32(4,36+n*NCH*2,true);W(8,'WAVE');W(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,NCH,true);v.setUint32(24,sr,true);v.setUint32(28,sr*NCH*2,true);v.setUint16(32,NCH*2,true);v.setUint16(34,16,true);W(36,'data');v.setUint32(40,n*NCH*2,true);
  for(let i=0;i<n;i++)for(let c=0;c<NCH;c++)v.setInt16(44+(i*NCH+c)*2,Math.round(8000*Math.sin(2*Math.PI*(200+100*c)*i/sr)),true);   // 채널마다 다른 높이
  const a=new Audio(URL.createObjectURL(new Blob([buf.slice(0,44+n*NCH*2)],{type:'audio/wav'})));
  const ctx=new AudioContext();await ctx.resume();
  const src=ctx.createMediaElementSource(a);src.channelCountMode='max';src.channelInterpretation='discrete';
  const sp=ctx.createChannelSplitter(NCH);sp.channelInterpretation='discrete';src.connect(sp);
  const an=[];for(let c=0;c<NCH;c++){const x=ctx.createAnalyser();x.fftSize=4096;sp.connect(x,c);an.push(x);}
  const err=await new Promise(res=>{a.onerror=()=>res('error '+(a.error&&a.error.message));a.oncanplay=()=>res('');setTimeout(()=>res('timeout'),4000);});
  if(err)return {err};
  a.playbackRate=0.8;await a.play();await new Promise(r=>setTimeout(r,1200));
  const out=an.map(x=>{const f=new Float32Array(x.frequencyBinCount);x.getFloatFrequencyData(f);let bi=0;for(let i=1;i<f.length;i++)if(f[i]>f[bi])bi=i;return [Math.round(bi*ctx.sampleRate/x.fftSize),Math.round(f[bi])];});
  return {t:a.currentTime,ch:src.channelCount,out};
},NCH);console.log(NCH,JSON.stringify(r));}
await b.close();
