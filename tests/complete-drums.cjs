const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const p=await viewerPage(b);
 console.log(await p.evaluate(async()=>{
 const {AT,S,shCompleteDrums,mockUpload}=viewerTest;
 const id='1'.repeat(24),parent={gp:true,id,part:'일렉기타 1',title:'Test',folder:'demo',gpName:'Test(일렉기타 1).gp',hasAudio:true,audioId:id,audioHash:'a'.repeat(64),at:1};
 const db={},writes=[];
 mockUpload(async()=>[parent,...Object.keys(db).filter(k=>k.endsWith('.json')).map(k=>({...db[k],id:k.slice(0,-5)}))],async k=>db[k],async(k,v)=>{writes.push(k);db[k]=k.endsWith('.json')?JSON.parse(v):v});
 const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "일렉기타 1" \\staff {tabs} \\instrument 25 :4 1.3 r r r | :4 r r r r',S.api.settings);
 const m=SoohoDrums.draft('Test');m.bars=[0,1].map(()=>Array.from({length:16},(_,k)=>k===0?[42]:[]));
 const drum=AT.importer.ScoreLoader.loadScoreFromBytes(SoohoDrums.toGP(m,AT),S.api.settings).tracks[0];
 drum.name='드럼';sc.addTrack(drum);
 const run=()=>shCompleteDrums({score:sc,fileName:parent.gpName,sounds:[{},{}],view:{},sound:{},gp:new AT.exporter.Gp7Exporter().export(sc,S.api.settings)},parent,id);
 const results=[await run(),await run()];
 if(writes.length!==2||db[writes[1]].audioId!==id||db[writes[1]].part!=='드럼'||db[writes[1]].folder!=='demo')throw Error(JSON.stringify([results,writes]));
 const beat=drum.staves[0].bars[0].voices[0].beats.find(b=>b.notes.length);
 beat.notes[0].percussionArticulation=38;
 results.push(await run());
 if(writes.length!==4||writes[0]!==writes[2])throw Error(JSON.stringify([results,writes]));
 return results;
 }));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
