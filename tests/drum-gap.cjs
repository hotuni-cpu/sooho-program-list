// 모든 파트에서 드럼 위 글자(HALF OPEN)는 그 마디에만 자리를 잡고, 드럼 바로 윗악기 아래에는 가사 칸을 비우지 않는다. AT_DIST=alphaTab dist 폴더
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),root=path.resolve(__dirname,'..');
const html=fs.readFileSync(process.argv[2]||root+'/viewer.html','utf8').replace('    createApi();','    createApi(); window.T={S,AT,loadScore,el};')
 .replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>').replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
(async()=>{const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});try{
 for(const hz of ['1','0'])for(const canvas of ['0','1']){const gap={};let y;
  for(const text of ['','HALF OPEN →']){
   const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   await p.addInitScript(([hz,canvas])=>Object.assign(localStorage,{'gpv.phoneHere':'1','gpv.phone':'phone','gpv.staves':'tab','gpv.myInst':'모든 파트','gpv.hzAll':hz,'gpv.canvas':canvas,'gpv.lite':'0'}),[hz,canvas]);
   await p.route('**/*',r=>{const u=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*'};
    if(u.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers});
    if(u==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(/^\/[\w.-]+\.js$/.test(u)&&fs.existsSync(root+u))return r.fulfill({path:root+u});return r.fulfill({status:404,headers})});
   await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api);
   const got=await p.evaluate(async text=>{const {S,AT,loadScore,el}=T,n=x=>Array(4).fill(x).join(' | ');
    // 둘째 마디는 글자, 셋째 마디는 높은 크래시(음표가 더 높다)
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 '+n(':8 5.3 5.3 2.4 2.4 7.3 7.3 7.3 7.3')+' \\track "드럼" \\staff {score} \\instrument percussion :8 42 42 42 42 42 42 42 42 | :8 42 42 42 42 42 42 42 42 | :8 52 42 42 42 52 42 42 42 | :8 42 42 42 42 42 42 42 42',S.api.settings);
    S.api.settings.notation.elements.set(AT.NotationElement.EffectDynamics,false);
    if(text)sc.tracks[1].staves[0].bars[1].voices[0].beats[0].text=text;
    loadScore(sc,'f.gp',false);for(let i=0;i<100&&!(S.score===sc&&S.layoutReady);i++)await new Promise(r=>setTimeout(r,100));await new Promise(r=>setTimeout(r,900));
    const st=S.systems[0].staffs,k=S.scale,box=el.at.getBoundingClientRect(),z=box.height/el.at.offsetHeight||1,t=[...el.at.querySelectorAll('text')].find(x=>/HALF/.test(x.textContent));
    return {n:st.length,gap:(st[1].y-st[0].y-st[0].h)/k,text:t?(st[1].y-(t.getBoundingClientRect().bottom-box.top)/z)/k:null}},text);
   assert.equal(got.n,2);gap[text?1:0]=got.gap;if(text)y=got.text;await p.close();}
  console.log(hz==='1'?'한 줄':'페이지',canvas==='1'?'가볍게':'보통',JSON.stringify(gap),'글자 아래~드럼 첫 줄',y);
  assert(gap[1]-gap[0]<12,'글자 때문에 넓어진 자리 '+(gap[1]-gap[0]));assert(gap[1]<100,'빈자리 '+gap[1]);
  if(hz==='1'&&canvas==='0')assert(y>22&&y<30,'글자는 음표 바로 위 '+y);}   // 줄 자리값에 위 여백 14가 빠져 있어 26쯤이면 빔(39)에 붙은 것
 console.log('PASS 드럼 위 글자와 빈자리');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
