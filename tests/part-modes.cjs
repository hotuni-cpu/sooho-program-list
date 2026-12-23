// 베이스·보컬·건반도 기타와 같은 창·엔진으로 네 가지 방식(빠른·정밀·단계·한 번에). 도우미 입력 규칙은 실제 astra-review.py 로 검사한다.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{execFileSync}=require('node:child_process');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch(),bodies=[];
 try{for(const part of ['베이스','보컬','건반'])for(const mode of ['once','fast','step','smart','old']){
  if(part==='건반'&&mode!=='step')continue;
  const page=await viewerPage(browser),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/Bravura.woff2*',r=>r.fulfill({path:path.join(__dirname,'../atfont/Bravura.woff2'),headers:{'access-control-allow-origin':'*'}}));
  await page.addScriptTag({path:path.join(__dirname,'../upload-proof.js')});
  const r=await page.evaluate(async({part,mode})=>{
   const {AT:a}=viewerTest,cfg=new a.Settings(),size=15,bass=part==='베이스',L=a.importer.ScoreLoader;
   const load=b=>L.loadScoreFromBytes(b,cfg).tracks[0].staves[0];
   const src=L.loadAlphaTex((bass?'\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 . ':'\\track "'+part+'" \\staff {score} \\instrument 52 . ')+
     Array.from({length:size},(_,i)=>i===1?':1 r':bass?':4 3.4 3.4 5.3 5.3':':4 c4 d4 e4 r').join(' | '),cfg);
   if(!bass)src.tracks[0].staves[0].bars.forEach(b=>b.voices[0].beats.forEach((x,k)=>{if(x.notes.length)x.lyrics=['가나다라'[k]];for(const n of x.notes)n.string=n.fret=-1;}));
   const bytes=new a.exporter.Gp7Exporter().export(src,cfg);
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=280;const g=canvas.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,280);g.fillStyle='black';for(let i=0;i<8;i++)g.fillRect(170+i*35,130,6,7+i);
   const tab={tuning:bass?[28,33,38,43]:undefined,bars:Array.from({length:size},(_,i)=>({at:{page:0,top:110,gap:14,left:140+i*4,edge:510+i*4,printed:i+1}}))};
   localStorage.setItem('sooho.shKey','test');
   const args={a,bytes,tab,app:'viewer',jobTitle:'곡',part,canvases:[canvas],current:()=>true};
   args.originalId=await UploadProof.keepOriginal([new File(['%PDF-1'],'곡.pdf',{type:'application/pdf'})],part);
   const calls=[],puts=[],orig=window.fetch,seen={},sent=[];
   const good=bass?':4 3.4 3.4 5.3 7.3{h}':':8 c4 d4 :4 e4 f#4{t} r';const right=bass?':4 3.4 3.4 5.3 7.3':':4 c4 d4 f#4 r';
   window.fetch=async(url,opt)=>{
     if(String(url).includes('/r2/music-score/')){puts.push(decodeURIComponent(String(url).split('/').pop()));return new Response('{}');}
     if(!String(url).startsWith('http://127.0.0.1:47863/'))return orig(url,opt);
     const b=JSON.parse(opt.body),reply={ok:true,model:'gpt-6.3-astra',session:'fake',uploadProof:true,guitarEngine:'TAB-3.3',guitarFeedback:true,guitarDirect:true,guitarWhole:'TAB-3.3',...(mode==='old'?{}:{wholeParts:['bass','vocal','keys'],wholePages:true})};
     if(b.whole){
       if(b.whole==='pages'){for(const i of b.images)if(!i.startsWith('data:image/jpeg'))throw Error('쪽 그림');reply.tempo=96;reply.meters=[[1,4,4]];reply.systems=null;reply.bars=Array.from({length:17},(_,j)=>j===4?(bass?':4 1.9':':4 zz'):j===6?'?':right);}
       calls.push([b.whole,b.images.length,b.part,b.strings||0]);sent.push({...b,images:b.images.map(()=>0)});
       if(b.whole==='write'){reply.bars=b.images.map((_,j)=>mode==='once'&&j===4?(bass?':4 1.9':':4 zz'):right);if(b.refine)reply.reasons=b.images.map(()=>'다름');}
       else if(b.whole==='check'){reply.checked=b.images.map((_,j)=>j+1);seen.c=(seen.c||0)+1;reply.issues=seen.c===1?[[3,'fret']]:[];}
     }
     return {ok:true,status:200,json:async()=>reply};
   };
   const wait=async(f,n=1200)=>{for(let j=0;j<n&&!f();j++)await new Promise(r=>setTimeout(r,50));return f();};
   const dlg=()=>document.querySelector('dialog.gpBrief[open]');
   const run=UploadProof.verify(args);await wait(dlg);
   const shown=[...dlg().querySelectorAll('[data-mode]')].filter(b=>b.offsetParent).map(b=>b.dataset.mode),head=dlg().querySelector('.part').textContent;
   dlg().querySelector('[data-mode='+(mode==='old'?'once':mode)+']').click();
   if(mode==='old'){await wait(()=>dlg().querySelector('.newHelper'));const text=dlg().querySelector('.current').textContent,again=!dlg().querySelector('.retry').hidden;dlg().querySelector('button').click();return {text,again,out:await run};}
   if(mode==='fast'){const use=await wait(()=>{const b=dlg()?.querySelector('.applyDraft');return b&&!b.hidden&&b.offsetParent&&b;});if(use){use.click();(await wait(()=>document.querySelector('[data-action=useDraft]'))).click();}}
   const out=await Promise.race([run,new Promise(r=>setTimeout(()=>r(null),50000))]);
   if(!out)return {fail:dlg()?.querySelector('.current')?.textContent+'|'+dlg()?.querySelector('.log,ol,ul')?.textContent,calls};
   await wait(()=>document.querySelector('dialog.guitarContinue[open]'),mode==='once'?200:20);
   const staff=load(out);
   // 같은 원본·방식을 다시 부탁하면 AI 를 부르지 않고 저장한 것을 그대로 돌려준다. 끄면 새로 만든다.
   const askText=document.querySelector('dialog.guitarContinue[open]')?.innerText||'';
   const asked=calls.length;for(const x of document.querySelectorAll('dialog.guitarContinue'))x.remove();
   let kept=0;args.originalId=await UploadProof.keepOriginal([new File(['%PDF-1'],'이름만 바뀐 곡.pdf',{type:'application/pdf'})],part);
   await new Promise(r=>setTimeout(r,300));const second=UploadProof.verify({...args,onKept:()=>kept++});await wait(dlg);dlg().querySelector('[data-mode='+mode+']').click();(await wait(()=>document.querySelector('dialog.guitarContinue[open] [data-action=use]')))?.click();
   const again=await Promise.race([second,new Promise(r=>setTimeout(()=>r(null),8000))]);
   const same=!!again&&again.length===out.length&&again.every((v,i)=>v===out[i]),extra=calls.length-asked;
   const third=UploadProof.verify(args);await wait(dlg);dlg().querySelector('.resume input').checked=false;dlg().querySelector('[data-mode='+mode+']').click();await wait(()=>calls.length>asked,200);
   const redo=calls.length>asked;calls.length=asked;dlg()?.querySelector('.top button').click();await third;
   const saved=(await UploadProof.keep.list()).find(r=>r.mode===mode&&r.part===part&&r.bytes);
   return {said:saved?.proof?.answers?.length,kept,same,extra,redo,shown,head,calls,puts,sent,ask:askText,
     tuning:staff.stringTuning.tunings,tempo:L.loadScoreFromBytes(out,cfg).tempo,bars:staff.bars.map(b=>b.voices[0].beats.map(x=>(x.notes.length?x.notes.map(n=>n.realValue).join('+'):'r')+(x.lyrics?.[0]||'')).join(' '))};
  },{part,mode});
  if(r.fail!==undefined){console.log(part,mode,'멈춤',r.fail,r.calls);throw Error('멈춤');}
  if(mode==='old'){assert.match(r.text,/옛 판|새 PC 도우미/);assert.equal(r.again,true);assert.ok(!r.out);console.log(part,'옛 도우미 안내 통과');await page.close();continue;}
  assert.deepEqual([r.kept,r.same,r.extra,r.redo],[1,true,0,true],part+' '+mode+' 다시 부탁');
  assert.ok(r.said>=14,part+' '+mode+' AI 답 원본 보관 '+r.said);
  bodies.push(...r.sent.filter(b=>b.whole!=='meter'));
  const kind={베이스:'bass',보컬:'vocal',건반:'keys'}[part],want=part==='베이스'?'31 31 38 40':'60가 62나 66다 r',was=part==='베이스'?'31 31 38 38':'60가 62나 64다 r';
  console.log(part,mode,JSON.stringify(r.calls),r.bars.slice(0,6).join(' | '),'\n   ',r.ask.replace(/\n+/g,' / ').slice(0,200));
  assert.deepEqual(r.shown,['fast','smart','step','once'],'네 가지가 모두 보인다');assert.match(r.head,new RegExp(part));
  assert.ok(r.calls.filter(c=>c[0]!=='meter').every(c=>c[2]===kind&&(kind!=='bass'||c[3]===4)));
  if(mode==='once'){
    assert.equal(r.calls.length,1);assert.deepEqual([r.calls[0][0],r.calls[0][1]],['pages',1]);assert.equal(r.tempo,96);assert.equal(r.bars.length,17,'마디 수는 AI가 센 대로');
    const pure=part==='베이스'?'31 31 38 40':'60 62 66 r';r.bars.forEach((t,i)=>assert.equal(t,i===4||i===6?'r r r r':pure,(i+1)+'마디'));
    assert.match(r.ask,/비워 둔 마디 · 5, 7/);assert.match(r.ask,/GP 파일 받기/);assert.deepEqual(r.tuning,part==='베이스'?[43,38,33,28]:[]);assert.deepEqual(errors,[]);await page.close();continue;
  }
  assert.deepEqual(r.tuning,part==='베이스'?[43,38,33,28]:[]);assert.equal(r.bars.length,15);
  r.bars.forEach((t,i)=>{if(i===1)return;assert.equal(t.replace(/38 38$/,m=>m),mode==='once'&&i===4?was:want,(i+1)+'마디');});
  if(mode==='once'){assert.equal(r.calls.length,1);assert.equal(r.puts.length,2);assert.match(r.ask,/대로 둔 마디 · 5마디/);}
  if(mode==='step')assert.ok(r.calls.every(c=>c[1]<=13));
  assert.deepEqual(errors,[]);await page.close();
 }
 // 실제 도우미의 입력 검사와 물음 만들기를 통과하는지
 const file=path.join(os.tmpdir(),'part-modes.json');fs.writeFileSync(file,JSON.stringify(bodies));
 console.log(execFileSync('python3',['-B','-c',`
import runpy,json,base64,io,sys
from PIL import Image
api=runpy.run_path(sys.argv[1]);b=io.BytesIO();Image.new('RGB',(1500,540),'white').save(b,'JPEG');u='data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
n=0
for body in json.load(open(sys.argv[2])):
    body['images']=[u]*len(body['images']);api['validate_whole'](body);t=api['whole_payload'](body)[0]['text'];n+=1
    assert ('bass' in t) if body['part']=='bass' else ('c4' in t or 'pitches' in t), t[:200]
print('도우미 입력 검사',n,'건 통과')`,path.join(__dirname,'../pc-helper/astra-review.py'),file],{encoding:'utf8'}).trim());
 console.log('PASS 모든 악기 네 가지 방식');}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
