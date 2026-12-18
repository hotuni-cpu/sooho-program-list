// Offline Playwright + @coderline/alphatab 1.8.4. Optional first argument is a baseline viewer.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
const base=process.argv[2], root=path.resolve(__dirname,'..');
async function fixture(browser,file,phone=true,hz=true,canvas=false,drums=false){
 const page=await browser.newPage({viewport:{width:phone?390:1220,height:844},isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1,serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.warn(e.stack?.slice(0,350))});
 if(process.env.DEBUG_HZ)page.on('console',e=>{if(!e.text().includes('404'))console.log(e.text().slice(0,200))});
 const html=fs.readFileSync(file,'utf8').replace("    createApi();",`    createApi();
    window.testHz={S,el,AT,seekTick,scheduleReturnToStart,cancelReturnToStart,viewIdx,BK,BT,CLK,ENS,entries,loadScore,clockTick,btFollow,bkNote,bkFrame,hzFlow,hzApply,drawCursor,cursorFast,
       finish:typeof hzFinish==='function'?hzFinish:null,frame:typeof hzFrame==='function'?hzFrame:null};`)
   .replace('restoreLast().then(ok => { if (!ok) loadSample(); }).catch(() => loadSample());','')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
 await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.match(/Bravura\.(woff2?|otf|eot)$/))return r.fulfill({path:path.join(dist,'font',path.basename(p)),headers});
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid' && /^\/[\w.-]+\.js$/.test(p) && fs.existsSync(root+p))return r.fulfill({path:root+p});
   if(p==='/check')return r.fulfill({json:{role:'admin'},headers});
   return r.fulfill({status:404,headers});
 });
 await page.addInitScript(({phone,hz,canvas})=>{Object.assign(localStorage,{'gpv.myInst':'모든 파트','gpv.hzAll':hz?'1':'0','gpv.lite':'0','gpv.canvas':canvas?'1':'0','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':phone?'phone':'pc','sooho.shKey':'fixture','sooho.solfa':'1','gpv.lyricOn':'1'})},{phone,hz,canvas});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.testHz?.S.api,{},{timeout:6000});
 await page.evaluate(drums=>{
   const {S,AT,loadScore,el}=testHz;
   const bars=Array(20).fill(drums?':8 d5 f#4 b4 g4 :4 r :4 e4':':8 d5 f#4 b4 g4 d5 f4 d5 e4').join(' | ');
   const tab=Array(20).fill(':8 1.3 2.3 1.3 0.3 2.2 1.2 2.3 2.2').join(' | ');
   const tex=['\\tempo 100 .','\\track "Vocal"','\\staff {score} \\tuning piano \\instrument 53',bars,...['Bass','Electric 1','Electric 2'].map(n=>'\\track "'+n+'"\n\\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2\n'+tab)].join('\n')+(drums?' \\track "드럼" \\staff {score} \\instrument percussion '+Array(20).fill(':8 50 50 48 45 36 38 36 38').join(' | '):'');
   const score=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);
   for(const b of score.tracks[0].staves[0].bars) b.voices[0].beats.forEach((beat,i)=>{beat.preferredBeamDirection=1;beat.lyrics=['가나다라마바사아'[i]]});
   el.selProfile.value='tab';loadScore(score,'fixture.gp',false);
   Object.defineProperty(S.api,'tickCache',{configurable:true,value:{masterBars:score.masterBars.map((masterBar,i)=>({masterBar,start:i*3840,end:i*3840+3840}))}});
 },drums);
 await page.waitForFunction(()=>testHz.S.layoutReady,null,{timeout:8000});
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(900);
 await page.waitForFunction(()=>testHz.S.layoutReady);
 assert.deepEqual(errors,[]);
 return page;
}
(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const p=await fixture(b,path.join(root,'viewer.html'),false,true,false,true);
 const info=()=>p.evaluate(()=>{const {el}=testHz;const lines=[...el.at.querySelectorAll('svg rect')].filter(r=>r.getAttribute('fill')?.toLowerCase()==='#252a2e'&&+r.getAttribute('width')>50&&+r.getAttribute('height')>=1.15);return {ly:[...el.at.querySelectorAll('text[data-ly]')].slice(0,8).map(t=>t.getAttribute('fill')||t.style.fill),solfa:[...el.at.querySelectorAll('text[data-sy]')].slice(0,4).map(t=>t.getAttribute('fill')||t.style.fill),rows:[...new Set(lines.map(r=>Math.round(r.getBoundingClientRect().y)))].sort((a,b)=>a-b),thickness:[...new Set(lines.map(r=>+r.getAttribute('height')))],sw:document.querySelectorAll('#lyBasic button').length,color:localStorage.getItem('gpv.lyColor'),ch:localStorage.getItem('gpv.chordColor')}});
 const a=await info();console.log(a);
 const ink=await p.evaluate(()=>{
   const {at}=testHz.el;
   const tones=['#E76B00','#008443','#D60978'].map(c=>at.querySelectorAll('svg [fill="'+c+'" i]').length);
   const lines=[...at.querySelectorAll('svg rect[fill="#252a2e" i]')].filter(e=>+e.getAttribute('width')>50);
   return {tones,faint:lines.filter(e=>Math.ceil(+e.getAttribute('y')-1e-5)+1>+e.getAttribute('y') + +e.getAttribute('height')+1e-5).length};
 });
 console.log(ink);
 assert(ink.tones.every(n=>n>0),'all three tom colors are rendered');
 assert.equal(ink.faint,0,'every line includes at least one fully inked pixel');
 assert(a.ly.length && a.ly.every(v=>v==='#1f7a3f'||v==='rgb(31, 122, 63)'));assert(a.sw===14);
 assert.equal(a.rows.length,22,'expected vocal, guitar and drum ink lines');assert(a.thickness.every(v=>v>=1.15));
 await p.evaluate(()=>document.querySelector('#lyBasic button:nth-child(2)').click());await p.waitForTimeout(600);const c=await info();console.log(c);
 assert.notEqual(c.color,a.color);assert.notDeepEqual(c.ly,a.ly);assert.deepEqual(c.solfa,a.solfa);assert.equal(c.ch,a.ch);
 await p.evaluate(()=>document.querySelector('#btnLyDefault').click());await p.waitForTimeout(600);const d=await info();assert.equal(d.color,'#1f7a3f');assert.deepEqual(d.ly,a.ly);
 await p.close();console.log('PASS staff ink, lyric palette, green default, independent chord and solfa color');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
