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
    await LAST.putKey('aud:second|2|1',{...record,at:1,blob:new Blob(['other'])});
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\title "Song" \\artist "Band" \\tempo 120 . :4 1.3 r r r | :4 2.3 r r r | :4 3.3 r r r',S.api.settings);
    openFiles([new File([new AT.exporter.Gp7Exporter().export(sc,S.api.settings)],name)]);
    return 'title match OK';
  }));
  await p.locator('#viewAsk button').filter({hasText:'닫기'}).click({timeout:10000});
  await p.waitForFunction(()=>viewerTest.AUX.pickAgain&&!viewerTest.S.restoringSound);
  await p.locator('#btnAux').click({timeout:5000});
  await p.locator('#viewAsk button').filter({hasText:'Song.wav'}).click({timeout:10000});
  await p.waitForFunction(()=>viewerTest.AUX.name==='Song.wav'&&viewerTest.S.score.backingTrack?.rawAudioFile?.length&&!viewerTest.S.restoringSound&&document.querySelector('#btnAuxText').textContent.includes('연결됨'),null,{timeout:15000});
  console.log('restored',await p.evaluate(()=>viewerTest.AUX.sync.pts));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
