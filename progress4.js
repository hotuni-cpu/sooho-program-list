// Browser and audio workers share the same transactional checkpoint store.
(function(root){
  if(root.Progress4)return;
  let handle;
  function open(){
    return handle??=new Promise((resolve,reject)=>{
      const q=indexedDB.open('sooho-progress4',1);
      q.onupgradeneeded=()=>q.result.createObjectStore('pieces');
      q.onerror=q.onblocked=()=>reject(q.error||Error('저장소 연결 대기'));
      q.onsuccess=()=>resolve(q.result);
    });
  }
  async function access(key,value,remove=false){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('pieces',remove||value!==undefined?'readwrite':'readonly');
      const s=tx.objectStore('pieces');
      const q=remove?s.delete(key):value===undefined?s.get(key):s.put(value,key);
      tx.oncomplete=()=>resolve(q.result);tx.onabort=()=>reject(tx.error);
    });
  }
  async function token(kind,arrays,options){
    const hashes=[];
    for(const a of arrays){
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',a));
      hashes.push(Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''));
    }
    return [kind,JSON.stringify(options),...hashes].join('|');
  }
  async function audio(kind,arrays,options){
    try{
      const key=await token(kind,arrays,options);
      await open();
      let disabled=false;
      return {
        key,
        read:async i=>{try{return await access([key,i]);}catch{return null;}},
        save:async(i,x)=>{
          if(disabled)return;
          try{await access([key,i],x);}catch(e){disabled=true;console.warn('구간 저장 실패',e);}
        }
      };
    }catch(e){console.warn('이어하기 저장소 사용 불가',e);return null;}
  }
  const clear=key=>access(IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER]),undefined,true);
  root.Progress4={get:k=>access(k),put:access,remove:k=>access(k,undefined,true),clear,audio};
})(globalThis);
