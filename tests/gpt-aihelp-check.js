// Offline AIHelp integration: mock canvas/Cloudflare/owner. Never contacts live services.
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../aihelp.js'),'utf8');
function harness(owner){
 let calls=0,taught=0,requests=[],records=[],store=new Map();
 const canvas=()=>({width:120,height:100,getContext(){return {drawImage(){},fillRect(){},strokeRect(){},fillText(){},getImageData(){return {data:new Uint8ClampedArray(32*32*4)};}}},toDataURL(){return 'data:image/png;base64,AAAA';},toBlob(cb){cb(new Blob(['mock'],{type:'image/png'}));}});
 const db={collection(){return {get:async()=>({docs:[]})}},doc(p){return {set:async o=>{records.push({p,o})},get:async()=>({exists:false})}}};
 const ctx={console,Blob,AbortSignal,location:{pathname:'/viewer.html'},document:{createElement:canvas,querySelector:()=>null},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},setTimeout:()=>0,
 FileReader:class{readAsDataURL(){this.result='data:image/png;base64,AAAA';this.onload();}},
 SoohoR2:{db:async()=>db,user:async()=>({isOwner:async()=>owner,id:async()=>'test-owner'})},
 ScoreV3:{eligible:d=>d.verified||d.score>=.83},ScoreV4:{version:'mock'},ScoreLearn:{add:()=>taught++,logAnswer(){}},
 fetch:async (u,opts)=>{if(u==='learned-fixes.json')return {ok:false};if(u.endsWith('/status'))return {ok:true,json:async()=>({ok:true,model:'mock',used:0,limit:5})};if(u.endsWith('/review')){calls++;const body=JSON.parse(opts.body);requests.push(body.prompt);return {ok:true,json:async()=>({ok:true,result:[{n:1,fret:7,sure:true},{n:2,fret:null,sure:true},{n:3,fret:9,sure:'true'},{n:99,fret:1,sure:true}]})};}throw Error('unexpected fetch '+u);}};
 ctx.window=ctx;vm.runInNewContext(source,ctx);return {api:ctx.AIHelp,ctx,canvas,records,requests,get calls(){return calls},get taught(){return taught}};
}
(async()=>{
 const member=harness(false);await member.api.init();await assert.rejects(member.api.connectGpt('mock-only-abcdefghijklmnop'),/관리자/);assert.equal(member.calls,0);
 const h=harness(true);await h.api.init();await h.api.connectGpt('mock-only-abcdefghijklmnop');
 const digit=(label,score,reject=false)=>({label,score,reject,box:[10,10,20,25],x:15,y:17});
 const high=digit('4',.98), medium=digit('8',.5), missing=digit('3',.7,true), low=digit('6',.2);
 const m={digits:[high,medium,missing,low],staves:[],texts:[]};
 // rejected first, lowest confidence second, medium third; untrusted string sure must not be accepted.
 const r=await h.api.improve([m],[h.canvas()],{title:'테스트곡',fresh:true});
 assert.equal(h.calls,1);assert.equal(r.mode,'gpt');assert.equal(missing.label,'7');assert.equal(missing.gptAccepted,true);assert.notEqual(missing.verified,true);assert.equal(high.label,'4');assert.equal(low.label,'6');assert.equal(medium.label,'8');assert.equal(h.taught,0);assert.equal(r.taught,0);
 assert(h.requests[0].includes('#1:?'));assert(h.records.some(x=>x.o.kind==='gpt-proposal'&&x.o.confirmed===false&&x.o.answers.length===2));
 assert(!h.records.some(x=>x.p.startsWith('fixes/')));assert.equal(h.api.undoGpt(),1);assert.equal(missing.label,'3');assert.equal(missing.reject,true);h.api.disconnectGpt();assert.equal(h.api.state().gpt,false);
 const pending=harness(true);await pending.api.init();
 const candidate={...digit('17',.91),margin:.1,smallPair:true,guessed:true};
 const pr=await pending.api.improve([{digits:[candidate,digit('4',.98)],staves:[],texts:[]}],[pending.canvas()],{title:'synthetic',fresh:true});
 assert.equal(pr.digits,1);assert.equal(pending.calls,0);assert.equal(pending.taught,0);
 assert.notEqual(candidate.verified,true);
 console.log('AIHelp mock: owner-only, reject priority, validation, no auto learning, undo OK');
})().catch(e=>{console.error(e);process.exit(1);});

