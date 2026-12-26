// Keep small job records separate from shared localStorage history.
window.Score4State=(()=>{
  const ram=new Map();
  let db;
  function open(){
    return db??=new Promise((resolve,reject)=>{
      const r=indexedDB.open('sooho.score4.jobs',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('jobs');
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('blocked'));
    });
  }
  async function access(key,value,write){
    const d=await open();
    return new Promise((resolve,reject)=>{
      const tx=d.transaction('jobs',write?'readwrite':'readonly'),s=tx.objectStore('jobs');
      const r=!write?s.get(key):value?s.put(value,key):s.delete(key);
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=tx.onerror=()=>reject(tx.error);
    });
  }
  async function get(k){
    if(ram.has(k))return ram.get(k);
    try{const v=await access(k,null,false);if(v)return v;}catch{}
    try{return JSON.parse(localStorage.getItem(k));}catch{return null;}
  }
  async function set(k,v){
    try{
      await access(k,v,true);
      ram.delete(k);
      try{localStorage.removeItem(k);}catch{}
    }catch{
      ram.set(k,v);
      try{if(v)localStorage.setItem(k,JSON.stringify(v));else localStorage.removeItem(k);}
      catch{const el=document.getElementById('warning');if(el)el.textContent='작업은 계속됩니다. 저장 공간이 부족하니 완료까지 이 창을 열어 두세요.';}
    }
  }
  return {get,set};
})();
