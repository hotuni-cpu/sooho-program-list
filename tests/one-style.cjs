// 가로와 세로는 같은 모양: 그리기 값은 똑같고 화면 배율만 다르다. 화면을 돌려 가며 타브 줄 간격에 견준 비율을 잰다. AT_DIST=alphaTab dist 폴더
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT};')
 .replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});try{
 for(const [kind,w,h] of [['phone',360,780],['tablet',800,1200]])for(const landFirst of [false,true]){
  const vp=l=>l?{width:h,height:w}:{width:w,height:h};
  const p=await b.newPage({viewport:vp(landFirst),isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await p.addInitScript(k=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':k}),kind);
  await p.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});
   if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});return r.fulfill({status:404,headers})});
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
  const got={};
  for(const l of [landFirst,!landFirst,landFirst]){await p.setViewportSize(vp(l));await p.waitForTimeout(1200);
   const m=await p.evaluate(()=>{const {S,AT}=T,r=S.api.settings.display.resources,e=r.engravingSettings,N=AT.NotationElement,s=e.tabLineSpacing;
    return {scale:S.scale,line:s,titleSize:r.elementFonts.get(N.ScoreTitle)?.size||0,pad:S.api.settings.display.systemPaddingBottom,beam:e.beamThickness/s,stem:S.api.settings.notation.rhythmHeight/s,staffStem:e.standardStemLength/s,digit:r.tablatureFont.size/s,chord:r.elementFonts.get(N.EffectChordNames).size/s,bar:r.elementFonts.get(N.BarNumber).size/s}});
   const key=l?'land':'port';if(got[key])assert.deepEqual(m,got[key],kind+' 다시 돌려도 같은 값');got[key]=m;}
  assert.equal(got.land.scale,got.port.scale*2);
  assert.deepEqual({...got.land,scale:0},{...got.port,scale:0},kind+' 가로와 세로의 그리기 값');
  await p.close();}
 console.log('PASS 핸드폰·태블릿, 세로·가로 어느 쪽에서 켜도 같은 비율');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
