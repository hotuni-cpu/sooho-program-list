// Programs 1 and 7 publish metadata only. Deletion is handled exclusively by 11.
(()=>{
  const key="sooho11.history.v1";
  window.soohoDownloadRecord=function(source,name,id="",state="done"){
    try{
      if(![1,7].includes(source)||!name)return;
      const file=String(name).split(/[\\/]/).pop().replace(/[\x00-\x1f]/g,"").slice(0,120);
      const rows=JSON.parse(localStorage.getItem(key)||"[]");
      if(!Array.isArray(rows)||!file)return;
      if(!/^[a-zA-Z0-9_-]{11}$/.test(id))id="";
      const kind=/\.mp4$/i.test(file)?"mp4":/\.mp3$/i.test(file)?"audio":/\.m4a$/i.test(file)?"m4a":"file";
      const recent=rows.find(r=>r && !r.hidden && id===r.id && kind===r.kind && (id || (r.source===1 && r.state==="loaded" && state==="done")) &&
        (r.state==="app"&&Date.now()-r.time<3600000 || r.file===file&&Date.now()-r.time<30000));
      const row=recent||{id,time:Date.now(),kind,q:""};
      Object.assign(row,{file,state,source});
      if(!recent)rows.unshift(row);
      localStorage.setItem(key,JSON.stringify(rows.slice(0,200)));
      if(location.origin!=="https://hotuni-cpu.github.io")return;
      const secret=()=>sessionStorage.getItem("sooho.roomKey")||localStorage.getItem("sooho.shKey");
      const auth=secret();
      if(!auth)return;
      const post=(action,items)=>fetch("https://sooho-sound.hotuni.workers.dev/admin-room",{
        method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",cache:"no-store",
        redirect:"error",body:JSON.stringify({key:auth,action,items})
      });
      post("access").then(async res=>{
        if(res.ok&&(await res.json()).admin===true && secret()===auth)
          await post("downloads-sync",[{id,kind,state,source,time:Math.round(row.time),title:file,q:""}]);
      }).catch(()=>{});
    }catch{}
  };
})();
