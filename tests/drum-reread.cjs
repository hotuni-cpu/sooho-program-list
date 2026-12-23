// 이 프로그램이 그린 드럼 PDF 를 다시 읽어도 같은 악보여야 한다: 마디 번호·박자표를 타격으로 읽거나 마디를 쪼개거나 줄을 빠뜨리지 않는다.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');const root=path.resolve(__dirname,'..');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});try{const p=await b.newPage({serviceWorkers:'block'});
 await p.route('**/*',r=>{const f=new URL(r.request().url()).pathname.slice(1);
  if(f==='capture7.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(root+'/'+f,'utf8').replace('window.__cap7 = S;','window.__cap7 = S;window.T={drawNew,loadAT,fullPage};')});
  const file=path.join(root,f);if(/^[\w./-]+$/.test(f)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file,headers:{'access-control-allow-origin':'*'}});return r.abort();});
 await p.goto('https://test.invalid/capture7.html');
 const r=await p.evaluate(async()=>{await T.loadAT();
  const bar=o=>Array.from({length:16},(_,i)=>o[i]||[]),beat=bar({0:[36,42],2:[42],4:[38,42],6:[42],7:[38],8:[36,42],9:[38],10:[36,42],12:[38,42],14:[42],15:[38]}),
   ride=bar({0:[36,51],2:[51],4:[38,51],6:[51],7:[38],8:[36,51],9:[38],10:[36,51],12:[38,51],14:[51],15:[38]}),tom=bar({0:[36,42],2:[45],4:[38,45],6:[45],8:[36,45],10:[36,45],12:[38,45],14:[45]}),low=bar({0:[36,45],2:[45],4:[38,45],6:[45],8:[36,45],10:[36,45],12:[38,45],14:[45]});
  const want=[bar({}),bar({}),...Array.from({length:62},(_,i)=>i%8<3?beat:i%8<6?ride:i%8<7?tom:low)];
  const u=SoohoDrums.answersGP('다시 읽기',want.map((x,i)=>[i,x]),64,92,alphaTab),files=[];
  for(const c of await T.drawNew(u,4,{drums:true,title:'다시 읽기',artist:''})){const q=T.fullPage.get(c),d=q?q():c,s=document.createElement('canvas');s.width=1786;s.height=Math.round(1786*d.height/d.width);const g=s.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(d,0,0,s.width,s.height);files.push(new File([await new Promise(r=>s.toBlob(r,'image/png'))],'p.png',{type:'image/png'}));}
  const m=await SoohoDrums.files(files,null,false,'once'),t=b=>b.map((s,k)=>s.length?k+':'+s.slice().sort().join('+'):'').filter(Boolean).join(' ');
  return {want:want.map(t),got:m.bars.map(t)};});
 const bad=r.want.map((x,i)=>[i+1,x,r.got[i]]).filter(x=>x[1]!==x[2]);console.log(r.got.length+'마디, 다른 마디',bad.length,bad.slice(0,3));
 assert.equal(r.got.length,64);assert.ok(bad.length<=3);assert.ok(r.got.every(t=>!/^0:(42|46|49|51|92) 1:/.test(t)),'마디 번호를 심벌로 읽지 않는다');assert.equal(r.got[0],'');console.log('PASS 그린 악보 다시 읽기');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
