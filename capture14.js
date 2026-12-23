'use strict';
const $=id=>document.getElementById(id);
function canvas(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;return c;
}
// Detect groups of five staff lines and six TAB lines, including rest-only systems.
function systems(c){
  const w=c.width,h=c.height,d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
  const dark=(x,y)=>d[(y*w+x)*4+1]<211;
  const peaks=[], white=[];
  for(let y=0;y<h;y++){
    let n=0;
    for(let x=0;x<w;x+=3)if(!dark(x,y))n++;
    white[y]=n*3/w;
    if(white[y]>.52)continue;
    const last=peaks.at(-1);
    if(last && last.b===y-1)last.b=y;
    else peaks.push({a:y,b:y});
  }
  const lines=peaks.filter(p=>p.b-p.a<Math.max(4,w/240)).map(p=>Math.round((p.a+p.b)/2));
  const groups=[];
  for(let i=0;i+4<lines.length;i++){
    for(const n of [6,5]){
      const a=lines[i],b=lines[i+n-1],g=(b-a)/(n-1);
      if(!b||g<3||g>w*.04||white[a-2]<.55||lines.slice(i,i+n).some((v,k)=>Math.abs(v-a-k*g)>Math.max(1.6,g*.13)))continue;
      groups.push({a,b,g,n});i+=n-1;break;
    }
  }
  const rows=[];
  for(let i=0;i<groups.length;i++){
    const first=groups[i],next=groups[i+1];
    const last=first.n===5&&next?.n===6&&next.a-first.b<first.g*18?groups[++i]:first;
    const {a,g}=first,{b}=last;
    let left=0,right=w-1;
    const onLine=x=>[0,1,2,3,4].filter(k=>dark(x,Math.round(a+k*g))||dark(x,Math.floor(a+k*g))).length>=4;
    while(left<w&&!onLine(left))left++;
    while(right>left&&!onLine(right))right--;
    if(right-left<w*.53)continue;
    const div=[];
    for(let x=Math.round(left+g*6);x<right-g*2.2;x++){
      let ink=0;
      for(let y=a;y<=b;y++)if(dark(x,y))ink++;
      if(ink>(b-a)*(first===last ? .93 : .83)&&(!div.length||x-div.at(-1)>g*1.3))div.push(x);
    }
    let top=Math.max(0,Math.floor(a-g*13),Math.floor(((groups[i-(first===last?1:2)]?.b??-a)+a)/2));
    let end=Math.min(h,Math.ceil(b+last.g*4),Math.floor(((groups[i+1]?.a??2*h-b)+b)/2));
    for(let y=a-1;y>top;y--)if(white[y]<.55&&white[y-1]<.55&&white[y-2]<.55){top=y+1;break;}
    for(let y=b+1;y<end;y++)if(white[y]<.55&&white[y+1]<.55&&white[y+2]<.55){end=y;break;}
    const f=Cap7.crop({w,h,data:d},0,top,w,end-top);
    rows.push({f,left:left/w,count:div.length+1,tab:last.n===6,div,top,a,grid:{top:last.a-top,g:last.g,x0:left,x1:right,bars:div}});
  }
  return rows;
}
function collect(video,mode,cut){
  const scenes=[];
  const w=Math.min(1920,video.videoWidth),h=Math.round(w*video.videoHeight/video.videoWidth);
  const c=canvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
  let prev;
  function add(t){
    ctx.drawImage(video,0,0,w,h);
    const rows=systems(c);
    if(!rows.length)return;
    const sig=rows.map(r=>Cap7._inkSig(r.f));
    // Only consecutive samples of the current still can be joined. Compare
    // the printed measure-number area separately, even on identical rests.
    if(prev && !(cut && prev.t<cut && t>=cut) && rows.length===prev.rows.length && rows.every((r,i)=>{
      const p=prev.rows[i],s=sig[i],o=prev.sig[i];
      if(Math.abs(r.left-p.left)>.01||r.count!==p.count||r.tab!==p.tab||s.gw!==o.gw||s.gh!==o.gh||Cap7._sigDiff(o,s)>.105)return false;
      let changed=0;
      for(let y=Math.max(0,r.a-r.top-Math.round(w*.022));y<r.a-r.top;y++)
        for(let x=0;x<(r.left+.018)*w;x++){
          const k=(y*w+x)*4+1;
          if(Math.abs(r.f.data[k]-p.f.data[k])>105)changed++;
        }
      return changed<w*.009;
    })){prev.samples++;return;}
    prev={rows,sig,t,samples:1};scenes.push(prev);
  }
  function finish(){
    const stable=scenes.filter(s=>s.samples>=2);
    const out=[[],[]];
    if(!stable.length)throw Error('고정된 악보를 찾지 못했습니다. 오선이나 타브가 선명한 영상을 선택하세요.');
    if(mode==='stack'||(mode==='auto'&&!cut&&stable.filter(s=>s.rows.filter(r=>r.tab).length===2).length>stable.length*.65)){
      for(const s of stable){
        if(s.rows.length!==2)throw Error(Math.floor(s.t)+'초에 위·아래 두 단을 구분하지 못했습니다. 영상 배치를 확인하세요.');
        s.rows.forEach((r,i)=>out[i].push({...r,t:s.t}));
      }
    }else{
      if(!cut){
        const first=stable[0].rows[0].left;
        const starts=stable.filter((s,i)=>i&&first>.04&&Math.abs(s.rows[0].left-first)<.006&&s.t>video.duration*.2&&s.t<video.duration*.8);
        if(starts.length!==1)throw Error('두 번째 시작을 확정할 수 없습니다. 기타 2 시작 시간을 입력하고 다시 실행하세요.');
        cut=starts[0].t;
      }
      for(const s of stable)for(const r of s.rows)out[+(s.t>=cut)].push({...r,t:s.t});
    }
    if(out.some(a=>!a.some(r=>r.tab)))throw Error('양쪽의 타브를 확인할 수 없습니다. 시작 시간과 배치를 확인하세요.');
    return out;
  }
  return {add,finish,scenes};
}
function readVideo(v,event,signal,time){
  return new Promise((resolve,reject)=>{
    const done=e=>{
      clearTimeout(timer);
      v.removeEventListener(event,done);v.removeEventListener('error',done);signal.removeEventListener('abort',done);
      if(e?.type===event)resolve();else reject(Error('영상 읽기를 중단했습니다. MP4 또는 WebM을 확인하세요.'));
    };
    const timer=setTimeout(done,20000);
    v.addEventListener(event,done);v.addEventListener('error',done);signal.addEventListener('abort',done);
    if(time!=null)v.currentTime=time;
  });
}
async function scan(file,mode,cut,signal,progress){
  const v=document.createElement('video');
  v.muted=true;v.preload='auto';
  v.src=URL.createObjectURL(file);
  try{
    await readVideo(v,'loadeddata',signal);
    if(!Number.isFinite(v.duration)||cut>=v.duration)throw Error('영상 길이와 기타 2 시작 시간을 확인하세요.');
    const collector=collect(v,mode,cut);
    const step=Math.min(1.35,Math.max(.35,v.duration/450));
    for(let t=.15;t<v.duration;t+=step){
      signal.throwIfAborted();
      await readVideo(v,'seeked',signal,t);
      collector.add(t);progress(t/v.duration);
    }
    return collector.finish();
  }finally{URL.revokeObjectURL(v.src);v.removeAttribute('src');v.load();}
}
function picture(r){
  const {w,h,data}=r.f,c=canvas(w,h);
  c.getContext('2d',{willReadFrequently:true}).putImageData(new ImageData(new Uint8ClampedArray(data),w,h),0,0);
  return c;
}
async function localRow(row,bpm,start){
  const c=picture(row);
  c._guitarRows=[{...row.grid,first:start,label:row.left>.045}];
  const result=await TabScan.recognize([c],{bpm,capturePair:Cap7.pairedFrets,ai:false,archive:false,lyrics:false,chords:false,solfa:false,fresh:true});
  Cap7.alignPairedRhythm(result.tab,result.models,result.canvases);
  return result.tab.bars;
}
const fullPage=new WeakMap();
async function makePdf(pages, sizeOf){
  var enc = new TextEncoder(), parts = [], offs = [], len = 0, n = pages.length, i;
  function put(s){ var b = typeof s === 'string' ? enc.encode(s) : s; parts.push(b); len += b.length; }
  function obj(id, body){ offs[id] = len; put(id + ' 0 obj\n'); body(); put('\nendobj\n'); }
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  var kids = []; for(i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
  obj(1, function(){ put('<< /Type /Catalog /Pages 2 0 R >>'); });
  obj(2, function(){ put('<< /Type /Pages /Count ' + n + ' /Kids [' + kids.join(' ') + '] >>'); });
  for(i = 0; i < n; i++){
    var paint = fullPage.get(pages[i]), c = paint ? paint() : pages[i], blob;
    var w = c.width, h = c.height;
    try {
      blob = await new Promise(function(r){ c.toBlob(r, 'image/jpeg', 0.97); });
      if(!blob) throw Error((i+1)+'쪽을 PDF로 바꾸지 못했어요.');
    } finally {
      if(paint) c.width = c.height = 1;
    }
    var jpg = new Uint8Array(await blob.arrayBuffer());
    var sz = sizeOf ? sizeOf(c) : [595.28, 841.89], pw = sz[0].toFixed(2), ph = sz[1].toFixed(2);
    var pid = 3 + i * 3, cs = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
    obj(pid, function(){ put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + (pid + 2) + ' 0 R >> >> /Contents ' + (pid + 1) + ' 0 R >>'); });
    obj(pid + 1, function(){ put('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'); });
    obj(pid + 2, function(){ put('<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n'); put(jpg); put('\nendstream'); });
  }
  var total = 3 + n * 3, xref = len;
  put('xref\n0 ' + total + '\n0000000000 65535 f \n');
  for(i = 1; i < total; i++) put(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  put('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  var out = new Uint8Array(len), p = 0; parts.forEach(function(b){ out.set(b, p); p += b.length; });
  return out;
}
async function call(body,session,signal){
  const r=await SoohoAstra.fetch(session?'score-review':'status',{
    method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Sooho-Drum':session||'connect'},
    signal:AbortSignal.any([signal,AbortSignal.timeout(body.whole?1230000:session?280000:35000)]),body:JSON.stringify(body)});
  let j;
  try{j=await r.json();}catch(e){
    if(signal.aborted)throw e;
    throw Object.assign(Error('PC 도우미 응답을 읽지 못했습니다.'),{http:r.status,invalid:true});
  }
  if(!r.ok||!j?.ok||!SoohoAstra.good(j.model))
    throw Object.assign(Error(j?.error||'AI 모델 확인 실패 · 아스트라 6.3과 클로드 오퍼스 5.6만 사용합니다.'),{http:r.status});
  return j;
}
const sum=rows=>rows.reduce((n,r)=>n+r.count,0);
function pages(rows,title,part){
  const pages=[];
  let y=0,ctx;
  for(const row of rows){
    const h=Math.round(row.f.h*1880/row.f.w);
    if(!ctx||y+h>2760){
      const c=canvas(2000,2829);
      pages.push(c);ctx=c.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle='#162b3c';ctx.font='bold 46px sans-serif';ctx.fillText(title,60,86,1430);
      ctx.font='36px sans-serif';ctx.fillText(part+'   /   '+pages.length,1580,86);
      y=140;
    }
    ctx.drawImage(picture(row),60,y,1880,h);y+=h+16;
  }
  return pages;
}
function tempo(rows){
  const elapsed=rows.at(-1).t-rows[0].t;
  const bpm=Math.round(240*sum(rows.slice(0,-1))/elapsed);
  return bpm>=20&&bpm<=300?bpm:120;
}
async function localGp(rows,title,part,bpm,signal,report){
  const bars=[],review=[];
  for(const [i,row] of rows.entries()){
    signal.throwIfAborted();report(i);
    await new Promise(r=>setTimeout(r,5));
    const start=bars.length+1;
    let group=[];
    if(row.tab){
      group=await localRow(row,bpm,start);
      if(group.length!==row.count)throw Error(start+'마디부터 마디선과 판독 결과가 다릅니다. PDF를 확인하세요.');
    }else{
      for(let j=0;j<row.count;j++)group.push({beats:[{units:16,notes:[]}]});
    }
    if(!group.some(b=>b.beats.some(t=>t.notes.length)))review.push(start+'–'+(start+row.count-1));
    bars.push(...group);
  }
  const tab={tuning:[40,45,50,55,59,64],title,artist:'',capo:0,key:{accidentals:0},bpm,instrument:'electric',timeSig:[4,4],bars,systems:rows.map(r=>r.count)};
  const bytes=TabGP.writeGp(tab,{instrumentInfo:{...TabGP.INSTRUMENTS.electric,name:part},keepX:true});
  return {bytes,review};
}
async function aiGp(pdf,part,signal){
  if(pdf.length>32*1024*1024)throw Error('AI에는 32MB 이하 PDF만 보낼 수 있습니다.');
  const info=await call({},null,signal);
  if(!info.session||info.pdfGp!==1)throw Error('PDF 원본을 지원하는 최신 PC 도우미를 실행해 주세요.');
  let binary='';
  for(let i=0;i<pdf.length;i+=32768)binary+=String.fromCharCode(...pdf.subarray(i,i+32768));
  const result=await call({whole:'pdf-gp',part,pdf:btoa(binary)},info.session,signal);
  if(result.model!==info.model||!result.filename?.match(/\.gp$/i)||typeof result.gp!=='string'||result.gp.length>45000000)throw Error('GP 파일을 받지 못했습니다.');
  return {bytes:Uint8Array.from(atob(result.gp),c=>c.charCodeAt(0)),review:[]};
}
function verify(bytes,part){
  if(bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)throw Error('GP 형식 오류');
  const score=alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes,new alphaTab.Settings());
  if(!score.masterBars.length||score.tracks.length!==1||score.tracks[0].name!==part||
    !score.tracks[0].staves.some(st=>st.bars.some(b=>b.voices.some(v=>v.beats.some(bt=>bt.notes.length)))))
    throw Error('GP에서 해당 파트의 연주 음표를 확인하지 못했습니다.');
  return score.masterBars.length;
}
function status14(msg,n){
  $('status').textContent=msg;
  $('progress').value=n;
}
async function from11(link,abort){
  let id;
  try{
    const url=new URL(link);
    const host=url.hostname.replace(/^(www|m|music)\./,'');
    if(host==='youtu.be')id=url.pathname.split('/')[1];
    if(host==='youtube.com')id=url.searchParams.get('v')||url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
  }catch{}
  if(!id||!/^[-\w]{11}$/.test(id))throw Error('유튜브 영상 주소를 확인하세요.');
  const signal=AbortSignal.any([abort,AbortSignal.timeout(900000)]);
  const request=(path,body)=>fetch('http://127.0.0.1:47322/'+path,{
    signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  }).catch(()=>{throw Error('11번 PC 도우미와 로컬 네트워크 권한을 확인하거나 영상 파일을 선택하세요.');});
  status14('11번에서 저장된 영상을 찾는 중입니다.',1);
  let res=await request('capture7',{video:id});
  if(res.status===404&&(await res.json()).missing7){
    status14('11번으로 1080p 영상을 받는 중입니다.',2);
    const job=await request('dl',{url:'https://youtu.be/'+id,kind:'video',quality:'1080'});
    const task=await job.json();
    if(!job.ok||!task.id)throw Error('11번 다운로드를 시작할 수 없습니다.');
    for(;;){
      await new Promise(r=>setTimeout(r,1200));
      const poll=await request('status?id='+encodeURIComponent(task.id)),state=await poll.json();
      if(!poll.ok||state.state==='error')throw Error(state.error||'11번 다운로드 실패');
      if(state.state==='done')break;
    }
    res=await request('capture7',{video:id});
  }
  if(!res.ok)throw Error('11번 PC 도우미를 업데이트하거나 저장된 영상을 선택하세요.');
  const blob=await res.blob();
  if(!blob.size||!/^video\/(mp4|webm)$/.test(blob.type))throw Error('11번이 보낸 영상 형식을 확인하세요.');
  return new File([blob],decodeURIComponent(res.headers.get('X-Sooho-Name')||id+'.mp4'),{type:blob.type});
}
const urls=[];
function link(a,name,bytes,type){
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  urls.push(url);a.href=url;a.download=name;a.hidden=false;
}
function element(parent,tag,text){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
}
async function render(parts,title,signal){
  const files=[],jobs=[],ai=$('ai').checked,bpm=Number($('bpm').value)||tempo(parts[0]);
  if($('swap').checked)parts.reverse();
  let warning=sum(parts[0])!==sum(parts[1]);
  for(const [i,rows] of parts.entries()){
    signal.throwIfAborted();
    const name='기타'+(i+1),part='일렉기타 '+(i+1);
    status14(name+' PDF 만드는 중',62+i*3);
    const sheets=pages(rows,title,part),pdf=await makePdf(sheets);
    signal.throwIfAborted();
    const box=element($('results'),'article','');
    element(box,'h2',name+' · '+sheets.length+'쪽 · '+sum(rows)+'마디 감지');
    element(box,'p','첫 화면 '+Math.floor(rows[0].t)+'초 · '+rows.length+'단');
    box.append(picture(rows[0]));
    const links=element(box,'div','');links.className='row';
    function add(ext,bytes,type){
      const filename=name+'.'+ext,a=element(links,'a',filename+' 저장');
      a.className='button';link(a,filename,bytes,type);files.push([filename,bytes]);
    }
    add('pdf',pdf,'application/pdf');
    jobs.push({pdf,rows,part,box,add});
  }
  for(const [i,{pdf,rows,part,box,add}] of jobs.entries()){
    signal.throwIfAborted();
    const report=j=>status14(part+(ai?' · AI로 PDF를 GP로 변환 중':' · GP 판독 '+(j+1)+' / '+rows.length+'단'),68+i*16+16*j/rows.length);
    report(0);
    try{
      const {bytes,review}=ai?await aiGp(pdf,part,signal):await localGp(rows,title,part,bpm,signal,report);
      signal.throwIfAborted();
      const count=verify(bytes,part);
      add('gp',bytes,'application/octet-stream');
      element(box,'p','GP '+count+'마디 · '+(ai?'AI 변환':bpm+' BPM · 자동 판독 초안'));
      if(count!==sum(rows)){warning=true;element(box,'p','PDF와 GP의 마디 수가 다릅니다.').className='warn';}
      if(review.length)element(box,'p',(review.label||'쉼표로 읽은 구간 확인')+' · '+review.join(', ')+'마디');
    }catch(e){
      signal.throwIfAborted();
      element(box,'p','GP 생성 실패 · '+e.message).className='warn';
    }
  }
  if(files.length===4){
    link($('zip'),title.replace(/[\\/:*?"<>|]/g,'_').slice(0,95)+' - 기타1·2.zip',TabGP.makeZip(files),'application/zip');
    status14('4개 파일을 만들었습니다. '+(warning?'마디 수에 차이가 있습니다. ':'')+'원본 PDF와 GP의 음표와 박자를 비교해 주세요.',100);
  }else status14('일부 GP를 만들지 못했습니다. 파트별 안내를 확인하세요.',100);
}
$('version').textContent=document.querySelector('meta[name=sooho-upgrade]').content;
$('mode').onchange=()=>{$('cut').disabled=$('mode').value==='stack';};
$('file').onchange=()=>{if($('file').files.length)$('url').value='';};
$('url').oninput=()=>{if($('url').value.trim())$('file').value='';};
$('paste').onclick=async()=>{
  try{$('url').value=(await navigator.clipboard.readText()).trim();$('url').oninput();}
  catch{$('url').focus();status14('주소 칸에서 Ctrl+V로 붙여넣어 주세요.',0);}
};
$('run').onclick=async()=>{
  const controller=new AbortController(),{signal}=controller;
  $('stop').onclick=()=>controller.abort();
  $('inputs').disabled=$('run').disabled=true;
  $('stop').hidden=$('progress').hidden=false;
  try{
    const raw=$('cut').disabled?'':$('cut').value.trim();
    if(raw&&!/^(?:\d+:[0-5]?\d|\d+)(?:\.\d+)?$/.test(raw))throw Error('시작 시간은 분:초 또는 초로 입력하세요.');
    const cut=raw.split(':').reduce((s,t)=>60*s+Number(t),0);
    if(!$('bpm').validity.valid)throw Error('빠르기는 20~300으로 입력하세요.');
    const file=$('url').value.trim()?await from11($('url').value.trim(),signal):$('file').files[0];
    if(!file)throw Error('유튜브 링크를 붙여넣거나 영상 파일을 선택하세요.');
    const title=$('title').value.trim()||file.name.replace(/\.[^.]+$/,'').replace(/_/g,' ');
    const parts=await scan(file,$('mode').value,cut,signal,x=>status14('한 영상에서 두 파트 찾는 중 · '+Math.floor(x*100)+'%',3+x*58));
    signal.throwIfAborted();
    $('zip').hidden=true;$('results').replaceChildren();urls.splice(0).forEach(url=>URL.revokeObjectURL(url));
    await render(parts,title,signal);
  }catch(e){status14(signal.aborted?'중지했습니다.':e.message,0);}
  finally{$('inputs').disabled=$('run').disabled=false;$('stop').hidden=$('progress').hidden=true;}
};
