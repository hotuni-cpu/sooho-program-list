// Offline only: mock original crops, owner authorization and GPT response.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../aihelp.js'),'utf8');
function harness(owner,reply=[],failWrites=false){
 let calls=0,records=[],requests=[],store=new Map();
 const canvas=()=>({width:600,height:300,getContext(){return {drawImage(){},fillRect(){},strokeRect(){},fillText(){},getImageData(){return {data:new Uint8ClampedArray(32*32*4)};}}},toDataURL(){return 'data:image/jpeg;base64,AAAA';},toBlob(cb){cb(new Blob(['mock'],{type:'image/jpeg'}));}});
 const db={collection(){return {get:async()=>({docs:[]})}},doc(p){return{set:async o=>{if(failWrites)throw Error("simulated offline");records.push({p,o})},get:async()=>({exists:false})}}};
 const ctx={console,Blob,AbortSignal,location:{pathname:'/viewer.html'},document:{createElement:canvas,querySelector:()=>null},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},setTimeout:()=>0,FileReader:class{readAsDataURL(){this.result='data:image/jpeg;base64,AAAA';this.onload();}},SoohoR2:{db:async()=>db,user:async()=>({isOwner:async()=>owner,id:async()=>'test-owner'})},ScoreV4:{version:'mock'},ScoreLearn:{logAnswer(){},add(){throw Error('unexpected training');}},fetch:async(u,o)=>{if(u.endsWith('/status'))return{ok:true,json:async()=>({ok:true,model:'mock',used:0,limit:4})};if(u.endsWith('/review')){calls++;requests.push(JSON.parse(o.body).prompt);return{ok:true,json:async()=>({ok:true,result:reply})};}throw Error('unexpected fetch');}};
 ctx.window=ctx;vm.runInNewContext(source,ctx);return {api:ctx.AIHelp,canvas,records,requests,store,get calls(){return calls}};
}
function bar(i,units,reasons,flexible){
 return {beats:units.map((u,k)=>({units:u,notes:[{string:1,fret:k+1}],rest:false})),at:{page:0,left:20+i*100,edge:120+i*100,top:100,review:{reasons,flexible,after:units.slice(),before:units.slice()}}};
}
const models=[{staves:[{top:100,bot:160,gap:12}]}];
// Actual toTab output records which durations were estimated and mathematically adjusted.
const tc={console,ScoreV3:{eligible:()=>true},ScoreV4:{}};tc.window=tc;tc.globalThis=tc;
vm.createContext(tc);vm.runInContext(fs.readFileSync(path.join(__dirname,'../tabscan.js'),'utf8'),tc);
const ts={gap:10,top:100,bot:150,x0:10,x1:180,lines:[0,1,2,3,4,5].map(i=>({y:100+i*10})),bars:[],rhythm:{stems:[],beams:[],flags:[]}};
const tm={staves:[ts],digits:[{x:40,y:100,label:'3',box:[35,95,45,105]},{x:80,y:100,label:'4',box:[75,95,85,105]}],rests:[],texts:[]};
const tt=tc.TabScan.toTab([tm],{title:'test',timeSig:[4,4]});
assert.equal(tt.bars[0].at.raw,8);assert.equal(tt.bars[0].at.review.after.join(','),'8,8');assert(tt.bars[0].at.review.reasons.includes('untimed'));assert(tt.bars[0].at.review.reasons.includes('settled-duration'));
(async()=>{
 const member=harness(false), m=bar(0,[4,2,4,4],['untimed'],[1]);
 assert.equal(await member.api.reviewMeasures({timeSig:[4,4],bars:[m]},models,[member.canvas()]),null);assert.equal(member.calls,0);assert.equal(member.records.length,0);
 const h=harness(true,[{n:1,sure:true,noStructuralChange:false,units:[4,4,4,4],reason:'붙임줄 원본 확인 필요'},{n:2,sure:true,noStructuralChange:true,units:[4,4,4,4],reason:'두번째 4분음표'}]);
 // Existing manual correction must remain structured and deduplicated; original is untouched.
 h.store.set('sooho.fixlog.v1',JSON.stringify([{t:123,title:'테스트곡',kind:'rhythm',before:{units:2},after:{units:4},sent:1}]));
 await h.api.init();await h.api.connectGpt('mock-only-abcdefghijklmnop');
 const a=bar(0,[4,2,4,4],['untimed','meter-mismatch'],[1]),b=bar(1,[4,2,4,4],['inferred-tie'],[1]),c=bar(2,[4,4,4,4],[],[]);
 b.beats[1].notes[0].fromStem=true;
 const r=await h.api.reviewMeasures({title:'테스트곡',timeSig:[4,4],bars:[a,b,c]},models,[h.canvas()],{title:'테스트곡'});
 assert.equal(r.candidates,2);assert.equal(r.asked,2);assert.equal(r.applied,1);assert.equal(h.calls,1);assert.equal(a.beats[1].units,4);assert.equal(b.beats[1].units,2);assert.equal(c.beats[1].units,4);
 assert(h.requests[0].includes('inferred-tie'));assert(h.requests[0].includes('같은 곡의 수호 수정 참고'));assert(h.requests[0].includes('"before":{"units":2}'));
 assert(h.records.some(x=>x.o.kind==='gpt-proposal'&&x.o.confirmed===false&&x.o.answers.length===2));assert(!h.records.some(x=>x.p.startsWith('fixes/')));
 assert.equal(h.api.undoGpt(),1);assert.equal(a.beats[1].units,2);
 const fresh=bar(0,[4,2,4,4],['untimed'],[1]);await h.api.reviewMeasures({title:'테스트곡',timeSig:[4,4],bars:[fresh]},models.slice(),[h.canvas()],{title:'테스트곡',fresh:true});
 assert(!h.requests.at(-1).includes('같은 곡의 수호 수정 참고'),'fresh conversion omits previous song verdicts');
 const unsafe=harness(true,[{n:1,sure:true,noStructuralChange:true,units:[2,4,4,6]}]);await unsafe.api.init();await unsafe.api.connectGpt('mock-only-abcdefghijklmnop');
 const d=bar(0,[4,2,4,4],['untimed'],[1]);const u=await unsafe.api.reviewMeasures({timeSig:[4,4],bars:[d]},models,[unsafe.canvas()]);
 assert.equal(u.applied,0);assert.deepEqual(d.beats.map(b=>b.units),[4,2,4,4]);
 const off=harness(true);await off.api.init();const o=await off.api.reviewMeasures({timeSig:[4,4],bars:[d]},models,[off.canvas()]);
 assert.equal(off.calls,0);assert.equal(o.recorded,1);assert(off.records.some(x=>x.o.kind==='measure-pending'));
 // Multiple parts share one source page, but separate original staff coordinates.
 const mh=harness(true,[{n:1,sure:true,noStructuralChange:true,units:[4,4,4,4],reason:'음높이 확인'},{n:2,sure:true,noStructuralChange:true,units:[4,4,4,4],reason:'쉼표 확인'}]);
 await mh.api.init();await mh.api.connectGpt('mock-only-abcdefghijklmnop');
 const c0=mh.canvas(), mm=[{staves:[{top:100,bot:160,gap:12},{top:190,bot:250,gap:12}],noteBeat:{systems:[{top:20,bot:60,g:10}]}}];
 const at=(top,rs)=>{const b=bar(0,[4,2,4,4],rs,[1]);b.at.top=top;return b;};
 const ma=at(20,['melody-pitch','melody-rhythm']);ma.beats[0].notes[0].pitch=67;
 const ta=at(100,['inferred-rest']),tb=at(190,['untimed']);
 const dup=x=>JSON.parse(JSON.stringify(x));
 const parts=[{kind:'melody',index:0,tab:{timeSig:[4,4],bars:[ma,dup(ma)],doubt:[0,1]}},
   {kind:'tab',index:1,tab:{timeSig:[4,4],bars:[ta,dup(ta)]}},{kind:'tab',index:2,tab:{timeSig:[4,4],bars:[tb,dup(tb)]}}];
 const pr=await mh.api.reviewParts(parts,mm,[c0],{order:[1,1],title:'합주'});
 assert.equal(pr.candidates,3);assert.equal(pr.recorded,3);assert.equal(pr.asked,2);assert.equal(pr.applied,0);assert.equal(mh.calls,1);
 assert.equal(ma.beats[1].units,2);assert.equal(ta.beats[1].units,2);
 assert(mh.requests[0].includes('"partKind":"melody"')&&mh.requests[0].includes('"pitch":67'));
 const joined=mh.records.find(x=>x.o.kind==='gpt-proposal').o;
 const recs=[...joined.answers,...joined.unresolved];
 assert.equal(new Set(recs.map(x=>x.partKind+'|'+x.partIndex)).size,3);
 assert(recs.every(x=>x.originalMeasure===1));
 const mr=recs.find(x=>x.partKind==='melody'), tr=recs.find(x=>x.partIndex===1);
 assert(mr.box[3]<=tr.box[1],'avoid other staff in crop');
 const pr2=await mh.api.reviewParts(parts,mm,[c0],{order:[1,1]});
 assert.equal(pr2.recorded,0);assert.equal(mh.calls,1);
 const offPart=harness(true);
 const offR=await offPart.api.reviewParts(parts,mm,[offPart.canvas()],{order:[1,1]});assert.equal(offR.recorded,3);assert.equal(offPart.calls,0);
 const memberPart=harness(false);assert.equal(await memberPart.api.reviewParts(parts,mm,[memberPart.canvas()],{order:[1,1]}),null);assert.equal(memberPart.records.length,0);
 // Exercise real chord OCR path with a mocked OCR worker (no network).
 const whiteCanvas=()=>({width:600,height:300,getContext:()=>({fillRect(){},drawImage(){},getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255)}}})});
 tc.document={querySelector:()=>null,createElement:whiteCanvas};tc.setTimeout=setTimeout;tc.clearTimeout=clearTimeout;
 tc.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'B>',confidence:61}})})};
 const ch={kind:'chord',box:[20,20,46,38],guess:'B'};
 assert.equal(await tc.TabScan.readChords(whiteCanvas(),{texts:[ch]}),1);
 assert.equal(ch.value,'Bb');assert.equal(ch.chordReview.raw,'B>');assert.equal(ch.chordReview.shape,'B');assert.equal(ch.chordReview.transformed,true);
 const good={kind:'chord',box:[300,20,340,40],guess:'C',value:'C',ocr:true,chordReview:{shape:'C',ocr:'C',confidence:.95}};
 const ignored={kind:'chord',box:[350,20,380,40],guess:'D',confirmed:true};
 const tempo={value:null,guess:122,confidence:.66,box:[150,5,270,30]};
 const sm=[{staves:[],texts:[ch,good,ignored],tempo}],sc=whiteCanvas();
 const symBar={timeSig:[4,4],bars:[]};
 // Highest priority is the missing tempo; match responses to the actual requested type.
 const hs=harness(true,[{n:1,sure:true,printed:true,value:122,unit:'quarter',reason:'4분음표 등호 숫자 확인'},{n:2,sure:true,printed:true,value:'B♭',reason:'플랫 기호 확인'}]);
 await hs.api.init();await hs.api.connectGpt('mock-only-abcdefghijklmnop');
 const ns=await hs.api.reviewMeasures(symBar,sm,[sc],{title:'코드와 빠르기'});
 assert.equal(ns.candidates,2);assert.equal(ns.proposals,2);assert.equal(ns.applied,0);assert.equal(hs.calls,1);
 const nr=hs.records.find(x=>x.o.kind==='gpt-proposal').o.answers;
 assert.equal(nr.find(x=>x.type==='chord').proposal.value,'Bb');assert.equal(nr.find(x=>x.type==='tempo').proposal.unit,'quarter');
 assert.equal(tempo.value,null);assert.equal(ch.value,'Bb');assert.equal(hs.api.undoGpt(),0);
 const invalid=harness(true,[{n:1,sure:true,printed:true,value:500,unit:'quarter',reason:'오답'},{n:2,sure:true,printed:true,value:'http://example.com',reason:'오답'}]);
 await invalid.api.init();await invalid.api.connectGpt('mock-only-abcdefghijklmnop');
 const badSym=await invalid.api.reviewMeasures(symBar,sm.slice(),[invalid.canvas()]);assert.equal(badSym.proposals,0);assert.equal(badSym.recorded,2);
 const override=harness(true);const overrideR=await override.api.reviewMeasures(symBar,sm.slice(),[override.canvas()],{chords:false,tempoOverride:true});assert.equal(overrideR.candidates,0);
 const nonOwner=harness(false);assert.equal(await nonOwner.api.reviewMeasures(symBar,sm,[nonOwner.canvas()]),null);assert.equal(nonOwner.records.length,0);
 // Header-number speculation stays a candidate, including when no verified mark appears.
 const multiExtra=harness(true);
 const extra=await multiExtra.api.reviewParts([], [{staves:[]}], [multiExtra.canvas()],{symbols:[{page:0,type:'tempo',item:{geometry:'header-number',box:[8,5,80,20],value:100,confidence:.95}}]});
 assert.equal(extra.recorded,1);assert(multiExtra.records.some(x=>x.o.unresolved?.some(y=>y.reasons.includes('tempo-unverified-mark'))));
 const f=harness(true,[],true);f.store.set('sooho.fixlog.v1',JSON.stringify([{title:'실패기록',kind:'rhythm',before:2,after:4}]));
 await f.api.init();f.api.hook();await new Promise(r=>setImmediate(r));
 assert(!JSON.parse(f.store.get('sooho.fixlog.v1'))[0].sent,'failed upload must not mark sent');
 const ok=harness(true);ok.store.set('sooho.fixlog.v1',JSON.stringify([{title:'성공기록',kind:'rhythm',before:2,after:4}]));
 await ok.api.init();ok.api.hook();await new Promise(r=>setImmediate(r));
 assert.equal(JSON.parse(ok.store.get('sooho.fixlog.v1'))[0].sent,1);
 console.log('Measure review: owner only, inferred measures first, single bounded call, validated duration, structural guard, undo, offline queue, structured owner history, multipart/melody/repeats and chord/tempo provenance/validation OK');
})().catch(e=>{console.error(e);process.exit(1);});
