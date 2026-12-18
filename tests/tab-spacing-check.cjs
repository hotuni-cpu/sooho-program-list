// Offline Playwright + @coderline/alphatab 1.8.4.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
const root=path.resolve(__dirname,'..');
async function fixture(browser,file,phone,hz,canvas,down){
 const page=await browser.newPage({viewport:{width:phone?390:1220,height:844},isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1,serviceWorkers:'block'});
 await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
 await page.routeWebSocket('**/*',ws=>ws.close());
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.warn(e.stack?.slice(0,350))});
 if(process.env.DEBUG_HZ)page.on('console',e=>{if(!e.text().includes('404'))console.log(e.text().slice(0,200))});
 const html=fs.readFileSync(file,'utf8').replace("    createApi();",`    window.marks=[];
    for(const type of ['svg','html5']){
      const proto=Object.getPrototypeOf(AT.Environment.getRenderEngineFactory(type).createCanvas());
      const text=proto.fillText,rect=proto.fillRect,symbol=proto.fillMusicFontSymbol;
      proto.fillMusicFontSymbol=function(x,y,scale,sym){
        if(sym===AT.model.MusicFontSymbol.AugmentationDot)marks.push({dot:true,x,y,scale,type});
        return symbol.apply(this,arguments);
      };
      proto.fillText=function(t,x,y){
        if(/^(11|15|14|1|7|5)$/.test(t)&&String(this.font?.families).includes('GpvTab')){
          const adjust=t.length===2 ? this.font.size*.96*.1 : 0;
          marks.push({t,x:x+adjust,y,size:this.font.size,align:this.textAlign,type});
        }
        return text.apply(this,arguments);
      };
      proto.fillRect=function(x,y,w,h){
        if(w>0&&w<2&&h>4)marks.push({x:x+w/2,y,h,type});
        if(w>3&&h>0&&h<2)marks.push({line:true,x,y:y+h/2,w,type});
        return rect.apply(this,arguments);
      };
    }
    createApi();
    window.positions=[];
    for(const factory of AT.Environment.defaultRenderers){
      if(factory.staffId!=='tab')continue;
      const make=factory.create;
      factory.create=function(){
        const r=make.apply(this,arguments),draw=r.paintBar;
        r.paintBar=function(cx,cy,c,h){
          const group=h.beats;
          if(group[0]?.tupletNumerator===3)positions.push(group.map(b=>this.getBeatX(b,3)));
          return draw.apply(this,arguments);
        };
        return r;
      }
    }
    window.testHz={S,AT,loadScore,el};`)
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
 await page.addInitScript(({phone,hz,canvas,down})=>{Object.assign(localStorage,{'gpv.tabStemDir':down?'down':'up','gpv.dotAt':'number','gpv.stemIn':'none','gpv.myInst':'모든 파트','gpv.hzAll':hz?'1':'0','gpv.lite':'0','gpv.canvas':canvas?'1':'0','gpv.staves':'tab','gpv.phoneHere':'1','gpv.phone':phone?'phone':'pc','sooho.shKey':'fixture','sooho.solfa':'1','gpv.lyricOn':'1'})},{phone,hz,canvas,down});
 await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.testHz?.S.api,{},{timeout:6000});
 await page.evaluate(down=>{
   const {S,AT,loadScore,el}=testHz;marks.length=0;
   const bars=Array(8).fill(':8 d5 f#4 b4 g4 d5 f4 d5 e4').join(' | ');
   const tab=Array(4).fill(':8 (7.4 5.5) (7.4 5.5) 7.4 -.4{d} :16 {tu 3} 7.4 11.4 8.4 :8 7.4 8.4 :16 7.4').join(' | ');
   const tex=['\\tempo 100 .','\\track "Bass"','\\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 34',Array(4).fill(':8 7.2 7.2{d} 7.2 7.2 7.2 7.2 7.2 :16 7.2').join(' | '),'\\track "Electric 1"','\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27',tab].join('\n');
   const score=AT.importer.ScoreLoader.loadAlphaTex(tex,S.api.settings);

   el.selProfile.value='tab';loadScore(score,'fixture.gp',false);
   Object.defineProperty(S.api,'tickCache',{configurable:true,value:{masterBars:score.masterBars.map((masterBar,i)=>({masterBar,start:i*3840,end:i*3840+3840}))}});
 },down);
 await page.waitForFunction(()=>testHz.S.layoutReady,null,{timeout:8000});
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(900);
 await page.waitForFunction(()=>testHz.S.layoutReady);
 assert.deepEqual(errors,[]);
 return page;
}



(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const canvas of [false,true]){
   const p=await fixture(b,path.join(root,'viewer.html'),false,false,canvas,false);
   const a=await p.evaluate(()=>({type:testHz.S.api.settings.core.engine,marks,positions,
      parens:[...document.querySelectorAll('#at text')].filter(t=>t.textContent.includes('(')).slice(0,2).map(n=>[n.textContent,n.style.transform])}));
   const points=a.marks.filter(q=>q.type===a.type),sizes=[...new Set(points.filter(q=>q.t==='7').map(q=>q.size))].sort((a,b)=>a-b);
   const dots=points.filter(q=>q.dot);
   console.log('Dots',a.type,dots.length,'scale',dots[0]?.scale);
   assert(dots.length>=8,'기타 이음 괄호와 베이스 숫자 옆 점');
   for(const d of dots){
     const lines=points.filter(q=>q.line&&Math.abs(q.y-d.y)<.25);
     assert.equal(d.scale,.85);
     assert(!lines.some(q=>q.x<=d.x&&q.x+q.w>=d.x),'점과 타브 선의 겹침');
     assert(lines.some(q=>q.x>d.x&&q.x-d.x<8),'점이 줄 중심에 놓이고 선과 떨어져 있어야 함 '+JSON.stringify(d));
   }
   assert.equal(sizes.length,2);
   assert(Math.abs(sizes[0]/sizes[1]-.8)<.001,'기타와 베이스 숫자 비율');
   assert(a.positions.length>0&&a.positions.every(([x,m,y])=>Math.abs(m-(x+y)/2)<.01),'셋잇단음표 중심');
   if(!canvas)assert(a.parens.length&&a.parens.every(v=>v[0]==='(\u00a0\u00a0)'&&v[1]==='scale(0.77, 0.5)'),'굵은 글꼴 괄호');
   const frets=points.filter(q=>q.t==='7'&&q.size===sizes[0]);
   const gap=f=>{const lines=points.filter(q=>q.line&&Math.abs(q.y-f.y)<1);
     return [f.x-Math.max(...lines.filter(q=>q.x<f.x).map(q=>q.x+q.w)),Math.min(...lines.filter(q=>q.x>f.x).map(q=>q.x))-f.x]};
   assert(frets.length>=3&&frets.slice(0,3).map(gap).every(([l,r])=>l>0&&Math.abs(l-r)<.05),'기타 7 좌우 여백');
   console.log('PASS',a.type,'기타·베이스 크기, 7 여백, 셋잇단음표 중심과 괄호');
   await p.close();
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
