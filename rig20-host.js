// Viewer owns only the window. The same document and audio context survive closing it.
window.soohoPedals=options=>{
 const button=document.getElementById('btnPedal'),dialog=document.createElement('dialog')
 dialog.style.cssText='margin:auto;padding:0;border:0;width:100%;height:100%;max-width:100%;max-height:100%;background:#111'
 document.body.append(dialog)
 let frame
 const engine=()=>frame?.contentWindow?.rigEngine
 const btn=button,{toast,REC={},recUI,recStop}=options
 const recClosed=()=>window.__gpvRec?.closed?.()
 let ready
 async function togglePower(){
  if(!frame)await showBoard(false)
  if(!frame)return
  await ready
  if(!engine()?.togglePower)return toast('페달보드 연결 실패 · 새로고침해 주세요.')
  if(engine().pending)return
  await engine().togglePower()
  if(!engine().active&&frame.contentDocument.querySelector('dialog[open]')&&!dialog.open)dialog.showModal()
 }
 let holdTimer,held=false;
 btn.title='짧게 누르면 페달보드 열기 · 0.8초 길게 누르면 연결 켜기·끄기';
 btn.style.touchAction='manipulation';
 btn.oncontextmenu=e=>e.preventDefault();
 btn.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   held=false;
   if(engine()?.pending)return;
   const wasActive=!!engine()?.active;
   btn.setPointerCapture(e.pointerId);
   holdTimer=setTimeout(async()=>{
     held=true;
     if(!!engine()?.active!==wasActive||engine()?.pending)return;
     if(!engine()?.active){
       await togglePower();
       if(engine()?.active)toast('페달보드 연결 켜짐');
       return;
     }
     if(REC.fxStarting||REC.arming){toast('녹음 준비가 끝난 후 다시 길게 눌러 주세요.');return;}
     if(REC.fxArmed){REC.armed=REC.fxArmed=false;recUI();}
     if(REC.fxTake&&REC.on){toast('녹음 저장 후 연결을 끕니다.');recStop();}
     if(REC.closing)await recClosed();
     if(REC.closing||REC.on||REC.armed){toast('녹음 종료 후 다시 길게 눌러 주세요.');return;}
     if(engine()?.active&&!engine()?.pending){await togglePower();if(!engine()?.active)toast('페달보드 연결 꺼짐');}
   },800);
 };
 btn.onpointerup=btn.onpointercancel=btn.onlostpointercapture=e=>{if(e.isPrimary)clearTimeout(holdTimer);};
 button.onclick=e=>{if(held&&e.detail){held=false;return}return showBoard(true)}
 async function showBoard(visible){
  if(dialog.open)return
  if(!frame&&navigator.locks?.query){
   const locks=await navigator.locks.query().catch(()=>null)
   if(locks?.held.some(x=>x.name==='sooho-rig20')){options.toast('이미 20번에서 연주 중입니다. 열려 있는 페달보드를 사용하세요.');return}
  }
  if(dialog.open)return
  if(!frame){
   frame=document.createElement('iframe')
   frame.title='20 · 수호의 페달보드'
   frame.allow='microphone; fullscreen'
   frame.style.cssText='display:block;border:none;width:100%;height:100%'
   frame.rigHost={...options,close:()=>dialog.close(),status:on=>{
    button.setAttribute('aria-pressed',String(on));button.textContent=on?'● 페달보드':'페달보드'
   }}
   frame.src='pedalboard.html?v=270102history&embedded=1'
   ready=new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}))
   dialog.append(frame)
  }
  if(!visible)return
  dialog.showModal()
  requestAnimationFrame(()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('resize')))
 }
 return {get active(){return !!engine()?.active},get pending(){return !!engine()?.pending},
 send:op=>engine().send(op),fail:e=>engine()?.fail(e)}
}
