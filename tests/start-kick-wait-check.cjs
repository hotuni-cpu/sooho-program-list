/* 마디를 눌러 바로 시작해도 악기 소리의 첫 킥이 나는지 녹음해서 잰다 (2026-12-25 23:37 수호 「2」). node tests/start-kick-wait-check.cjs [viewer.html] */
const fs=require('fs'),path=require('path'),assert=require('assert');let pw;try{pw=require('playwright');}catch(e){pw=require('/opt/npm-tools/node_modules/playwright');}
const file=process.argv[2]||path.join(__dirname,'../viewer.html'),src=fs.readFileSync(file,'utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>0&&j>i,a);return src.slice(i,j);};
const has=src.includes('function waitBacking(');
(async()=>{const br=await pw.chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--autoplay-policy=no-user-gesture-required','--no-sandbox']}),p=await br.newPage();
p.on('pageerror',e=>console.error(e.message));await p.setContent('<script>const VParts={active:()=>false,stop(){},arm(){}},GPV_BOOST={level:"",outGain:()=>1},ENS={},MET={},S={sound:"mix",vol:{synth:1,audio:1}},JANK={mark(){}};const recBackingScale=1;let AE=null;const stpAe=()=>AE,synRevoke=()=>{},synMemPut=()=>{},SPEED_CAL=1;'+cut('  const FASTWAV','  function spd()')+cut('  const SYN = { el: null','  window.__gpvSynMute')+`
const W=(()=>{const sr=44100,n=16*sr,v=new DataView(new ArrayBuffer(44+n*2)),w=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
 for(let k=0;k<32;k++)for(let i=0;i<.18*sr;i++){const t=i/sr;v.setInt16(44+(Math.round(k*.5*sr)+i)*2,25000*Math.exp(-t*28)*Math.sin(2*Math.PI*(55*t+2.75*(1-Math.exp(-40*t)))),true);}return new Blob([v],{type:'audio/wav'});})();
function slow(el,ms){const P=HTMLMediaElement.prototype,ct=Object.getOwnPropertyDescriptor(P,'currentTime');let busy=0;Object.defineProperty(el,'currentTime',{configurable:true,get:()=>ct.get.call(el),set:v=>{ct.set.call(el,v);busy=performance.now()+ms;const end=busy;setTimeout(()=>{if(busy===end){busy=0;el.dispatchEvent(new Event('seeked'))}},ms+2);}});Object.defineProperty(el,'seeking',{get:()=>performance.now()<busy});}
async function run(how,ms){const ctx=new AudioContext();await ctx.resume();AE=new Audio(URL.createObjectURL(W));AE.preload='auto';fastEl(AE,1);
 const out={audioElement:AE,play(){this.audioElement.play();},pause(){this.audioElement.pause();},seekTo(t){this.audioElement.currentTime=t/1000;}};if(typeof waitBacking==='function')waitBacking(out);
 Object.assign(SYN,{el:null,url:'',ae:null,nx:null,lead:0,seekT:0,waitT:0,gain:1,off:false,fastT:0});ENS.on=how==='ens';S.seekT=0;SYN.loadUrl(URL.createObjectURL(W),'k');if(ms)slow(SYN.el,ms);
 // 두 신호를 한 샘플 시계의 좌우 채널로 녹음한다.
 const A=[],B=[],bus=ctx.createChannelMerger(2),sp=ctx.createScriptProcessor(1024,2,2);
 ctx.createMediaElementSource(AE).connect(bus,0,0);ctx.createMediaElementSource(SYN.el).connect(bus,0,1);
 bus.connect(sp);sp.connect(ctx.destination);
 sp.onaudioprocess=e=>{A.push(e.inputBuffer.getChannelData(0).slice());B.push(e.inputBuffer.getChannelData(1).slice())};
 await new Promise(r=>AE.readyState>3?r():AE.oncanplaythrough=r);SYN.bind(true);const iv=setInterval(()=>{SYN.bind(false);SYN.sync(false)},200);
 const seek=t=>{S.seekT=performance.now();out.seekTo(t);};
 seek(1000);await new Promise(r=>setTimeout(r,700));if(how==='playing'){out.play();await new Promise(r=>setTimeout(r,2800));}
 A.length=B.length=0;const t0=performance.now();seek(8000);if(how!=='playing')out.play();
 if(how==='stop'){out.pause();await new Promise(r=>setTimeout(r,900));const q=AE.paused&&SYN.el.paused;clearInterval(iv);await ctx.close();return{stopped:q};}
 let lag=0;while(!lag&&performance.now()-t0<3000){await new Promise(r=>setTimeout(r,4));if(!AE.paused&&AE.currentTime>8.001)lag=Math.round(performance.now()-t0-(AE.currentTime-8)*1000);}
 await new Promise(r=>setTimeout(r,2600));clearInterval(iv);out.pause();SYN.stop();await ctx.close();
 const f=b=>{const x=new Float32Array(b.length*1024);b.forEach((c,i)=>x.set(c,i*1024));return x;},x=f(A),y=f(B),sr=ctx.sampleRate;
 let s=0;if(how==='playing'){s=0;let q=0;for(let i=0;i<x.length;i++){if(Math.abs(x[i])<1e-5)q++;else{if(q>.02*sr&&i>.02*sr){s=i;break;}q=0;}}}while(s<x.length&&Math.abs(x[s])<.002)s++;
 const pk=k=>{let m=0;for(let i=Math.max(0,s-400+k*.5*sr|0);i<s-400+(k*.5+.3)*sr;i++)m=Math.max(m,Math.abs(y[i]||0));return m;};const r=pk(4);if(!r)throw Error('기준 킥이 녹음되지 않음');
 const on=z=>{for(let i=s-1500;i<z.length;i++)if(Math.abs(z[i])>.02)return i;return 0;};return{kick:[0,1,2,3].map(k=>+(pk(k)/r).toFixed(2)),lag,gap:Math.round((on(y)-on(x))/sr*1000)};}
<\/script>`);
let bad=0;for(const [how,ms,name] of [['tap',0,'눌러서 시작'],['tap',180,'눌러서 시작(느린 기기)'],['playing',0,'재생 중 다른 마디 누름'],['tap',1500,'악기 소리 준비 1.5초 지연'],['ens',0,'합주 첫 박'],['stop',0,'누르고 바로 멈춤']]){
 for(let i=0;i<2;i++){const r=await p.evaluate(([h,m])=>run(h,m),[how,ms]);console.log(name,JSON.stringify(r));
  if(how==='stop'){if(!r.stopped)bad++;}else if(how==='ens'){if(r.lag>150||r.kick[0]<.9||Math.abs(r.gap)>20)bad++;}else if(ms===1500){if(r.lag<1450||r.kick[0]<.9||Math.abs(r.gap)>20)bad++;}else if(how==='playing'){/* 손대지 않은 길: 참고로만 잰다 */}else if(r.kick[0]<.9||Math.abs(r.gap)>12)bad++;}}
await br.close();console.log(bad?bad+'건 실패':'첫 킥 통과');if(bad)process.exit(1);})().catch(e=>{console.error(e);process.exit(1);});
