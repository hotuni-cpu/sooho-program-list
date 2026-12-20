// Offline layout regression. No account, microphone or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const html=fs.readFileSync(path.join(__dirname,'../viewer.html'),'utf8');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const [width,phone] of [[960,false],[1366,false],[390,true]]){
   const p=await browser.newPage({viewport:{width,height:1100},serviceWorkers:'block'});
   await p.route('**/*',r=>r.abort());
   await p.setContent(html.slice(0,html.indexOf('<style>.topbar.gpv-boot')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')+'</header></div>');
   const result=await p.evaluate(async phone=>{
     const $=id=>document.getElementById(id),app=document.querySelector('.app');
     document.documentElement.classList.toggle('phone-mode',phone);
     await document.fonts.ready;
     $('btnReconv').hidden=false;
     const help=document.createElement('button');
     help.id='btnHelp';help.className='btn score-only';help.textContent='🎸 도움악기';help.hidden=true;
     $('btnEns').after(help);
     const buttons=[...document.querySelectorAll('.tools > button')].filter(b=>b.offsetWidth);
     const positions=()=>buttons.map(b=>{const {x,y,width,height}=b.getBoundingClientRect();return [b.id,x,y,width,height]});
     const before=positions(),overflow=[];
     for(const part of ['드럼','일렉기타 2','모든 파트','보컬 자막']){
       $('btnMyInst').querySelector('span').textContent=part;
       $('btnAuxText').textContent='🎵 소리 연결됨';
       $('btnEditText').textContent='수정 그만';
       $('btnStavesText').textContent='2단으로';
       $('ensText').textContent='합주 12 🎤';
       $('btnRec').querySelector('.btn-text').textContent='⏸ 멈춤 00:59';
       $('btnRecPlay').querySelector('.btn-text').textContent='■ 멈추기';
       for(const b of buttons)b.classList.toggle('lit');
       app.classList.toggle('ne-on');
       for(const id of ['btnOrig','btnView2','btnHelp'])$(id).hidden=!$(id).hidden;
       for(const b of buttons)if(b.scrollWidth>b.clientWidth+1||b.getBoundingClientRect().right>innerWidth+1)overflow.push(b.id);
       const after=positions();
       if(JSON.stringify(before)!==JSON.stringify(after))return {changed:after.filter((x,i)=>String(x)!==String(before[i]))};
     }
     return {count:buttons.length,overflow:[...new Set(overflow)]};
   },phone);
   console.log(width,result);assert(result.count>=18);assert.deepEqual(result.overflow,[]);
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
