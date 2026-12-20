const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('playwright');
const root='https://hotuni-cpu.github.io/sooho-program-list/admin/voice.html';
const origin='https://hotuni-cpu.github.io';
const source=fs.readFileSync('admin/voice.html','utf8');
(async()=>{
 const {adminRoom}=await import('../worker/admin-room.js');
 const objects=new Map();let rev=0;
 const MODELS={
   async get(key){return objects.get(key)},
   async put(key,value,{onlyIf,customMetadata}={}){
     const old=objects.get(key);
     if(old?onlyIf.etagMatches!==old.etag:onlyIf.etagDoesNotMatch!=='*')return null;
     const entry={key,etag:String(++rev),json:async()=>JSON.parse(value),customMetadata,uploaded:new Date()};
     objects.set(key,entry);return entry;
   },
   async list({prefix}){return{objects:[...objects.values()].filter(o=>o.key.startsWith(prefix)),truncated:false}}
 };
 const env={ADMIN_KEY:'test-admin',VIEW_KEY:'member',MODELS};
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type,x-sooho-token','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Private-Network':'true'};
 const files=new Map(),events=[];let calls=0;
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-features=LocalNetworkAccessChecks']});
 try{
   async function make(phone){
     const ctx=await browser.newContext(phone?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1000,height:800}});
     const page=await ctx.newPage();page.on('pageerror',err=>console.error('pageerror',err));
     await page.addInitScript(({phone})=>{
       localStorage.setItem('sooho.shKey','test-admin');if(!phone)localStorage.setItem('sooho.pcToken','fake-local-token');
     },{phone});
     // No live server or PC is contacted.
     await page.route('**/*',async route=>{
       const req=route.request(),url=new URL(req.url());
       if(url.href===root)return route.fulfill({contentType:'text/html',body:source});
       if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors,body:''});
       if(url.hostname==='sooho-sound.hotuni.workers.dev'){
         const r=await adminRoom(new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:req.postData()}),env,cors);
         return route.fulfill({status:r.status,headers:cors,contentType:'application/json',body:await r.text()});
       }
       if(url.hostname==='127.0.0.1'&&!phone){
         const routeName=url.pathname.slice(1),a=req.postDataJSON()||{};let out={};
         if(routeName==='home')out={home:'C:/Users/Test'};
         if(routeName==='fs'){
           const path=a.path||'',room=path.match(/voice-[0-9a-f]{10}/)?.[0];
           if(a.op==='exists')out={v:true};
           if(a.op==='stat')out={v:{mtimeMs:Date.now()}};
           if(a.op==='readdir')out={v:room?(files.get(room)||[]).map((x,i)=>({name:(i+1)+'-'+x.who+'.txt',isFile:true})):[...files.keys()].map(name=>({name,isDirectory:true}))};
           if(a.op==='readText')out={v:files.get(room)[Number(path.match(/(\d+)-(?:user|claude|gpt)\.txt$/)[1])-1].text};
         }
         if(routeName==='spawn')out={id:'fake-proc'};
         if(routeName==='stdin'){
           const msg=JSON.parse(a.data);
           if(msg.op==='start'){
             calls++;assert.equal(msg.mode,'text');assert.equal(msg.confirmed,true);
             const room=msg.room||'voice-1234567890';const lines=[{who:'user',text:msg.text},{who:'claude',text:'Claude test reply'},{who:'gpt',text:'GPT test reply'}];
             files.set(room,[...(files.get(room)||[]),...lines]);
             events.push(['room',room],...lines.map(x=>['line',[x.who,x.text]]),['done',2]);
           }
         }
         if(routeName==='proc'){
           const ascii=events.splice(0).map(e=>JSON.stringify(e).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))).join('\n')+'\n';
           out={out:Buffer.from(ascii).toString('base64'),code:0};
         }
         return route.fulfill({headers:cors,contentType:'application/json',body:JSON.stringify(out)});
       }
       return route.abort();
     });
     await page.goto(root);return page;
   }
   const phone=await make(true);
   await phone.locator('#remote').waitFor({state:'visible'});
   assert.equal(await phone.locator('#desk').isVisible(),false);
   assert.equal(await phone.locator('#remoteSend').isDisabled(),true);
   await phone.locator('#remoteText').fill('mobile hello');
   assert.equal(await phone.locator('#remoteSend').isDisabled(),true);
   await phone.locator('#remoteAllow').check();
   await phone.locator('#remoteSend').click();
   await phone.waitForFunction(()=>document.querySelector('#remoteStatus').textContent.includes('대기 중'));
   assert.equal(calls,0);
   await phone.locator('#remoteCancel').click();
   await phone.waitForFunction(()=>document.querySelector('#remoteStatus').textContent.includes('취소'));
   const pc=await make(false);
   await pc.locator('#desk').waitFor({state:'visible'});
   await phone.locator('#remoteText').fill('mobile hello again');
   await phone.locator('#remoteSend').click();
   await phone.waitForFunction(()=>document.querySelector('#messages').textContent.includes('GPT test reply'),{},{timeout:40000});
   await phone.waitForFunction(()=>document.querySelector('#remoteStatus').textContent.includes('답변 저장 완료'),{},{timeout:25000});
   assert.equal(calls,1);
   assert.equal(await phone.locator('#messages article').count(),3);
   assert.equal(await phone.locator('nav select').inputValue(),'voice-1234567890');
   await phone.locator('#remoteText').fill('continue same room');
   await phone.locator('#remoteSend').click();
   await phone.waitForFunction(()=>document.querySelectorAll('#messages article').length===6,{},{timeout:40000});
   assert.equal(calls,2);
   assert.equal(await pc.locator('#messages article').count(),6);
   console.log('PASS mobile composer, consent, cancel, PC relay, both AI replies, same room sync');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
