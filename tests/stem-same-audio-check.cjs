// 이름만 바뀐 같은 음원이면 나눠 둔 악기별 소리를 찾아 「악기별 소리」 줄(음량 조절)이 다시 나오는지. 실제 stems.js·IndexedDB, 바깥 통신 없음.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),v=fs.readFileSync(path.join(root,'viewer.html'),'utf8');
const cut=(a,b)=>{const i=v.indexOf(a),j=v.indexOf(b,i);assert(i>0&&j>i,a);return v.slice(i,j);};
const code=cut('  const stemRefs=new WeakMap()', '  function stemClock(')+cut('  const hasSix=', '  async function rebuildSharedSix(')+'const fitGreenGo=()=>{};const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));'+cut('  const volNo =','\n')+cut("  const STEM_ALIAS = 'sooho.stemAlias';",'  /* 음원의 악기 끄기·켜기가 기기에서')+cut('  const scoreGuitars=','  /* 원곡과 악보 길이 견주기');
(async()=>{
  const b=await chromium.launch(),c=await b.newContext(),p=await c.newPage();
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/t.html')return r.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><div id="auxStem" hidden></div><script src="stems.js"></script>'});if(u.hostname==='t.invalid'&&u.pathname==='/stems.js')return r.fulfill({contentType:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'stems.js'),'utf8')});return r.abort();});
  await p.goto('http://t.invalid/t.html');
  const out=await p.evaluate(async code=>{
    const E=window.StemEngine,SR=E.SR,N=SR*14;
    let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647*2-1;};
    const make=s=>{seed=s;const o={};E.SOURCES.forEach((n,k)=>{const L=new Float32Array(N),R=new Float32Array(N);let y=0;for(let i=0;i<N;i++){y+=((rnd()-y)*(.02+.1*k));const e=.25*(1+Math.sin(i/SR*(1+k)));L[i]=y*e*.5;R[i]=y*e*.4;}o[n]=[L,R];});return o;};
    const wav=(st,sh=0)=>{const a=new ArrayBuffer(44+N*4),d=new DataView(a),w=(o,t)=>[...t].forEach((x,i)=>d.setUint8(o+i,x.charCodeAt(0)));w(0,'RIFF');d.setUint32(4,36+N*4,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,2,true);d.setUint32(24,SR,true);d.setUint32(28,SR*4,true);d.setUint16(32,4,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,N*4,true);for(let i=0;i<N;i++){let l=0,r=0;for(const n of E.SOURCES){l+=st[n][0][i-sh]||0;r+=st[n][1][i-sh]||0;}d.setInt16(44+i*4,Math.max(-1,Math.min(1,l))*32767,true);d.setInt16(46+i*4,Math.max(-1,Math.min(1,r))*32767,true);}return new Uint8Array(a);};
    const A=make(11),B=make(99),song=wav(A),late=wav(A,900),other=wav(B);
    await E.save({name:'퇴사할게요.mp3',size:song.length,dur:N/SR},A);
    const S={score:{tracks:[]},tracks:[]},AUX={},el={},bassMuteSync=()=>{},stemForTrack=()=>'bass',stemLogAdd=()=>{},afterPlay=()=>{},soundStemsUpload=()=>{},stemRemix=()=>{},auxPanel=()=>{},stemRun=()=>{AUX.ran=1;},STEM=()=>E;
    const F=new Function('S','AUX','el','bassMuteSync','stemForTrack','stemLogAdd','afterPlay','soundStemsUpload','stemRemix','auxPanel','stemRun','STEM','guestParts','allPartsOn','scopeCompleted',code+';return {stemLook,stemPanel,stemSame}')(S,AUX,el,bassMuteSync,stemForTrack,stemLogAdd,afterPlay,soundStemsUpload,stemRemix,auxPanel,stemRun,STEM,()=>[],()=>false,()=>false);
    const box=document.getElementById('auxStem'),go=async(name,bytes)=>{Object.assign(AUX,{name,bytes,stem:null,stemKey:'',mix:null,sep:false});await F.stemLook(bytes===other);if(AUX.ran)throw Error("auto separation");F.stemPanel();return {key:AUX.stem&&AUX.stem.key,sliders:box.querySelectorAll('input[type=range]').length,names:[...box.querySelectorAll('.sr .t')].map(x=>x.textContent)};};
    const r={};r.same=await go('소연 (SOYEON) - 퇴사할게여.mp3',song);r.alias=localStorage.getItem('sooho.stemAlias');
    r.late=await go('조금 밀린 것.mp3',late);r.other=await go('크기만 같은 다른 곡.mp3',other);
    const t=performance.now();r.again=await go('소연 (SOYEON) - 퇴사할게여.mp3',song);r.ms=Math.round(performance.now()-t);return r;
  },code);
  console.log(JSON.stringify(out,null,1));
  assert(out.same.key&&out.same.sliders===9&&out.same.names.includes('기타')&&out.late.key&&out.again.key);assert.equal(out.other.key,null);assert.equal(out.other.sliders,0);
  console.log('통과: 이름만 다른 같은 음원은 찾고, 크기만 같은 다른 곡은 쓰지 않음');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});
