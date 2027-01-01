// Viewer owns only the window. The same document and audio context survive closing it.
window.soohoPedals=options=>{
 const button=document.getElementById('btnPedal'),dialog=document.createElement('dialog')
 dialog.style.cssText='margin:auto;padding:0;border:0;width:100%;height:100%;max-width:100%;max-height:100%;background:#111'
 document.body.append(dialog)
 let frame
 const engine=()=>frame?.contentWindow?.rigEngine
 button.onclick=async()=>{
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
   frame.src='pedalboard.html?v=270102eqauto&embedded=1'
   dialog.append(frame)
  }
  dialog.showModal()
  requestAnimationFrame(()=>frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('resize')))
 }
 return {get active(){return !!engine()?.active},get pending(){return !!engine()?.pending},
 send:op=>engine().send(op),fail:e=>engine()?.fail(e)}
}
