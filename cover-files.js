// Same-origin, device-local library. Keep binary data out of localStorage.
(function(root){
'use strict';
let db,channel;
const hosts=new Set();
function open(){
  if(!db)db=new Promise((resolve,reject)=>{
    const r=indexedDB.open('sooho-cover-files',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('parts',{keyPath:'id'}).createIndex('at','at');
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
  return db;
}
async function put(item){
  const d=await open();
  await new Promise((resolve,reject)=>{
    const t=d.transaction('parts','readwrite');
    t.oncomplete=resolve;t.onabort=()=>reject(t.error);
    t.objectStore('parts').put({...item,at:Date.now()});
  });
  refresh();channel?.postMessage('refresh');
}
function visible4(name,part){
  return !String(name).includes('[vCjF1g2fZ38]')||['일렉기타 1','일렉기타 2'].includes(part);
}
const listed=item=>item?.source!==4||visible4(item.folder,item.part);
async function recent(){
  const d=await open(),out=[];
  return new Promise((resolve,reject)=>{
    const r=d.transaction('parts').objectStore('parts').index('at').openCursor(null,'prev');
    r.onerror=()=>reject(r.error);
    r.onsuccess=()=>{
      const c=r.result;
      if(!c)return resolve(out);
      if(listed(c.value))out.push(c.value);c.continue();
    };
  });
}
function button(text,fn){
  const b=document.createElement('button');
  b.type='button';b.className='btn';b.textContent=text;
  b.style.cssText='min-height:40px;padding:7px 12px;border:1px solid #94b0db;border-radius:8px;background:#fff;color:#164caa;cursor:pointer';
  b.onclick=fn;return b;
}
async function download(file,status){
  const filename=file.name;
  try{
    if(root.SoohoNative?.saveFile){
      const saved=await TabGP.download(file,filename,file.type);
      status.textContent=saved.location;
    }else if(root.showSaveFilePicker&&!/Android|iPhone|iPad/i.test(navigator.userAgent)){
      const handle=await showSaveFilePicker({suggestedName:filename});
      const w=await handle.createWritable();await w.write(file);await w.close();
      status.textContent=handle.name+' 저장 완료';
    }else{
      const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=filename;
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      status.textContent=filename+' 다운로드 요청';
    }
  }catch(e){if(e.name!=='AbortError')status.textContent='저장 실패 · '+e.message;}
}
async function putBatch(items){
  const d=await open();
  await new Promise((resolve,reject)=>{
    const t=d.transaction('parts','readwrite');
    t.oncomplete=resolve;t.onabort=()=>reject(t.error);
    const store=t.objectStore('parts');
    for(const item of items){
      const req=store.get(item.id);
      req.onsuccess=()=>store.put({...item,appliedAt:req.result?.appliedAt||item.appliedAt});
    }
  });
  refresh();channel?.postMessage('refresh');
}
async function markApplied(ids){
  const d=await open();
  await new Promise((resolve,reject)=>{
    const t=d.transaction('parts','readwrite'),store=t.objectStore('parts');
    t.oncomplete=resolve;t.onabort=()=>reject(t.error);
    for(const id of ids){
      const req=store.get(id);
      req.onsuccess=()=>{if(req.result)store.put({...req.result,appliedAt:Date.now()});};
    }
  });
}
async function get(id){
  const d=await open();
  return new Promise((resolve,reject)=>{
    const req=d.transaction('parts').objectStore('parts').get(id);
    req.onsuccess=()=>resolve(listed(req.result)?req.result:undefined);req.onerror=()=>reject(req.error);
  });
}
function draw(host,items){
  const status=document.createElement('small');
  status.setAttribute('role','status');
  const title=document.createElement('strong');title.textContent='AI 악보 · 이 기기에 저장된 파일';
  host.replaceChildren(title);
  if(!items.length)status.textContent='아직 저장된 파일이 없습니다.';
  for(const item of items){
    const row=document.createElement('div'),label=document.createElement('span');
    row.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:9px 0';
    label.style.cssText='flex:1 1 200px;overflow-wrap:anywhere';
    label.textContent=(item.label?item.label+' · ':'')+item.title+' · '+item.part+' · '+new Date(item.at).toLocaleString('ko-KR');
    row.append(label);
    const files=[];
    for(const ext of ['pdf','gp']){
      if(!item[ext])continue;
      const filename=(item.title+' - '+item.part).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,160)+'.'+ext;
      const file=new File([item[ext]],filename,{type:ext==='pdf'?'application/pdf':'application/octet-stream'});
      files.push(file);
      row.append(button(ext.toUpperCase()+' 저장',async()=>{
        await download(file,status);
      }));
    }
    if(navigator.canShare?.({files}))row.append(button('휴대폰에 저장·공유',()=>navigator.share({files}).catch(e=>{
      if(e.name!=='AbortError')status.textContent=e.message;
    })));
    host.append(row);
  }
  host.append(status);
}
let version=0;
async function refresh(){
  const v=++version;
  if(!hosts.size)return;
  try{
    const items=await recent();
    if(v===version)for(const h of hosts)draw(h,items);
  }catch(e){for(const h of hosts)h.textContent='악보 저장소를 열지 못했습니다. '+e.message;}
}
function mount(h){hosts.add(h);refresh();}
try{channel=new BroadcastChannel('sooho-cover-files');channel.onmessage=refresh;}catch(_){}
root.CoverFiles={visible4,put,mount,recent,download,putBatch,markApplied,get};
document.querySelectorAll('[data-cover-files]').forEach(mount);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})(window);
