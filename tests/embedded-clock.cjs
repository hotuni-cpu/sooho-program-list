const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const p=await viewerPage(browser);
  console.log(await p.evaluate(async()=>{
    const {S,AT,LAST,audioByTitle,audioTitleMatch,linkedSongAudio,openFiles}=viewerTest;
    const check=(ok,msg)=>{if(!ok)throw Error(msg)};
    const name='Band - Song(드럼).gp',score={title:'Song',artist:'Band',masterBars:{length:3}},key='aud:band - song(드럼)|3|1';
    const src={name:'Song.mp3',title:'Song',sync:{pts:[0,2,5],barBpm:[120,80],off:0,bpm:120,ok:1},key:'aud:song(기타)|2|2'};
    const link=linkedSongAudio({key,gpName:name,...score},src);
    check(link.sync?.pts.join()==='0,2,5,8','shared');
    check(!audioTitleMatch(name,score,'Another Band - Song.mp3'),'artist');
    check(!audioTitleMatch(name,score,'Song (Live).mp3'),'live');
    check(!audioTitleMatch(name,score,'Songbook.mp3'),'partial');
    const record={...src,blob:new Blob([new Uint8Array(55)])};
    await LAST.putKey(src.key,record);
    const get=()=>audioByTitle(name,score,key);
    check((await get())?.sync.pts.join()==='0,2,5,8','local');
    await LAST.putKey('aud:other|2|1',{...record,blob:new Blob(['other'])});
    check(!await get(),'ambiguous');
    await LAST.delKey('aud:other|2|1');
    await LAST.putKey(key,null);check(!await get(),'detach');
    await LAST.delKey(key);
    check((await LAST.getKey(src.key)).sync.pts.length===3,'original');
    const data=new Uint8Array(44+16000*8),view=new DataView(data.buffer);
    for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])data.set(new TextEncoder().encode(x),k);
    for(const [k,x] of [[4,data.length-8],[16,16],[24,8000],[28,16000],[40,data.length-44]])view.setUint32(k,x,true);
    for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])view.setUint16(k,x,true);
    for(let i=44;i<data.length;i+=2)view.setInt16(i,4000*Math.sin(i*.1),true);
    await LAST.putKey(src.key,{...record,name:'Song.wav',type:'audio/wav',blob:new Blob([data])});
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Song" \\artist "Band" \\tempo 120 . :4 1.3 r r r | :4 2.3 r r r | :4 3.3 r r r',S.api.settings);
    const clock=new Uint8Array(44+8*8000);clock.set(data.slice(0,44));clock.fill(128,44);
    const v=new DataView(clock.buffer);
    v.setUint32(4,clock.length-8,true);v.setUint32(40,clock.length-44,true);
    v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);
    sc.backingTrack=new AT.model.BackingTrack();sc.backingTrack.rawAudioFile=clock;
    sc.applyFlatSyncPoints([0,2,5,8].map((sec,i)=>({barIndex:Math.min(i,2),barPosition:i===3?1:0,barOccurence:0,millisecondOffset:sec*1000})));
    openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],name)]);
    return 'title match OK';
  }));
  await p.waitForFunction(()=>viewerTest.AUX.name==='Song.wav'&&viewerTest.S.score.backingTrack?.rawAudioFile?.length&&!viewerTest.S.restoringSound&&document.querySelector('#btnAuxText').textContent.includes('연결됨'),null,{timeout:15000});
  await p.evaluate(()=>{
    const {S,AUX}=viewerTest;
    if(AUX.name!=='Song.wav'||AUX.bytes.length!==128044||S.score.backingTrack.rawAudioFile.length!==128044)throw Error('clock not replaced: '+AUX.name);
  });
  await p.click('#btnBoost');
  await p.click('#restoreOutput',{timeout:2500});
  if(await p.evaluate(()=>viewerTest.GPV_BOOST.muted))throw Error('still muted');
  console.log('restored',await p.evaluate(()=>viewerTest.AUX.sync.pts));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
