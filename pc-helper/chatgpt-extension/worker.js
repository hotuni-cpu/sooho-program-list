// No content script or tabs permission. Chrome exposes URLs for the permitted origin.
let active;
async function start(){
  if(active)return active;
  active=(async()=>{
    let ready=false;
    try{
      const result=await chrome.runtime.sendNativeMessage('com.sooho.astra','start');
      ready=result?.ready===true;
    }catch(_){}
    await chrome.action.setBadgeText({text:ready?'':'!'});
    await chrome.action.setTitle({title:ready?'수호 아스트라 도우미 실행 중':'도우미 연결 실패 · 클릭해서 다시 실행'});
  })().finally(()=>{active=null;});
  return active;
}
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if(change.status==='complete'&&tab.url?.startsWith('https://chatgpt.com/'))start();
});
chrome.action.onClicked.addListener(start);
chrome.runtime.onInstalled.addListener(async()=>{
  if((await chrome.tabs.query({url:'https://chatgpt.com/*'})).length)start();
});
