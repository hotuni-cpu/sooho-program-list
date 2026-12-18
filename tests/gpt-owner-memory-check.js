// Isolated synthetic pixel/answer fixtures, no live network or real sheet data.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),{webcrypto}=require('node:crypto'),{performance}=require('node:perf_hooks');
const source=fs.readFileSync(path.join(__dirname,'../aihelp.js'),'utf8');
function harness(owner,offline=false){
 const store=new Map(),records=[];let calls=0,taught=0;
 function canvas(pixel=180){return {width:120,height:100,getContext(){return {drawImage(){},fillRect(){},strokeRect(){},fillText(){},getImageData(x,y,w,h){const data=new Uint8ClampedArray(w*h*4);for(let j=0;j<data.length;j+=4){data[j]=data[j+1]=data[j+2]=pixel;data[j+3]=255;}return {data};}}},toDataURL(){return 'data:image/png;base64,AAAA';},toBlob(cb){cb(new Blob(['mock']));}};}
 const db={collection(){return {get:async()=>({docs:[]})}},doc(p){return {set:async o=>{if(offline)throw Error("offline fixture");return records.push({p,o});},get:async()=>({exists:false})}}};
 const ctx={console,Blob,AbortSignal,crypto:webcrypto,location:{pathname:'/viewer.html'},document:{createElement:()=>canvas(),querySelector:()=>null},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},setTimeout:()=>0,
 SoohoR2:{db:async()=>db,user:async()=>({isOwner:async()=>owner,id:async()=>'test-owner'})},ScoreV3:{eligible:()=>false},
 ScoreV4:{version:'fixture'},ScoreLearn:{add(){taught++},logAnswer(){}},fetch:async u=>{if(u==='learned-fixes.json')return{ok:false};calls++;throw Error('network forbidden');}};
 ctx.window=ctx;vm.runInNewContext(source,ctx);
 return {ctx,api:ctx.AIHelp,store,records,canvas,get calls(){return calls},get taught(){return taught}};
}
const model=(label='3')=>({digits:[{label,x:30,y:35,box:[24,29,36,41],score:.55,margin:.04}],texts:[],staves:[{top:20,bot:80,gap:10}]});
const file=records=>({size:1024,text:async()=>JSON.stringify({schema:'sooho-ai-journal-1',records})});
(async()=>{
 // Exercise the actual export, review, classification and import paths without network or real input.
 async function readExport(h){
   let file;
   h.ctx.URL={createObjectURL:b=>{file=b;return 'blob:fixture';},revokeObjectURL(){}};
   const old=h.ctx.document;
   h.ctx.document={body:{appendChild(){}},createElement:()=>({click(){},remove(){}})};
   try{await h.api.exportLocal();return JSON.parse(await file.text());}finally{h.ctx.document=old;}
 }
 // Even consensus marks can carry a guess or a weak top-two margin.
 const probe=harness(true);await probe.api.init();
 probe.ctx.ScoreV3.eligible=d=>d.agree||d.verified||(d.score>=.83&&d.margin>=.045);
 const pending=model();
 pending.digits=['guess','lowScore','lowMargin','clear','verified'].map((k,i)=>({
   ...model().digits[0],x:12+i*20,box:[8+i*20,28,16+i*20,40],label:String(i),
   agree:true,guess:k==='guess',score:k==='lowScore'?.62:.94,margin:k==='lowMargin'?.01:.1,verified:k==='verified'
 }));
 await probe.api.improve([pending],[probe.canvas()],{title:'fixture'});
 const reviewDigits=probe.records.find(x=>x.o.kind==='pending')?.o.digits||[];
 console.log('Owner uncertain marks in queue',reviewDigits.length,'/ 3');
 assert.deepEqual(Array.from(reviewDigits,d=>d.guess),['0','1','2']);
 assert.equal(probe.calls+probe.taught,0);
 // Private completion links are personal context only. Retries and repeated
 // choices on one song do not constitute independent examples.
 const choices=harness(true);await choices.api.init();
 const pref=(n,title,t)=>({kind:'owner-verdict',title,type:'sync',category:'preference',confirmed:true,
   parentKind:'owner',parent:String(n).repeat(64),verdictId:String(n+4).repeat(64),t,value:'fixture'});
 const when=Date.now()-5000,a=pref(1,'A',when),b=pref(2,'A',when+1),c2=pref(3,'B',when+2);
 await choices.api.importFile(file([a,b]),true);
 assert.equal(await choices.api.importFile(file([b]),true),0);
 assert.equal(choices.api.ownerLearningSummary().preferenceCandidates.length,0);
 await choices.api.importFile(file([c2]),true);
 const stats=choices.api.ownerLearningSummary();
 assert.equal(stats.preferenceCandidates.length,1);assert.equal(stats.preferenceCandidates[0].distinctSongs,2);
 assert.equal(stats.preferenceCandidates[0].distinctPages,0);
 assert.equal(stats.objectiveCandidates.length,0);assert.equal(stats.preferenceMatch,null);
 await choices.api.importFile(file([{...c2,t:when+3,category:'uncertain',confirmed:false,verdictId:'8'.repeat(64)}]),true);
 assert.equal(choices.api.ownerLearningSummary().preferenceCandidates.length,0);
 assert.equal(choices.calls+choices.taught,0);
 const labSource=fs.readFileSync(path.join(__dirname,'../admin/gpt-review.html'),'utf8').split('<script>')[1].split('</script>')[0];
 function reviewPage(){
   const fields=new Map(),elem=()=>({value:'',style:{},append(){},replaceChildren(){},setAttribute(){},click(){}});
   const byId=id=>{if(!fields.has(id))fields.set(id,elem());return fields.get(id);};
   let out;
   const sandbox={Blob,document:{createElement:elem,getElementById:byId},URL:{createObjectURL:f=>{out=f;return 'blob:fixture'}},setTimeout(){}};
   vm.runInNewContext(labSource,sandbox);
   return {byId,load:r=>byId('file').onchange({target:{files:[{size:512,text:async()=>JSON.stringify(r)}]}}),save:()=>{byId('export').onclick();return out;}};
 }
 for(const offline of [true,false]){
   const own=harness(true,offline);await own.api.init();
   own.ctx.ScoreV3.eligible=()=>true;
   const mark=model();mark.digits[0].guessed=true;
   await own.api.improve([mark],[own.canvas()],{title:'교정 왕복'});
   const exported=await readExport(own);
   assert.equal(exported.records.length,1);assert.equal(exported.records[0].kind,'pending');
   assert(exported.records[0].digits[0].priority>=500);
   const lab=reviewPage(),f=lab.byId;
   await lab.load(exported);
   assert.equal(f('guess').textContent,'3');assert.equal(f('classify').value,'uncertain');
   f('correct').value='37';f('classify').value='objective';f('save').onclick();
   assert.equal(f('confirmed').textContent,0);
   f('correct').value='7';f('save').onclick();assert.equal(f('confirmed').textContent,1);
   assert.equal(await own.api.importFile(lab.save()),1);
   const again=model();await own.api.improve([again],[own.canvas()],{title:'교정 왕복'});
   assert.equal(again.digits[0].label,'7');assert.equal(own.calls,0);
   const guest=harness(false);await guest.api.init();own.store.forEach((v,k)=>guest.store.set(k,v));
   assert.equal((await readExport(guest)).records.length,0);
   await lab.load({records:[]});assert.equal(f('guess').textContent,'—');assert.equal(f('save').disabled,true);
 }
 console.log('Owner lab round trip, offline and connected storage, priority, invalid fret and guest exclusion OK');
 const h=harness(true);await h.api.init();const c=h.canvas();
 await h.api.improve([model()],[c],{title:'독립 시험곡'});
 const initial=h.records.find(x=>x.o.kind==='pending').o.digits[0];
 assert(/^sha256:[0-9a-f]{64}$/.test(initial.sourceHash));assert(/^f[0-9]+-[0-9a-f]{256}$/.test(initial.fp));
 // This test answer 7 is declared by the fixture rather than inferred by the model.
 const t=Date.now()-1000,v={kind:'owner-verdict',title:'독립 시험곡',type:'digit',category:'objective',confirmed:true,value:'7',engineGuess:'3',fp:initial.fp,x:initial.x,y:initial.y,sourceHash:initial.sourceHash,source:initial.png,t};
 assert.equal(await h.api.importFile(file([v])),1);
 assert.equal(await h.api.importFile(file([v])),0,'duplicate import');
 let m=model();let start=performance.now(),r=await h.api.improve([m],[h.canvas()],{title:'독립 시험곡'});let elapsed=performance.now()-start;
 assert.equal(m.digits[0].label,'7');assert.equal(m.digits[0].ownerConfirmed,true);assert.equal(r.memory,1);assert.equal(h.calls,0);assert.equal(h.taught,0);
 assert(h.records.some(x=>x.o.kind==='owner-confirmed-reuse'&&x.o.answers[0].before==='3'&&x.o.answers[0].after==='7'));
 // Same perceptual page hash but raw pixels differ; exact proof must reject.
 assert.equal(h.api.fingerprint(h.canvas(181)),initial.fp);
 for(const [pixel,title,fresh] of [[181,'독립 시험곡',false],[180,'다른 시험곡',false],[180,'독립 시험곡',true]]){
   m=model();await h.api.improve([m],[h.canvas(pixel)],{title,fresh});assert.equal(m.digits[0].label,'3');
 }
 // A later judgment of preference must not become objective transcription.
 assert.equal(await h.api.importFile(file([{...v,t:t+1,category:'preference',value:'9'}])),1);
 m=model();await h.api.improve([m],[c],{title:v.title});assert.equal(m.digits[0].label,'3');
 assert.equal(await h.api.importFile(file([v])),0,'older verdict cannot resurrect');
 // Re-confirm then revoke: a more recent uncertain verdict must remove reuse.
 assert.equal(await h.api.importFile(file([{...v,t:t+2}])),1);
 assert.equal(await h.api.importFile(file([{...v,t:t+3,category:'uncertain',confirmed:false,value:''}])),1);
 m=model();await h.api.improve([m],[c],{title:v.title});assert.equal(m.digits[0].label,'3');
 // Two inconsistent answers at one timestamp are quarantined, not last-write-wins.
 assert.equal(await h.api.importFile(file([{...v,t:t+4},{...v,t:t+4,value:'8'}])),2);
 m=model();await h.api.improve([m],[c],{title:v.title});assert.equal(m.digits[0].label,'3');
 // Owner's legacy record without an image or proof may be kept but not replayed.
 const h2=harness(true);await h2.api.init();
 assert.equal(await h2.api.importFile(file([{...v,source:null},{...v,sourceHash:null,t:t+1}])),2);
 m=model();await h2.api.improve([m],[h2.canvas()],{title:v.title});assert.equal(m.digits[0].label,'3');
 // Candidate mining requires distinct pages for objective error patterns.
 const hm=harness(true);await hm.api.init();
 const u={...v,fp:'f121-'+'a'.repeat(256),sourceHash:'sha256:'+'a'.repeat(64),t:t+10};
 const w={...v,fp:'f122-'+'b'.repeat(256),sourceHash:'sha256:'+'b'.repeat(64),t:t+11};
 await hm.api.importFile(file([u,w]));
 const p1={...u,category:'preference',value:'9',sourceHash:'sha256:'+'c'.repeat(64),t:t+12,partKind:'tab',partIndex:1};
 const p2={...w,category:'preference',value:'9',sourceHash:'sha256:'+'d'.repeat(64),t:t+13,partKind:'tab',partIndex:1};
 await hm.api.importFile(file([p1,p2]));
 const learned=hm.api.ownerLearningSummary();assert.equal(learned.objectiveCandidates.length,1);assert.equal(learned.objectiveCandidates[0].distinctPages,2);assert.equal(learned.preferenceCandidates.length,1);assert.equal(learned.confirmedAccuracy,null);assert.equal(learned.preferenceMatch,null);
 assert.equal(hm.taught,0);
 const member=harness(false);await member.api.init();assert.equal(await member.api.importFile(file([v])),0);assert.equal(member.records.length,0);
 // Imported arbitrary kind/owner cannot impersonate an actual owner-verdict.
 await member.api.importFile(file([{kind:'gpt-proposal',who:'수호',confirmed:true,title:'fake'}]));
 assert(member.records.every(x=>x.o.who!=='수호'&&x.o.kind!=='owner-verdict'));
 assert(!JSON.stringify(h.records).includes('api_key'));
 console.log('Owner memory fixture: 1/1 exact positive reuse; 3/3 different pixel/song/fresh blocked; preference, stale, revocation, conflict, legacy and nonowner blocked. Synthetic reuse '+elapsed.toFixed(2)+' ms; no network/learning calls.');
})().catch(e=>{console.error(e);process.exit(1);});
