const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('admin/voice.html','utf8').match(/<script>([\s\S]+)<\/script>/)[1].replace(/\binit\(\);\s*$/,'');
function make(isPC,request){
 const el=()=>({value:'',textContent:'',hidden:false,disabled:false,open:false,checked:false,style:{},length:0,
  classList:{toggle(){}},setAttribute(){},focus(){},close(){this.open=false},showModal(){this.open=true},
  append(){},replaceChildren(){},add(){},scrollHeight:0,scrollTop:0,clientHeight:0});
 const elements=new Map(),get=s=>elements.get(s)|| (elements.set(s,el()),elements.get(s));
 const document={querySelector:get,querySelectorAll:()=>[],createElement:el,createDocumentFragment:el,addEventListener(){},hidden:false};
 const storage=()=>{const m=new Map();return{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const context=vm.createContext({document,localStorage:storage(),sessionStorage:storage(),window:{},crypto,console,
  addEventListener(){},setInterval(){return 1},clearInterval(){},setTimeout,clearTimeout,structuredClone,Blob,atob,performance,
  Option:function(text,value){this.text=text;this.value=value},request});
 vm.runInContext(source,context);
 const run=s=>vm.runInContext(s,context);
 run("admin='owner';panel.hidden=false;api=request;refresh=async()=>{};show=async()=>{updateDesk()};pcReady="+isPC+";list.value='new';updateDesk()");
 return {run,get};
}
(async()=>{
 let record;const room='voice-1234567890';let saved=[];
 const request=async(action,data)=>{
  if(action==='voice-job-send'){record={id:data.id,room:data.room,text:data.text,state:'waiting'};return{job:{...record,text:undefined}}}
  if(action==='voice-job-status')return{job:record&&{...record,text:undefined}};
  if(action==='voice-job-cancel'){record.state='cancelled';return{job:{...record,text:undefined}}}
  if(action==='voice-job-claim'){
    if(record?.state!=='waiting')return{job:null};record.state='claimed';record.claim=data.claim;return{job:{...record}};
  }
  if(action==='voice-job-finish'){assert.equal(data.claim,record.claim);record={...record,...data};return{job:record}}
  if(action==='voice-read')return{lines:saved};
  throw Error(action);
 };
 const phone=make(false,request),pc=make(true,request);
 assert.equal(phone.get('#remote').hidden,false);assert.equal(phone.get('#desk').hidden,true);
 phone.get('#remoteText').value='hello';phone.run('updateRemote()');
 assert.equal(phone.get('#remoteSend').disabled,true);
 phone.get('#remoteAllow').checked=true;phone.run('updateRemote()');
 await phone.run('remoteSubmit()');assert.equal(record.state,'waiting');assert.equal(phone.get('#remoteText').value,'hello');
 await phone.run('remoteCancel()');assert.equal(record.state,'cancelled');
 phone.get('#remoteText').value='new mobile message';
 await phone.run('remoteSubmit()');
 // Real front-end relay, mocked existing PC engine. No requests reach production.
 pc.run('pc=async()=>({v:true})');
 // Simulate on-wire actual user and both real-engine response rows.
 saved=[{who:'user',text:record.text},{who:'claude',text:'reply Claude'},{who:'gpt',text:'reply GPT'}];
 pc.run('begin=async(mode,free,job)=>{if(mode!=="text"||free||job.text!=="new mobile message")throw Error("bad relay");return {room:"'+room+'",finished:true}}');
 await pc.run('pollRelay()');assert.equal(record.state,'done');assert.equal(record.resultRoom,room);
 await phone.run('pollRelay()');assert.equal(phone.get('#remoteStatus').textContent,'답변 저장 완료');
 assert.equal(phone.run('relayJob'),null);assert.equal(phone.get('#remoteText').value,'');
 console.log('PASS mobile input, consent, send, cancel, PC dispatch and both-reply completion (mock DOM/engine)');
})().catch(e=>{console.error(e);process.exitCode=1});
