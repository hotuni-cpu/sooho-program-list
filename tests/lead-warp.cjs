// 앞에 빈 시간 + 악보대로 늘이고 줄인 음원: 마디 첫소리가 악보 자리에 있는지.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const b=await chromium.launch();try{const p=await viewerPage(b);p.on('pageerror',e=>console.log('ERR',e.message));await p.waitForTimeout(800);
for(const keep of [false,true])for(const bpm of [94,80]){
const r=await p.evaluate(async([keep,bpm])=>{const {S,AUX}=viewerTest;const n=S.score.masterBars.length,sr=22050,L=60/bpm*4,off=-1.3;
 const pts=Array.from({length:n+1},(_,i)=>+(off+i*L+(i%3-1)*.04).toFixed(3)),dur=pts[n]+1,x=new Float32Array(Math.ceil(dur*sr));
 pts.forEach((t,i)=>{if(t>0)for(let k=0;k<sr*.08;k++){const a=Math.round(t*sr)+k;if(a<x.length)x[a]=.7*Math.sin(k*2*Math.PI*900/sr)*Math.exp(-k/500);}});
 const w=new Uint8Array(44+x.length*2),d=new DataView(w.buffer),s=(o,t)=>[...t].forEach((c,i)=>w[o+i]=c.charCodeAt(0));s(0,'RIFF');d.setUint32(4,36+x.length*2,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,x.length*2,true);x.forEach((v,i)=>d.setInt16(44+i*2,v*32000,true));
 Object.assign(AUX,{bytes:w,mixBytes:null,name:'w'+keep+bpm+'.wav',type:'audio/wav',stemKey:'',sync:{pts,off:pts[0],bpm,scoreBpm:96,nudge:0,shifts:[],refined:1,meas:1,meas2:1,keep:true,keepScore:keep,tempoFit:true,secs:[{a:0,b:n-1,all:true,apply:false}]}});
 S.score.__tfBase=null;viewerTest.auxApply(S.score,AUX.sync);
 for(let k=0;k<200;k++){const q=S.score.backingTrack.rawAudioFile;if(q&&q!==w)break;await new Promise(r=>setTimeout(r,100));}
 const c=new OfflineAudioContext(1,1,sr),o=(await c.decodeAudioData(S.score.backingTrack.rawAudioFile.slice().buffer)).getChannelData(0);
 const hit=[];for(let i=1;i<o.length;i++)if(Math.abs(o[i])>.2&&(!hit.length||i/sr-hit.at(-1)>.6))hit.push(i/sr*1.02);   // 파일은 1.02배 빠르다
 const want=S.score.masterBars.map(m=>m.syncPoints?.[0]?.syncPointValue.millisecondOffset/1000);
 return {hit:hit.slice(0,6),want:want.slice(0,7),max:Math.max(...want.slice(1,n-1).map(t=>Math.min(...hit.map(h=>Math.abs(h-t))))),same:S.score.backingTrack.rawAudioFile!==w};},[keep,bpm]);
console.log(keep,bpm,JSON.stringify(r));assert.ok(r.same&&r.max<.04&&r.want[0]===0);}
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
