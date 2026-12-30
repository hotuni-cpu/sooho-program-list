const {chromium,viewerPage}=require('./viewer-browser');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await viewerPage(browser,false,async p=>{
    await p.setViewportSize({width:390,height:840});
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,'userAgent',{value:'Android'});
      localStorage.setItem('sooho.shKey','test-member');
      window.confirm=()=>true;
    });
  },'https://hotuni-cpu.github.io');
  await page.evaluate(()=>0);await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
  const run=(part,mode,ai='auto')=>page.evaluate(async([part,mode,ai])=>{
    const {AT:a}=viewerTest, cfg=new a.Settings(), model=ai==='claude'?'claude-opus-5-6':'gpt-6.3-astra',bass=part==='베이스';
    const score=a.importer.ScoreLoader.loadAlphaTex((bass?'\\tuning G2 D2 A1 E1 ':'')+' . :1 '+(bass?'3.3':'5.3'),cfg);
    const bytes=new a.exporter.Gp7Exporter().export(score,cfg);
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;
    const tab={bars:[{at:{page:0,top:110,gap:14,left:140,edge:510,raw:16,n:1,timed:1}}],...(bass?{tuning:[43,38,33,28]}:{})};
    const jobs=[],known=new Map();
    window.WebSocket=class{constructor(u){if(!u.endsWith('/home-pc/wait'))throw Error('bad line '+u);setTimeout(()=>this.onopen(),0);}send(v){const {key,job}=JSON.parse(v);if(key!=='test-member'||!known.has(job))throw Error('bad wait');setTimeout(()=>this.onmessage({data:'done'}),0);}close(){}};
    window.fetch=async(url,opt)=>{
      if(!url.startsWith('https://sooho-sound.hotuni.workers.dev/home-pc/'))throw Error('unexpected route '+url);
      const op=url.split('/').pop(),id=opt.headers['X-Job-Key'];
      if(opt.headers.Authorization!=='Bearer test-member')throw Error('bad login');
      if(op==='submit'){const j=JSON.parse(opt.body);if(j.path==='status'&&(j.body.ai||'auto')!==ai)throw Error('AI 전달');known.set(id,j);if(j.path!=='keep')jobs.push(j.path+(j.body.whole?':'+j.body.whole:'')+(j.body.part?':'+j.body.part:''));return Response.json({state:'queued'});}
      const j=known.get(id),data=j.path==='keep'?{ok:true,data:null}:{ok:true,model,...(j.path==='status'?{session:'relay',uploadProof:true,guitarWhole:'TAB-3.3',guitarEngine:'TAB-2.3',guitarContextEngine:'TAB-2.5',guitarFeedback:true,guitarDirect:true,wholePages:true,meterRead:true,wholeParts:['bass','vocal','keys']}:
        j.body.whole==='pages'?{bars:[bass?':1 3.3':':1 5.3'],tempo:null,meters:[],systems:null}:j.body.whole==='write'?{bars:[bass?':1 3.3':':1 5.3']}:{checked:[1],issues:[]})};
      return Response.json({state:'done',result:{status:200,data}});
    };
    const run=UploadProof.verify({a,bytes,tab,app:'viewer',part,canvases:[canvas],current:()=>true});
    const d=document.querySelector('dialog.gpBrief'),hidden=['fast','smart','step','once'].filter(m=>{const b=d.querySelector('[data-mode='+m+']');return !b||b.hidden||!b.offsetWidth;});
    const pick=d.querySelector('.aiPick');if(!pick.offsetWidth)throw Error('AI 고르기 안 보임');pick.value=ai;pick.onchange({target:pick});
    d.querySelector('[data-mode='+mode+']').click();
    for(let i=0;i<300&&d.open;i++){
      const go=d.querySelector('.continueSmart');if(mode==='fast'&&go&&go.offsetWidth)go.click();
      await new Promise(r=>setTimeout(r,50));
    }
    if(d.open)throw Error(mode+' '+d.innerText+' '+jobs);
    const out=await run;
    return {hidden,bars:a.importer.ScoreLoader.loadScoreFromBytes(out,cfg).masterBars.length,jobs};
  },[part,mode,ai]);
  for(const [part,mode,ai] of [['일렉기타 1','once'],['일렉기타 1','smart'],['일렉기타 1','fast'],['베이스','once'],['베이스','smart'],['베이스','once','claude'],['일렉기타 1','smart','claude']]){
    const r=await run(part,mode,ai);
    assert.deepEqual(r.hidden,[],'폰에서도 네 가지 방식이 다 보인다');assert.equal(r.bars,1);
    assert(r.jobs[0]==='status'&&r.jobs.some(j=>j.startsWith(mode==='once'?'score-review:pages:'+(part==='베이스'?'bass':'guitar'):'score-review:write'+(part==='베이스'?':bass':''))),r.jobs.join());
    console.log(part,mode,ai||'',r.jobs.join(' → '));
  }
  console.log('PASS phone 390px: 모든 방식이 집 PC 도우미를 거쳐 GP까지');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
