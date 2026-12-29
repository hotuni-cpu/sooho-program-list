// 음원과 악기 소리를 실제로 녹음해 딸깍 자리의 차이를 잰다 (2026-12-24 21:03 수호: 「킥이 두둥 음원이랑 악기랑 아주 미세하게 차이나」). 재생기가 알리는 자리(currentTime)는 믿을 수 없을 때가 있다.
const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'../viewer.html'),'utf8'),a=src.indexOf('  const SYN = { el: null'),b=src.indexOf('  window.__gpvSynMute');
// 음원과 악기는 서로 다른 소리(잡음 섞음)여야 한다: 똑같은 소리로 재면 음높이 유지가 똑같이 밀려 어긋남이 숨는다 (2026-12-24 23:46)
const f0=src.indexOf('  const FASTWAV'),f1=src.indexOf('  // alphaTab 의 음원 재생기: 파일을 넣을 때');
(async()=>{const br=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--no-sandbox']});const p=await br.newPage();
await p.setContent('<script>'+`
const GPV_BOOST={level:'',outGain:()=>1},S={sound:'mix',vol:{synth:1,audio:1}},JANK={mark(){}};let AE=new Audio();const stpAe=()=>AE,synRevoke=()=>{},synMemPut=()=>{};
const SPEED_CAL=1.02;${src.slice(f0,f1)}
${src.slice(a,b)}
function wav(sec,kind){const sr=44100,n=sec*sr,v=new DataView(new ArrayBuffer(44+n*2)),w=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
let z=kind*9973+7,y1=0;const F=kind?[82,110,147]:[196,247,330];for(let i=0;i<n;i++){z=(z*1103515245+12345)%2147483648;y1+=.05*((z/1073741824-1)-y1);const q=Math.floor(i/sr*(kind?3.1:4.3))%3;v.setInt16(44+i*2,900*Math.sin(i/sr*6.283*F[q])+2500*y1,true);}
for(let t=.1;t<sec-.1;t+=.5)for(let i=0;i<400;i++)v.setInt16(44+(Math.round(t*sr)+i)*2,20000*Math.sin(i*.4)*Math.exp(-i/90),true);return URL.createObjectURL(new Blob([v],{type:'audio/wav'}));}
async function run(ratio){const ctx=new AudioContext({sampleRate:44100});await ctx.resume();const m=ctx.createChannelMerger(2),sp=ctx.createScriptProcessor(4096,2,1);m.connect(sp);sp.connect(ctx.destination);const rec=[[],[]];let on=false;sp.onaudioprocess=e=>{if(on)for(const c of [0,1])rec[c].push(e.inputBuffer.getChannelData(c).slice());};
AE.pause();AE=fastEl(new Audio(wav(60,0)),SPEED_CAL);SYN.stop();Object.assign(SYN,{el:null,url:'',ae:null,nx:null,lead:0,seekT:0,off:false});SYN.loadUrl(wav(60,1),'k'+Math.random());
ctx.createMediaElementSource(AE).connect(m,0,0);ctx.createMediaElementSource(SYN.el).connect(m,0,1);AE.playbackRate=ratio;SYN.apply();await new Promise(r=>AE.readyState>3?r():AE.oncanplaythrough=r);
const out=[];for(const at of [20,37]){AE.pause();await new Promise(r=>setTimeout(r,300));AE.currentTime=at;rec[0].length=rec[1].length=0;on=true;await AE.play();await new Promise(r=>setTimeout(r,8000));on=false;
 const hit=c=>{const x=Float32Array.from(rec[c].flatMap(a=>[...a])),o=[];for(let i=0;i<x.length;i++)if(Math.abs(x[i])>.3){o.push(i/44.1);i+=9000;}return o;},A=hit(0),B=hit(1);
 out.push(B.map(b=>{const n=A.reduce((q,a)=>Math.abs(a-b)<Math.abs(q-b)?a:q,1e9);return Math.round((b-n)*10)/10;}).join(' '));}
 ctx.close();return out;}
window.VParts={active:()=>false,arm(){},owner:null,sync(){},stop(){}};setInterval(()=>{if(!SYN.el)return;SYN.bind(false);SYN.sync(false);},200);`+'</script>');
for(const r of [1.02,.816]){const rows=await p.evaluate(r=>run(r),r);console.log((r/1.02).toFixed(1)+'배(화면)',rows);for(const row of rows)assert(row&&row.split(' ').every(v=>Math.abs(v)<=(r===1.02?3:40)),'소리가 겹쳐 들림');}await br.close();console.log('PASS real offset');})().catch(e=>{console.error(e);process.exit(1);});
