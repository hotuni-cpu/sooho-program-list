// A private MessagePort connects the launcher to just the requested program.
(function(){
  const sw=navigator.serviceWorker;
  if(sw&&window.top===window&&!location.pathname.endsWith('viewer.html'))sw.register('sw.js').catch(()=>{});
  function listen(receive){
    if(!sw)return;
    sw.addEventListener('message',e=>{
      if(e.data?.kind!=='sooho-program-connect'||!e.ports[0])return;
      const port=e.ports[0];
      port.onmessage=({data})=>{
        port.close();
        window.focus();
        receive(data);
      };
      port.postMessage('ready');
    });
  }
  async function reuse(number,input={}){
    if(!sw)return false;
    const worker=sw.controller||(await sw.getRegistration()?.catch(()=>null))?.active;
    if(!worker)return false;
    return new Promise(resolve=>{
      const channel=new MessageChannel();
      let done=false,link;
      const finish=(value)=>{
        done=true;clearTimeout(timer);channel.port1.close();link?.close();resolve(value);
      };
      const timer=setTimeout(()=>finish(link?'old':false),1500);
      channel.port1.onmessage=e=>{
        if(done)return;
        link=e.ports[0];
        if(!link)return finish(false);
        link.onmessage=message=>{
          if(done||message.data!=='ready')return;
          link.postMessage(input);finish(true);
        };
      };
      try{worker.postMessage({kind:'sooho-find-program',number},[channel.port2]);}
      catch{finish(false);}
    });
  }
  window.ProgramTabs={listen,reuse};
})();