// 4번은 영상 원본을 전달하고 반환된 파일만 보관한다.
(function(){
'use strict';
const $=id=>document.getElementById(id);
const bridge=window.frameElement?.score4;
const status=$('state4'),results=$('results4'),stop=$('stop4');
let applying=false,applyingParts='';
const jobs=new Map(), sessionRequests=new Set(), downloads=new Set();
const busy=()=>!!bridge?.lyricsBusy?.()||jobs.size>0||downloads.size>0||applying||draining||pendingGP.length>0;
const queue=$('queue4');
const choices=[...$('models4').querySelectorAll('input')];
const models=()=>choices.filter(c=>c.checked).map(c=>c.value);
const outputBoxes=[...$('formats4').querySelectorAll('input')],outputKey='score4.outputs.v1';
const outputs=()=>outputBoxes.filter(b=>b.checked).map(b=>b.value);
try{
  const saved=JSON.parse(localStorage.getItem(outputKey));
  if(Array.isArray(saved)&&outputBoxes.some(b=>saved.includes(b.value)))
    for(const b of outputBoxes)b.checked=saved.includes(b.value);
}catch{}
function outputHint(){
  $('formatHint4').textContent=outputs().includes('gp')?'GP는 최종 확인 후 악보에 적용할 수 있습니다.':'PDF만 받으면 1번 악보는 바뀌지 않습니다.';
}
outputHint();
$('formats4').onchange=e=>{
  if(!outputs().length){e.target.checked=true;$('formatHint4').textContent='한 가지 이상 선택하세요.';return;}
  outputHint();
  try{localStorage.setItem(outputKey,JSON.stringify(outputs()));}catch{say('파일 형식을 저장하지 못했습니다.',true);}
};
const modelKey='score4.models.v1';
function restoreModels(){
  let saved;
  try{saved=JSON.parse(localStorage.getItem(modelKey));}catch{}
  for(const c of choices)c.checked=Array.isArray(saved)?saved.includes(c.value):true;
}
restoreModels();
$('models4').addEventListener('change',()=>{
  try{localStorage.setItem(modelKey,JSON.stringify(models()));}
  catch{say('이 기기에 AI 선택을 저장하지 못했습니다.',true);}
});
window.addEventListener('storage',e=>{if(e.key===modelKey)restoreModels();});
let sound;
function unlock(){
  try{sound??=new AudioContext();sound.resume().catch(()=>{});}catch{}
}
document.addEventListener('click',unlock,{capture:true});
function notify(label,arrivals){
  const message=label+' · '+arrivals.join(', ')+' 도착';
  $('arrival4').textContent=message;
  $('arrival4').hidden=false;
  bridge?.notify(message);
  if(!sound)return;
  try{
    const osc=sound.createOscillator(),gain=sound.createGain(),t=sound.currentTime;
    osc.frequency.value=830;gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(.075,t+.018);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.38);
    osc.connect(gain).connect(sound.destination);osc.start(t);osc.stop(t+.4);
  }catch{}
}
const applied=new Set();
let lastArrival=0;
const say=(text,error=false)=>{
  status.textContent=text;
  status.toggleAttribute('data-error',error);
  status.toggleAttribute('data-busy',busy()&&!error);
};
function node(tag,text,cls){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  n.textContent=text;
  return n;
}
function button(label,fn,cls){
  const b=node('button',label,cls);b.type='button';
  b.onclick=async()=>{
    b.disabled=true;
    try{await fn(b);}catch(e){say(e.message,true);}
    finally{if(!b.classList.contains('finish4'))b.disabled=false;}
  };
  return b;
}
$('fold4').onclick=()=>{
  const open=$('history4').hidden;
  $('history4').hidden=!open;
  $('fold4').setAttribute('aria-expanded',String(open));
  $('foldText4').textContent=open?'접기 ▴':'펼치기 ▾';
};
const viewers=new Map(),pendingApply=new Map();
const channel=!bridge&&window.BroadcastChannel?new BroadcastChannel('sooho.score4.viewer.v1'):null;
let chosenViewer='',lastDisplay;
const introModes=new Map(),destinations=new Map();
const strings4=['통기타','일렉기타 1','일렉기타 2','일렉기타 3','베이스'];
const destination=i=>destinations.get(i.id)||i.part;
function movie4(id){
  const line=node('div','','movie4'),state=node('span','');
  state.setAttribute('role','status');
  const play=button('▶ 동영상 보기',async()=>{
    state.textContent='원본 영상 여는 중…';
    try{await Score4AI.openVideo(id);state.textContent='PC 플레이어로 열었습니다.';}
    catch(e){state.textContent=e.message;}
  },'home');
  line.append(play,state);
  return line;
}
const stills4=new Map();
let frameQueue=Promise.resolve();
const visible4=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting){
    visible4.unobserve(target);target.loadFrames();
  }
},{rootMargin:'180px'});
function snapshots4(id,immediate=false,thumb=null){
  const view=node('div','영상 장면 불러오는 중…','stills4');
  view.loadFrames=async()=>{
    if(view.loading)return;
    view.loading=true;
    delete view.dataset.failed;
    view.textContent='영상 장면 불러오는 중…';
    if(!stills4.has(id)){
      const task=frameQueue.then(()=>Score4AI.snapshots(id));
      stills4.set(id,task);
      frameQueue=task.catch(()=>stills4.delete(id));
      if(stills4.size>24)stills4.delete(stills4.keys().next().value);
    }
    try{
      const frames=await stills4.get(id);
      view.replaceChildren();
      for(const frame of frames){
        const img=document.createElement('img');
        if(thumb)img.onload=()=>thumb.remove();
        img.src='data:image/jpeg;base64,'+frame.jpeg;
        img.alt=Math.floor(frame.time/60)+':'+String(Math.floor(frame.time%60)).padStart(2,'0');
        img.tabIndex=0;img.role='button';
        img.title=img.alt+' 장면 확대 / 축소';
        img.onclick=e=>{
          e.preventDefault();e.stopPropagation();
          const big=img.classList.toggle('large4');
          img.setAttribute('aria-expanded',String(big));
        };
        img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();img.click();}};
        view.append(img);
      }
    }catch(e){
      view.textContent=e.message;
      view.dataset.failed='1';
      if(e.offline||e.retrySnapshots||e.name==='TimeoutError'){
        const delay=Math.min(60000,3000*2**(view.tries||0));
        view.tries=(view.tries||0)+1;
        setTimeout(()=>{if(view.isConnected&&view.dataset.failed&&!document.hidden)view.loadFrames();},delay);
      }
    }finally{view.loading=false;}
  };
  if(immediate)void view.loadFrames();else visible4.observe(view);
  return view;
}
function retryStills4(){
  if(!document.hidden)for(const v of document.querySelectorAll('.stills4[data-failed]'))void v.loadFrames();
}
document.addEventListener('visibilitychange',retryStills4);
window.addEventListener('focus',retryStills4);
window.addEventListener('online',retryStills4);
const introMode=items=>introModes.get(items.find(i=>i.part==='드럼')?.id)||'auto';
let selected=new Set();
try{selected=new Set(JSON.parse(bridge?.pending||(bridge?.resume?.selected4&&JSON.stringify(bridge.resume.selected4))||sessionStorage.getItem('score4.selected')||'[]'));}catch{}
if(bridge?.pending)selected=new Set([...selected].map(x=>{
  if(typeof x==='string')return x;
  destinations.set(x.id,x.to);return x.id;
}));
function scoreTitle(value,part){
  let name=String(value||'').trim().replace(/[.](?:gp[3-8x]?|pdf)$/i,'');
  for(const tail of ['('+part+')',' - '+part])if(part&&name.endsWith(tail))name=name.slice(0,-tail.length).trim();
  if(/^뭐라\s*할까(?:\s*[-–—_－]\s*(?:브리즈\s*(?:[(（]\s*the\s+breeze\s*[)）])?|the\s+breeze))?$/i.test(name))return '뭐라할까';
  return name;
}
function partFile(title,part,ext){
  return (scoreTitle(title,part)+'('+part+')').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')+'.'+ext;
}
function namedItem(item){
  const row={...item,title:scoreTitle(item.title,item.part)};
  for(const ext of ['gp','pdf'])if(item[ext]&&row.title){
    const f=item[ext],name=partFile(row.title,row.part,ext);
    if(f.name!==name)row[ext]=new File([f],name,{type:f.type,lastModified:f.lastModified});
  }
  return row;
}
function target(){
  const el=$('target4');
  if(bridge){const parts=[...new Set([...selected].map(id=>String(id).split(':').pop()))];
    const title=scoreTitle(bridge.displayTitle?.()||bridge.target(),bridge.requestedPart);
    if(!parts.length&&bridge.requestedPart)parts.push(bridge.requestedPart);
    el.textContent='적용 대상 · '+title+(parts.length?'('+parts.join(', ')+')':'');return;}

  const signature=JSON.stringify([...viewers.values()].map(v=>[v.tab,v.token,v.title]));
  if(lastDisplay===signature)return;
  lastDisplay=signature;
  if(!viewers.size){chosenViewer='';el.textContent='1번에서 적용할 악보를 먼저 열어 주세요. 저장만 할 수도 있습니다.';return;}
  if(!viewers.has(chosenViewer))chosenViewer=viewers.size===1?[...viewers.keys()][0]:'';
  el.textContent='1번에 열린 악보 · ';
  if(viewers.size===1){el.append(viewers.get(chosenViewer).title);return;}
  const select=node('select','');
  select.setAttribute('aria-label','1번 적용 대상');
  select.add(new Option('적용할 악보 선택',''));
  for(const v of viewers.values())select.add(new Option(v.title,v.tab));
  select.value=chosenViewer;
  select.onchange=()=>{chosenViewer=select.value;};
  el.append(select);
}
const targetChecks=new Map();
function verifyTarget(before){
  return new Promise((resolve,reject)=>{
    const request=crypto.randomUUID();
    const timeout=setTimeout(()=>finish(null),5000);
    function finish(data){
      clearTimeout(timeout);targetChecks.delete(request);
      if(data?.token===before.token&&data.tab===before.tab&&data.title===before.title&&chosenViewer===before.tab)resolve();
      else reject(Error('1번 악보가 바뀌었거나 응답이 없습니다. 적용 대상을 확인하세요.'));
    }
    targetChecks.set(request,finish);
    channel.postMessage({kind:'query',request,tab:before.tab});
  });
}
if(channel){
  channel.onmessage=({data})=>{
    if(data?.kind==='closed'){viewers.delete(data.tab);target();}
    if(data?.kind==='target'){viewers.set(data.tab,data);target();targetChecks.get(data.request)?.(data);}
    if(data?.kind==='result')pendingApply.get(data.request)?.(data);
  };
  const query=()=>{channel.postMessage({kind:'query'});target();};
  query();window.addEventListener('focus',query);
}
function applyRemote(v,ids,intro){
  return new Promise((resolve,reject)=>{
    const request=crypto.randomUUID();
    const timer=setTimeout(()=>{pendingApply.delete(request);reject(Error('1번 응답을 확인할 수 없습니다. 적용 상태를 확인하세요.'));},300000);
    pendingApply.set(request,r=>{
      clearTimeout(timer);pendingApply.delete(request);
      if(r.ok)resolve();else reject(Error(r.error||'1번 악보에 적용하지 못했습니다. 곡과 파트를 확인하세요.'));
    });
    channel.postMessage({kind:'apply',request,ids,intro,confirmedTarget:v.title,title:v.title,tab:v.tab,token:v.token});
  });
}
function remember(){bridge?.checkpoint?.({selected4:[...selected]});sessionStorage.setItem('score4.selected',JSON.stringify([...selected]));}
// Only files submitted from this frame may change its bound score.
const restored=bridge?.resume;
const reviewVideos=new Set(restored?.reviewVideos||[]);
const requestedParts=new Map(restored?.requestedParts||[]);
const wanted=(item,part)=>!part||item.part===part;
const pendingGP=[], seenGP=new Set(), winners=new Map(restored?.winners||[]);
for(const id of restored?.requests||[])sessionRequests.add(id);
function journal(){
  bridge?.stateChanged?.();
  if(!bridge?.checkpoint)return;
  const stages=[];
  if(downloads.size)stages.push('영상 준비 '+downloads.size+'건');
  if(jobs.size)stages.push('AI 악보 응답 확인 '+jobs.size+'건');
  const gpParts=[...new Set(pendingGP.filter(x=>!winners.has(x.item.part)).map(x=>x.item.part))];
  if(gpParts.length)stages.push(gpParts.join(', ')+' GP 적용 대기');
  if(applying)stages.push(applyingParts+' GP 적용 확인');
  return bridge.checkpoint({reviewVideos:[...reviewVideos],requestedParts:[...requestedParts],requests:[...sessionRequests],winners:[...winners],automatic:autoToggle.checked,
    stages,incomplete:stages.length>0});
}
const autoToggle=$('autoEnable4'),autoList=$('autoList4');
let draining=false,queuedGP=false;
if(bridge?.autoState){
  $('auto4').hidden=false;
  autoToggle.checked=restored?.automatic!==false;
  autoToggle.onchange=()=>{journal();if(autoToggle.checked)scheduleGP();};
}
function scheduleGP(){
  if(queuedGP||applying||draining||!pendingGP.length||!autoToggle.checked||bridge.signal.aborted)return;
  queuedGP=true;
  queueMicrotask(()=>{queuedGP=false;void drainGP();});
}
function offerGP(items){
  if(!bridge?.autoState||!autoToggle.checked)return;
  for(const item of items){
    if(item.finalOnly||reviewVideos.has(item.request))continue;
    if(!wanted(item,requestedParts.get(item.request)))continue;
    if(reviewed.has(item.request)||!sessionRequests.has(item.request)||!item.gp?.size||item.appliedAt||seenGP.has(item.id))continue;
    seenGP.add(item.id);
    if(winners.has(item.part))continue;
    const row=node('div','');
    const report=text=>row.textContent=item.part+' · '+item.label+' · '+text;
    autoList.append(row);
    report('적용 대기');
    pendingGP.push({item,report});
  }
  pendingGP.sort((a,b)=>a.item.gpAt-b.item.gpAt);
  scheduleGP();
}
async function drainGP(){
  if(draining)return;
  draining=true;
  try{
    while(pendingGP.length&&autoToggle.checked&&!bridge.signal.aborted){
      const {item,report}=pendingGP[0];
      if(winners.has(item.part)){report('다른 GP 적용됨 · 보관만');pendingGP.shift();continue;}
      const state=applying?'wait':bridge.autoState(item.part);
      if(state==='wait'){report('1번 작업 완료 대기');break;}
      pendingGP.shift();
      if(state!=='ready'){report(state);continue;}
      report('1번에 적용 중');
      try{
        const ok=await apply([item],true);
        if(ok){report('적용 완료');bridge.notify(item.part+' · '+item.label+' GP 적용 완료');}
        else report('보류 · 수동 적용 가능');
      }catch(e){report('보류 · '+e.message);}

    }
  }finally{draining=false;journal();}
}
async function apply(items,automatic=false){
  if(applying||!items.length)return;
  if(bridge?.isNew?.()&&items.some(i=>!sessionRequests.has(i.request)&&!reviewed.has(i.request)))return say('새 악보에는 방금 요청한 영상의 파트를 선택해 주세요.',true);
  const ids=items.map(i=>i.id);
  const roles=items.map(i=>automatic?i.part:destination(i));
  if(new Set(roles).size!==roles.length)throw Error('같은 적용 파트를 두 번 선택했습니다. 적용 파트를 바꿔 주세요.');
  const entries=items.map((i,k)=>roles[k]===i.part?i.id:{id:i.id,to:roles[k]});
  applying=true;applyingParts=roles.join(', ');journal();
  try{
    if(!bridge&&channel&&chosenViewer){
      const before=viewers.get(chosenViewer);
      if(!before)throw Error('1번에서 적용할 악보를 선택하세요.');
      await verifyTarget(before);
    }
    if(!bridge&&viewers.size){
      const v=viewers.get(chosenViewer);
      if(!v)throw Error('위에서 1번 악보를 선택하세요.');
      if(!confirm('1번에서 열린 ‘'+v.title+'’ 악보에 '+roles.join(', ')+' 파트를 적용할까요?'))return;
      await applyRemote(v,entries,introMode(items));
    }else if(!bridge){
      sessionStorage.setItem('score4.open',JSON.stringify(entries));
      location.assign('viewer.html?from=4');
      return;
    }else{
      const name=bridge.target();
      const unknown=items.some(i=>/^(?:source(?:\.mp4)?|제목 미확인|.*\(추정\))$/i.test(i.title.trim()));
      if(!automatic&&unknown&&!items.every(i=>i.finalOnly)&&!bridge.isNew?.()&&!confirm('곡 제목 · '+(bridge.displayTitle?.()||name)+'\n작업 파트 · '+roles.join(', ')+'\n\n이 악보에 적용할까요?'))return;
      if(!await bridge.apply(entries,unknown?name:null,automatic?items[0].part:null,introMode(items)))throw Error('기존 악보를 유지했습니다. 1번에서 적용할 곡과 파트를 확인해 주세요.');
    }
    items.forEach((i,k)=>winners.set(roles[k],i.id));
    await journal();
    for(const id of ids){applied.add(id);selected.delete(id);}
    remember();target();say(roles.join(', ')+' · 1번 악보에 적용했습니다.');
    if(bridge&&!automatic&&!jobs.size&&!downloads.size&&!pendingGP.length&&sessionRequests.size<=1)bridge.close();
    else await draw();
    return true;
  }finally{applying=false;journal();scheduleGP();}
}
async function downloadParts(items){
  const files=items.flatMap(i=>[i.pdf,i.gp]).filter(Boolean);
  if(!window.SoohoNative?.saveFile&&window.showDirectoryPicker&&!/Android|iPhone|iPad/i.test(navigator.userAgent)){
    let dir;
    try{dir=await showDirectoryPicker({mode:'readwrite'});}catch(e){if(e.name==='AbortError')return;throw e;}
    for(const file of files){
      let name=file.name;
      for(let n=2;;n++){
        try{await dir.getFileHandle(name);}
        catch(e){if(e.name==='NotFoundError')break;throw e;}
        name=file.name.replace(/(\.[^.]+)$/,' ('+n+')$1');
      }
      const h=await dir.getFileHandle(name,{create:true});
      const w=await h.createWritable();await w.write(file);await w.close();
    }
    say(files.length+'개 파일을 '+dir.name+' 폴더에 저장했습니다.');
  }else for(const file of files)await CoverFiles.download(file,status);
}
async function saveOnly(items){
  if(!items.length)return;
  say(items.length+'개 파트를 4번 목록에 저장했습니다. 1번 악보는 그대로입니다.');
  const dialog=$('download4');
  $('ask4').textContent=items.length+'개 파트에서 받은 파일을 이 기기에도 따로 받으시겠어요?';
  dialog.returnValue='no';dialog.showModal();
  await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
  if(dialog.returnValue==='yes')await downloadParts(items);
}
let drawId=0;
// Older local results carry the PC job creation time in their archive directory.
function archiveStart(folder){
  const m=String(folder||'').match(/(?:^|[\\/])(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-[a-f0-9]{10}(?: |[\\/])/i);
  return m?new Date(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]).getTime():0;
}
function duration4(start,end){
  if(!start||!Number.isFinite(end)||end<start-1000)return '기록 없음';
  const sec=Math.max(0,Math.round((end-start)/1000)),h=Math.floor(sec/3600),m=Math.floor(sec/60)%60;
  return (h?h+'시간 ':'')+(h||m?m+'분 ':'')+(sec%60)+'초';
}
async function draw(arrived){
  const rev=++drawId;
  const items=await CoverFiles.recent();
  if(rev!==drawId)return;
  const groups=new Map();
  const arrival=i=>i.gpAt||i.at;
  items.sort((a,b)=>{
    const rank=i=>sessionRequests.has(i.request)?(i.appliedAt||applied.has(i.id)?2:i.gp?0:1):3;
    return Number(b.batch===promoted)-Number(a.batch===promoted)||rank(a)-rank(b)||(rank(a)<3?arrival(a)-arrival(b):b.at-a.at);
  });
  for(const item of items){
    if(item.source!==4||(!item.gp?.size&&!item.pdf?.size))continue;
    if(!groups.has(item.batch))groups.set(item.batch,[]);
    groups.get(item.batch).push(namedItem(item));
  }
  const openBatches=new Set([...results.querySelectorAll('details[open]')].map(d=>d.dataset.batch));
  results.querySelectorAll('.stills4').forEach(v=>visible4.unobserve(v));
  results.replaceChildren();
  for(const group of groups.values()){
    const latest=i=>Math.max(i.gpAt||0,i.pdfAt||0)||i.at;
    group.sort((a,b)=>latest(b)-latest(a)||a.order-b.order);
    const first=group[0],box=node('details','','group4'),head=node('summary','');
    box.dataset.batch=first.batch;
    box.open=first.batch===arrived||openBatches.has(first.batch)||(!arrived&&!results.childElementCount);
    head.append(node('span',String(results.childElementCount+1),'rank4'),node('strong',(first.label?first.label+' · ':'')+first.title),node('small',group.length+'파트 · '+group.reduce((n,i)=>n+!!i.gp+!!i.pdf,0)+'개 파일 · 최근 도착 '+new Date(latest(first)).toLocaleString('ko-KR')));
    const start=first.startedAt||archiveStart(first.folder);
    const elapsed=node('span','작업 시간 '+duration4(start,latest(first)),'elapsed4');
    elapsed.title=start?'시작 '+new Date(start).toLocaleString('ko-KR')+'부터 마지막 파일 도착까지':'시작 시각이 남아 있지 않습니다.';
    head.append(elapsed);
    box.append(head);
    if(first.folder)box.append(node('small','PC 보관 위치 · '+first.folder,'path4'));
    const finalOnly=group.some(i=>i.finalOnly);
    const waiting=finalOnly&&watching.has(first.request);
    const review=node('strong','');
    head.append(snapshots4(first.request,box.open));box.append(movie4(first.request),review);
    const chosen=()=>group.filter(i=>selected.has(i.id));
    const actions=node('div','','actions4');
    const feedback=node('div','','feedback4');
    feedback.setAttribute('role','alert');
    const finish=button('최종 적용',async()=>{
      if(applying){feedback.textContent='다른 파트를 적용하고 있습니다. 잠시 기다려 주세요.';update();return;}
      const batchItems=chosen(),names=batchItems.map(destination).join(', ');
      finish.textContent='적용 중…';finish.setAttribute('aria-busy','true');
      feedback.textContent=names+' · 1번 악보에 적용 중…';
      feedback.style.color='#0756b5';
      feedback.scrollIntoView({block:'nearest'});
      try{
        const ok=await apply(batchItems);
        feedback.style.color='#126437';
        feedback.textContent=ok?'✓ 적용 완료 · '+names:'적용을 취소했습니다.';
      }catch(e){
        feedback.style.color='#883708';feedback.textContent='적용 중단 · '+e.message;
        feedback.scrollIntoView({block:'nearest'});
        throw e;
      }finally{finish.removeAttribute('aria-busy');update();}
    },'finish4');
    const save=button('저장만',()=>saveOnly(chosen()),'save4');
    const toggles=new Map();
    function update(){
      const n=chosen().length;
      review.textContent=waiting?'영상 분석 중 · 나머지 파트 대기':chosen().map(destination).join(' · ')+(n?' — '+(bridge?.target()||'1번 악보')+'에 적용 전 확인':'');
      for(const [id,b] of toggles){
        b.setAttribute('aria-pressed',String(selected.has(id)));
        b.textContent=selected.has(id)?'✓ 선택됨':applied.has(id)||group.find(i=>i.id===id)?.appliedAt?'다시 적용 선택':'적용 선택';
      }
      finish.textContent=(chosen().some(i=>i.appliedAt||applied.has(i.id))?'다시 적용':'최종 적용')+' ('+n+')';
      save.disabled=!n;
      finish.hidden=group.every(i=>i.formats?.length===1&&i.formats[0]==='pdf');
      finish.disabled=waiting||!n||chosen().some(i=>!i.gp);
      if(waiting)finish.textContent='분석 완료 대기';else if(n&&finish.disabled)finish.textContent='GP 도착 후 적용';
      save.textContent='저장만 ('+n+')';
    }
    actions.append(feedback,save,finish);
    for(const item of group){
      const row=node('div','','part4'),title=node('strong',item.part);
      title.append(node('small',(item.formats||['gp','pdf']).map(ext=>item[ext]?.name||ext.toUpperCase()+' 미도착').join(' · ')));
      const stamp=ms=>new Date(ms).toLocaleString('ko-KR',{hour12:false,month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
      const times=['gp','pdf'].filter(ext=>item[ext]).map(ext=>({ext,time:item[ext+'At']||item.at}));
      title.append(node('small',times.sort((a,b)=>b.time-a.time).map(t=>t.ext.toUpperCase()+' 도착 '+stamp(t.time)).join(' · '),'time4'));
      if(item.appliedAt){
        const badge=node('small','✓ 적용 완료 · '+(item.appliedPart||item.part)+' · '+new Date(item.appliedAt).toLocaleString('ko-KR'),'applied4');
        badge.style.cssText='display:table;background:#daf4df;color:#14542e;padding:6px 9px;border-radius:8px;font-weight:bold;margin:5px 0';
        title.append(badge);
      }
      if(item.part==='드럼'&&item.gp&&(bridge||viewers.size)){
        const pick=node('select','');
        pick.setAttribute('aria-label','드럼 도입부');
        for(const [value,label] of [['auto','도입부 자동 감지'],['lead','1마디 드럼만 · 2마디 음원 시작'],['off','기존 음원 위치 유지']]){
          pick.add(new Option(label,value));
        }
        pick.value=introModes.get(item.id)||'auto';
        pick.onchange=()=>introModes.set(item.id,pick.value);
        title.append(pick);
      }
      if(item.gp&&strings4.includes(item.part)){
        const label=node('label','적용 파트 '),pick=node('select','','destination4');
        for(const role of strings4)pick.add(new Option(role,role));
        pick.value=destination(item);
        pick.onchange=()=>{
          if(applying||waiting){pick.value=destination(item);return;}
          destinations.set(item.id,pick.value);selected.add(item.id);
          feedback.textContent=pick.value===item.part?'':'원본 음표와 조율은 그대로 유지됩니다.';
          remember();update();target();
        };
        pick.disabled=waiting;
        label.append(pick);title.append(label);
      }
      row.append(title);
      if(item.pdf)row.append(button('PDF 열기',()=>{
        const url=URL.createObjectURL(item.pdf);
        window.open(url,'_blank','noopener');
        setTimeout(()=>URL.revokeObjectURL(url),120000);
      }));
      for(const ext of ['gp','pdf'])if(item[ext])row.append(button(ext.toUpperCase()+' 저장',()=>CoverFiles.download(item[ext],status)));
      const toggle=button('',()=>{
        if(applying)return;
        if(selected.has(item.id))selected.delete(item.id);else selected.add(item.id);
        remember();update();target();
      },'apply4');
      toggle.disabled=waiting;toggles.set(item.id,toggle);row.append(toggle);
      box.append(row);
    }
    update();box.append(actions);results.append(box);
  }
  if(!groups.size)results.append(node('div','받은 파일이 여기에 파트별로 표시됩니다.','empty'));
}
async function store(file,parts,signal,{ai,label,folder,id,startedAt,formats}){
  if(!Array.isArray(parts)||!parts.length)throw Error('AI에서 반환한 악보 파일이 없습니다.');
  const batch=id+'-'+ai,items=[],arrivals=[],seen=new Set();
  const at=lastArrival=Math.max(Date.now(),lastArrival+1);
  for(const {part,gp,pdf,title,gpAt:gpTime,pdfAt:pdfTime} of parts){
    if(!part||seen.has(part)||(!gp?.size&&!pdf?.size))throw Error('중복 파트 또는 누락된 파일이 있습니다.');
    seen.add(part);
    if(pdf&&await pdf.slice(0,5).text()!=='%PDF-'||gp&&await gp.slice(0,4).text()!=='PK\u0003\u0004')
      throw Error(part+' · 실제 PDF와 GP 파일이 필요합니다.');
    const gpif=gp&&await TabGP.unzipEntry(new Uint8Array(await gp.arrayBuffer()),'Content/score.gpif');
    if(gp&&!gpif.length)throw Error(part+' · GP 악보가 비어 있습니다.');
    const name=scoreTitle(title||file.name.replace(/\.[^.]+$/,''),part).slice(0,140);
    const entry=(blob,ext)=>new File([blob],partFile(name,part,ext),
      {type:ext==='gp'?'application/octet-stream':'application/pdf'});
    const key=batch+':'+part,prev=await CoverFiles.get(key);
    if(gp&&!prev?.gp)arrivals.push(part+' GP');
    if(pdf&&!prev?.pdf)arrivals.push(part+' PDF');
    const gpAt=gpTime||prev?.gpAt||(prev?.gp?prev.at:gp?at:0),pdfAt=pdfTime||prev?.pdfAt||(prev?.pdf?prev.at:pdf?at:0);
    items.push({...prev,formats:formats||prev?.formats,finalOnly:!!prev?.finalOnly||reviewVideos.has(id),sourceName:file.name,ai,label,folder,startedAt:prev?.startedAt||startedAt||archiveStart(folder),request:id,id:key,batch,source:4,at:Math.max(gpAt,pdfAt),gpAt,pdfAt,order:items.length,part,title:name,
      gp:gp?entry(gp,'gp'):prev?.gp,pdf:pdf?entry(pdf,'pdf'):prev?.pdf});
  }
  signal.throwIfAborted();
  await CoverFiles.putBatch(items);
  for(const item of items)if(item.finalOnly&&(item.gp?.size||item.formats?.length===1&&item.formats[0]==='pdf')&&!seenGP.has(item.id)&&!item.appliedAt){
    seenGP.add(item.id);selected.add(item.id);
  }
  if(reviewVideos.has(id)){remember();target();}
  offerGP(items);

  await draw(batch);
  if(arrivals.length)notify(label,arrivals);
  say(label+' · 받은 파일을 저장했습니다.');
  return items;
}
function refresh(){
  stop.hidden=!jobs.size;
  stop.textContent='전체 대기 중지';
  status.toggleAttribute('data-busy',busy());
}
function taskRow(title,cancel,start=Date.now()){
  const row=node('div','','task4'),info=node('div',''),name=node('strong',title),state=node('div','준비 중');
  const clock=node('strong',''),files=node('div','');
  clock.setAttribute('role','timer');clock.setAttribute('aria-live','off');
  clock.style.cssText='color:#205932;font-size:18px;font-variant-numeric:tabular-nums';
  const tick=()=>clock.textContent='경과 '+duration4(start,Math.max(start,start+Math.floor((Date.now()-start)/1000)*1000));
  tick();
  const timer=setInterval(tick,1000);
  info.append(name,clock,state,files);row.append(info,button('대기 중지',cancel,'home'));queue.prepend(row);
  return {row,name,state,files,reset(t){start=t;tick();},finish(){clearInterval(timer);tick();}};
}
async function run(getFile,providers=models(),title='영상 준비 중',registered,part='',start=Date.now(),formats=outputs(),thumb=null){
  if(!providers.length)return say('영상을 보낼 AI를 선택하세요.',true);
  const ctl=new AbortController(),{signal}=ctl;
  let activeId;
  const ui=taskRow(title,()=>ctl.abort(),start);
  if(thumb)ui.name.after(thumb);
  const received=new Map();
  function renderFiles(done=false){
    ui.files.replaceChildren();
    for(const ext of formats){
      const entries=[...received.values()].filter(i=>i[ext]);
      if(!entries.length)ui.files.append(node('span',ext.toUpperCase()+(done?' 미수신　':' 대기　')));
      for(const i of entries)ui.files.append(button(i.label+' · '+i.part+' '+ext.toUpperCase()+' 저장',()=>CoverFiles.download(i[ext],status),'home'));
    }
  }
  renderFiles();
  jobs.set(ctl,providers);refresh();journal();
  const report=text=>ui.state.textContent=text;
  try{
    const file=await getFile(signal);
    if(!file?.resume&&!file?.size)throw Error('비어 있는 영상 파일입니다.');
    signal.throwIfAborted();
    ui.name.textContent=file.name;
    if(file.resume){
      let saved;
      try{saved=Number(localStorage.getItem('score4.start.'+file.id));}catch{}
      ui.reset(saved||file.startedAt||start);
    }
    report(file.resume?'이전 작업 연결 중':'PC 도우미에 영상 전달 중');
    const name=bridge?.target()||viewers.get(chosenViewer)?.title||'';
    const hint=/\.gp(?:[3-8x])?$/i.test(name)?name.replace(/\.gp(?:[3-8x])?$/i,''):'';
    const finalOnly=!part&&/\.mp4$/i.test(file.name||'');
    if(file.resume&&finalOnly)reviewVideos.add(file.id);
    if(file.resume)formats=file.outputs||['pdf','gp'];
    await Score4AI.send(file,{outputs:formats,models:providers,signal,say:report,hint,
      registered:async id=>{
        ui.files.after(movie4(id),snapshots4(id,true,thumb));
        if(!file.resume){
          try{localStorage.setItem('score4.start.'+id,String(start));}catch{}
          activeId=id;watching.add(id);if(finalOnly)reviewVideos.add(id);
          if(part)requestedParts.set(id,part);
          sessionRequests.add(id);
          await journal();
          bridge?.prepareLyrics?.();
        }
        await registered?.(id);
      },receive:async(parts,meta)=>{
        for(const item of await store(file,parts,signal,{...meta,formats}))received.set(item.id,namedItem(item));
        renderFiles();
      }});
    say(ui.state.textContent);
    ui.row.lastChild.replaceWith(button('닫기',()=>ui.row.remove(),'home'));
  }catch(e){
    report(signal.aborted?'화면에서 대기를 중지했습니다.':e.message);if(!signal.aborted)say(e.message);
    ui.row.lastChild.remove();ui.row.append(button('닫기',()=>ui.row.remove(),'home'));
  }finally{ui.finish();renderFiles(true);if(activeId)watching.delete(activeId);jobs.delete(ctl);refresh();journal();if(activeId&&reviewVideos.has(activeId))await draw();}
}
let stopped=false;
const stopAll=()=>{stopped=true;for(const ctl of jobs.keys())ctl.abort();};
stop.onclick=stopAll;
$('local4').onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(file)run(()=>file,models(),file.name);
};
let promoted='';
const reviewed=new Set();
const watching=new Set();
function follow(job){
  if(watching.has(job.id))return;
  watching.add(job.id);
  void run(()=>({...job,resume:true}),job.models,job.name).finally(()=>{watching.delete(job.id);return draw();});
}
async function reuseVideo(video,signal,part='',newTask=false,providers=models()){
  const rows=await CoverFiles.recent();
  const marker='['+video+']';
  async function promote(ids){
    for(const row of rows.filter(r=>r.source===4&&wanted(r,part)&&r.gp?.size&&(ids.has(r.request)||
      r.sourceName?.replace(/\.[^.]+$/,'').endsWith(marker)||r.folder?.includes(marker))).sort((a,b)=>b.gpAt-a.gpAt)){
      try{if(!(await TabGP.unzipEntry(new Uint8Array(await row.gp.arrayBuffer()),'Content/score.gpif')).length)continue;}
      catch{continue;}
      signal.throwIfAborted();
      reviewed.add(row.request);promoted=row.batch;
      if(part){selected.clear();selected.add(row.id);remember();target();}
      await draw(promoted);journal();
      return true;
    }
    return false;
  }
  const found='기존 GP를 목록 맨 위로 올렸습니다.';
  if(!newTask&&await promote(new Set()))return found;
  const {matches,read}=await Score4AI.lookup(video,signal);
  if(!newTask&&await promote(new Set(matches.map(j=>j.id))))return found;
  if(!newTask)for(const job of matches)for(const ai of job.models){
    if(!job.counts[ai])continue;
    const result=await read(job,ai).catch(e=>{if(e.status!==400)throw e;});
    if(!result?.parts.some(p=>wanted(p,part)&&p.gp?.size))continue;
    promoted=job.id+'-'+ai;reviewed.add(job.id);
    if(part){selected.clear();selected.add(promoted+':'+part);remember();target();}
    await store(job,result.parts,signal,{ai,id:job.id,label:ai==='astra'?'아스트라 6.3':'클로드 오푸스 5.6',folder:result.folder});
    return found;
  }
  signal.throwIfAborted();
  const active=matches.find(j=>j.running.some(ai=>providers.includes(ai)));
  if(active){
    if(part)requestedParts.set(active.id,part);
    sessionRequests.add(active.id);journal();
    follow({...active,models:active.running.filter(ai=>providers.includes(ai))});
    return '같은 영상의 AI 작업이 진행 중입니다. 완료되면 여기에 표시됩니다.';
  }
  promoted='';
}
window.Score4={movie4,snapshots4,reuseVideo,outputs,wake:()=>scheduleGP(),
  target,models,busy,run,downloads,refresh,taskRow,journal,
  resetAuto(){
    pendingGP.length=0;requestedParts.clear();reviewed.clear();promoted="";winners.clear();sessionRequests.clear();autoList.replaceChildren();
  },
  mobile:()=>say('영상 분석은 PC 도우미에서 실행됩니다.'),
  completed:(id,name,providers,registered,part,start,formats,thumb)=>run(async signal=>{
    const r=await fetch('http://127.0.0.1:47322/score4-source',{method:'POST',signal,cache:'no-store',credentials:'omit',
      redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({job:id})});
    if(!r.ok||!r.headers.get('Content-Type')?.startsWith('video/'))throw Error('PC 도우미에서 원본을 받지 못했습니다. 내 영상 선택으로 불러오세요.');
    const blob=await r.blob();
    return new File([blob],name||'영상.mp4',{type:blob.type});
  },providers,name,registered,part,start,formats,thumb)
};
if(bridge){
  $('viewer4').onclick=e=>{e.preventDefault();bridge.close();};
  const back=$('return4');back.title='1번으로 돌아가기 · 작업 계속';
  $('home4').onclick=e=>{e.preventDefault();bridge.close();parent.document.getElementById('btnHome').click();};
  back.onclick=e=>{e.preventDefault();bridge.close();};
  bridge.signal.addEventListener('abort',stopAll,{once:true});
  bridge.ready();
}
if(!bridge)$('return4').onclick=()=>{
  if(window.opener)window.close();
  else if(history.length>1)history.back();
  else location.assign('index.html');
};
target();
$('retry4').onclick=async()=>{
  stopped=false;
  $('retry4').disabled=true;
  try{await reconnect(true);}finally{$('retry4').disabled=false;}
};
async function reconnect(manual=false){
  try{
    if(stopped||/Android|iPhone|iPad/i.test(navigator.userAgent))return;
    const missing=await Score4AI.discover();
    retryStills4();
    if(stopped)return;
    await Score4State.set('score4.waiting',null);
    if(manual)say(missing.length?'PC 작업 연결 확인 · '+missing.length+'건':'새로 받을 파일이 없습니다.');
    for(const item of missing){
      follow(item);
    }
  }catch(e){
    if(!stopped)say(e.message);
  }
}
async function resumePending(){
  if(restored?.requests?.length){
    const rows=(await CoverFiles.recent()).filter(i=>sessionRequests.has(i.request));
    for(const i of rows)if(i.appliedAt||restored.lastApplied?.includes(i.id))winners.set(i.part,i.id);
    offerGP(rows);
    say('이전 작업 복원 · 적용 완료 '+winners.size+'파트 · 대기 '+pendingGP.length+'개');
  }
  await reconnect();
}
resumePending().catch(e=>say('이어하기 확인 필요 · '+e.message,true));
draw().then(()=>{
  if(bridge?.pending){
    const active=results.querySelector('[aria-pressed=true]');
    if(active){active.closest('details').open=true;active.scrollIntoView({block:'center'});}
    say('적용할 악보와 선택한 파트를 확인한 뒤 최종 적용을 눌러 주세요.');
  }
}).catch(e=>say(e.message,true));
})();
